/**
 * BEYOND THE ROLE, END TO END (the lead, 1 Dec 2026), on the built server and a real database, in a real browser.
 * Run by scripts/browser-smoke-local.mjs after the applicant's journey, in CI's browser-smoke job.
 *
 *   1. the role proposal, FILLED: a member opens their draft at the Beyond the role step, writes two answers in the
 *      browser, and reloads: the answers are saved as written. Then it is sent, which makes its application.
 *   2. the member door, EMPTY: a second member's proposal for a role with nothing written.
 *   3. the reads, in the browser:
 *        the welcoming role   the fold "In their own words, beyond the role", before the circle's round, outside it
 *        the candidate        their own words back, read-only
 *        a member who does not decide it    nothing of it, anywhere on the page
 *        the empty proposal   nothing at all, for the welcoming role too
 *
 * Every account is a TEST account at @example.com; nothing reaches anyone. Records rows in the applicant journey's
 * shape ({ profile, check, status, detail }); a "failed" row fails the job.
 */

import { randomBytes } from "node:crypto";

const PROFILE = "chromium 1440";
// Made fresh each run, so no password is written into code (the contribution checks hold that).
const PASSWORD = `t-${randomBytes(12).toString("hex")}`;
const FILLED = {
  grow: "Patience,  honestly. I rush, and a garden would teach me to listen first.",
  gift: "A Friday loaf for whoever is on site, and I'd teach anyone who wants to learn.",
};
const PROMPT_GROW = "What do you want to grow in yourself through this work?";
const PROMPT_GIFT = "Is there a gift, craft or idea you'd love to bring beyond this role? A side project, a practice, something you'd start.";

