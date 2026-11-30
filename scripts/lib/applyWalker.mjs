/**
 * WALKING THE APPLICATION AS A PERSON DOES (scripts/applicant-journey.mjs).
 *
 * The apply page (client/src/pages/ProposeARole.tsx) shows one step at a time and judges it on Continue. This walker
 * stands on whatever step the page says it is on (`data-stone-now`), fills every field that step shows and that is
 * still empty, ticks every box it shows, picks a choice in every list, and presses Continue, the way a careful
 * applicant would. It reads the shape from the page, never from a list kept here, so a field added to a step is
 * filled without a change to this file, and a step that will not let a complete applicant on is reported with the
 * page's own list of gaps.
 *
 * Only TEST values: the names, the addresses (example.com) and the words all say so.
 */

/** Words for a field, by what the field is for. Every one marks itself as a test. */
export function valueFor(meta) {
  const hay = `${meta.type} ${meta.name} ${meta.id} ${meta.label} ${meta.autocomplete}`.toLowerCase();
  if (meta.type === "email" || /e-?mail|correo/.test(hay)) return meta.nth ? `test-reference-${meta.nth}@example.com` : meta.email;
  if (meta.type === "tel" || /phone|whatsapp|tel[eé]fono/.test(hay)) return "+1 555 0100";
  if (meta.type === "url" || /link|url|website|linkedin|portfolio/.test(hay)) return "https://example.com/test-applicant";
  if (meta.type === "number") return String(meta.min != null && meta.min !== "" ? Math.max(Number(meta.min), 1) : 1);
  if (meta.type === "date") {
    const d = new Date(Date.now() + 14 * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  if (/name|nombre/.test(hay) && !/role|rol/.test(hay)) return meta.nth ? `Test Reference ${meta.nth}` : meta.name0;
  if (meta.tag === "textarea") return `Test answer ${meta.i + 1} from the applicant journey suite. Never a real application.`;
  return `Test answer ${meta.i + 1}`;
}

/** The step the page stands on: know, about, value, terms, first or review (null when the form is gone). */
export async function stepNow(page) {
  return page.locator("[data-open-proposal]").first().getAttribute("data-stone-now").catch(() => null);
}

/** Fill every empty, visible field of the step the page stands on. Returns how many it touched. */
export async function fillStep(page, who) {
  const step = await stepNow(page);
  const scope = step ? page.locator(`[data-stone="${step}"]`) : page.locator("[data-open-proposal]");
  let touched = 0;
  // The first name and the first address on a step are the applicant's; any later ones (references) are each their own.
  const seen = { email: 0, name: 0 };
  const fields = scope.locator("input:visible, textarea:visible, select:visible");
  const n = await fields.count();
  for (let i = 0; i < n; i++) {
    const f = fields.nth(i);
    const meta = await f
      .evaluate((el) => {
        const label = (el.labels && el.labels[0] ? el.labels[0].innerText : "") || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "";
        return {
          tag: el.tagName.toLowerCase(),
          type: (el.getAttribute("type") || "").toLowerCase(),
          name: el.getAttribute("name") || "",
          id: el.id || "",
          label,
          autocomplete: el.getAttribute("autocomplete") || "",
          min: el.getAttribute("min"),
          value: "value" in el ? el.value : "",
          checked: !!el.checked,
          disabled: !!el.disabled || el.getAttribute("aria-disabled") === "true",
          readOnly: !!el.readOnly,
          ref: (() => { const row = el.closest("[data-reference-row]"); return row ? Array.from(row.parentElement?.querySelectorAll("[data-reference-row]") ?? []).indexOf(row) + 1 : 0; })(),
          hp: el.closest("[aria-hidden='true']") != null || /^(hp|website)$/.test(el.getAttribute("name") || ""),
          options: el.tagName === "SELECT" ? Array.from(el.options).map((o) => o.value) : [],
        };
      })
      .catch(() => null);
    if (!meta || meta.disabled || meta.readOnly || meta.hp) continue;
    if (meta.type === "hidden" || meta.type === "file" || meta.type === "submit" || meta.type === "button" || meta.type === "range") continue;
    if (meta.type === "checkbox") {
      if (!meta.checked) {
        await f.check({ timeout: 3000 }).then(() => touched++, () => {});
      }
      continue;
    }
    if (meta.type === "radio") {
      const group = meta.name ? scope.locator(`input[type=radio][name="${meta.name}"]:checked`) : null;
      if (group && (await group.count()) > 0) continue;
      await f.check({ timeout: 3000 }).then(() => touched++, () => {});
      continue;
    }
    if (meta.tag === "select") {
      if (!meta.value) {
        const pick = meta.options.find((v) => v);
        if (pick) await f.selectOption(pick, { timeout: 3000 }).then(() => touched++, () => {});
      }
      continue;
    }
    if (meta.value) continue;
    const kind = meta.type === "email" || /e-?mail|correo/i.test(`${meta.name} ${meta.id} ${meta.label}`) ? "email" : /name|nombre/i.test(`${meta.name} ${meta.id} ${meta.label}`) ? "name" : null;
    // A reference row's fields are that reference's: Test Reference N, test-reference-N@example.com.
    const nth = meta.ref ? meta.ref : kind ? seen[kind]++ : 0;
    const v = valueFor({ ...meta, i, nth, email: who.email, name0: who.name });
    await f.fill(v, { timeout: 3000 }).then(() => touched++, () => {});
  }
  return touched;
}

/** The page's own list of what a step still needs, when it shows one. */
export async function gapsShown(page) {
  const box = page.locator("[data-problems]:visible").first();
  if (!(await box.count())) return [];
  const text = await box.innerText().catch(() => "");
  return text.split("\n").map((l) => l.trim()).filter(Boolean);
}

/**
 * What a step that will not let the walk on is holding, read off the page: each box on the step and whether it is
 * ticked, each field that is still empty or marked invalid, and the Continue button's own state. Words, for the trace.
 */
export async function heldWhy(page) {
  const step = await stepNow(page);
  const scope = step ? page.locator(`[data-stone="${step}"]`) : page.locator("[data-open-proposal]");
  const read = await scope
    .first()
    .evaluate((root) => {
      const label = (el) => ((el.labels && el.labels[0] ? el.labels[0].innerText : "") || el.getAttribute("aria-label") || el.name || el.id || el.tagName).replace(/\s+/g, " ").trim().slice(0, 60);
      const boxes = Array.from(root.querySelectorAll("input[type=checkbox], input[type=radio]")).map((b) => `${label(b)}=${b.checked ? "on" : "off"}${b.disabled ? " (disabled)" : ""}`);
      const empty = Array.from(root.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), textarea, select"))
        .filter((f) => !f.value || f.getAttribute("aria-invalid") === "true")
        .map((f) => `${label(f)}${f.getAttribute("aria-invalid") === "true" ? " (invalid)" : " (empty)"}`);
      const next = document.querySelector("[data-stone-next]");
      return { boxes, empty, next: next ? `${next.disabled || next.getAttribute("aria-disabled") === "true" ? "disabled" : "enabled"} "${next.innerText.replace(/\s+/g, " ").trim().slice(0, 40)}"` : "absent", alerts: Array.from(document.querySelectorAll("[role=alert]")).map((a) => a.innerText.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 3) };
    })
    .catch((e) => ({ boxes: [], empty: [], next: `unread (${String(e?.message ?? e).split("\n")[0].slice(0, 80)})`, alerts: [] }));
  return [`held on ${step}: boxes ${read.boxes.join(", ") || "none"}; empty or invalid ${read.empty.join(", ") || "none"}; Continue ${read.next}; alerts ${read.alerts.join(" | ") || "none"}`];
}

/**
 * Walk to Review & submit, filling as it goes, then Send. `onStep` is called on each step before Continue (a check
 * can look at the step there). Returns the steps walked and how it ended: "sent" (the page's Check your email or
 * Confirmed screen), "held" (a step kept a complete applicant back, with the gaps it listed), or "error".
 */
export async function walkAndSend(page, who, { onStep, send = true, maxPresses = 20 } = {}) {
  const walked = [];
  let followed = 0;
  const held = [];
  // What each press did, in order, so a walk that ends held says where and why (#2150, main at 531d84f0f: Firefox
  // ended "held after about, value, terms, first, review" with nothing listed, and nothing else to go on).
  const trace = [];
  const pane = () => page.locator("[data-open-proposal]").first().getAttribute("data-about-pane-now").catch(() => "");
  for (let press = 0; press < maxPresses; press++) {
    const step = await stepNow(page);
    if (!step) break;
    if (!walked.includes(step)) walked.push(step);
    const filled = await fillStep(page, who);
    trace.push(`${step}${(await pane()) ? `/${await pane()}` : ""}: filled ${filled}`);
    if (onStep) await onStep(step);
    if (step === "review") {
      if (!send) return { ended: "review", walked, gaps: [] };
      const sendBtn = page.locator("[data-stone-bar] button, [data-open-proposal] button[type=submit]").filter({ hasText: /^(Send|Submit|Enviar)/i }).first();
      const target = (await sendBtn.count()) ? sendBtn : page.locator("[data-stone-next]").first();
      await target.click();
      const done = await page
        .locator("[data-threshold]")
        .first()
        .waitFor({ state: "visible", timeout: 30000 })
        .then(() => true, () => false);
      if (done) return { ended: "sent", walked, gaps: [], heldAtReview: held, trace };
      const gaps = await gapsShown(page);
      // Review lists what is missing, each line a link to its step and field, as a person would press it. Follow the
      // first one, fill that step, and walk on again; give up after a few, and report what the page still listed.
      const link = page.locator("[data-problems]:visible a, [data-problems]:visible button").first();
      trace.push(`review: Send held, listing ${JSON.stringify(gaps.slice(0, 4))}`);
      if (followed < 3 && (await link.count())) {
        followed++;
        held.push(...gaps.slice(1));
        const said = (await link.innerText().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 80);
        const to = (await link.getAttribute("href").catch(() => null)) ?? (await link.getAttribute("data-problem-step").catch(() => null)) ?? "";
        await link.click();
        await page.waitForTimeout(300);
        trace.push(`followed "${said}"${to ? ` (${to})` : ""} to ${await stepNow(page)}${(await pane()) ? `/${await pane()}` : ""}`);
        continue;
      }
      return { ended: "held", walked, gaps, trace };
    }
    const before = `${step}:${await pane()}`;
    await page.locator("[data-stone-next]").first().click();
    await page.waitForTimeout(250);
    const after = `${await stepNow(page)}:${await pane()}`;
    trace.push(`Continue: ${before} to ${after}`);
    if (after === before) {
      // One more fill in case Continue revealed a field (a follow-up question), then give up on this step.
      const more = await fillStep(page, who);
      const gaps = await gapsShown(page);
      trace.push(`stayed on ${before}; filled ${more} more; the page listed ${JSON.stringify(gaps.slice(0, 4))}`);
      if (!more) return { ended: "held", walked, gaps, trace: [...trace, ...(await heldWhy(page))] };
    }
  }
  return { ended: "error", walked, gaps: await gapsShown(page), trace };
}
