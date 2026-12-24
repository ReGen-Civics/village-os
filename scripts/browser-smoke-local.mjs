#!/usr/bin/env node
/**
 * MEASUREMENT ONLY, NEVER MERGED. What one key in the standard text box costs on an application's page, with the probe put
 * in and taken out on every key (main) and with the one that stays (#2570), on GitHub's runner. The same build serves
 * both: for "before" the old probe is put back on the wire. Everything here is invented.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { provisionTestDb, waitForPortFree } from "../server/db/testDb.ts";
import { startFakeResend } from "../server/testkit/fakeResend.ts";

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const mysql = require("mysql2/promise");
const PORT = 7461;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = "typing-measure-local-password-0123";
const PASSWORD = "TestPerson123!";
const DAY = 86_400_000;
const civil = (ms) => new Date(ms).toISOString().slice(0, 10);
let child;
const logs = [];
const say = (...a) => console.log("MEASURE", ...a);

async function boot(url, dataDir, resend) {
  await waitForPortFree(PORT);
  child = spawn(process.execPath, ["dist/index.js"], {
    env: { ...process.env, NODE_ENV: "production", PORT: String(PORT), SCHEDULER_ENABLED: "0", DATA_DIR: dataDir, DATABASE_URL: url, ADMIN_PASSWORD: ADMIN, AUTH_TOKEN_SECRET: "typing-measure-token-secret-0123456789", FRONTEND_URL: BASE, RESEND_API_BASE: resend, RESEND_API_KEY: "re_test_long_notes", EMAIL_FROM: "Test Village <hello@village.example.test>", ANTHROPIC_API_KEY: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => logs.push(String(d)));
  child.stderr.on("data", (d) => logs.push(String(d)));
  const until = Date.now() + 240_000;
  while (Date.now() < until) {
    if (child.exitCode !== null) break;
    if (await fetch(`${BASE}/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(logs.join("").slice(-3000));
  throw new Error("the server did not start");
}
const call = async (method, route, body, token = "", extra = {}) => {
  const res = await fetch(BASE + route, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
};
const ok = async (label, p) => {
  const r = await p;
  if (r.status >= 300) throw new Error(`${label}: ${r.status} ${r.text.slice(0, 300)}`);
  return r;
};

async function setup() {
  const db = await provisionTestDb();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "typing-"));
  const fake = await startFakeResend({ apiKey: "re_test_long_notes" });
  await boot(db.url, dataDir, fake.url);
  const claimUrl = (await ok("bootstrap", call("POST", "/api/admin/bootstrap", { password: ADMIN, email: "founder@example.test", name: "Fern Oak" }))).json.claimUrl;
  const claimed = await ok("claim", call("POST", "/api/auth/set-password", { token: decodeURIComponent(String(claimUrl).match(/token=([^&]+)/)[1]), password: PASSWORD }));
  const F = String(claimed.json.token);
  const founderId = String(claimed.json.user.id);
  const admit = async (who, name) => {
    const letter = await call("GET", "/api/membership-letter");
    const signed = await ok(`letter ${name}`, call("POST", "/api/forms/submit", { type: "membership-508", data: { name, email: who.email, phone: "", paths: ["resident"], why: "Test.", monthlyContribution: "", acknowledgedGoodNeighbor: true, acknowledgedCommitments: true, signedAt: new Date().toISOString(), letterVersion: String(letter.json?.version ?? "") } }, who.token));
    await ok(`admit ${name}`, call("PUT", `/api/admin/submissions/${signed.json.id}/status`, { status: "accepted" }, F));
  };
  await admit({ token: F, email: "founder@example.test" }, "Fern Oak");
  await ok("steward seat", call("POST", "/api/admin/roles/steward-circle/holders", { userId: founderId, action: "add" }, F));
  await ok("governance", call("PUT", "/api/admin/modules/governance/lifecycle", { lifecycle: "public" }, F));
  const cfg = (await call("GET", "/api/admin/seasons", undefined, F)).json;
  const now = Date.now();
  await ok("seasons", call("PUT", "/api/admin/seasons", { ...cfg, seasons: [
    { id: "s-now", name: "Season of Seeds", startsOn: civil(now - 30 * DAY), endsOn: civil(now + 150 * DAY), goals: [{ id: "g-pages", text: "Pages that work", done: false }] },
    { id: "s-next", name: "Season Two", startsOn: civil(now + 151 * DAY), endsOn: civil(now + 240 * DAY), goals: [] },
  ] }, F));
  await ok("proposals open", call("PUT", "/api/admin/open-proposals/settings", { term: "moon", publicLink: true }, F));
  await ok("circle", call("POST", "/api/admin/circles", { id: "anchor", name: "Anchor Circle" }, F));
  const role = async (name, seats) => {
    const r = await ok(`role ${name}`, call("POST", "/api/admin/org/roles", { name, circleId: "anchor", seats }, F));
    await ok("role words", call("PUT", `/api/admin/org/roles/${r.json.id}`, { name, circleId: "anchor", seats, aim: `${name} keeps its part of the village well.`, accountabilities: ["One clear outcome", "A second clear outcome"] }, F));
    return String(r.json.id);
  };
  const garden = await role("Garden Keeper", 5);
  const ops = await role("Operations Lead", 3);
  const community = await role("Community Lead", 3);
  await ok("garden", call("PUT", "/api/admin/variables/platform.admin_garden", { value: true }, F));
  await ok("onboarding role", call("PUT", "/api/admin/variables/org.onboarding_role", { value: ops }, F));
  await ok("final role", call("PUT", "/api/admin/variables/org.final_call_role", { value: community }, F));
  const pool = mysql.createPool({ uri: db.url, connectionLimit: 2, timezone: "Z" });
  await pool.query("UPDATE org_roles SET conversations = ? WHERE id = ?", [JSON.stringify([{ roleId: ops, minutes: 45, final: false }, { roleId: community, minutes: 45, final: true }]), garden]);
  const people = {};
  for (const [key, name] of [["iva", "Iva Alder"], ["cy", "Cy Birch"]])  {
    const email = `${key}@example.test`;
    const r = await ok(`register ${name}`, call("POST", "/api/auth/register", { name, email, password: PASSWORD, paths: ["resident"] }));
    people[key] = { token: String(r.json.token), id: String(r.json.user.id), email };
    await admit(people[key], name);
    await ok(`seat ${name}`, call("POST", `/api/admin/org/roles/${key === "iva" ? ops : community}/holders`, { userId: people[key].id }, F));
  }
  const form = (await call("GET", "/api/open-proposals/form")).json;
  const refs = [];
  for (const [i, name] of ["Rowan Field", "Marisol Vega"].entries()) {
    const email = `applicant-${i}@example.test`;
    const from = { "X-Forwarded-For": `198.51.100.${i + 1}` };
    const card = { roles: [{ roleId: garden, moves: [{ text: "One clear outcome", target: "daily" }], firstMoon: [{ quest: "Walk the beds", doneWhen: "walked" }] }], serves: [{ goalId: String(form.goals[0].id), how: "By keeping the beds." }], commitmentPct: 10, agreed: { loveLetter: true, nda: true }, terms: { choice: "accept", note: "" } };
    await ok(`apply ${name}`, call("POST", "/api/open-proposals", { name, email, roles: [{ roleId: garden, note: "I have kept a kitchen garden for six years." }], why: "I want to grow food with people I trust.", aim: "Beds that feed the kitchen all season.", hp: "", card }, "", from));
    const mail = fake.emails().filter((e) => JSON.stringify(e.body.to ?? []).includes(email) && /^Confirm your proposal/.test(String(e.body.subject))).pop();
    const token = new URL(String(mail.body.text).match(/https?:\/\/\S+\/propose-a-role\/confirm\S*/)[0]).searchParams.get("token");
    await ok("confirm", call("POST", "/api/open-proposals/confirm", { token }, "", from));
  }
  const desk = await ok("desk", call("GET", "/api/admin/open-proposals", undefined, F));
  for (const i of [0, 1]) refs.push(String(desk.json.proposals.find((p) => p.email === `applicant-${i}@example.test`).id));
  await pool.query("UPDATE application_interviews SET state = 'open', opened_at = NOW(3) WHERE application_ref IN (?) AND position = 1", [refs]);
  const ivs = (await pool.query("SELECT id, application_ref AS ref FROM application_interviews WHERE position = 1 ORDER BY id"))[0];
  await pool.end();
  console.log("MEASURE seeded", refs.length, "applications");
  return { refs, ivs, iva: people.iva, F, fake };
}

