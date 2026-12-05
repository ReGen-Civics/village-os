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
//   g  words that are not a message get the other note; "Ask for a change" opens Fixes & features with the words filled in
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
let child = null;
let db = null;
let pool = null;
let dataDir = null;
const secrets = { admin: `words-admin-${crypto.randomBytes(8).toString("hex")}`, auth: crypto.randomBytes(24).toString("hex") };

async function startServer({ scheduler }) {
  child = spawn(process.execPath, [path.join(ROOT, "dist/index.js")], {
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

async function boot() {
  const req = createRequire(path.join(ROOT, "x.js"));
  req("dotenv").config({ path: path.join(ROOT, ".env") });
  const { provisionTestDb, waitForPortFree } = await import(pathToFileURL(path.join(ROOT, "server/db/testDb.ts")).href);
  const mysql = req("mysql2/promise");
  const bcrypt = req("bcrypt");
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
}

// ── The browser ──────────────────────────────────────────────────────────────
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const COMPUTER = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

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
  page.on("request", (r) => {
    requestsTo[who].push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  return { ctx, page, who };
}

async function settle(page, ms = 600) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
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
  await stopServer();
  await pool.query("DELETE FROM `ui_word_changes`");
  await pool.query("DELETE FROM `notifications` WHERE `type` = 'words_live'");
  await startServer({ scheduler: false });
}

// ── The walk ─────────────────────────────────────────────────────────────────
const OLD_HEADING = "Quests coming soon";
const NEW_HEADING = "Quests are on their way";
const OLD_SENTENCE = "These are examples of the quests to come. Have one in mind?";
const NEW_SENTENCE = "Here is a taste of the quests we are making. Do you have one in mind?";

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
  await locator.scrollIntoViewIfNeeded();
  await press(locator);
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
    await mp.locator("[data-more-sheet]").waitFor();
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
  check("d: the member still reads the old words", (await heading(mp, OLD_HEADING).count()) === 1 && (await mp.getByText(OLD_SENTENCE, { exact: true }).count()) === 1);
  await shot(mp, "d-member-old-words");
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