export async function beyondJourney({ pw, baseUrl, adminToken, log = console.log }) {
  const results = [];
  const record = (check, status, detail) => {
    results.push({ profile: PROFILE, check, status, detail });
    log(`beyond-the-role: ${status.toUpperCase().padEnd(7)} ${PROFILE}: ${check}: ${detail}`);
  };
  const call = async (method, route, body, token) => {
    const r = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try {
      json = await r.json();
    } catch {
      json = null;
    }
    return { status: r.status, json };
  };
  const must = (r, what) => {
    if (r.status >= 400) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
    return r;
  };

  const stamp = Date.now().toString(36);
  let browser = null;
  try {
    // ── The village: a welcoming role, a role to propose for, and four TEST members at the member rung. ──
    const A = adminToken;
    must(await call("PUT", "/api/admin/variables/abuse.register_per_ip_hourly", { value: 200 }, A), "registrations");
    const welcome = must(await call("POST", "/api/admin/org/roles", { name: "Welcome Keeper", circleId: "anchor", seats: 2 }, A), "welcome role").json.id;
    must(await call("PUT", "/api/admin/variables/org.onboarding_role", { value: welcome }, A), "the welcoming role");
    const seeds = must(await call("POST", "/api/admin/org/roles", { name: "Seed Keeper", circleId: "anchor", seats: 3 }, A), "seed role").json.id;
    const member = async (key, name) => {
      const r = must(await call("POST", "/api/auth/register", { name, email: `test-beyond-${key}-${stamp}@example.com`, password: PASSWORD, paths: [] }), `register ${key}`);
      const id = String(r.json.user.id);
      must(await call("PUT", `/api/admin/players/${encodeURIComponent(id)}/stage`, { stageId: "member" }, A), `member rung ${key}`);
      return { id, token: String(r.json.token), name };
    };
    const welcomer = await member("welcomer", "Test Welcomer");
    const ana = await member("ana", "Test Applicant Ana");
    const ben = await member("ben", "Test Applicant Ben");
    const outsider = await member("cy", "Test Member Cy");
    must(await call("POST", `/api/admin/org/roles/${encodeURIComponent(welcome)}/holders`, { userId: welcomer.id }, A), "seat the welcomer");

    browser = await pw.chromium.launch();
    const as = async (who) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await ctx.addInitScript((t) => window.localStorage.setItem("village-auth-token", t), who.token);
      return ctx;
    };

    // ── 1. The role proposal, filled in the browser. ──
    const draft = must(
      await call(
        "POST",
        "/api/governance/role-proposals",
        {
          roles: [{ roleId: seeds }],
          season: { aim: "Seeds saved from every bed this season.", seasonalGoals: [{ title: "A seed library", doneWhen: "twenty kinds are labelled and shelved" }] },
        },
        ana.token,
      ),
      "Ana's draft",
    ).json.proposal;
    const anaCtx = await as(ana);
    const page = await anaCtx.newPage();
    await page.goto(`${baseUrl}/role-proposals/${encodeURIComponent(draft.id)}?path=full&step=beyond`, { waitUntil: "load" });
    const grow = page.getByLabel(PROMPT_GROW, { exact: true });
    const shown = await grow.waitFor({ timeout: 20000 }).then(() => true, () => false);
    if (!shown) {
      record("role proposal: the step", "failed", `no Beyond the role step at ?step=beyond: ${(await page.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`);
    } else {
      const optional = await page.getByText("All of this is optional. Your proposal sends the same with or without it.").count();
      record("role proposal: the step", optional ? "passed" : "failed", optional ? "four prompts after the roles, and it says it is optional" : "the optional line is missing");
      await grow.fill(FILLED.grow);
      await page.getByLabel(PROMPT_GIFT, { exact: true }).fill(FILLED.gift);
      // The autosave lands, then a reload reads it back from the server.
      const saved = await page
        .waitForResponse((r) => r.request().method() === "PUT" && r.url().includes(`/role-proposals/${draft.id}`) && r.status() === 200, { timeout: 20000 })
        .then(() => true, () => false);
      await page.waitForTimeout(1500);
      await page.reload({ waitUntil: "load" });
      await grow.waitFor({ timeout: 20000 }).catch(() => {});
      const back = await grow.inputValue().catch(() => "");
      record("role proposal: kept as written", saved && back === FILLED.grow ? "passed" : "failed", saved ? `after a reload: "${back.slice(0, 60)}"` : "no save landed");
    }
    const stored = must(await call("GET", `/api/governance/role-proposals/${encodeURIComponent(draft.id)}`, undefined, ana.token), "Ana's draft again").json.proposal;
    record(
      "role proposal: stored",
      stored?.season?.beyond?.grow === FILLED.grow && stored?.season?.beyond?.gift === FILLED.gift ? "passed" : "failed",
      `season.beyond on the owner's read: ${JSON.stringify(stored?.season?.beyond ?? null).slice(0, 160)}`,
    );
    const sent = await call("POST", `/api/governance/role-proposals/${encodeURIComponent(draft.id)}/submit`, {}, ana.token);
    // The apply door's body comes back spread, so the new application's id is `id` (server/routes/roleProposals.ts submit).
    const anaApp = sent.json?.id ?? sent.json?.applicationId ?? sent.json?.proposal?.applicationId ?? null;
    record("role proposal: sent", sent.status < 400 && anaApp ? "passed" : "failed", `${sent.status}: ${anaApp ? `application ${anaApp}` : JSON.stringify(sent.json).slice(0, 200)}`);

    // ── 2. The member door, empty. ──
    const benSent = await call("POST", "/api/governance/role-applications", { seatIds: [seeds], deliverables: "Every bed's seed saved and labelled by the season's end.", fitStatement: "I kept the seed shelf last season and labelled every jar.", seatSettings: { v: 1 } }, ben.token);
    const benApp = benSent.json?.id ?? null;
    record("member door: sent empty", benSent.status < 400 && benApp ? "passed" : "failed", `${benSent.status}: ${benApp ?? JSON.stringify(benSent.json).slice(0, 200)}`);

    // ── 3. The reads, in the browser. ──
    const appPage = async (who, id) => {
      const ctx = await as(who);
      const p = await ctx.newPage();
      await p.goto(`${baseUrl}/role-applications/${encodeURIComponent(id)}`, { waitUntil: "load" });
      await p.locator("h1").first().waitFor({ timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(1500);
      return p;
    };
    if (anaApp) {
      const w = await appPage(welcomer, anaApp);
      const fold = w.locator("details[data-beyond-read='reviewer']");
      const has = (await fold.count()) === 1;
      const summary = has ? (await fold.locator("summary").innerText()).trim() : "";
      const insideRound = has ? await fold.evaluate((el) => !!el.closest("#the-round")) : false;
      const beforeRound = has
        ? await fold.evaluate((el) => {
            const round = document.getElementById("the-round");
            return !round || !!(el.compareDocumentPosition(round) & Node.DOCUMENT_POSITION_FOLLOWING);
          })
        : false;
      const roundShown = (await w.locator("#the-round").count()) > 0;
      await fold.locator("summary").click().catch(() => {});
      const text = has ? await fold.innerText() : "";
      const ok = has && summary === "In their own words, beyond the role" && !insideRound && beforeRound && text.includes("Patience,  honestly.") && text.includes("A Friday loaf") && !(await fold.locator("button").count());
      record(
        "the welcoming role reads it",
        ok ? "passed" : "failed",
        has ? `folded "${summary}", ${roundShown ? "before the circle's round, outside it" : "no round on this proposal"}${insideRound ? " BUT INSIDE THE ROUND" : ""}${beforeRound ? "" : " BUT AFTER THE ROUND"}; it reads both answers as written` : "no fold on the page",
      );
      const c = await appPage(ana, anaApp);
      const own = c.locator("[data-beyond-read='own']");
      const ownText = (await own.count()) ? await own.innerText() : "";
      const ownOk = ownText.includes("Your words, beyond the role") && ownText.includes("A Friday loaf") && !(await c.locator("details[data-beyond-read='reviewer']").count()) && !(await own.locator("textarea, input").count());
      record("the candidate reads their own back", ownOk ? "passed" : "failed", ownOk ? "read-only, under Your words, beyond the role" : `drawn: ${ownText.replace(/\s+/g, " ").slice(0, 160) || "nothing"}`);
      const o = await appPage(outsider, anaApp);
      const leaks = (await o.locator("body").innerText()).includes("A Friday loaf") || (await o.locator("[data-beyond-read]").count()) > 0;
      record("a member who does not decide it reads none of it", leaks ? "failed" : "passed", leaks ? "the answers or the block are on the page" : "no block and no answer on the page");
    }
    if (benApp) {
      const e = await appPage(welcomer, benApp);
      const drawn = await e.locator("[data-beyond-read]").count();
      const words = /beyond the role/i.test(await e.locator("body").innerText());
      record("an empty section draws nothing", drawn || words ? "failed" : "passed", drawn || words ? "something of Beyond the role is drawn for the empty proposal" : "no heading, no line, no box, for the welcoming role");
    }
  } catch (e) {
    record("walk", "failed", `crashed: ${String(e?.message ?? e).split("\n")[0].slice(0, 400)}`);
  } finally {
    await browser?.close().catch(() => {});
  }
  return results;
}