const LINES = ["Speaker 1: Thanks for making the time today. How has the week been on the land?", "Speaker 2: Good, mostly. We moved the seedlings under the shade, and the rain came the same night.", "Speaker 1: What would you want to look after here, if you could choose?", "Speaker 2: The kitchen garden first. After that the tools, because nobody knows where they are."];
const talk = (chars) => {
  let out = "";
  for (let i = 0; out.length < chars; i++) out += `${LINES[i % 4]}\n\n`;
  return out.slice(0, chars - 1) + ".";
};
const mid = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const one = (n) => Math.round(n * 10) / 10;

/** The note box on the application's page, on a phone. `old`: main's probe, put in and taken out again on every read. */
async function openBox(browser, v, { old, rate = 1 }) {
  const chromium = browser.browserType().name() === "chromium";
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "en-US", timezoneId: "America/Costa_Rica", reducedMotion: "reduce", serviceWorkers: "block" });
  await ctx.addInitScript((t) => { localStorage.setItem("village-auth-token", t); localStorage.setItem("village-mode", "dark"); localStorage.setItem("vos_locale", "en"); }, v.iva.token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(150_000);
  page.on("dialog", (d) => void d.accept());
  let back = 0;
  if (old) {
    await page.route("**/assets/*.js", async (route) => {
      const r = await route.fetch();
      let body = await r.text();
      if (body.includes("data-tabbar-probe")) {
        // The one read of the probe is the first after the check that it still stands, wherever the build has put it.
        const m = /([\w$]+)\?\.isConnected/.exec(body);
        const read = `${m?.[1]}.offsetHeight`;
        const at = m ? body.indexOf(read, m.index) : -1;
        if (at < 0 || at - m.index > 700) throw new Error("the read of the probe was not found");
        body = `${body.slice(0, at)}(queueMicrotask(()=>${m[1]}.remove()),${read})${body.slice(at + read.length)}`;
        back++;
      }
      const headers = { ...r.headers() };
      delete headers["content-encoding"];
      delete headers["content-length"];
      await route.fulfill({ status: r.status(), headers, body });
    });
  }
  await page.goto(`${BASE}/open-proposals/${v.refs[0]}#conversation-notes`, { waitUntil: "load" });
  await page.locator("#conversation-notes").waitFor({ timeout: 90_000 });
  await page.waitForTimeout(3_000);
  await page.getByRole("button", { name: "Add a note or file" }).first().click();
  const box = page.getByLabel("Write a note").first();
  await box.waitFor();
  if (old && back !== 1) throw new Error(`main's probe was put back ${back} times`);
  let cdp = null;
  if (chromium) {
    cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  }
  return { ctx, page, box, cdp };
}
/** The box holds these words, set the way typing sets them, in one go. */
const words = (box, text, middle) => box.evaluate((el, [t, m]) => {
  el.removeAttribute("maxlength");
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, t);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
  const at = m ? Math.floor(t.length / 2) : t.length;
  el.setSelectionRange(at, at);
}, [text, middle]);
/**
 * Keys, one after another, each split in three: the page's own work (every handler, React's drawing included), the wait
 * for the frame, and the frame itself with what the browser paints.
 */
