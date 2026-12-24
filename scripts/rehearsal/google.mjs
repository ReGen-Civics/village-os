/**
 * THROWAWAY, never for main: people who sign in with Google and hold no password, at every door that asks who they are,
 * in a real browser. A stand-in plays Google's page and its token endpoint (the build's own address for Google's page is
 * pointed at it in the workflow). Each person joins with Google for real, through the village's own routes.
 */
import http from "node:http";
import path from "node:path";
import mysql from "mysql2/promise";
import { loadBrowserDeps, settle } from "./page.mjs";
import { isLoopbackUrl } from "./guard.mjs";

const CLIENT = "rehearsal.apps.googleusercontent.com";
const YOU = "It's you. One press left.";
const CANCELLED = "The Google confirmation was cancelled. Nothing has changed.";
const PAY = { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: 120000, per: "month" } };
const SIZE = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const EVERY = [["en", "light"], ["en", "dark"], ["es", "light"], ["es", "dark"]];
const LINK = "a[href*='/api/auth/google/start']:visible";
const BOXES = "main textarea:visible, main input[type=text]:visible, main input:not([type]):visible";
/** The welcome over somebody's first visit to their profile. */
async function pastWelcome(page) {
  const skip = page.getByRole("button", { name: /^Skip for now$/ }).first();
  if (await skip.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
    await skip.click();
    await skip.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  }
}

// ── Google, as far as the village can see it ────────────────────────────────

let chooser = null;
let claims = null;
let google = null;
const claim = (who, nonce) => {
  claims = { iss: "https://accounts.google.com", aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 600, nonce, sub: who.sub, email: who.email, email_verified: true, name: who.name };
};
const standIn = () =>
  (google ??= new Promise((ok, no) => {
    const s = http.createServer((req, res) => {
      const u = new URL(req.url, "http://127.0.0.1:5879");
      req.resume();
      req.on("end", () => {
        if (u.pathname === "/choose") {
          claim(chooser, u.searchParams.get("nonce"));
          const go = (q) => `${u.searchParams.get("redirect_uri")}?${q}&state=${encodeURIComponent(u.searchParams.get("state"))}`.replace(/&/g, "&amp;");
          res.writeHead(200, { "content-type": "text/html" });
          res.end(`<!doctype html><title>Google, a stand-in</title><h1>Choose an account</h1><p><a href="${go("code=a-code")}">Continue as ${chooser.name}</a></p><p><a href="${go("error=access_denied")}">Cancel</a></p>`);
          return;
        }
        const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ access_token: "stand-in", id_token: `${b({ alg: "RS256", typ: "JWT" })}.${b(claims ?? {})}.stand-in` }));
      });
    });
    s.on("error", no);
    s.listen(5879, "127.0.0.1", () => ok(s));
    s.unref();
  }));

// ── The village, by request ─────────────────────────────────────────────────

