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
    if (meta.type === "hidden" || meta.type === "file" || meta.type === "submit" || meta.type === "button") continue;
    // A slider always shows a value, so the form marks one nobody has moved (data-answered="false", the years question
    // on About you): a person answers it with a key, as the keyboard alone would.
    if (meta.type === "range") {
      if ((await f.getAttribute("data-answered").catch(() => null)) === "false") {
        // Moved through the slider's own input event, as a drag or a key moves it. A page-level key press would land
        // wherever focus is when an engine does not focus the slider, which is not where a person's key goes.
        const moved = await f
          .evaluate((el) => {
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
            set?.call(el, String(Math.min(Number(el.max || 20), Number(el.value || 0) + 1)));
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            return el.getAttribute("data-answered") !== "false";
          })
          .catch(() => false);
        trail(page, `range ${meta.id || meta.name || "?"} ${moved ? "answered" : "still unanswered"}`);
        if (moved) touched++;
      }
      continue;
    }
    if (meta.type === "checkbox") {
      if (!meta.checked) {
        await tick(page, f, `checkbox ${meta.name || meta.id || "?"}`);
        touched++;
      }
      continue;
    }
    if (meta.type === "radio") {
      const group = meta.name ? scope.locator(`input[type=radio][name="${meta.name}"]:checked`) : null;
      if (group && (await group.count()) > 0) continue;
      await tick(page, f, `radio ${meta.name || "?"}`);
      touched++;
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
 * Tick a box or a choice. A plain check first, as a person's press. A choice drawn as a pill keeps its real box
 * visually hidden, and the plain check refuses it, so then the box itself is clicked: that checks it and fires the
 * change in every engine. Never a FORCED press: it lands at the box's coordinates whatever is on top, and a hidden
 * box with no positioned parent sits under the page's top corner, where the village's home link is (on the iPhone
 * WebKit profile that press left the form for the home page).
 */
async function tick(page, f, what) {
  const plain = await f.check({ timeout: 3000 }).then(() => true, () => false);
  if (!plain && !(await f.isChecked().catch(() => false))) await f.evaluate((el) => el.click()).catch(() => {});
  trail(page, `${what}${plain ? "" : " (box clicked)"}`);
}

/**
 * Press Continue as a person does. When the press cannot land, say why: what sits on top of the button's middle
 * (a press that cannot reach it is a defect for a person too), and Playwright's own log of what it waited on.
 */
const TRAILS = new WeakMap();
/** What the walker did, and where the page went, last first: printed when Continue goes missing. */
export function trail(page, what) {
  let t = TRAILS.get(page);
  if (!t) {
    t = [];
    TRAILS.set(page, t);
    page.on("framenavigated", (fr) => fr === page.mainFrame() && t.push(`went to ${new URL(fr.url()).pathname}`));
  }
  if (what) t.push(what);
  if (t.length > 24) t.splice(0, t.length - 24);
  return t;
}

export async function pressNext(page) {
  trail(page, "Continue");
  const next = page.locator("[data-stone-next]").first();
  try {
    await next.click({ timeout: 15000 });
  } catch (e) {
    const where = await next
      .evaluate((b) => {
        const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const name = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `[${a.name}]`).join("")}.${String(el.className).slice(0, 80)}` : "nothing");
        return `button at ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in a ${innerWidth}x${innerHeight} window; on top of its middle: ${top === b || b.contains(top) ? "the button itself" : name(top)}; focus on ${name(document.activeElement)}`;
      })
      .catch(async () => `there is no Continue on the page, at ${new URL(page.url()).pathname}, on step ${await stepNow(page).catch(() => "unknown")}, which says: ${(await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`);
    const log = String(e?.message ?? e).replace(/\u001b\[[0-9;]*m/g, "").split("\n").filter((l) => /^\s+-/.test(l)).slice(-6).join(" / ");
    throw new Error(`Continue could not be pressed: ${where}. The walk, last first: ${trail(page).slice().reverse().join(" < ")}. Playwright: ${log}`);
  }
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
  for (let press = 0; press < maxPresses; press++) {
    const step = await stepNow(page);
    if (!step) break;
    if (!walked.includes(step)) walked.push(step);
    trail(page, `on ${step}`);
    await fillStep(page, who);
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
      if (done) return { ended: "sent", walked, gaps: [], heldAtReview: held };
      const gaps = await gapsShown(page);
      // Review lists what is missing, each line a link to its step and field, as a person would press it. Follow the
      // first one, fill that step, and walk on again; give up after a few, and report what the page still listed.
      const link = page.locator("[data-problems]:visible a, [data-problems]:visible button").first();
      if (followed < 3 && (await link.count())) {
        followed++;
        held.push(...gaps.slice(1));
        trail(page, `gap link "${((await link.innerText().catch(() => "")) || "").slice(0, 40)}"`);
        await link.click();
        await page.waitForTimeout(300);
        continue;
      }
      return { ended: "held", walked, gaps };
    }
    const before = `${step}:${await page.locator("[data-open-proposal]").first().getAttribute("data-about-pane-now").catch(() => "")}`;
    await pressNext(page);
    await page.waitForTimeout(250);
    const after = `${await stepNow(page)}:${await page.locator("[data-open-proposal]").first().getAttribute("data-about-pane-now").catch(() => "")}`;
    if (after === before) {
      // One more fill in case Continue revealed a field (a follow-up question), then give up on this step.
      const more = await fillStep(page, who);
      if (!more) return { ended: "held", walked, gaps: await gapsShown(page) };
    }
  }
  return { ended: "error", walked, gaps: await gapsShown(page) };
}