async function keys(page, box, chars, { middle = false, n: many = 10 } = {}) {
  await words(box, talk(chars), middle);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    window.__t = [];
    if (window.__timed) return;
    window.__timed = true;
    addEventListener("beforeinput", () => { window.__s = performance.now(); }, true);
    addEventListener("input", () => {
      const s = window.__s;
      const own = performance.now() - s;
      requestAnimationFrame(() => { const frame = performance.now() - s; setTimeout(() => window.__t.push([own, frame, performance.now() - s]), 0); });
    });
  });
  let n = 0;
  for (const k of "abcdefghij".slice(0, many)) {
    await page.keyboard.press(k);
    n++;
    await page.waitForFunction((x) => window.__t.length >= x, n, { timeout: 120_000, polling: 50 });
  }
  const t = await page.evaluate(() => window.__t);
  return { own: one(mid(t.map((x) => x[0]))), toFrame: one(mid(t.map((x) => x[1]))), all: one(mid(t.map((x) => x[2]))), worst: one(Math.max(...t.map((x) => x[2]))) };
}
const tried = async (what, work) => { try { return await work(); } catch (e) { say("part failed:", what, String(e).split("\n")[0].slice(0, 200)); return null; } };

/** The thirteen rules main had, word for word in their question. */
const OLD_RULES = `
.old-a:has(:checked){border-color:red}.old-b:has(:checked){background-color:red}.old-c:has(:checked){color:red}.old-d:has(:checked){--tw-ring-shadow:0 0}.old-e:has(:checked){--tw-ring-color:red}
.old-f:has(:focus-visible){--tw-ring-shadow:0 0}.old-g:has(:focus-visible){--tw-ring-color:red}.old-h:has(:focus-visible){--tw-ring-color:blue}.old-i:has(:focus-visible){--tw-ring-color:teal}.old-j:has(:focus-visible){--tw-ring-offset-width:2px}
:root:has([aria-modal="true"]:not(.md\\:hidden *),[data-slot="dialog-overlay"]) [data-old-fab]{visibility:hidden}
@media not all and (min-width: 48rem){:root:has(.md\\:hidden [aria-modal="true"]) [data-old-fab]{visibility:hidden}:root:has(:is(input:not([type="checkbox"],[type="radio"],[type="button"],[type="submit"]),textarea,select,[contenteditable="true"]):focus) [data-old-fab]{visibility:hidden}}`;
const inAndOut = (page) => page.evaluate(() => {
  const all = [];
  for (let i = 0; i < 31; i++) {
    const s = performance.now();
    const d = document.createElement("div");
    document.body.appendChild(d);
    void d.offsetHeight;
    d.remove();
    void document.body.offsetHeight;
    all.push(performance.now() - s);
  }
  return Math.round(all.sort((a, b) => a - b)[15] * 100) / 100;
});
const stateRules = (page) => page.evaluate(() => {
  const out = [];
  const arg = (sel) => { const at = sel.indexOf(":has("); let depth = 0; for (let i = at + 4; i < sel.length; i++) { if (sel[i] === "(") depth++; if (sel[i] === ")" && --depth === 0) return sel.slice(at + 5, i); } return ""; };
  const walk = (p) => { for (const r of p.cssRules) { if (r.selectorText?.includes(":has(") && /:(?!is\(|where\()/.test(arg(r.selectorText).replace(/\\:/g, ""))) out.push(r.selectorText.slice(0, 90)); else if (r.cssRules?.length) walk(r); } };
  for (const s of document.styleSheets) { try { walk(s); } catch { /* another site's */ } }
  return out;
});
async function chromiumRuns(v) {
  const browser = await pw.chromium.launch();
  say("chromium", browser.version());
  for (const rate of [1, 4]) for (let round = 1; round <= 2; round++) for (const was of [true, false]) {
    await tried(`now against before, slowed ${rate}`, async () => {
      const { ctx, page, box } = await openBox(browser, v, { old: false, rate });
      if (was) await page.addStyleTag({ content: OLD_RULES });
      await page.waitForTimeout(400);
      const rules = await stateRules(page);
      const ms = await inAndOut(page);
      const typed = await keys(page, box, 2_000, { n: rate === 1 ? 10 : 6 });
      say(JSON.stringify({ page: was ? "with the thirteen old rules" : "as this branch builds it", slowed: rate, round, rulesThatAskAState: rules.length, which: was ? undefined : rules, oneElementInAndOutMs: ms, key: typed }));
      await ctx.close();
    });
  }
  await tried("the corner", () => corner(browser, v));
  await tried("what asks for the last pass", () => lastPass(browser, v));
  await browser.close();
}

/** The corner's button, in the real app: it steps out while somebody writes on a phone, and comes back however the field goes. */
async function corner(browser, v) {
  const { ctx, page, box } = await openBox(browser, v, { old: false });
  const seen = () => page.evaluate(() => { const f = document.querySelector("[data-mobile-fab]"); return f ? getComputedStyle(f).visibility : "no corner"; });
  const after = async (ms, act) => { await act(); await page.waitForTimeout(ms); return seen(); };
  const out = {};
  await page.evaluate(() => document.activeElement?.blur());
  out.atRest = await after(300, async () => undefined);
  out.writing = await after(50, () => box.focus());
  out.leftTheField = await after(50, () => page.evaluate(() => document.activeElement.blur()));
  const field = (how) => page.evaluate((how) => { const t = document.createElement("textarea"); t.id = "probe-field"; document.body.appendChild(t); t.focus(); window.__how = how; }, how);
  for (const [how, go] of [
    ["fieldTakenOutOfThePage", () => document.getElementById("probe-field").remove()],
    ["fieldTurnedOff", () => { document.getElementById("probe-field").disabled = true; }],
    ["fieldHidden", () => { document.getElementById("probe-field").style.display = "none"; }],
  ]) {
    await field(how);
    const during = await after(50, async () => undefined);
    const gone = await after(400, () => page.evaluate(go));
    out[how] = `${during}, then ${gone}`;
    await page.evaluate(() => document.getElementById("probe-field")?.remove());
  }
  // A sheet that only a phone shows, opened, then the window made wide and narrow again.
  await page.evaluate(() => scrollTo(0, 0));
  const paths = page.locator("header button, nav button").filter({ hasText: /^Paths$/ }).first();
  if (await paths.count()) {
    await paths.click();
    const sheet = page.locator("[data-paths-sheet] [role=dialog]");
    await sheet.waitFor();
    const modal = () => sheet.getAttribute("aria-modal");
    out.pathsOnAPhone = `${await after(300, async () => undefined)}, aria-modal ${await modal()}`;
    await page.setViewportSize({ width: 1280, height: 900 });
    out.pathsOnADesk = `${await after(300, async () => undefined)}, aria-modal ${await modal()}, still in the page ${await sheet.count()}`;
    await page.setViewportSize({ width: 390, height: 844 });
    out.pathsBackOnAPhone = `${await after(300, async () => undefined)}, aria-modal ${await modal()}`;
  } else out.paths = "no Paths button on this page";
  say("corner:", JSON.stringify(out));
  await ctx.close();
}

/** One element in and out, with one group of the `:has()` rules taken away at a time. */
async function groups(browser, v) {
  const { ctx, page } = await openBox(browser, v, { old: false });
  const out = await page.evaluate(() => {
    const cost = (n = 15) => {
      const all = [];
      for (let i = 0; i < n; i++) {
        const s = performance.now();
        const d = document.createElement("div");
        document.body.appendChild(d);
        void d.offsetHeight;
        d.remove();
        void document.body.offsetHeight;
        all.push(performance.now() - s);
      }
      return Math.round(all.sort((a, b) => a - b)[n >> 1] * 100) / 100;
    };
    const arg = (sel) => { const at = sel.indexOf(":has("); let depth = 0; for (let i = at + 4; i < sel.length; i++) { if (sel[i] === "(") depth++; if (sel[i] === ")" && --depth === 0) return sel.slice(at + 5, i); } return sel.slice(at + 5); };
    const pseudo = (sel) => /:(?!is\(|where\()/.test(arg(sel).replace(/\\:/g, ""));
    const onRoot = (sel) => /(^|,|\s)(:root|html|body)[^,\s]*:has\(/.test(sel);
    const run = (which) => {
      const taken = [];
      const walk = (parent) => {
        for (let i = parent.cssRules.length - 1; i >= 0; i--) {
          const r = parent.cssRules[i];
          if (r.selectorText && r.selectorText.includes(":has(")) { if (which(r.selectorText)) { taken.push([parent, i, r.cssText, r.selectorText]); parent.deleteRule(i); } } else if (r.cssRules?.length) walk(r);
        }
      };
      for (const s of document.styleSheets) { try { walk(s); } catch { /* another site's sheet */ } }
      const ms = cost();
      for (const [parent, i, text] of taken.reverse()) parent.insertRule(text, i);
      return { ms, rules: taken.length, sels: taken.map((t) => t[3]) };
    };
    const all = run(() => true).sels;
    const say = {};
    const put = (name, which) => { const r = run(which); say[name] = `${r.ms} ms without ${r.rules}`; };
    say.asBuilt = `${cost()} ms with all ${all.length}`;
    put("no rules on the root, html or body", onRoot);
    put("no others", (x) => !onRoot(x));
    put("no rule that asks a state inside has()", pseudo);
    put("no root rule that asks a state", (x) => onRoot(x) && pseudo(x));
    put("no other rule that asks a state", (x) => !onRoot(x) && pseudo(x));
    put("only the root rules without a state left", (x) => !(onRoot(x) && !pseudo(x)));
    say.asBuiltAgain = `${cost()} ms`;
    const roots = all.filter(onRoot);
    const each = roots.map((sel) => { const r = run((x) => x === sel); return [r.ms, pseudo(sel), sel.replace(/\s+/g, " ").slice(0, 230)]; }).sort((a, b) => a[0] - b[0]);
    const others = [...new Set(all.filter((x) => !onRoot(x) && pseudo(x)))].map((x) => x.replace(/\s+/g, " ").slice(0, 120));
    return { say, each, others };
  });
  for (const [k, x] of Object.entries(out.say)) say("group:", k, "->", x);
  for (const [ms, state, sel] of out.each) say("without this one:", ms, "ms", state ? "(asks a state)" : "", sel);
  say("others that ask a state:", out.others.length, JSON.stringify(out.others.slice(0, 60)));
  await ctx.close();
}

/** What still asks for one pass over the whole page on each key: the browser's own reasons. */
async function lastPass(browser, v) {
  const { ctx, page, box } = await openBox(browser, v, { old: false });
  await words(box, talk(2_000), false);
  await page.waitForTimeout(1_000);
  await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.invalidationTracking"] });
  for (const k of "abcde") { await page.keyboard.press(k); await page.waitForTimeout(400); }
  const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
  const why = new Map();
  for (const e of events) if (/Invalidat/.test(e.name)) { const d = e.args?.data ?? {}; const k = `${e.name} | ${d.reason ?? ""} | ${(d.nodeName ?? "").slice(0, 60)} | ${JSON.stringify(Object.fromEntries(Object.entries(d).filter(([x]) => !["frame", "nodeId", "nodeName", "reason", "stackTrace", "sampleTraceId"].includes(x)))).slice(0, 420)}`; why.set(k, (why.get(k) ?? 0) + 1); }
  for (const [k, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 26)) say("reason x", n, k);
  await ctx.close();
}

/** Which rule makes a small change dear: one element in and out, with every such rule off, then with each alone. */
async function rules(browser, v) {
  const { ctx, page } = await openBox(browser, v, { old: false });
  const found = await page.evaluate(() => {
    const cost = (n = 15) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const s = performance.now();
        const d = document.createElement("div");
        d.setAttribute("aria-hidden", "true");
        document.body.appendChild(d);
        void d.offsetHeight;
        d.remove();
        void document.body.offsetHeight;
        out.push(performance.now() - s);
      }
      return Math.round(out.sort((a, b) => a - b)[n >> 1] * 100) / 100;
    };
    const take = (re) => {
      const taken = [];
      const walk = (parent, inside) => {
        for (let i = parent.cssRules.length - 1; i >= 0; i--) {
          const r = parent.cssRules[i];
          if (r.selectorText && re.test(r.selectorText)) {
            taken.push({ parent, inside, text: r.cssText, selector: r.selectorText });
            parent.deleteRule(i);
          } else if (r.cssRules?.length) walk(r, `${inside}${r.conditionText ? `@(${r.conditionText}) ` : r.name ? `@layer ${r.name} ` : ""}`);
        }
      };
      for (const s of document.styleSheets) { try { walk(s, ""); } catch { /* another site's sheet */ } }
      return taken;
    };
    const each = (taken) => taken.map((r) => {
      let ms = null;
      try {
        const at = r.parent.insertRule(r.text, r.parent.cssRules.length);
        ms = cost(9);
        r.parent.deleteRule(at);
      } catch (e) { ms = `not put back: ${String(e).slice(0, 60)}`; }
      return { ms, inside: r.inside, selector: r.selector.slice(0, 260) };
    }).sort((a, b) => (Number(b.ms) || 0) - (Number(a.ms) || 0));
    const asBuilt = cost();
    const has = take(/:has\(/);
    const withoutHas = cost();
    const hasOnes = each(has);
    const place = take(/:(last-child|nth-last|only-|last-of|nth-of|empty|nth-child|first-of)/);
    const withoutPlace = cost();
    const placeOnes = each(place);
    return { asBuilt, hasRules: has.length, withoutHas, hasOnes: hasOnes.slice(0, 24), placeRules: place.length, withoutPlace, placeOnes: placeOnes.slice(0, 12) };
  });
  say(JSON.stringify({ oneElementInAndOutMs: found.asBuilt, hasRules: found.hasRules, withoutThem: found.withoutHas, placeRules: found.placeRules, withoutThoseToo: found.withoutPlace }));
  for (const r of found.hasOnes) say("has-rule alone", r.ms, "ms", r.inside, r.selector.replace(/\s+/g, " "));
  for (const r of found.placeOnes) say("place-rule alone", r.ms, "ms", r.inside, r.selector.replace(/\s+/g, " "));
  await ctx.close();
}

/** The other work done on every key, each on its own, on this page and this box, slowed four times. */
async function pieces(browser, v) {
  const { ctx, page, box } = await openBox(browser, v, { old: false, rate: 4 });
  for (const chars of [2_000, 18_000, 60_000, 200_000]) {
    await words(box, talk(chars), false);
    await page.waitForTimeout(1_500);
    const out = await box.evaluate((el) => {
      const time = (n, work) => { const s = performance.now(); for (let i = 0; i < n; i++) work(i); return Math.round(((performance.now() - s) / n) * 1000) / 1000; };
      const words = el.value;
      const h = el.style.height;
      const o = el.style.overflowY;
      return {
        nameOfTheField: time(300, () => ((el.labels?.[0]?.textContent ?? "") || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim()),
        fullScreenRead: time(300, () => window.innerWidth < 640 && el.offsetHeight >= 100),
        fullHeightAndBack: time(12, () => { el.style.overflowY = "hidden"; el.style.height = "auto"; void el.scrollHeight; el.style.height = h; el.style.overflowY = o; void el.offsetHeight; }),
        draftKept: time(40, () => sessionStorage.setItem("typing-measure", words)),
        draftKeptAsJson: time(40, () => sessionStorage.setItem("typing-measure", JSON.stringify(words))),
        lengthRead: time(40, () => el.value.length),
        copyForTheCaret: time(8, () => { const c = document.createElement("textarea"); c.style.cssText = `position:absolute;visibility:hidden;left:-9999px;top:0;height:0;overflow:hidden;width:${el.clientWidth}px;white-space:pre-wrap`; c.value = words.slice(0, words.length >> 1); document.body.appendChild(c); void c.scrollHeight; c.remove(); void el.offsetHeight; }),
      };
    });
    say(JSON.stringify({ piecesMsSlowedFour: chars, ...out }));
  }
  await ctx.close();
}

async function webkitRuns() { /* measured before */ }

let code = 0;
process.on("uncaughtException", (e) => { console.error("MEASURE failed", e); child?.kill(); process.exit(1); });
try {
  const v = await setup();
  // One part that fails leaves the others their turn.
  for (const [what, part] of [["chromium", chromiumRuns], ["webkit", webkitRuns]]) {
    try { await part(v); } catch (e) { code = 1; console.error("MEASURE failed in", what, e); }
  }
  say("done");
} catch (e) {
  code = 1;
  console.error("MEASURE failed", e);
  console.error(logs.join("").slice(-1500));
} finally {
  child?.kill();
}
fs.writeFileSync("browser-smoke.json", "{}");
process.exit(code);
