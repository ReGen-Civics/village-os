// EDIT WORDS, END TO END, IN A REAL BROWSER (docs/EDIT_WORDS_SPEC.md; the integration lane).
//
// Boots the BUILT server on a scratch database and drives a real Chromium through the whole feature with nothing
// stood in and no route intercepted: a founder who may change the village's words, a member who may not, and a visitor.
// It runs the whole walk twice, at 390 wide (a phone) and at 1280 wide, and saves a picture of each step.
//
//   pnpm build
//   npx tsx scripts/qa/edit-words-e2e.mjs                 # both widths
//   npx tsx scripts/qa/edit-words-e2e.mjs --width=390     # one width
//   npx tsx scripts/qa/edit-words-e2e.mjs --keep          # leave the server up after the walk (prints the address)
//
// Run it from inside the worktree: its .env (TEST_DATABASE_URL), node_modules and dist are the ones used. The pictures
// land in .scratch/e2e/ (ignored). The exit code is 0 only when every assertion held at every width.
//
// Steps (the letters are the integration brief's):
//   a  a founder and a member sign in; the member sees no Edit words and causes no request to the words desk
//   b  the founder turns Edit words on from the menu; the bar shows; pointing at a heading outlines it
//   c  a real heading and a real sentence change as the founder types, before saving; saved, the count goes up and a reload keeps it
//   d  the member reloads and still reads the old words
//   e  a sentence with a number in it: the fixed part cannot be removed, its refusal is plain, restoring it saves
//   f  words on a binding screen get the plain note, no editor
//   g  words no record holds get the other note; "Ask for a change" opens Fixes & features with the words filled in
//   pb a change keeps its reason; after a reload the history puts it back; the library is a file that names nobody
//   gd words a record holds and its own editor changes (an example quest) say why and lead there
//   p  the village's own words (the circles page's heading) change as the founder types, go live for a visitor on Save, and
//      come back with Undo; the editor never covers the words it is changing on a computer
//   h  navigation works with the switch on: the menu opens and the founder goes to another page without pausing
//   i  Words waiting lists the changes with before and after; Undo removes one; the member still reads the old words
//   j  Publish now: the member and a visitor read the new words; the founder's notice opens the list
//   k  the daily publish at the hour, with the scheduler of a second boot of the server
//   l  put back the platform's words on one change and publish: everyone reads the original
//   m  Spanish keeps its own words; a sentence with no Spanish shows the new English
//   n  the keyboard alone: Alt+W walks the ring, Enter opens the editor, typing and Enter saves, Esc closes, focus returns
//   o  no error in the console on any page, no sideways scroll at 390
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, ".scratch", "e2e");
fs.mkdirSync(OUT, { recursive: true });

const PORT = Number(process.env.EDIT_WORDS_E2E_PORT || 5631);
const BASE = `http://127.0.0.1:${PORT}`;
const ARGV = process.argv.slice(2);
const KEEP = ARGV.includes("--keep");
const ONLY = (ARGV.find((a) => a.startsWith("--width=")) || "").split("=")[1];
const WIDTHS = ONLY ? [Number(ONLY)] : [390, 1280];

const FOUNDER = { name: "Elena Moss", email: "elena.moss@example.test", password: "WordsElena123!" };
const MEMBER = { name: "Maya Rivers", email: "maya.rivers@example.test", password: "WordsMaya123!" };

// ── Playwright, as the other QA scripts find it ──────────────────────────────
function findPlaywright() {
  const tries = [process.env.PLAYWRIGHT_DIR, ROOT, path.join(os.tmpdir(), "pw-shots"), path.join(process.env.TEMP || "", "pw-shots")].filter(Boolean);
  for (const dir of tries) {
    try {
      return createRequire(path.join(dir, "x.js"))("playwright");
    } catch {
      /* next */
    }
  }
  throw new Error("Playwright was not found. Set PLAYWRIGHT_DIR to a folder whose node_modules holds it.");
}
function chromiumPath() {
  const root = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData/Local"), "ms-playwright");
  if (!fs.existsSync(root)) return undefined;
  const dirs = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const d of dirs) {
    const exe = path.join(root, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}
/** The key the client stores a session under, read from the client so this file names no village. */
function tokenKey() {
  const src = fs.readFileSync(path.join(ROOT, "client/src/lib/gameApi.ts"), "utf8");
  const m = /TOKEN_KEY\s*=\s*"([^"]+)"/.exec(src);
  if (!m) throw new Error("Could not find TOKEN_KEY in client/src/lib/gameApi.ts");
  return m[1];
}

// ── The record of what held and what did not ─────────────────────────────────
const results = []; // { width, step, ok, note }
let currentWidth = 0;
function check(step, ok, note) {
  results.push({ width: currentWidth, step, ok: !!ok, note: String(note ?? "") });
  console.log(`  ${ok ? "PASS" : "FAIL"} ${step}${note ? `: ${note}` : ""}`);
  return !!ok;
}

// ── HTTP, for the set-up and the checks that need no browser ─────────────────
async function call(method, route, body, token) {
  const res = await fetch(BASE + route, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, text };
}
async function mustCall(method, route, body, token) {
  const r = await call(method, route, body, token);
  if (r.status >= 300) throw new Error(`${method} ${route}: ${r.status} ${r.text.slice(0, 300)}`);
  return r.json;
}
const signIn = async (who) => String((await mustCall("POST", "/api/auth/login", { email: who.email, password: who.password })).token);