let n = 0;
const via = () => ({ "x-forwarded-for": `10.88.${++n >> 8}.${n & 255}` });
async function api(ctx, method, route, body, token, more = {}) {
  const res = await fetch(ctx.base + route, {
    method,
    headers: { ...via(), ...(body === undefined ? {} : { "content-type": "application/json" }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...more },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (res.status >= 400) throw new Error(`${method} ${route} answered ${res.status} ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}
const cookie = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => c.startsWith(`${name}=`)).map((c) => c.slice(name.length + 1)).find(Boolean) ?? "";

/** The membership letter, signed and accepted. */
async function letterOf(ctx, { name, email, token }) {
  const letter = await api(ctx, "GET", "/api/membership-letter");
  const signed = await api(ctx, "POST", "/api/forms/submit", {
    type: "membership-508",
    data: { name, email, phone: "", paths: ["resident"], why: "To grow food here.", monthlyContribution: "", acknowledgedGoodNeighbor: true, acknowledgedCommitments: true, signedAt: new Date().toISOString(), letterVersion: String(letter?.version ?? "") },
  }, token);
  await api(ctx, "PUT", `/api/admin/submissions/${signed.id}/status`, { status: "accepted" }, ctx.seed.founder);
}
/** Somebody who joins with Google, and aligns with the membership letter. */
async function person(ctx, w, name) {
  await standIn();
  const first = name.split(" ")[0].toLowerCase();
  const who = { name, email: `${first}.${w.vp}@example.test`, sub: `google-${first}-${w.vp}` };
  const inv = await api(ctx, "POST", "/api/invites", { email: who.email, name }, ctx.seed.founder);
  const invite = inv?.token ?? new URLSearchParams(String(inv?.path ?? "").split("?")[1] ?? "").get("invite");
  const start = await fetch(`${ctx.base}/api/auth/google/start?invite=${encodeURIComponent(invite)}`, { redirect: "manual", headers: via() });
  const to = new URL(start.headers.get("location"));
  claim(who, to.searchParams.get("nonce"));
  const cb = await fetch(`${ctx.base}/api/auth/google/callback?code=a-code&state=${encodeURIComponent(to.searchParams.get("state"))}`, { redirect: "manual", headers: { ...via(), cookie: `village_oauth_bind=${cookie(start, "village_oauth_bind")}` } });
  const ex = await fetch(`${ctx.base}/api/auth/google/exchange`, { method: "POST", headers: { ...via(), cookie: `village_oauth_handoff=${cookie(cb, "village_oauth_handoff")}` } });
  const j = await ex.json();
  if (!j?.token) throw new Error(`${name} could not join with Google: ${cb.headers.get("location")} ${JSON.stringify(j).slice(0, 120)}`);
  const confirms = await api(ctx, "GET", "/api/auth/confirm-methods", undefined, j.token);
  if (confirms.confirmWith !== "google") throw new Error(`${name} should confirm with Google, and confirms with ${confirms.confirmWith}`);
  await letterOf(ctx, { name, email: who.email, token: j.token });
  return { ...who, token: j.token, id: j.user.id };
}
const role = (ctx, name) => api(ctx, "POST", "/api/admin/org/roles", { name, circleId: "land", seats: 1 }, ctx.seed.founder);
async function holds(ctx, who, name) {
  const r = await role(ctx, name);
  const db = await mysql.createConnection(`${process.env.REHEARSAL_DB_SERVER}/${process.env.REHEARSAL_SCHEMA}`);
  await db.query("UPDATE org_roles SET terms_offer = ? WHERE id = ?", [JSON.stringify(PAY), r.id]);
  await db.end();
  await api(ctx, "POST", `/api/admin/org/roles/${r.id}/holders`, { userId: who.id, action: "add" }, ctx.seed.founder);
  return r;
}
const memberToken = (ctx, w) => (w.vp === "phone" ? ctx.seed.memberPhone : ctx.seed.memberDesktop);
/** A member's proposal for a role that is paid, waiting for whoever holds the power to accept it. */
async function paidProposal(ctx, w, name) {
  const r = await role(ctx, name);
  const token = memberToken(ctx, w);
  const body = { seatIds: [r.id], fitStatement: "I kept the orchard for a season, and I would carry it on with care.", answers: { goals: [{ title: "Prune every row", doneWhen: "Each tree is tagged", moves: "", serves: "", date: "", roleId: r.id }] }, seatSettings: PAY };
  const words = await api(ctx, "POST", "/api/governance/role-applications/words", body, token);
  if (!words.money) throw new Error("the terms carry no money, so nobody would be asked who they are");
  await api(ctx, "POST", "/api/profile/alignments/confirm", { password: "RehearsalMember123!" }, token);
  const out = await api(ctx, "POST", "/api/governance/role-applications", { ...body, alignedWords: words.body }, token);
  return out.id ?? out.application?.id;
}
const statusOf = async (ctx, id) => (await api(ctx, "GET", `/api/governance/role-applications/${id}`, undefined, ctx.seed.founder)).application?.status;

// ── The browser ─────────────────────────────────────────────────────────────

const ACTS = /\/api\/(profile\/alignments\/confirm|profile\/alignments|profile\/confidentiality|profile\/delete-account|governance\/role-applications|governance\/role-applications\/[^/]+\/adopt|governance\/role-proposals\/[^/]+\/submit)$/;
async function as(w, who, browser = w.browser) {
  chooser = who;
  const seen = await browser.newContext({ ...SIZE[w.vp], locale: "en-GB", reducedMotion: "reduce", extraHTTPHeaders: { "Accept-Language": "en-GB", ...via() } });
  await seen.route("**/*", (route) => (/^(data|blob):/.test(route.request().url()) || isLoopbackUrl(route.request().url()) ? route.continue() : route.abort()));
  await seen.addInitScript((t) => { try { if (!sessionStorage.getItem("walk-token")) { localStorage.setItem("village-auth-token", t); sessionStorage.setItem("walk-token", "1"); } } catch {} }, who.token);
  const page = await seen.newPage();
  page.setDefaultTimeout(15_000);
  w.wire(page);
  w.page = page;
  w.ctx = seen;
  const sent = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (r.method() !== "GET" && ACTS.test(u.pathname)) sent.push(`${r.method()} ${u.pathname.replace(/[a-z]{2}-[0-9a-f]{8,}/g, ":id")}`); });
  const asked = [];
  page.on("dialog", (d) => { asked.push(`${d.type()}: ${d.message()}`); void d.accept().catch(() => {}); });
  return { page, sent, asked };
}
const at = (page) => { const u = new URL(page.url()); return u.pathname + u.search + u.hash; };
const open = async (w, ctx, page, where) => { await page.goto(ctx.base + where, { waitUntil: "domcontentloaded" }); await settle(page); };
/** Presses "Confirm with Google", and stands on Google's page. */
async function toGoogle(page) {
  await page.locator(LINK).first().click();
  await page.getByRole("heading", { name: "Choose an account" }).waitFor();
}
async function home(page, where) {
  await page.waitForFunction((x) => location.pathname + location.search + location.hash === x, where).catch(() => { throw new Error(`back at ${at(page)}, and they had left ${where}`); });
}
/** The act stands ready: said, in focus, in view, with nothing over it, and nothing sent by itself. */
async function ready(page, sent, name, { words = true } = {}) {
  if (words) await page.getByText(YOU).first().waitFor();
  await page.waitForFunction((x) => document.activeElement?.tagName === "BUTTON" && (!x || document.activeElement.innerText.includes(x)), name).catch(async () => {
    throw new Error(`the focus is on ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 140))}`);
  });
  await page.waitForTimeout(900);
  const seen = await page.evaluate(() => {
    const b = document.activeElement.getBoundingClientRect();
    const over = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { top: b.top, bottom: b.bottom, high: innerHeight, over: over && document.activeElement.contains(over) ? "" : (over?.outerHTML ?? "nothing").slice(0, 120) };
  });
  if (seen.top < 0 || seen.bottom > seen.high) throw new Error(`the button is out of view: ${JSON.stringify(seen)}`);
  if (seen.over) throw new Error(`something lies over the button: ${seen.over}`);
  if (sent.length) throw new Error(`something went by itself: ${sent.join(", ")}`);
}
async function refused(page, sent) {
  await page.getByText(CANCELLED).first().waitFor();
  await page.locator(LINK).first().waitFor();
  if ((await page.getByText(CANCELLED).count()) !== 1) throw new Error("the reason is said more than once");
  if (sent.length) throw new Error(`something was sent: ${sent.join(", ")}`);
}
const setLook = (page, [lang, mode]) => page.evaluate(([l, m]) => { localStorage.setItem("village-mode", m); localStorage.setItem("vos_locale", l); document.cookie = `vos_locale=${l}; path=/`; }, [lang, mode]);
const shoot = (w, page, name, look) => page.screenshot({ path: path.join(w.shotsDir, `${name}-${w.vp}-${look.join("-")}.png`), animations: "disabled" });
/** The ready act in every look. Each is a reload, and each must stand ready and send nothing. */
async function everyLook(w, page, sent, name) {
  for (const look of EVERY) {
    await setLook(page, look);
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await ready(page, sent, null, { words: look[0] === "en" });
    await shoot(w, page, name, look);
  }
  await setLook(page, EVERY[0]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await settle(page);
}
/** Back, as far as this tab goes: no page of the village offers the act again. */
async function backAndBack(page, sent, act) {
  sent.length = 0;
  for (let i = 0; i < 6; i++) {
    const was = page.url();
    const went = await page.goBack({ waitUntil: "domcontentloaded", timeout: 8000 }).catch(() => null);
    if (!went && page.url() === was) break;
    if (!isLoopbackUrl(page.url()) || new URL(page.url()).port === "5879") continue;
    await settle(page);
    if (await page.getByText(YOU).count()) throw new Error(`${at(page)} offers it again`);
    if (await page.getByRole("button", { name: act }).locator("visible=true").count()) throw new Error(`${at(page)} still holds "${act}"`);
  }
  if (sent.length) throw new Error(`going back sent something: ${sent.join(", ")}`);
}

// ── 1. A steward, "Align for the village" ───────────────────────────────────

export async function googleSteward(w, ctx) {
  const act = "Align for the village";
  let who, id, page, sent, from;
  await w.step("a steward who joined with Google, and a paid proposal waiting", async () => {
    who = await person(ctx, w, "Sorrel Bay");
    await api(ctx, "POST", "/api/admin/roles/steward-circle/holders", { userId: who.id, action: "add" }, ctx.seed.founder);
    id = await paidProposal(ctx, w, `Orchard Steward, ${w.vp}`);
    ({ page, sent } = await as(w, who));
  });
  await w.step("the act asks who they are", async () => {
    await open(w, ctx, page, `/role-applications/${id}`);
    // Not of this change, written down only: does the page's own way to the card bring it into view?
    const way = page.getByText("Go to the village's card").locator("visible=true").first();
    if (await way.count()) {
      await way.click();
      await page.waitForTimeout(1500);
      console.log(`[google-steward] ${w.vp}: after "Go to the village's card" the button stands at ${JSON.stringify(await page.evaluate(() => { const b = document.querySelector("#sa-holder-card [data-align-button] button")?.getBoundingClientRect(); return b && { top: Math.round(b.top), high: innerHeight, y: Math.round(scrollY) }; }))}`);
    }
    await page.getByRole("button", { name: act }).first().click();
    await page.locator(LINK).first().waitFor();
    from = at(page);
    sent.length = 0;
  });
  await w.step("Google says no: the proposal says so, with the act still there", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: "Cancel" }).click();
    await home(page, from);
    await refused(page, sent);
    await page.getByRole("button", { name: act }).first().waitFor();
  });
  await w.look("refused", { journey: false, full: false });
  await w.step("they turn round at Google with Back: the same", async () => {
    await toGoogle(page);
    await page.goBack({ waitUntil: "domcontentloaded" });
    await home(page, from);
    await refused(page, sent);
  });
  await w.step("a no, in every look", async () => {
    for (const look of EVERY) {
      await setLook(page, look);
      await page.reload({ waitUntil: "domcontentloaded" });
      await settle(page);
      await page.locator("#sa-holder-card [data-align-button] button:visible").first().click();
      await page.locator(LINK).first().waitFor();
      await toGoogle(page);
      await page.getByRole("link", { name: "Cancel" }).click();
      await home(page, from);
      await page.locator("[data-reconfirm] [role=alert]").first().waitFor();
      await page.waitForTimeout(700);
      await shoot(w, page, "no-steward", look);
    }
    await setLook(page, EVERY[0]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await page.getByRole("button", { name: act }).first().click();
    sent.length = 0;
  });
  await w.step("Google confirms: back at the proposal, the act stands ready and nothing has gone", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: /^Continue as/ }).click();
    await home(page, from);
    await ready(page, sent, act);
    if ((await statusOf(ctx, id)) !== "awaiting-holder") throw new Error("the proposal is no longer waiting");
  });
  await w.step("a reload sends nothing, in every look", () => everyLook(w, page, sent, "ready-steward"));
  await w.look("ready", { journey: false, full: false });
  await w.step("one press accepts it, once", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await ready(page, sent, act);
    await page.keyboard.press("Enter");
    for (let i = 0; i < 30 && (await statusOf(ctx, id)) !== "adopted"; i++) await page.waitForTimeout(400);
    if ((await statusOf(ctx, id)) !== "adopted") throw new Error(`the proposal is ${await statusOf(ctx, id)}`);
    const want = "POST /api/profile/alignments/confirm, POST /api/governance/role-applications/:id/adopt";
    if (sent.join(", ") !== want) throw new Error(`sent: ${sent.join(", ")}`);
    await settle(page);
    await shoot(w, page, "after-steward", EVERY[0]);
  });
  await w.step("Back does not offer it again", () => backAndBack(page, sent, act));
}

// ── 2. A renewal, "Carry on" on the season page ─────────────────────────────

export async function googleRenewal(w, ctx) {
  const act = "Propose and align";
  let who, r, page, sent, asked, from;
  await w.step("somebody who joined with Google and holds a paid role", async () => {
    who = await person(ctx, w, "Linnet Shore");
    r = await holds(ctx, who, `Ledger Keeper, ${w.vp}`);
    ({ page, sent, asked } = await as(w, who));
  });
  await w.step("presses Carry on, and writes the season", async () => {
    await open(w, ctx, page, "/season#plan");
    await page.locator(`#seat-${r.id}`).getByRole("link", { name: "Carry on" }).click();
    await settle(page);
    for (let i = 0; i < 8; i++) {
      if (await page.getByRole("button", { name: act }).count()) break;
      if (await page.locator("[data-goals-field]").count()) await page.locator("[data-goals-field] input:visible, [data-goals-field] textarea:visible").first().waitFor();
      for (const box of await page.locator(BOXES).all()) if (!(await box.inputValue())) await box.fill("I kept the ledger last season, and I would carry it on for all of us.").catch(() => {});
      await page.getByRole("button", { name: /^Next/ }).first().click();
      await settle(page);
    }
    await page.getByRole("button", { name: act }).waitFor();
    await page.locator(LINK).first().waitFor();
    if (await page.getByText(/is not ready|are not ready/).count()) throw new Error("the draft is not complete, so more than one press is left");
    from = at(page);
    if (!/\?draft=/.test(from)) throw new Error(`the address names no draft: ${from}`);
    sent.length = 0;
  });
  await w.look("asked", { journey: false, full: false });
  await w.step("Google says no: the draft's last step says so", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: "Cancel" }).click();
    await home(page, from);
    await refused(page, sent);
  });
  await w.step("Google confirms: back at the draft's last step, the act stands ready and nothing has gone", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: /^Continue as/ }).click();
    await home(page, from);
    await ready(page, sent, act);
    if (asked.length) throw new Error(`the browser asked: ${asked.join(", ")}`);
  });
  await w.step("a reload sends nothing, in every look", () => everyLook(w, page, sent, "ready-renewal"));
  await w.look("ready", { journey: false, full: false });
  await w.step("one press proposes it, once", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await ready(page, sent, act);
    await page.keyboard.press("Enter");
    await page.getByText("It is in front of the village").waitFor();
    const want = "POST /api/profile/alignments/confirm, POST /api/governance/role-applications";
    if (sent.join(", ") !== want) throw new Error(`sent: ${sent.join(", ")}`);
    await shoot(w, page, "after-renewal", EVERY[0]);
  });
  await w.step("Back does not offer it again", () => backAndBack(page, sent, act));
}

// ── 3. A draft for next season, "Yes, submit it" ────────────────────────────

export async function googleDraft(w, ctx) {
  const act = "Yes, submit it";
  let who, page, sent, asked, from;
  const bar = () => page.locator("[data-step-bar]");
  const share = () => bar().getByRole("button", { name: /^Submit for next season/i });
  await w.step("somebody who joined with Google, with a draft to keep a paid role", async () => {
    who = await person(ctx, w, "Merle Finch");
    await holds(ctx, who, `Seed Keeper, ${w.vp}`);
    ({ page, sent, asked } = await as(w, who));
    await open(w, ctx, page, "/role-proposals/new?season=1");
    await page.getByRole("button", { name: /^Keep my role as it is/i }).click();
    await settle(page);
    for (let i = 0; i < 12 && !(await share().count()); i++) {
      for (const box of await page.locator(BOXES).all()) if (!(await box.inputValue())) await box.fill("Seeds from every bed, saved and named by the end of the season.").catch(() => {});
      await bar().locator("button:visible").last().click();
      await settle(page);
    }
    await share().waitFor();
    const id = /role-proposals\/([^/?#]+)/.exec(page.url())?.[1];
    await api(ctx, "PUT", `/api/governance/role-proposals/${id}`, { settings: PAY }, who.token);
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await share().waitFor();
  });
  await w.step("the last press asks who they are", async () => {
    await share().click();
    await page.getByRole("button", { name: act }).click();
    await page.locator(LINK).first().waitFor();
    from = at(page);
    sent.length = 0;
  });
  await w.step("Google says no: the draft's last step says so, with the confirm open", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: "Cancel" }).click();
    await home(page, from);
    await refused(page, sent);
    await page.getByRole("button", { name: "Not yet" }).waitFor();
  });
  await w.look("refused", { journey: false, full: false });
  await w.step("Google confirms: back at the draft, the act stands ready and nothing has gone", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: /^Continue as/ }).click();
    await home(page, from);
    await ready(page, sent, act);
    if (asked.length) throw new Error(`the browser asked: ${asked.join(", ")}`);
  });
  await w.step("a reload sends nothing, in every look", () => everyLook(w, page, sent, "ready-draft"));
  await w.look("ready", { journey: false, full: false });
  await w.step("one press sends it, once", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await ready(page, sent, act);
    await page.keyboard.press("Enter");
    await page.locator("[data-just-sent] h1").waitFor();
    const want = "POST /api/profile/alignments/confirm, POST /api/governance/role-proposals/:id/submit";
    if (sent.join(", ") !== want) throw new Error(`sent: ${sent.join(", ")}`);
    await shoot(w, page, "after-draft", EVERY[0]);
  });
  await w.step("Back does not offer it again", () => backAndBack(page, sent, act));
}