// ── The server: the built bundle on a scratch schema ─────────────────────────
const logs = [];
const RUN_DIST = path.join(ROOT, "e2e.dist"); // a copy of dist/ (git ignores *.dist); the server runs from it
/** The sentence whose Spanish this copy of the catalog leaves out, as a village's catalog can lack one. Step m reads it. */
const NO_SPANISH_ID = "j_BhhO";
let child = null;
let db = null;
let pool = null;
let dataDir = null;
const secrets = { admin: `words-admin-${crypto.randomBytes(8).toString("hex")}`, auth: crypto.randomBytes(24).toString("hex") };

async function startServer({ scheduler }) {
  child = spawn(process.execPath, [path.join(RUN_DIST, "index.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: scheduler ? "1" : "0",
      DATA_DIR: dataDir,
      DATABASE_URL: db.url,
      ADMIN_PASSWORD: secrets.admin,
      AUTH_TOKEN_SECRET: secrets.auth,
      FRONTEND_URL: BASE,
      ANTHROPIC_API_KEY: "",
      RESEND_API_KEY: "",
      FEEDBACK_HUB_URL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const keepLog = (d) => {
    logs.push(String(d));
    try {
      fs.appendFileSync(path.join(OUT, "server.log"), String(d));
    } catch {
      /* the log is a courtesy */
    }
  };
  child.stdout.on("data", keepLog);
  child.stderr.on("data", keepLog);
  for (let i = 0; ; i++) {
    if (i > 400) throw new Error("the server did not start:\n" + logs.join("").slice(-3000));
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}
async function stopServer() {
  if (!child) return;
  const dying = child;
  child = null;
  await new Promise((done) => {
    dying.once("exit", done);
    dying.kill();
    setTimeout(done, 5000);
  });
}

/** A copy of the built dist/, with one sentence's Spanish taken out of its Spanish catalog (the build's own files are not touched). */
function prepareDist() {
  fs.rmSync(RUN_DIST, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "dist"), RUN_DIST, { recursive: true });
  const file = path.join(RUN_DIST, "i18n", "es.json");
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!(NO_SPANISH_ID in catalog.messages)) throw new Error(`${NO_SPANISH_ID} has no Spanish in the build any more; pick another sentence`);
  delete catalog.messages[NO_SPANISH_ID];
  fs.writeFileSync(file, JSON.stringify(catalog));
}

async function boot() {
  const req = createRequire(path.join(ROOT, "x.js"));
  req("dotenv").config({ path: path.join(ROOT, ".env") });
  const { provisionTestDb, waitForPortFree } = await import(pathToFileURL(path.join(ROOT, "server/db/testDb.ts")).href);
  const mysql = req("mysql2/promise");
  const bcrypt = req("bcrypt");
  prepareDist();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edit-words-e2e-"));
  db = await provisionTestDb();
  await waitForPortFree(PORT);
  pool = mysql.createPool({ uri: db.url, connectionLimit: 3 });
  await startServer({ scheduler: false });
  const b = await mustCall("POST", "/api/admin/bootstrap", { password: secrets.admin, email: FOUNDER.email, name: FOUNDER.name });
  const claim = decodeURIComponent(String(b?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  await mustCall("POST", "/api/auth/set-password", { token: claim, password: FOUNDER.password });
  const hash = await bcrypt.hash(MEMBER.password, 10);
  // An admitted member (membership granted), as every real member of the village is.
  await pool.query("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `membership_granted`) VALUES (?,?,?,?, 'member', 1)", ["m-maya", MEMBER.name, MEMBER.email, hash]);
}
async function shutDown() {
  await stopServer();
  await pool?.end().catch(() => {});
  await db?.drop().catch(() => {});
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(RUN_DIST, { recursive: true, force: true });
}

// ── The browser ──────────────────────────────────────────────────────────────
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const COMPUTER = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

const failedLoads = []; // every response of 400 or more, with its address
const consoleErrors = []; // { width, who, url, text }
const requestsTo = { visitor: [], member: [], founder: [] };

async function newPerson(browser, who, token, dims, opts = {}) {
  const ctx = await browser.newContext({ ...dims, colorScheme: "light", serviceWorkers: "block", reducedMotion: "reduce", locale: "en-GB", timezoneId: "UTC" });
  await ctx.addInitScript(
    ([key, t, locale]) => {
      try {
        localStorage.setItem("colour-mode", "light");
        if (t) localStorage.setItem(key, t);
        if (locale) localStorage.setItem("village-locale", locale);
      } catch {
        /* */
      }
    },
    [tokenKey(), token, opts.locale ?? null],
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push({ width: currentWidth, who, url: page.url(), text: m.text().slice(0, 400) });
  });
  page.on("pageerror", (e) => consoleErrors.push({ width: currentWidth, who, url: page.url(), text: `page error: ${String(e.message).slice(0, 400)}` }));
  page.on("response", (r) => {
    if (r.status() >= 400) failedLoads.push({ width: currentWidth, who, status: r.status(), url: `${r.request().method()} ${new URL(r.url()).pathname}` });
  });
  page.on("request", (r) => {
    requestsTo[who].push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  return { ctx, page, who };
}

const sideways = []; // { width, url, px }
async function settle(page, ms = 600) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
  const px = await sidewaysScroll(page).catch(() => 0);
  sideways.push({ width: currentWidth, url: page.url(), px });
}
async function shot(page, name) {
  const file = path.join(OUT, `${currentWidth}-${name}.png`);
  await page.screenshot({ path: file }).catch((e) => console.log("  (no picture:", e.message, ")"));
  return file;
}
const sidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** A press the way this person does it: a finger on a phone, a click on a computer. */
async function press(locator) {
  if (currentWidth <= 480) await locator.tap();
  else await locator.click();
}

/** Between the two widths: no change left over, and the server starts again so it forgets what it had read. */
async function resetWords() {
  // The dial back to its default while the server is up, then no change left over, no notice, and the job due again.
  try {
    const F = await signIn(FOUNDER);
    await call("PUT", "/api/admin/variables/words.publish_hour", { value: 4 }, F);
    const M = await signIn(MEMBER);
    await call("PUT", "/api/profile/locale", { locale: "" }, M);
  } catch {
    /* the first pass has nothing to put back */
  }
  await stopServer();
  await pool.query("DELETE FROM `ui_word_changes`");
  await pool.query("DELETE FROM `village_word_changes`");
  await pool.query("DELETE FROM `notifications` WHERE `type` = 'words_live'");
  await pool.query("DELETE FROM `scheduled_jobs` WHERE `job` = 'words-publish'");
  await startServer({ scheduler: false });
}

// ── The walk ─────────────────────────────────────────────────────────────────
const OLD_HEADING = "Quests coming soon";
const NEW_HEADING = "Quests are on their way";
const OLD_SENTENCE = "These are examples of the quests to come. Have one in mind?";
const NEW_SENTENCE = "Here is a taste of the quests we are making. Do you have one in mind?";

/** Whether a person reading this page can read these words on it. */
const reads = async (page, text) => (await page.locator("body").innerText()).replace(/\s+/g, " ").includes(text);
const barOf = (p) => p.locator("[data-words-bar]");
const editorOf = (p) => p.locator("[data-words-editor]");

/** Turn Edit words on from the menu the way this person would: the More sheet on a phone, the account menu on a computer. */
async function switchOn(page) {
  if (currentWidth <= 480) {
    await press(page.getByRole("button", { name: "More", exact: true }));
    await page.locator("[data-more-sheet] [data-edit-words-row]").waitFor();
    await press(page.locator("[data-more-sheet] [data-edit-words-row]"));
  } else {
    await press(page.getByRole("button", { name: /Your account/ }));
    await page.locator("[data-edit-words-row]").first().waitFor();
    await press(page.locator("[data-edit-words-row]").first());
  }
  await barOf(page).waitFor();
  await settle(page, 500);
}

/** Tap the words in an element and wait for the editor. */
async function tapWords(page, locator) {
  // Into the middle of the screen, clear of the bars that stay fixed at its top and foot.
  await locator.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await locator.page().waitForTimeout(250);
  // At the words' own place on the screen, whatever lies over them (a card's covering link), as a finger or a pointer would.
  const at = await locator.boundingBox();
  const x = at.x + Math.min(at.width / 2, 40);
  const y = at.y + at.height / 2;
  if (currentWidth <= 480) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await editorOf(page).waitFor();
}

/** The number a "waiting" count on the bar says. */
async function waitingCount(page) {
  const label = await barOf(page).getByRole("button", { name: /Words waiting/ }).innerText();
  return Number((label.match(/\d+/) ?? ["-1"])[0]);
}

async function walk(browser, width) {
  currentWidth = width;
  console.log(`\n== ${width} wide ==`);
  const dims = width <= 480 ? PHONE : COMPUTER;
  await resetWords();
  for (const list of Object.values(requestsTo)) list.length = 0;
  const F = await signIn(FOUNDER);
  const M = await signIn(MEMBER);
  const founder = await newPerson(browser, "founder", F, dims);
  const member = await newPerson(browser, "member", M, dims);
  const visitor = await newPerson(browser, "visitor", null, dims);
  const fp = founder.page;
  const mp = member.page;
  const vp = visitor.page;
  const heading = (p, text) => p.getByRole("heading", { name: text, exact: true });

  // a. The founder and the member sign in. The member sees no Edit words, and the desk is never asked for them.
  await mp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(mp, 1200);
  if (width <= 480) {
    await press(mp.getByRole("button", { name: "More", exact: true }));
    await mp.locator("[data-more-sheet] [role=dialog]").waitFor();
    await settle(mp, 400);
  } else {
    await press(mp.getByRole("button", { name: /Your account/ }));
    await settle(mp, 400);
  }
  await shot(mp, "a-member-menu");
  check("a: the member sees no Edit words in the menu", (await mp.locator("[data-edit-words-row]").count()) === 0 && (await mp.getByText("Edit words").count()) === 0);
  await mp.keyboard.press("Escape");
  await mp.goto(`${BASE}/fixes`, { waitUntil: "load" });
  await settle(mp, 800);
  check("a: the member caused no request to the words desk", requestsTo.member.filter((r) => r.includes("/api/words-desk")).length === 0, requestsTo.member.filter((r) => r.includes("/api/words")).join(", "));
  await vp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(vp, 800);
  check("a: a visitor caused no request to the words desk, and none for words (the village has none yet)", requestsTo.visitor.filter((r) => r.includes("/api/words")).length === 0);

  await fp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(fp, 1200);
  check("a: the founder asked the desk once", requestsTo.founder.filter((r) => r === "GET /api/words-desk").length === 1, requestsTo.founder.filter((r) => r.includes("/api/words-desk")).join(", "));

  // b. The founder turns Edit words on from the menu; the bar shows; pointing at a heading outlines it.
  await switchOn(fp);
  await shot(fp, "b-bar-on");
  check("b: the bar shows", await barOf(fp).isVisible());
  const bar = await barOf(fp).boundingBox();
  check("b: the bar is one calm row", !!bar && bar.height <= 64, `${Math.round(bar?.height ?? 0)}px tall`);
  const h = heading(fp, OLD_HEADING);
  await h.scrollIntoViewIfNeeded();
  if (width > 480) {
    await h.hover();
    await fp.locator("[data-words-outline]").first().waitFor({ timeout: 4000 }).catch(() => {});
    check("b: pointing at a heading outlines it", (await fp.locator("[data-words-outline]").count()) > 0);
    await shot(fp, "b-pointing");
  }

  // c. Tap a heading, type, watch the page change before saving, save.
  await tapWords(fp, h);
  if (width <= 480) check("b: tapping a heading outlines it", (await fp.locator("[data-words-outline]").count()) > 0);
  await shot(fp, "c-editor-opened");
  const box = editorOf(fp).locator("textarea").first();
  await box.fill(NEW_HEADING);
  await fp.waitForTimeout(300);
  check("c: the page changes as the founder types, before saving", (await heading(fp, NEW_HEADING).count()) === 1 && (await heading(fp, OLD_HEADING).count()) === 0);
  await shot(fp, "c-typing");
  const before = await waitingCount(fp);
  await editorOf(fp).getByRole("button", { name: "Save", exact: true }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(500);
  check("c: the bar's count goes up after the save", (await waitingCount(fp)) === before + 1, `${before} to ${await waitingCount(fp)}`);
  await shot(fp, "c-saved");
  await fp.reload({ waitUntil: "load" });
  await settle(fp, 1200);
  check("c: the page still shows the new words after a reload, for the founder", (await heading(fp, NEW_HEADING).count()) === 1);

  // a sentence as well
  const sentence = fp.getByText(OLD_SENTENCE, { exact: true });
  await tapWords(fp, sentence);
  await editorOf(fp).locator("textarea").first().fill(NEW_SENTENCE);
  await fp.waitForTimeout(300);
  await shot(fp, "c-sentence-typing");
  check("c: a longer sentence changes as it is typed", (await fp.locator("p", { hasText: NEW_SENTENCE }).count()) >= 1);
  await editorOf(fp).getByRole("button", { name: "Save", exact: true }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(500);
  check("c: the count is two after the sentence", (await waitingCount(fp)) === 2, String(await waitingCount(fp)));

  // d. The member reloads the same page and still reads the old words.
  await mp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(mp, 1200);
  check("d: the member still reads the old words", (await heading(mp, OLD_HEADING).count()) === 1 && await reads(mp, OLD_SENTENCE));
  await shot(mp, "d-member-old-words");

  // e. A sentence with a number in it: the fixed parts cannot be removed.
  const shown = fp.locator("p", { hasText: /^\d+ quests? shown$/ }).first();
  await tapWords(fp, shown);
  const nbox = editorOf(fp).locator("textarea").first();
  const original = await nbox.inputValue();
  check("e: the editor writes the fixed parts as written tokens", /\{0\}/.test(original), original);
  await nbox.fill(original.replace("{0}", ""));
  await fp.waitForTimeout(300);
  const refusal = (await editorOf(fp).locator("[data-words-refusal]").innerText()).trim();
  check("e: removing a fixed part shows a plain refusal", /Keep \{0\}/.test(refusal), refusal);
  check("e: and Save is held back", await editorOf(fp).getByRole("button", { name: "Save", exact: true }).isDisabled());
  await shot(fp, "e-refusal");
  await nbox.fill(original.replace(" shown", " on show"));
  await fp.waitForTimeout(300);
  check("e: restoring the part clears the refusal", (await editorOf(fp).locator("[data-words-refusal]").innerText()).trim() === "");
  await editorOf(fp).getByRole("button", { name: "Save", exact: true }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(500);
  check("e: it saves", (await waitingCount(fp)) === 3, String(await waitingCount(fp)));
  check("e: and the page reads the new words", (await fp.locator("p", { hasText: /^\d+ quests? on show$/ }).count()) === 1);

  // f. Words on a binding screen: a plain note, no editor.
  await fp.goto(`${BASE}/rights`, { waitUntil: "load" });
  await settle(fp, 1200);
  await tapWords(fp, fp.getByRole("heading", { name: "Rights and agreements", exact: true }));
  await editorOf(fp).locator("[data-words-note]").waitFor();
  check("f: a binding screen gets the plain note", (await editorOf(fp).locator("[data-words-note=binding]").count()) === 1 && /binding screen/.test(await editorOf(fp).innerText()));
  check("f: and no box to type in", (await editorOf(fp).locator("textarea").count()) === 0);
  await shot(fp, "f-binding-note");
  await fp.keyboard.press("Escape");
  await editorOf(fp).waitFor({ state: "detached" });

  // p. The village's own words, which live in its records: this was a dead end until 30 Dec 2026.
  await fp.goto(`${BASE}/circles`, { waitUntil: "load" });
  await settle(fp, 1500);
  const OURS = "Our Circles";
  const THEIRS = "How we share the work";
  await tapWords(fp, heading(fp, OURS));
  const own = editorOf(fp).locator("[data-words-village] textarea");
  await own.waitFor();
  check("p: the box holds the village's own words", (await own.inputValue()) === OURS);
  /** On a computer the editor covers none of the words it is changing, and is all on the screen. */
  const besideIt = async (words, when) => {
    if (width <= 480) return;
    const [ed, h1] = await Promise.all([editorOf(fp).boundingBox(), heading(fp, words).evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const b = r.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    })]);
    const apart = ed.x >= h1.x + h1.width || ed.x + ed.width <= h1.x || ed.y >= h1.y + h1.height || ed.y + ed.height <= h1.y;
    check(`p: the editor stands beside the words, not over them, ${when}`, apart && ed.y >= 0 && ed.y + ed.height <= 800, JSON.stringify({ ed, h1 }));
  };
  await besideIt(OURS, "as it opens");
  await own.fill(THEIRS);
  await fp.waitForTimeout(300);
  check("p: the page changes as the founder types", (await heading(fp, THEIRS).count()) === 1);
  await besideIt(THEIRS, "and as they grow longer");
  await shot(fp, "p-village-words");
  const seesNow = async (text) => {
    await vp.goto(`${BASE}/circles`, { waitUntil: "load" });
    await settle(vp, 1200);
    return reads(vp, text);
  };
  check("p: a visitor still reads the old words before Save", await seesNow(OURS));
  await editorOf(fp).getByRole("button", { name: "Save for everyone" }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  check("p: a visitor reads the new words at once", await seesNow(THEIRS));
  await shot(fp, "p-saved");
  await press(barOf(fp).locator("[data-words-undo]"));
  await fp.waitForTimeout(1200);
  check("p: Undo brings the old words back for the founder and the visitor", (await heading(fp, OURS).count()) === 1 && (await seesNow(OURS)) && !(await reads(vp, THEIRS)));

  // pb. The history of the village's own words: a change with its reason, put back after a reload, and the library as a file.
  await tapWords(fp, heading(fp, OURS));
  await editorOf(fp).locator("[data-words-village] textarea").fill(THEIRS);
  await editorOf(fp).locator("#village-words-why").fill("Says what circles do");
  await editorOf(fp).getByRole("button", { name: "Save for everyone" }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(600);
  const file = (await (await fetch(`${BASE}/api/words-desk/library`, { headers: { Authorization: `Bearer ${F}` } })).text()).trim().split("\n").map((l) => JSON.parse(l));
  check("pb: the library holds the choice and its reason, and names nobody", file.some((c) => c.before === OURS && c.after === THEIRS && c.why === "Says what circles do") && !JSON.stringify(file).includes(FOUNDER.name), JSON.stringify(file).slice(0, 160));
  const memberAsks = await fetch(`${BASE}/api/words-desk/library`, { headers: { Authorization: `Bearer ${M}` } });
  const memberGot = await memberAsks.text();
  check("pb: a member cannot read the library", memberAsks.status >= 401 && memberAsks.status <= 403 && !memberGot.includes(OURS), `${memberAsks.status} ${memberGot.slice(0, 80)}`);
  await fp.reload({ waitUntil: "load" });
  await settle(fp, 1500);
  await press(barOf(fp).getByRole("button", { name: /Words waiting/ }));
  await press(fp.getByRole("tab", { name: "Your own words" }));
  const newest = fp.locator("[data-words-village-row]").first();
  await newest.waitFor();
  check("pb: the history shows the change, its reason and who made it", /Says what circles do/.test(await newest.innerText()) && (await newest.innerText()).includes(FOUNDER.name));
  await shot(fp, "pb-history");
  await press(newest.getByRole("button", { name: "Put back the earlier words" }));
  await fp.getByText("Put back. Everyone reads the earlier words now.").waitFor();
  await fp.keyboard.press("Escape");
  check("pb: put back from the history, a visitor reads the old words", (await seesNow(OURS)) && !(await reads(vp, THEIRS)));

  // gd. Words a record holds that are changed in its own editor: why, and the way there.
  await fp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(fp, 1500);
  await tapWords(fp, fp.getByRole("heading", { name: "Welcome someone new", exact: true }));
  await editorOf(fp).locator("[data-words-note]").waitFor();
  check("gd: an example quest says why and leads to its editor", (await editorOf(fp).locator("[data-words-note=door] a[href='/admin?tab=quests-admin']").count()) === 1 && (await editorOf(fp).locator("textarea").count()) === 0);
  await shot(fp, "gd-door");
  await fp.keyboard.press("Escape");
  await editorOf(fp).waitFor({ state: "detached" });

  // g. Words no record holds (a quest's circle): the other note, and Ask for a change opens Fixes & features with the words in it.
  await tapWords(fp, fp.getByRole("heading", { name: "Community Building", exact: true }).first());
  await editorOf(fp).locator("[data-words-note]").waitFor();
  check("g: words no record holds get the other note", (await editorOf(fp).locator("[data-words-note=other]").count()) === 1 && (await editorOf(fp).locator("textarea").count()) === 0);
  await shot(fp, "g-other-note");
  await editorOf(fp).getByRole("button", { name: "Ask for a change" }).click();
  await fp.locator("[data-guide-feedback]").waitFor();
  await settle(fp, 600);

  // g2. Words inside a dialog (the Fixes & features panel, left alone before 1.4.55): the editor opens on top of it,
  // the page changes as the founder types, and Esc closes the editor while the panel stays open.
  const panel = fp.locator("[data-guide-feedback]");
  const eyebrow = panel.getByText("Fixes & features", { exact: true }).first();
  await tapWords(fp, eyebrow);
  const onTop = await editorOf(fp).evaluate((ed) => {
    const r = ed.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(40, r.height / 2));
    return !!hit && ed.contains(hit);
  });
  check("g2: words inside the Fixes & features panel open the editor, drawn over the panel", onTop);
  const panelBox = editorOf(fp).locator("textarea").first();
  await panelBox.fill("Fixes and ideas");
  await settle(fp, 400);
  check("g2: the panel changes as the founder types", ((await panel.textContent()) ?? "").includes("Fixes and ideas"));
  check("g2: typing in the editor leaves the panel open", await panel.isVisible());
  await fp.keyboard.press("Escape");
  await editorOf(fp).waitFor({ state: "detached" });
  await settle(fp, 300);
  check("g2: Esc closes the editor and leaves the panel open", await panel.isVisible());
  check("g2: and the panel reads its own words again", ((await panel.textContent()) ?? "").includes("Fixes & features") && !((await panel.textContent()) ?? "").includes("Fixes and ideas"));
  await shot(fp, "g2-words-in-a-dialog");

  // A button in the panel whose words can be changed offers the small choice; Go there presses it.
  await fp.getByRole("button", { name: "Go on with no picture" }).click();
  const panelChoice = fp.locator("[data-words-choice]");
  check("g2: a button in the panel offers to change its words or go on", await panelChoice.waitFor({ timeout: 3000 }).then(() => true, () => false));
  await panelChoice.getByRole("button", { name: "Go there" }).click();
  await fp.locator("#guide-feedback-detail").waitFor();
  const asked = await fp.locator("#guide-feedback-detail").inputValue().catch(() => "");
  check("g: Ask for a change opens Fixes & features with the words filled in", /Community Building/.test(asked), asked.slice(0, 120));
  await shot(fp, "g-ask-for-a-change");
  await fp.keyboard.press("Escape");
  await fp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(fp, 1000);

  // h. Navigation with the switch on: nothing has to be paused to move around.
  await navigateWithTheSwitchOn(fp, width);
  await fp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(fp, 1000);

  // i. Words waiting: before and after, Undo, and the member still reads the old words.
  const openList = async () => {
    await press(barOf(fp).getByRole("button", { name: /Words waiting/ }));
    await fp.locator("[data-words-sheet]").waitFor();
    await settle(fp, 400);
  };
  const sheet = fp.locator("[data-words-sheet]");
  await openList();
  await shot(fp, "i-waiting-list");
  const rows = sheet.locator("[data-words-row=waiting]");
  check("i: the list shows each change waiting", (await rows.count()) === 3, String(await rows.count()));
  const firstRow = await rows.first().innerText();
  check("i: each row says the platform's words and the new words", /The platform's words/.test(firstRow) && /The new words/.test(firstRow), firstRow.replace(/\s+/g, " ").slice(0, 160));
  check("i: the sentence over the list says when they go live, with today or tomorrow", /go live for everyone (today|tomorrow) at \d\d:00/.test(await sheet.innerText()), (await sheet.locator("[data-words-golive]").innerText()).trim());
  const rowsBefore = await rows.count();
  await rows.filter({ hasText: /on show/ }).getByRole("button", { name: "Undo" }).click();
  await fp.waitForFunction((n) => document.querySelectorAll("[data-words-sheet] [data-words-row=waiting]").length === n, rowsBefore - 1);
  check("i: Undo takes one change out of the list", (await rows.count()) === rowsBefore - 1);
  await fp.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  check("i: and the bar's count says so", (await waitingCount(fp)) === 2, String(await waitingCount(fp)));
  check("i: the undone sentence reads as it did, for the founder", (await fp.locator("p", { hasText: /^\d+ quests? shown$/ }).count()) === 1);
  await mp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(mp, 1000);
  check("i: the member still reads the old words", (await heading(mp, OLD_HEADING).count()) === 1);

  // j. Publish now.
  await openList();
  await sheet.getByRole("button", { name: "Publish now" }).click();
  await fp.waitForFunction(() => document.querySelectorAll("[data-words-sheet] [data-words-row=waiting]").length === 0);
  await shot(fp, "j-published");
  await fp.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  check("j: the bar's count is zero after Publish now", (await waitingCount(fp)) === 0);
  await mp.reload({ waitUntil: "load" });
  await settle(mp, 1000);
  check("j: the member now reads the new words", (await heading(mp, NEW_HEADING).count()) === 1 && (await mp.locator("p", { hasText: NEW_SENTENCE }).count()) >= 1);
  await shot(mp, "j-member-new-words");
  await vp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(vp, 1200);
  check("j: a visitor with no account reads them too", (await heading(vp, NEW_HEADING).count()) === 1);
  await shot(vp, "j-visitor-new-words");
  await press(fp.getByRole("button", { name: "Notifications" }));
  const notice = fp.getByRole("link", { name: /Your words are live: 2 changes/ }).first();
  await notice.waitFor();
  await shot(fp, "j-notice");
  await press(notice);
  // The notice's own title is one of the app's sentences, so in the navigation it offers the small choice.
  const chip = fp.locator("[data-words-choice]");
  if (await chip.waitFor({ timeout: 2000 }).then(() => true, () => false)) await chip.getByRole("button", { name: "Go there" }).click();
  const opened = await fp.locator("[data-words-sheet]").waitFor({ timeout: 6000 }).then(() => true, () => false);
  check("j: the founder's notice opens the list", opened, opened ? "" : `ended on ${fp.url()}`);
  if (!opened) await shot(fp, "j-notice-failed");
  check("j: and the address is cleaned", !/words=list/.test(fp.url()), fp.url());
  if (opened) {
    await fp.keyboard.press("Escape");
    await fp.locator("[data-words-sheet]").waitFor({ state: "detached" });
  }
  // The same address means nothing to a member who may not edit words.
  await mp.goto(`${BASE}/?words=list`, { waitUntil: "load" });
  await settle(mp, 1000);
  check("j: the same address does nothing for a member", (await mp.locator("[data-words-sheet]").count()) === 0);
  await mp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(mp, 600);

  // k. The daily publish, with no press: a second boot of the server with its scheduler on and the hour dial at this hour.
  await fp.goto(`${BASE}/quests`, { waitUntil: "load" });
  await settle(fp, 1000);
  const OLD_LINE = "Real work, on real land, beside people becoming your people.";
  const NEW_LINE = "Real work on real land, among people becoming your people.";
  await tapWords(fp, fp.getByText(OLD_LINE, { exact: true }));
  await editorOf(fp).locator("textarea").first().fill(NEW_LINE);
  await editorOf(fp).getByRole("button", { name: "Save", exact: true }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(500);
  check("k: a change waits for the daily publish", (await waitingCount(fp)) === 1);
  await mp.reload({ waitUntil: "load" });
  await settle(mp, 800);
  check("k: the member does not read it yet", await reads(mp, OLD_LINE));
  const hour = new Date().getUTCHours();
  const F2 = await signIn(FOUNDER);
  await mustCall("PUT", "/api/admin/variables/words.publish_hour", { value: hour }, F2);
  // The change was made yesterday afternoon, as far as the clock is concerned.
  await pool.query("UPDATE `ui_word_changes` SET `made_at` = DATE_SUB(NOW(), INTERVAL 3 HOUR) WHERE `state` = 'waiting'");
  await stopServer();
  await startServer({ scheduler: true });
  let went = false;
  for (let i = 0; i < 40 && !went; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const cfg = await call("GET", "/api/words/en");
    went = !!cfg.json?.messages && Object.keys(cfg.json.messages).length >= 3;
  }
  check("k: the scheduler's own run published it at the hour", went);
  await mp.reload({ waitUntil: "load" });
  await settle(mp, 1000);
  check("k: the member now reads it", await reads(mp, NEW_LINE));
  await shot(mp, "k-daily-publish");

  // l. Put back the platform's words on one change, publish, and everyone reads the original again.
  await fp.reload({ waitUntil: "load" });
  await settle(fp, 1200);
  await tapWords(fp, fp.locator("p", { hasText: NEW_SENTENCE }).first());
  await editorOf(fp).getByRole("button", { name: "Put back the platform's words" }).waitFor();
  await shot(fp, "l-put-back");
  await editorOf(fp).getByRole("button", { name: "Put back the platform's words" }).click();
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(500);
  await openList();
  await sheet.getByRole("button", { name: "Publish now" }).click();
  await fp.waitForFunction(() => document.querySelectorAll("[data-words-sheet] [data-words-row=waiting]").length === 0);
  await fp.keyboard.press("Escape");
  await mp.reload({ waitUntil: "load" });
  await vp.reload({ waitUntil: "load" });
  await settle(mp, 1000);
  await settle(vp, 1000);
  check("l: the member reads the original sentence again", await reads(mp, OLD_SENTENCE));
  check("l: and a visitor does too", await reads(vp, OLD_SENTENCE));
  check("l: the other changes stay", (await heading(mp, NEW_HEADING).count()) === 1);

  // m. Spanish.
  await mustCall("PUT", "/api/profile/locale", { locale: "es" }, M);
  await mp.reload({ waitUntil: "load" });
  await settle(mp, 1500);
  await shot(mp, "m-member-spanish");
  check("m: a sentence the founder changed in English still shows its Spanish", (await reads(mp, "Pronto habrá misiones")) && !(await reads(mp, NEW_HEADING)));
  check("m: a sentence with no Spanish shows the founder's new English", await reads(mp, NEW_LINE));
  await mustCall("PUT", "/api/profile/locale", { locale: "" }, M);

  // n. The keyboard alone.
  await fp.reload({ waitUntil: "load" });
  await settle(fp, 1200);
  await fp.locator("body").click({ position: { x: 3, y: 300 } }).catch(() => {});
  let ringed = "";
  for (let i = 0; i < 80 && !/Quests are on their way/.test(ringed); i++) {
    await fp.keyboard.press("Alt+KeyW");
    await fp.waitForTimeout(60);
    ringed = await barOf(fp).locator("[role=status]").innerText();
  }
  check("n: Alt+W walks a ring through the changeable words", /Words \d+ of \d+: Quests are on their way/.test(ringed), ringed);
  check("n: the ring is drawn", (await fp.locator("[data-words-outline=ring]").count()) === 1);
  await shot(fp, "n-ring");
  await fp.keyboard.press("Enter");
  await editorOf(fp).locator("textarea").first().waitFor();
  await fp.waitForTimeout(300);
  const focusedIn = await fp.evaluate(() => !!document.activeElement?.closest("[data-words-editor]") && document.activeElement.tagName === "TEXTAREA");
  check("n: Enter opens the editor with the box focused", focusedIn);
  await fp.keyboard.press("End");
  await fp.keyboard.type(" soon");
  await shot(fp, "n-typed");
  await fp.keyboard.press("Enter");
  await editorOf(fp).waitFor({ state: "detached" });
  await fp.waitForTimeout(500);
  check("n: typing and Enter saves", (await waitingCount(fp)) === 1, String(await waitingCount(fp)));
  check("n: and the page reads it", await reads(fp, NEW_HEADING + " soon"));
  await fp.keyboard.press("Alt+KeyW");
  await fp.keyboard.press("Enter");
  await editorOf(fp).waitFor();
  await fp.keyboard.press("Escape");
  await editorOf(fp).waitFor({ state: "detached" });
  const back = await fp.evaluate(() => !document.activeElement?.closest("[data-words-editor]"));
  check("n: Esc closes the editor and focus leaves it", back);

  // o. The whole walk: no console error anywhere, no sideways scroll on a phone.
  const mine = consoleErrors.filter((e) => e.width === width);
  check("o: no error in the browser console on any page", mine.length === 0, mine.map((e) => `${e.who} ${e.url}: ${e.text}`).slice(0, 3).join(" | ") + " || " + failedLoads.filter((f) => f.width === width).map((f) => `${f.status} ${f.url}`).slice(0, 6).join(", "));
  if (width <= 480) {
    const wide = sideways.filter((x) => x.width === width && x.px > 1);
    check("o: no sideways scroll at 390", wide.length === 0, wide.map((x) => `${x.url} +${x.px}px`).join(", "));
  }
  await shot(fp, "o-end");
  for (const who of [founder, member, visitor]) await who.ctx.close();
}

/** A button that opens a menu offers the small choice when its words can be changed: take "Open the menu". */
async function openTheMenu(fp) {
  await fp.waitForTimeout(300);
  const chip = fp.locator("[data-words-choice]");
  if (!(await chip.count())) return;
  const said = await chip.evaluateAll((cs) => cs.map((c) => `${c.textContent} [${c.getAttribute("style")}]`).join(" | "));
  check("h: a menu button whose words can be changed offers to change them or open the menu", (await chip.getByRole("button", { name: "Change these words" }).count()) === 1, said);
  // At a person's pace: the pointer leaves the menu's button, which shuts a menu it only hovered open, and then presses.
  const openIt = chip.getByRole("button", { name: "Open the menu" });
  if (currentWidth > 480) {
    await openIt.hover();
    await fp.waitForTimeout(250);
  }
  await openIt.click();
  await fp.waitForTimeout(500);
}

/** The person moves from page to page with the switch on, through the menus, and never presses Pause. */
async function navigateWithTheSwitchOn(fp, width) {
  const bar = barOf(fp);
  const paused = async () => (await bar.getByRole("button", { name: "Resume" }).count()) > 0;
  if (width <= 480) {
    await press(fp.getByRole("button", { name: "More", exact: true }));
    await openTheMenu(fp);
    await fp.locator("[data-more-sheet] [role=dialog]").waitFor();
    check("h: the More button opens its menu with the switch on", true);
    await shot(fp, "h-more-open");
    const link = fp.locator("[data-more-sheet] a[href^='/']:not([href='/profile']):not([href='/quests']):not([href='/'])").first();
    await press(link);
    await settle(fp, 800);
    const chip = fp.locator("[data-words-choice]");
    if (await chip.count()) {
      await shot(fp, "h-choice");
      await chip.getByRole("button", { name: "Go there" }).click();
      await settle(fp, 800);
    }
    check("h: a link in the menu goes to its page", new URL(fp.url()).pathname !== "/quests", fp.url());
    await press(fp.locator("[data-mobile-tabbar] a[href='/roles']").first());
    await fp.waitForTimeout(500);
    if (await fp.locator("[data-words-choice]").count()) {
      await shot(fp, "h-tab-choice");
      await fp.locator("[data-words-choice]").getByRole("button", { name: "Go there" }).click();
    }
    await settle(fp, 800);
    check("h: a tab in the bottom bar goes to its page", new URL(fp.url()).pathname === "/roles", fp.url());
  } else {
    await press(fp.getByRole("button", { name: "Community", exact: true }));
    await fp.waitForTimeout(500);
    await openTheMenu(fp);
    await shot(fp, "h-menu-open");
    check("h: a header menu opens with the switch on", (await fp.locator("[role=menu] a, [data-radix-popper-content-wrapper] a, nav a:visible").count()) > 0);
    // The open menu's own item: the foot of every page has a link with the same name.
    const item = fp.locator("[data-nav-dropdown]").getByText("Gratitude", { exact: true }).first();
    await press(item);
    await fp.waitForTimeout(500);
    if (await fp.locator("[data-words-choice]").count()) {
      await shot(fp, "h-choice");
      await fp.locator("[data-words-choice]").getByRole("button", { name: "Go there" }).click();
    }
    await settle(fp, 800);
    check("h: a menu link goes to its page", /gratitude/.test(new URL(fp.url()).pathname), fp.url());
  }
  check("h: the switch was never paused", !(await paused()) && (await bar.isVisible()));
  await shot(fp, "h-arrived");
}

async function main() {
  await boot();
  console.log("server up at", BASE);
  const { chromium } = findPlaywright();
  const browser = await chromium.launch({ headless: true, executablePath: chromiumPath() });
  let failed = false;
  try {
    if (ARGV.includes("--explore")) {
      const F = await signIn(FOUNDER);
      const M = await signIn(MEMBER);
      fs.writeFileSync(path.join(OUT, "session.json"), JSON.stringify({ BASE, F, M, key: tokenKey() }));
      console.log("explore mode: server kept up; ctrl-c to stop");
      await new Promise(() => {});
    }
    for (const w of WIDTHS) await walk(browser, w);
  } catch (e) {
    failed = true;
    console.error("THE WALK STOPPED:", e?.stack || e);
  } finally {
    await browser.close().catch(() => {});
    if (!KEEP) await shutDown();
  }
  const bad = results.filter((r) => !r.ok);
  console.log(`
${results.length - bad.length} of ${results.length} assertions held`);
  process.exit(failed || bad.length > 0 ? 1 : 0);
}
main();