// ── 4. Somebody new, whose last agreement waits on their profile ─────────────

export async function googleNewcomer(w, ctx) {
  const act = "Align";
  let who, page, sent, from;
  await w.step("somebody new who joined with Google, accepted, with one agreement left", async () => {
    who = await person(ctx, w, "Perrin Vale");
    const r = await role(ctx, `Spring Keeper, ${w.vp}`);
    const body = { seatIds: [r.id], fitStatement: "I walk to the spring each morning, and I would keep its readings.", answers: { goals: [{ title: "Readings kept", doneWhen: "A line for every week", moves: "", serves: "", date: "", roleId: r.id }] }, seatSettings: { v: 1 } };
    const words = await api(ctx, "POST", "/api/governance/role-applications/words", body, who.token);
    const out = await api(ctx, "POST", "/api/governance/role-applications", { ...body, alignedWords: words.body }, who.token);
    await api(ctx, "POST", `/api/governance/role-applications/${out.id ?? out.application?.id}/adopt`, {}, ctx.seed.founder);
    ({ page, sent } = await as(w, who));
    await open(w, ctx, page, "/profile");
    await pastWelcome(page);
    await settle(page, 1200);
  });
  await w.step("reads and aligns, and is asked who they are", async () => {
    await page.locator("[data-next-act]:visible").first().click();
    await page.locator("[data-align-button] button:visible").first().click();
    await page.locator(LINK).first().waitFor();
    from = at(page);
    sent.length = 0;
  });
  await w.step("Google confirms: back at the agreement on their profile, ready, and nothing has gone", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: /^Continue as/ }).click();
    await home(page, from);
    await ready(page, sent, act);
  });
  await w.step("a reload sends nothing, in every look", () => everyLook(w, page, sent, "ready-newcomer"));
  await w.look("ready", { journey: false, full: false });
  await w.step("one press aligns, once", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page);
    await ready(page, sent, act);
    await page.keyboard.press("Enter");
    for (let i = 0; i < 30; i++) {
      if ((await api(ctx, "GET", "/api/confidentiality", undefined, who.token)).you?.holds) break;
      await page.waitForTimeout(400);
    }
    if (!(await api(ctx, "GET", "/api/confidentiality", undefined, who.token)).you?.holds) throw new Error("the agreement was not aligned with");
    if (sent.join(", ") !== "POST /api/profile/alignments/confirm, POST /api/profile/confidentiality") throw new Error(`sent: ${sent.join(", ")}`);
    await settle(page, 1200);
    await shoot(w, page, "after-newcomer", EVERY[0]);
  });
  await w.step("Back does not offer it again", () => backAndBack(page, sent, act));
}

// ── 5. Deleting the account ─────────────────────────────────────────────────

export async function googleLeaver(w, ctx) {
  let who, page, sent;
  const plain = "This deletes your account.";
  let again = 0;
  const trip = async () => {
    await open(w, ctx, page, `/profile/settings?n=${++again}#notifications`);
    await page.locator("[data-settings-panel=notifications] button").filter({ hasText: /Delete my account|Eliminar mi cuenta/ }).click();
    await page.locator(LINK).first().waitFor();
    await toGoogle(page);
    await page.getByRole("link", { name: /^Continue as/ }).click();
    await home(page, "/profile/settings#notifications");
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-delete-account"));
  };
  const lives = async () => (await fetch(`${ctx.base}/api/profile`, { headers: { ...via(), authorization: `Bearer ${who.token}` } })).status === 200;
  await w.step("somebody who joined with Google asks to delete their account", async () => {
    who = await person(ctx, w, "Tansy Reed");
    ({ page, sent } = await as(w, who));
    await trip();
    await page.getByText(plain).waitFor();
    await ready(page, sent, "Delete forever");
    if (!(await lives())) throw new Error("the account is gone, and nobody pressed");
  });
  await w.look("ready", { journey: false, full: false });
  await w.step("the same in every look, with nothing deleted", async () => {
    for (const look of EVERY) {
      await setLook(page, look);
      await trip();
      await page.waitForTimeout(700);
      await shoot(w, page, "ready-leaver", look);
    }
    await setLook(page, EVERY[0]);
    if (sent.length || !(await lives())) throw new Error(`something went by itself: ${sent.join(", ")}`);
  });
  await w.step("a reload closes the box, and deletes nothing", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await settle(page, 1200);
    if (await page.getByText(plain).locator("visible=true").count()) throw new Error("the box stands open after a reload");
    if (sent.length || !(await lives())) throw new Error("something was deleted");
  });
  await w.step("one press deletes it, once", async () => {
    await trip();
    await page.keyboard.press("Enter");
    for (let i = 0; i < 30 && (await lives()); i++) await page.waitForTimeout(400);
    if (await lives()) throw new Error("the account is still there");
    if (sent.join(", ") !== "POST /api/profile/delete-account") throw new Error(`sent: ${sent.join(", ")}`);
  });
}

// ── 6. The control: a member with a password ────────────────────────────────

export async function googlePassword(w, ctx) {
  let id, page, sent;
  await w.step("a steward with a password accepts a paid proposal as they always did", async () => {
    id = await paidProposal(ctx, w, `Beekeeper, ${w.vp}`);
    const email = `ivy.${w.vp}@example.test`;
    const inv = await api(ctx, "POST", "/api/invites", { email, name: "Ivy Lark" }, ctx.seed.founder);
    const invite = inv?.token ?? new URLSearchParams(String(inv?.path ?? "").split("?")[1] ?? "").get("invite");
    const reg = await api(ctx, "POST", "/api/auth/register", { name: "Ivy Lark", email, password: "RehearsalSteward123!", paths: ["resident"], invite });
    await letterOf(ctx, { name: "Ivy Lark", email, token: reg.token });
    await api(ctx, "POST", "/api/admin/roles/steward-circle/holders", { userId: reg.user.id, action: "add" }, ctx.seed.founder);
    ({ page, sent } = await as(w, { name: "Ivy Lark", email, sub: "nobody", token: reg.token }));
    await open(w, ctx, page, `/role-applications/${id}`);
    await page.getByRole("button", { name: "Align for the village" }).first().click();
    const box = page.locator("[data-reconfirm] input[type=password]:visible").first();
    await box.waitFor();
    if (await page.locator(LINK).count()) throw new Error("a member with a password is sent to Google");
    await shoot(w, page, "password-steward", EVERY[0]);
    await box.fill("RehearsalSteward123!");
    await box.press("Enter");
    for (let i = 0; i < 30 && (await statusOf(ctx, id)) !== "adopted"; i++) await page.waitForTimeout(400);
    if ((await statusOf(ctx, id)) !== "adopted") throw new Error("the proposal was not accepted after the password");
    const want = "POST /api/governance/role-applications/:id/adopt, POST /api/profile/alignments/confirm, POST /api/governance/role-applications/:id/adopt";
    if (sent.join(", ") !== want) throw new Error(`sent: ${sent.join(", ")}`);
    if (await page.getByText(YOU).count()) throw new Error("it says one press is left, and none is");
  });
}

// ── 7. A browser that keeps the page for the Back button ─────────────────────

export async function googleKept(w, ctx) {
  let id, who, page, sent, browser;
  await w.step("turning round in a browser that keeps pages", async () => {
    who = await person(ctx, w, "Hollis Marsh");
    await api(ctx, "POST", "/api/admin/roles/steward-circle/holders", { userId: who.id, action: "add" }, ctx.seed.founder);
    id = await paidProposal(ctx, w, `Fence Keeper, ${w.vp}`);
    const { chromium } = await loadBrowserDeps();
    browser = await chromium.launch({ ignoreDefaultArgs: ["--disable-back-forward-cache"] });
    ({ page, sent } = await as(w, who, browser));
    await open(w, ctx, page, `/role-applications/${id}`);
    await page.getByRole("button", { name: "Align for the village" }).first().click();
    await page.locator(LINK).first().waitFor();
    await page.evaluate(() => { window.__same = true; window.addEventListener("pageshow", (e) => { window.__kept = e.persisted; }); });
    sent.length = 0;
    await toGoogle(page);
    await page.goBack();
    await refused(page, sent);
    console.log(`[google-kept] ${w.vp}: the same page came back: ${await page.evaluate(() => `${!!window.__same}, kept ${window.__kept}`)}`);
  });
  await w.step("and after the act has gone, the kept page is loaded afresh and does not offer it", async () => {
    await toGoogle(page);
    await page.getByRole("link", { name: /^Continue as/ }).click();
    await home(page, `/role-applications/${id}`);
    await ready(page, sent, "Align for the village");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 30 && (await statusOf(ctx, id)) !== "adopted"; i++) await page.waitForTimeout(400);
    await backAndBack(page, sent, "Align for the village");
    await browser.close();
  });
}

export const GOOGLE = [
  { id: "google-steward", run: googleSteward },
  { id: "google-renewal", run: googleRenewal },
  { id: "google-draft", run: googleDraft },
  { id: "google-newcomer", run: googleNewcomer },
  { id: "google-leaver", run: googleLeaver },
  { id: "google-password", run: googlePassword },
  { id: "google-kept", run: googleKept },
].map((p) => ({ ...p, locale: "en-GB", member: null }));
