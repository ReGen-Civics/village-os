#!/usr/bin/env node
/**
 * BROWSER SMOKE FOR A RELEASE (19 Nov 2026).
 *
 * Release 1.3.27 shipped a page that crashed for every iOS Safari visitor of
 * /propose-a-role. The deploy's smoke only asked whether signed-out routes
 * answered something other than 404 or 5xx, and a page that answers 200 and
 * then throws in the browser passes that. This renders the pages in real
 * engines and fails on what a visitor would see:
 *
 *  - every key signed-out page in Chromium (desktop) and WebKit (an iPhone
 *    profile, the engine iOS Safari runs), failing on any uncaught page error,
 *    the app's crash screen, a crash report sent to /api/client-crash, a
 *    document status of 400 or more, or a page that drew nothing at all;
 *  - a role's own page on an iPhone 13 in each engine: its Apply whole on the
 *    first screen, and the element at its centre and corners the button
 *    itself, so the phone's tab bar is not over it;
 *  - the apply flow: /propose-a-role rendered, its form read, and an
 *    application sent from inside the page with a realistic long answer,
 *    flagged as a TEST so the server judges it fully and then mails nobody and
 *    lists it for no reviewer (server/lib/smokeTest.ts).
 *
 * Standalone against any URL: it needs Node 18+, the `playwright` package and
 * its browsers, nothing from this repository's install.
 *
 *   node scripts/browser-smoke.mjs --base-url https://staging.example.org
 *
 * Options (each also an environment variable):
 *   --base-url URL          SMOKE_BASE_URL      the deploy to test (required)
 *   --browsers a,b          SMOKE_BROWSERS      chromium,webkit (default both)
 *   --routes /a,/b          SMOKE_ROUTES        replaces the default page list
 *   --require-webkit        SMOKE_REQUIRE_WEBKIT=1   a WebKit that will not launch fails the run
 *   --require-apply         SMOKE_REQUIRE_APPLY=1    an apply flow that cannot run fails the run
 *   --skip-apply            SMOKE_SKIP_APPLY=1
 *   --require-garden        SMOKE_REQUIRE_GARDEN=1   the garden's doors step cannot be skipped
 *                           SMOKE_GARDEN_EMAIL, SMOKE_GARDEN_PASSWORD
 *                                               an admin of a village whose dial `platform.admin_garden` is ON:
 *                                               the smoke signs in as that admin, opens /admin and presses the
 *                                               middle of every place's painting. Without them the step is skipped
 *   --json FILE             SMOKE_JSON          also write the results as JSON
 *                           SMOKE_TEST_TOKEN    the server's token; without it the apply step is skipped
 *                           SMOKE_ENTRANCE_PASS the village's entrance pass (Admin, Integrations): every
 *                                               page is drawn past the portal entrance, as our own
 *                                               automation sees it, and nothing is recorded as a visitor
 *                           SMOKE_WHY_CHARS     length of the "why" answer (default 7500)
 *                           SMOKE_TIMEOUT_MS    per page (default 30000)
 *                           PLAYWRIGHT_MODULE   a path to the playwright package, when it is not resolvable
 *
 * Exit codes: 0 every check passed; 1 a page or the apply flow failed;
 * 2 bad usage or the base URL did not answer; 3 Playwright or a required
 * browser is missing.
 */
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";

/** The pages a signed-out visitor reaches first, the apply flow's among them. */
export const DEFAULT_ROUTES = [
  "/",
  "/roles",
  "/propose-a-role",
  "/steward",
  "/work-with-us",
  "/visit",
  "/stay",
  "/team",
  "/love-letter",
  "/master-plan",
  "/how-we-create",
  "/good-neighbor",
  "/co-creators-guide",
  "/investor",
  "/resident",
  "/prosperity",
  "/resident-rights",
  "/steward-rights",
  "/opportunities",
  "/governance/treasury",
  "/request-membership",
  "/login",
  "/register",
  "/forgot-password",
  "/welcome",
];

export const SMOKE_HEADER = "x-village-smoke-test";
export const SMOKE_DOMAIN = "@smoke.example.invalid";
/** The crash screen's words (client/src/components/ErrorBoundary.tsx). */
export const CRASH_WORDS = ["This page didn't load", "This page didn’t load"];

const EXIT = { ok: 0, failed: 1, usage: 2, missing: 3 };

export function parseArgs(argv, env = process.env) {
  const flag = (name) => argv.includes(`--${name}`);
  const value = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const list = (s) => String(s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return {
    baseUrl: String(value("base-url") ?? env.SMOKE_BASE_URL ?? "").replace(/\/+$/, ""),
    browsers: list(value("browsers") ?? env.SMOKE_BROWSERS ?? "chromium,webkit"),
    routes: value("routes") ?? env.SMOKE_ROUTES ? list(value("routes") ?? env.SMOKE_ROUTES) : DEFAULT_ROUTES,
    requireWebkit: flag("require-webkit") || env.SMOKE_REQUIRE_WEBKIT === "1",
    requireApply: flag("require-apply") || env.SMOKE_REQUIRE_APPLY === "1",
    skipApply: flag("skip-apply") || env.SMOKE_SKIP_APPLY === "1",
    requireGarden: flag("require-garden") || env.SMOKE_REQUIRE_GARDEN === "1",
    requireDictation: flag("require-dictation") || env.SMOKE_REQUIRE_DICTATION === "1",
    gardenAdmin: env.SMOKE_GARDEN_EMAIL && env.SMOKE_GARDEN_PASSWORD ? { email: env.SMOKE_GARDEN_EMAIL, password: env.SMOKE_GARDEN_PASSWORD } : null,
    json: value("json") ?? env.SMOKE_JSON ?? "",
    token: env.SMOKE_TEST_TOKEN ?? "",
    entrancePass: env.SMOKE_ENTRANCE_PASS ?? "",
    whyChars: Math.max(1, Number(env.SMOKE_WHY_CHARS ?? 7500) || 7500),
    timeoutMs: Math.max(5000, Number(env.SMOKE_TIMEOUT_MS ?? 30000) || 30000),
  };
}

/**
 * A long, ordinary answer: varied sentences, accents and one emoji, so a limit,
 * a column or an encoding that cannot hold a real person's words fails here.
 */
export function longAnswer(chars) {
  const sentences = [
    "I grew up two valleys over, where my grandmother kept bees and a seed library in a cedar chest.",
    "For eleven years I have coordinated volunteers for a watershed group, mostly on Saturdays and in the rain.",
    "María taught me to read a creek by its sound, and I still check the culverts after every storm.",
    "I keep careful notes, I answer messages within a day, and I say so early when I cannot do something.",
    "What draws me here is living near people who share the work of land, meals and children. 🌱",
    "I would bring a steady hand with schedules, a truck, and patience for long meetings that end in a decision.",
  ];
  let out = "";
  for (let i = 0; out.length < chars; i++) out += (out ? " " : "") + sentences[i % sentences.length];
  return out.slice(0, chars);
}

function loadPlaywright() {
  const here = createRequire(import.meta.url);
  if (process.env.PLAYWRIGHT_MODULE) {
    try {
      return here(path.resolve(process.env.PLAYWRIGHT_MODULE));
    } catch {
      return null;
    }
  }
  const from = [path.join(process.cwd(), "noop.js"), import.meta.url];
  try {
    from.push(path.join(execSync("npm root -g", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(), "noop.js"));
  } catch {
    /* no npm on PATH */
  }
  for (const f of from) {
    try {
      return createRequire(f)("playwright");
    } catch {
      /* next */
    }
  }
  return null;
}

/** Render one page and return what went wrong on it, or [] when nothing did. */
async function checkPage(context, url, timeoutMs) {
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (err) => problems.push(`uncaught error: ${String(err?.message ?? err).split("\n")[0].slice(0, 300)}`));
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === "/api/client-crash") problems.push(`the page sent a crash report: ${(req.postData() ?? "").slice(0, 300)}`);
  });
  // A built file the page asks for and the server does not have: a preload naming a chunk the build never wrote
  // (route-preload.js listed /assets/motion-*.js on every page, 24 Nov 2026), or a stale reference after a deploy.
  page.on("response", (res) => {
    const u = new URL(res.url());
    if (u.origin === new URL(url).origin && u.pathname.startsWith("/assets/") && res.status() >= 400) problems.push(`a built file is missing: HTTP ${res.status()} ${u.pathname}`);
  });
  const started = Date.now();
  try {
    const res = await page.goto(url, { waitUntil: "load", timeout: timeoutMs });
    if (!res) problems.push("no response");
    else if (res.status() >= 400) problems.push(`HTTP ${res.status()}`);
    await page.waitForLoadState("networkidle", { timeout: Math.min(15000, timeoutMs) }).catch(() => {});
    // Outside the portal entrance a visitor is given the entrance's files, and the shell's later pieces wait for a first
    // touch (client/src/lib/afterFirstView.ts). So the address is asked for its own files, and a key is pressed: a file
    // the build never wrote, and an error in a later piece, still show on every address.
    await page.evaluate(() => window.__routePreload?.(location.pathname));
    await page.keyboard.press("Shift");
    await page.waitForLoadState("networkidle", { timeout: Math.min(15000, timeoutMs) }).catch(() => {});
    // Lazy pages draw after their chunk arrives; give them a moment beyond the network going quiet.
    await page.waitForTimeout(750);
    const body = (await page.locator("body").innerText({ timeout: 5000 }).catch(() => "")) ?? "";
    if (CRASH_WORDS.some((w) => body.includes(w))) problems.push("the crash screen is showing");
    const drawn = await page.evaluate(() => (document.getElementById("root")?.childElementCount ?? document.body.childElementCount) > 0).catch(() => false);
    if (!drawn) problems.push("the page drew nothing");
  } catch (e) {
    problems.push(`did not load: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}`);
  }
  return { page, problems, ms: Date.now() - started };
}

/**
 * The portal entrance (shared/entrance.ts), passed the way a visitor passes it: the entrance draws in
 * front of /roles, and the visitor sends their name and an address. The smoke's address is the
 * reserved `.invalid` one and carries the smoke header, so the server keeps the entry as a TEST that
 * no list shows, and skips the human check a script cannot pass. The cookie it sets lives in this
 * browser context, so every later page in the context is past the entrance. A village that keeps
 * no entrance answers "none" and nothing is sent.
 */
export async function enterPortal(context, opts, engine) {
  // Carrying the village's pass, the smoke is our own automation: there is no entrance to walk.
  if (opts.entrancePass) return { status: "none", detail: "passed by the entrance pass header" };
  const page = await context.newPage();
  try {
    await page.goto(`${opts.baseUrl}/roles`, { waitUntil: "load", timeout: opts.timeoutMs });
    const read = await page.evaluate(() => fetch("/api/entrance").then(async (r) => ({ code: r.status, body: r.ok ? await r.json() : null })).catch(() => null));
    // A deploy from before the entrance has no such route, and so no entrance.
    if (read?.code === 404) return { status: "none", detail: "this deploy has no entrance" };
    const status = read?.body;
    if (!status) return { status: "failed", detail: "the entrance did not answer (/api/entrance)" };
    if (!status.required || status.entered) return { status: "none", detail: "the village keeps no entrance" };
    const drawn = await page.waitForSelector("[data-entrance] form", { state: "visible", timeout: Math.min(15000, opts.timeoutMs) }).then(() => true, () => false);
    if (!drawn) return { status: "failed", detail: "/roles drew no entrance for a visitor, while the village keeps one" };
    if (!opts.token) return { status: "failed", detail: "the village keeps an entrance and SMOKE_TEST_TOKEN is not set here, so the smoke cannot pass it as a test" };
    const email = `entrance-${Date.now().toString(36)}-${engine}${SMOKE_DOMAIN}`;
    const answer = await page.evaluate(
      async ({ email, header, token }) => {
        const res = await fetch("/api/entrance", { method: "POST", headers: { "content-type": "application/json", [header]: token }, body: JSON.stringify({ name: "Release Smoke", email, next: "/roles", locale: "en", website: "", shownAt: Date.now() - 10000 }) });
        return { status: res.status, body: await res.json().catch(() => ({})) };
      },
      { email, header: SMOKE_HEADER, token: opts.token },
    );
    if (answer.status !== 201) return { status: "failed", detail: `the entrance refused the smoke (${answer.status}): ${String(answer.body?.message ?? answer.body?.error ?? "").slice(0, 300)}` };
    if (answer.body?.next !== "/roles") return { status: "failed", detail: `the entrance would send the smoke to ${JSON.stringify(answer.body?.next)}, not back to /roles` };
    const after = await page.evaluate(() => fetch("/api/entrance").then((r) => (r.ok ? r.json() : null)).catch(() => null));
    if (!after?.entered) return { status: "failed", detail: "the entrance took the smoke and the device is still outside: the cookie did not hold" };
    // The keep-in-touch step, its own screen after the entry. A smoke answers No, so it never reaches a list.
    const kept = await page.evaluate(() => fetch("/api/entrance/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: "no", words: "release smoke" }) }).then((r) => r.status).catch(() => 0));
    // A deploy from before the step has no such route; anything else must take the answer.
    if (kept !== 200 && kept !== 404) return { status: "failed", detail: `the keep-in-touch step refused the smoke's answer (${kept})` };
    return { status: "passed", detail: "drew in front of /roles, let the smoke through, took its answer, and would send it back to /roles" };
  } catch (e) {
    return { status: "failed", detail: `the entrance did not load: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}` };
  } finally {
    await page.close();
  }
}

/*
 * DICTATION, IN A REAL BROWSER (the coordinator, 30 Nov 2026: the dictation checks lasting in CI, inside this job).
 * Only against a server the smoke booted itself (scripts/browser-smoke-local.mjs, --require-dictation): its
 * transcription is the smoke's stand-in (server/lib/voiceSmokeStub.ts), which answers fixed words and only the smoke's
 * own requests. Chromium gets a fake microphone playing a generated WAV, so the application's Name box must receive
 * the stand-in's words, and a silent take must be said as "no sound" where the runner has ffmpeg. WebKit has no fake
 * microphone in Playwright: what its box says after a press is logged and does not fail the run yet.
 */
export const VOICE_SMOKE_WORDS = "The smoke test heard you speak.";
const NO_SOUND = "We heard no sound in this recording";

/** A WAV of `seconds`: a 440 Hz tone, or digital silence. */
export function smokeWav(seconds, tone) {
  const rate = 48000;
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(tone ? Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000) : 0, 44 + i * 2);
  return buf;
}

/** One take in the application's Name box: press, speak `talkMs`, stop, and what the box got or said. */
async function dictateName(page, opts, talkMs) {
  const form = await page.evaluate(() => fetch("/api/open-proposals/form").then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const role = form?.roles?.[0]?.id;
  if (!form?.open || !role) return { status: "skipped", detail: "the apply form is closed or offers no role" };
  await page.goto(`${opts.baseUrl}/propose-a-role?role=${encodeURIComponent(role)}`, { waitUntil: "load", timeout: opts.timeoutMs });
  await page.locator("button[data-stone-next]").first().click({ timeout: opts.timeoutMs });
  const mic = page.locator("span:has(> #propose-name) button").first();
  await mic.waitFor({ state: "visible", timeout: opts.timeoutMs });
  await mic.hover().catch(() => undefined);
  await mic.click();
  await page.waitForTimeout(talkMs);
  const stop = page.locator('button[aria-pressed="true"]').first();
  if (await stop.count()) await stop.click();
  const until = Date.now() + 30000;
  for (;;) {
    const value = await page.inputValue("#propose-name").catch(() => "");
    const said = await page.evaluate(() => [...document.querySelectorAll("[data-mic-said]")].map((e) => e.textContent).join(" | "));
    if (value || (said && !/Writing your words down/.test(said)) || Date.now() > until) return { value, said };
    await page.waitForTimeout(200);
  }
}

export async function checkDictation(pw, opts, engine) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-dictation-"));
  const headers = { extraHTTPHeaders: { [SMOKE_HEADER]: opts.token } };
  const rows = [];
  try {
    if (engine === "chromium") {
      const hasFfmpeg = spawnSync("ffmpeg", ["-hide_banner", "-version"]).status === 0;
      for (const [name, tone] of [["speech", true], ["silent", false]]) {
        const wav = path.join(dir, `${name}.wav`);
        fs.writeFileSync(wav, smokeWav(8, tone));
        const browser = await pw.chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`] });
        try {
          const context = await browser.newContext({ ...headers, permissions: ["microphone"] });
          const e = await enterPortal(context, opts, engine);
          if (e.status === "failed") return { status: "failed", detail: `the entrance: ${e.detail}`, rows };
          const page = await context.newPage();
          await page.goto(`${opts.baseUrl}/roles`, { waitUntil: "load", timeout: opts.timeoutMs });
          const got = await dictateName(page, opts, 3000);
          if (got.status === "skipped") return { status: "skipped", detail: got.detail, rows };
          if (name === "speech") {
            const ok = got.value === VOICE_SMOKE_WORDS;
            rows.push({ take: name, ok, detail: ok ? "the Name box got the words" : `the Name box held ${JSON.stringify(got.value)} and said ${JSON.stringify(got.said)}` });
          } else if (!hasFfmpeg) {
            rows.push({ take: name, ok: true, detail: "skipped: no ffmpeg on this runner to read a take's level" });
          } else {
            const ok = !got.value && String(got.said).includes(NO_SOUND);
            rows.push({ take: name, ok, detail: ok ? "said no sound, and left the box empty" : `the Name box held ${JSON.stringify(got.value)} and said ${JSON.stringify(got.said)}` });
          }
        } finally {
          await browser.close();
        }
      }
      const bad = rows.filter((r) => !r.ok);
      return { status: bad.length ? "failed" : "passed", detail: rows.map((r) => `${r.take}: ${r.detail}`).join("; "), rows };
    }
    // WebKit: no fake microphone. Recorded, not judged: what the box says after a press.
    const browser = await pw.webkit.launch();
    try {
      const context = await browser.newContext(headers);
      await enterPortal(context, opts, engine);
      const page = await context.newPage();
      await page.goto(`${opts.baseUrl}/roles`, { waitUntil: "load", timeout: opts.timeoutMs });
      // A WebKit that can neither record nor listen draws no mic at all, which is the right answer there: say so.
      const canRecord = await page.evaluate(() => typeof MediaRecorder === "function" && typeof navigator.mediaDevices?.getUserMedia === "function");
      const canListen = await page.evaluate(() => "SpeechRecognition" in window || "webkitSpeechRecognition" in window);
      if (!canRecord && !canListen) return { status: "observed", detail: "this WebKit can neither record nor listen (no getUserMedia, no speech engine), so no mic is drawn", rows };
      const got = await dictateName(page, opts, 2000);
      return { status: "observed", detail: `recorder ${canRecord ? "yes" : "no"}, speech engine ${canListen ? "yes" : "no"}; the Name box held ${JSON.stringify(got.value ?? "")} and said ${JSON.stringify(got.said ?? got.detail ?? "")}`, rows };
    } finally {
      await browser.close();
    }
  } catch (e) {
    return { status: engine === "chromium" ? "failed" : "observed", detail: `the dictation check did not finish: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}`, rows };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The apply flow: the page, its form, and one TEST application sent from inside the page. */
async function checkApply(context, opts, engine) {
  const { page, problems, ms } = await checkPage(context, `${opts.baseUrl}/propose-a-role`, opts.timeoutMs);
  if (problems.length) {
    await page.close();
    return { status: "failed", detail: `the apply page: ${problems.join("; ")}`, ms };
  }
  const email = `release-${Date.now().toString(36)}-${engine}${SMOKE_DOMAIN}`;
  const outcome = await page.evaluate(
    async ({ email, why, header, token }) => {
      const form = await fetch("/api/open-proposals/form").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!form) return { status: "failed", detail: "the apply form did not load (/api/open-proposals/form)" };
      const roles = Array.isArray(form.roles) ? form.roles : [];
      // A role a plain application can take: no minimum commitment to answer, open now.
      const role = roles.find((r) => r && r.commitmentMin == null && !r.opensLater) ?? roles[0];
      if (!form.open || !role) return { status: "skipped", detail: form.open ? "the village offers no role to apply for" : "the apply form is closed" };
      const body = { name: "Release Smoke", email, roles: [{ roleId: role.id, note: "A release smoke test. Never a real application." }], why, aim: "Every page loads for every visitor, on every phone.", hp: "", locale: "en", about: { location: "nearby", experienceYears: 3, wouldLive: "later" },
        // Sending About you means the server judges all of it: two TEST references stand in for the background check's tick.
        references: [1, 2].map((n) => ({ name: `Test Reference ${n}`, how: "A release smoke test", contact: `test-reference-${n}@example.com` })) };
      const res = await fetch("/api/open-proposals", { method: "POST", headers: { "content-type": "application/json", [header]: token }, body: JSON.stringify(body) });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) return { status: "failed", detail: `the application was refused (${res.status}${answer.field ? `, ${answer.field}` : ""}): ${String(answer.error ?? "").slice(0, 300)}` };
      if (answer.test !== true) return { status: "failed", detail: "the server took the smoke application as a REAL one: its SMOKE_TEST_TOKEN is unset or differs, so it was kept and a confirmation was attempted" };
      return { status: "passed", detail: `sent for ${role.name ?? role.id}, ${why.length} characters in the why, judged and discarded by the server` };
    },
    { email, why: longAnswer(opts.whyChars), header: SMOKE_HEADER, token: opts.token },
  );
  // An error the send itself raised in the page counts too.
  if (outcome.status === "passed" && problems.length) outcome.status = "failed";
  await page.close();
  return { ...outcome, ms };
}

/** The phone the role page's Apply is measured on: 390x664 of page under Safari's own chrome, as the lead's iPhone 13. */
export const PHONE = "iPhone 13";

/**
 * Where a role page's Apply sits, read inside the page: its box, the screen, and what the browser would hit at the
 * button's centre and at each of its corners. `elementFromPoint` is the honest test for "nothing covers it": the
 * phone's fixed tab bar, a sticky bar or a toast over the button is what it returns, where the box alone says "on the
 * screen".
 */
export function applyBoxProblems(m) {
  if (!m) return ["no Apply was drawn"];
  const out = [];
  const box = `top ${m.top}, bottom ${m.bottom}, left ${m.left}, right ${m.right} in a ${m.vw}x${m.vh} screen`;
  if (m.top < 0 || m.left < 0 || m.bottom > m.vh || m.right > m.vw) out.push(`the Apply is not whole on the first screen (${box})`);
  if (m.covered) out.push(`something covers the Apply: ${m.hit || "nothing at all"} (${box})`);
  if (m.inBar) out.push("the Apply on the first screen is the bar along the foot, so the act in the flow is off the first screen");
  return out;
}

/**
 * A role's own page on a phone (the lead, after 1.3.42): Apply whole on the first screen and nothing over it. 1.3.42
 * drew it under the one-minute goal with its top edge at 606 of 664, behind the tab bar, and a box check alone that
 * ignored the tab bar passed it. It tries the roles the apply form offers, by id (/roles/<id> is a role's address too,
 * shared/roleSlug.ts), and measures the first one whose page offers Apply.
 */
/**
 * Measure the first Apply a reader can press, inside the page: its box, the screen, and what the browser hits at its
 * centre and corners. `scope` is a selector to look inside (one role's card on /roles), or null for the whole page
 * scrolled to the top (a role's own page).
 */
function measureApply(page, scope = null) {
  return page.evaluate((scope) => {
    if (scope === null) window.scrollTo(0, 0);
    const root = scope ? document.querySelector(scope) : document;
    if (!root) return null;
    const el = Array.from(root.querySelectorAll("[data-apply-role]")).find((e) => !e.closest("[inert]") && !e.closest("[hidden]") && e.getClientRects().length > 0);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const name = (n) => (n ? `<${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}${n.getAttribute("class") ? ` class="${String(n.getAttribute("class")).slice(0, 80)}"` : ""}>` : "");
    const r = (x) => Math.round(x);
    // The centre, and each corner two pixels in: a tab bar over the button's lower edge leaves the centre clear.
    const points = [
      ["centre", b.left + b.width / 2, b.top + b.height / 2],
      ["top left", b.left + 2, b.top + 2],
      ["top right", b.right - 2, b.top + 2],
      ["bottom left", b.left + 2, b.bottom - 2],
      ["bottom right", b.right - 2, b.bottom - 2],
    ];
    let covered = false;
    let hit = "";
    for (const [where, x, y] of points) {
      const n = document.elementFromPoint(x, y);
      if (n && (n === el || el.contains(n))) continue;
      covered = true;
      const bar = n?.closest("nav, [role=navigation]");
      hit = `${name(n) || "nothing"}${bar && bar !== n ? ` inside ${name(bar)}${bar.getAttribute("aria-label") ? ` "${bar.getAttribute("aria-label")}"` : ""}` : ""} at its ${where}`;
      break;
    }
    return { top: r(b.top), bottom: r(b.bottom), left: r(b.left), right: r(b.right), vw: window.innerWidth, vh: window.innerHeight, covered, hit, inBar: !!el.closest("[data-phone-apply-bar]") };
  }, scope);
}

async function checkRoleApply(context, opts) {
  const { page, problems, ms } = await checkPage(context, `${opts.baseUrl}/roles`, opts.timeoutMs);
  try {
    if (problems.length) return { status: "failed", detail: `the roles page: ${problems.join("; ")}`, ms };
    const ids = await page.evaluate(async () => {
      const form = await fetch("/api/open-proposals/form").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      return (Array.isArray(form?.roles) ? form.roles : []).map((r) => (r && typeof r.id === "string" ? r.id : "")).filter(Boolean).slice(0, 4);
    });
    if (!ids.length) return { status: "skipped", detail: "the village offers no role to apply for", ms };
    for (const id of ids) {
      const route = `/roles/${encodeURIComponent(id)}`;
      await page.goto(`${opts.baseUrl}${route}`, { waitUntil: "load", timeout: opts.timeoutMs });
      const shown = await page.waitForSelector("[data-apply-role]", { state: "visible", timeout: Math.min(15000, opts.timeoutMs) }).then(() => true, () => false);
      if (!shown) continue;
      // The card's words arrive after it mounts, and the bar decides on the next frame.
      await page.waitForLoadState("networkidle", { timeout: Math.min(15000, opts.timeoutMs) }).catch(() => {});
      await page.waitForTimeout(750);
      const m = await measureApply(page);
      const bad = [...problems, ...applyBoxProblems(m)];
      if (bad.length) return { status: "failed", detail: `${route}: ${bad.join("; ")}`, box: m, ms };
      return { status: "passed", detail: `${route}: Apply whole at ${m.top} to ${m.bottom} of ${m.vh}, nothing over it`, box: m, ms };
    }
    return { status: "failed", detail: `none of ${ids.length} role page(s) drew an Apply (${ids.join(", ")})`, ms };
  } catch (e) {
    return { status: "failed", detail: `the role page did not load: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}`, ms };
  } finally {
    await page.close();
  }
}

/**
 * /roles itself on a phone (the lead, 21 Nov 2026: the full role cards are back on /roles). The first founding role's
 * "Read the card" opens its full card inside its own frame and brings it into view; that card's Apply must then be
 * whole on the screen with nothing over it, as on the role's own page.
 */
/**
 * WAIT FOR THE OPENED CARD'S SCROLL TO END (30 Nov 2026). Opening a card on /roles scrolls it into view smoothly
 * (FoundingTeam), and a fixed wait measured WebKit mid-scroll or before it began: five runs drew the card's Apply at
 * 1692 of a 664 screen while the same head passed at 225 on another run. This waits, inside the page, until the card's
 * top is in the upper half of the screen and the page has held still for five frames, or the time is up, and says how
 * the page moved, so a failure tells "never scrolled", "still scrolling" and "stopped short" apart.
 */
export function waitForCardScroll(page, scope, startY, limitMs = 6000) {
  return page.evaluate(
    async ({ scope, startY, limitMs }) => {
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
      const begun = performance.now();
      let last = window.scrollY;
      let still = 0;
      let moved = false;
      let top = null;
      for (;;) {
        await frame();
        const y = window.scrollY;
        if (y !== startY) moved = true;
        still = y === last ? still + 1 : 0;
        last = y;
        const card = document.querySelector(scope);
        top = card ? Math.round(card.getBoundingClientRect().top) : null;
        const inView = top !== null && top >= 0 && top < window.innerHeight / 2;
        const ms = Math.round(performance.now() - begun);
        if ((inView && still >= 5) || ms >= limitMs) return { startY: Math.round(startY), y: Math.round(y), moved, still, top, inView, ms };
      }
    },
    { scope, startY, limitMs },
  );
}

/** How the page moved while the opened card was brought into view, in words, for the line the run prints. */
export function cardScrollWords(s) {
  if (!s) return "the scroll was not read";
  const how = !s.moved ? `the page never scrolled (it stayed at ${s.startY})` : s.still < 5 ? `the page was still scrolling after ${s.ms} ms (from ${s.startY}, now at ${s.y})` : `the page scrolled from ${s.startY} to ${s.y}`;
  const card = s.top === null ? "the card was not found" : s.inView ? `the card's top at ${s.top}` : `the card's top at ${s.top}, outside the upper half`;
  return `${how}; ${card}; read after ${s.ms} ms`;
}

async function checkRolesListApply(context, opts) {
  const { page, problems, ms } = await checkPage(context, `${opts.baseUrl}/roles`, opts.timeoutMs);
  try {
    if (problems.length) return { status: "failed", detail: `the roles page: ${problems.join("; ")}`, ms };
    const open = page.locator("[data-founding-role]").first();
    if ((await open.count()) === 0) return { status: "skipped", detail: "the village features no founding role on /roles", ms };
    const id = await open.getAttribute("data-founding-role");
    const startY = await page.evaluate(() => window.scrollY);
    await open.click();
    const scope = `[data-role-frame="${id}"] [data-full-role-card]`;
    const shown = await page.waitForSelector(`${scope} [data-apply-role]`, { state: "visible", timeout: Math.min(15000, opts.timeoutMs) }).then(() => true, () => false);
    if (!shown) return { status: "failed", detail: `/roles: the card opened from "${id}" drew no Apply inside its frame`, ms };
    // The page scrolls the opened card into view; wait for that scroll to end, then give the bar its next frame.
    await page.waitForLoadState("networkidle", { timeout: Math.min(15000, opts.timeoutMs) }).catch(() => {});
    const scroll = await waitForCardScroll(page, "[data-founding-card-slot]", startY).catch(() => null);
    await page.waitForTimeout(200);
    const m = await measureApply(page, scope);
    const bad = [...problems, ...applyBoxProblems(m)];
    if (bad.length) return { status: "failed", detail: `/roles, ${id}: ${bad.join("; ")}; ${cardScrollWords(scroll)}`, box: m, scroll, ms };
    return { status: "passed", detail: `/roles, ${id}: Apply whole at ${m.top} to ${m.bottom} of ${m.vh} in its opened card, nothing over it; ${cardScrollWords(scroll)}`, box: m, scroll, ms };
  } catch (e) {
    return { status: "failed", detail: `/roles did not open a card: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}`, ms };
  } finally {
    await page.close();
  }
}

/**
 * The entrance's first screen on a phone, over the village's video (1.3.77): "Come in" must sit whole above the tab
 * bar with nothing over it, and after it the focused field must sit below the sticky header and above the bar. On an
 * iPhone 13 the door sat at 580 to 624 of 664 with the bar from 599, so a tap on its centre hit the bar, and the field
 * Come in focused scrolled up under the header. `m` is what `measureEntranceDoor` read; null means it was not drawn.
 */
export function entranceDoorProblems(m) {
  if (!m) return ["no Come in was drawn"];
  const out = [];
  const d = m.door;
  const box = `door ${d.top} to ${d.bottom} of ${m.vh}, tab bar from ${m.barTop ?? "none"}`;
  if (d.top < m.headerBottom || d.bottom > m.vh) out.push(`Come in is not whole on the first screen (${box})`);
  if (m.barTop !== null && d.bottom > m.barTop) out.push(`Come in runs under the tab bar (${box})`);
  if (d.covered) out.push(`something covers Come in: ${d.hit} (${box})`);
  if (m.field) {
    const f = m.field;
    const where = `field ${f.top} to ${f.bottom}, header to ${m.headerBottom}, tab bar from ${m.barTop ?? "none"}`;
    if (f.name !== "name") out.push(`Come in left the focus on ${JSON.stringify(f.name)}, not the name field`);
    if (f.top < m.headerBottom) out.push(`the focused field is under the sticky header (${where})`);
    if (m.barTop !== null && f.bottom > m.barTop) out.push(`the focused field is under the tab bar (${where})`);
    if (f.covered) out.push(`something covers the focused field: ${f.hit} (${where})`);
  }
  return out;
}

/** Read the door, the bars and, after Come in, the focused field, inside the page. `after` measures the field. The nightly rehearsal reads it too (scripts/rehearsal/entrance.mjs). */
export function measureEntranceDoor(page, after = false) {
  return page.evaluate((after) => {
    const name = (n) => (n ? `<${n.tagName.toLowerCase()}${n.getAttribute("class") ? ` class="${String(n.getAttribute("class")).slice(0, 60)}"` : ""}>` : "nothing");
    const r = (x) => Math.round(x);
    const hits = (el) => {
      const b = el.getBoundingClientRect();
      // Corners sampled inside the element's rounding: a browser does not hit a rounded box outside its curve.
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      const k = Math.min(b.height / 2, 2 + radius * 0.3);
      const pts = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + k, b.top + k], [b.right - k, b.top + k], [b.left + k, b.bottom - k], [b.right - k, b.bottom - k]];
      for (const [x, y] of pts) {
        const n = document.elementFromPoint(x, y);
        if (n && (n === el || el.contains(n))) continue;
        return { covered: true, hit: `${name(n)} at ${r(x)},${r(y)}` };
      }
      return { covered: false, hit: "" };
    };
    const bar = document.querySelector("[data-mobile-tabbar]");
    const barBox = bar && bar.getClientRects().length ? bar.getBoundingClientRect() : null;
    const header = document.querySelector("header.sticky, body header");
    const headerBottom = header ? r(Math.max(0, header.getBoundingClientRect().bottom)) : 0;
    const door = document.querySelector("[data-entrance-come-in]");
    if (!door) return null;
    const db = door.getBoundingClientRect();
    const out = { vh: window.innerHeight, barTop: barBox ? r(barBox.top) : null, headerBottom, door: { top: r(db.top), bottom: r(db.bottom), ...hits(door) }, field: null };
    if (after) {
      const f = document.activeElement;
      if (f && f !== document.body) {
        const fb = f.getBoundingClientRect();
        out.field = { name: f.getAttribute("name"), top: r(fb.top), bottom: r(fb.bottom), ...hits(f) };
      } else out.field = { name: null, top: 0, bottom: 0, covered: false, hit: "" };
    }
    return out;
  }, after);
}

/** The door and the field on the phone, for a visitor who has not entered. Skipped where the village sets no video. */
async function checkEntranceDoor(context, opts) {
  const page = await context.newPage();
  try {
    await page.goto(`${opts.baseUrl}/roles`, { waitUntil: "load", timeout: opts.timeoutMs });
    const shown = await page.waitForSelector("[data-entrance-come-in]", { state: "visible", timeout: Math.min(15000, opts.timeoutMs) }).then(() => true, () => false);
    if (!shown) return { status: "skipped", detail: "no first screen of video here (the village sets no entrance video, or keeps no entrance)" };
    await page.waitForTimeout(750);
    const before = await measureEntranceDoor(page);
    const first = entranceDoorProblems(before);
    if (first.length) return { status: "failed", detail: first.join("; "), box: before };
    await page.locator("[data-entrance-come-in]").click();
    await page.waitForTimeout(1500);
    const after = await measureEntranceDoor(page, true);
    // The door has scrolled away by now, so only the field's problems count from this reading.
    const bad = entranceDoorProblems({ ...after, door: before.door, vh: before.vh, barTop: after.barTop, headerBottom: after.headerBottom });
    if (bad.length) return { status: "failed", detail: bad.join("; "), box: after };
    return { status: "passed", detail: `Come in at ${before.door.top} to ${before.door.bottom} of ${before.vh}, above the tab bar (${before.barTop ?? "none"}); the name field then at ${after.field.top} to ${after.field.bottom}, below the header (${after.headerBottom})` };
  } catch (e) {
    return { status: "failed", detail: `the entrance did not load: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}` };
  } finally {
    await page.close();
  }
}

/** One of shared/'s own files as text, or null when this checkout does not carry it. */
function readShared(name) {
  try {
    return fs.readFileSync(new URL(`../shared/${name}`, import.meta.url), "utf8");
  } catch {
    return null;
  }
}

/**
 * The garden's places, read from shared/gardenArt.ts's own GARDEN_PLACE_KEYS so the count follows the list
 * (twelve on 30 Nov 2026, the Watchtower the newest). The smoke runs as plain node and cannot import the .ts.
 */
export function gardenPlaceKeys(src = readShared("gardenArt.ts")) {
  // A checkout that carries only the scripts (a village's deploy runs the smoke from one) has no shared/: no list, no count.
  if (src === null) return null;
  const m = /GARDEN_PLACE_KEYS\s*=\s*\[([^\]]*)\]/.exec(src);
  if (!m) throw new Error("browser-smoke: GARDEN_PLACE_KEYS was not found in shared/gardenArt.ts");
  return [...m[1].matchAll(/"([a-z][a-z0-9_-]*)"/g)].map((k) => k[1]);
}

/** The grounds against the list: a place the list names and the grounds did not draw, and one drawn the list does not name. */
export function gardenCount(drawn, expected) {
  const have = new Set(drawn);
  return { missing: expected.filter((k) => !have.has(k)), unknown: [...have].filter((k) => !expected.includes(k)) };
}

/**
 * WHERE A PRESS LANDED, ONCE THE PLACE HAS FINISHED GOING THERE (30 Nov 2026). A place may land on its bare
 * address and then send itself on (the Greenhouse goes to ?place=greenhouse, then to &view=shelf). Read as soon
 * as the address left the grounds, the door is recorded half-way, and the next goto back to the grounds is cut
 * off by the place's own redirect: WebKit at 1280, "Navigation to /admin is interrupted by another navigation to
 * /admin?place=greenhouse&view=shelf" (#2039's first run). So the address is read again until it has stood still
 * for `quietMs` and the network is quiet, within `capMs`.
 */
export async function settledAddress(page, { quietMs = 750, capMs = 10000 } = {}) {
  const here = () => page.evaluate(() => window.location.pathname + window.location.search);
  const until = Date.now() + capMs;
  let last = await here().catch(() => null);
  for (;;) {
    await page.waitForLoadState("networkidle", { timeout: Math.max(1, until - Date.now()) }).catch(() => {});
    await page.waitForTimeout(quietMs);
    const now = await here().catch(() => null);
    if ((now !== null && now === last) || Date.now() >= until) return now ?? last;
    last = now;
  }
}

/**
 * A locator's box once it has stopped moving: two readings 150 ms apart that agree within a pixel, read for at most
 * about three seconds (then the last reading). A layout that is still settling moves a target between the reading and
 * the press, so a press aimed at the first reading can land beside the target.
 */
async function settledBox(page, locator) {
  let last = await locator.boundingBox();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(150);
    const now = await locator.boundingBox();
    if (last && now && Math.abs(now.x - last.x) < 1 && Math.abs(now.y - last.y) < 1 && Math.abs(now.width - last.width) < 1 && Math.abs(now.height - last.height) < 1) return now;
    last = now ?? last;
  }
  return last;
}

/** The two window sizes the garden's painted places are laid out at on a desk. */
export const GARDEN_WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
];

/**
 * EVERY PAINTING OPENS ITS PLACE. A village with the garden's dial on draws /admin as the grounds: one painted
 * place per area. Signed in as the village's admin the way a person is (the sign-in card, then the grounds), for
 * each place the mouse moves to the middle of its painting, which opens the place's quick row, and presses there.
 * The press must take the page away from the grounds' address (a place opens its first view or page by the address,
 * or is a link). A place that is closed to this admin draws no door and is counted, not pressed.
 *
 * Returns { status, detail, rows: [{ width, place, ok, to | why }] }.
 */
export async function checkGardenDoors(browser, opts, profileFor = (vp) => ({ viewport: vp }), engine = "chromium", expected = undefined) {
  if (!opts.gardenAdmin) {
    return { status: opts.requireGarden ? "failed" : "skipped", detail: "no admin was given (SMOKE_GARDEN_EMAIL, SMOKE_GARDEN_PASSWORD), so there is no garden to sign in to", rows: [] };
  }
  // Read the list only once a garden will really be walked, and walk without the count when this checkout has no list.
  if (expected === undefined) expected = gardenPlaceKeys();
  const rows = [];
  for (const vp of GARDEN_WIDTHS) {
    const context = await browser.newContext(profileFor(vp));
    // A village that keeps its portal entrance keeps it in front of /admin too: pass it as every other step does.
    const entered = await enterPortal(context, opts, engine);
    if (entered.status === "failed") {
      rows.push({ width: vp.width, place: "(entrance)", ok: false, why: entered.detail });
      await context.close();
      continue;
    }
    const page = await context.newPage();
    page.setDefaultTimeout(Math.max(20000, opts.timeoutMs));
    const here = () => page.evaluate(() => window.location.pathname + window.location.search);
    try {
      await page.goto(`${opts.baseUrl}/admin`, { waitUntil: "load" });
      await page.locator('input[autocomplete="username"]').fill(opts.gardenAdmin.email);
      await page.locator('input[autocomplete="current-password"]').fill(opts.gardenAdmin.password);
      await page.locator('form button[type="submit"]').click();
      const drawn = await page.waitForSelector("[data-place]", { state: "visible" }).then(() => true, () => false);
      if (!drawn) {
        rows.push({ width: vp.width, place: "(grounds)", ok: false, why: "signed in, and /admin drew no place: the dial is off for this village, or the garden did not load" });
        continue;
      }
      await page.waitForLoadState("networkidle").catch(() => {});
      const grounds = await here();
      const keys = await page.evaluate(() => [...document.querySelectorAll(".gd-place[data-place]")].map((el) => ({ key: el.getAttribute("data-place"), closed: el.classList.contains("gd-closed") })));
      // Every place the list names is drawn, open or closed, and nothing else: a place that went missing is never pressed.
      const count = expected ? gardenCount(keys.map((k) => k.key), expected) : { missing: [], unknown: [] };
      for (const k of count.missing) rows.push({ width: vp.width, place: k, ok: false, why: `the grounds drew no place "${k}", and shared/gardenArt.ts names ${expected.length}` });
      for (const k of count.unknown) rows.push({ width: vp.width, place: k, ok: false, why: `the grounds drew a place "${k}" that GARDEN_PLACE_KEYS does not name` });
      const seen = new Set();
      for (const { key, closed } of keys) {
        if (seen.has(key)) continue;
        seen.add(key);
        if (closed) {
          rows.push({ width: vp.width, place: key, ok: true, to: "closed to this admin, not pressed" });
          continue;
        }
        await page.mouse.move(2, 2);
        if ((await here()) !== grounds) await page.goto(`${opts.baseUrl}${grounds}`, { waitUntil: "load" });
        const door = page.locator(`.gd-place[data-place="${key}"]`).first();
        await door.waitFor({ state: "visible" });
        const sprite = door.locator(".gd-sprite").first();
        if (!(await sprite.count())) {
          rows.push({ width: vp.width, place: key, ok: false, why: "the place drew no .gd-sprite (its art did not load, or it drew its fallback), so there is no painting to press" });
          continue;
        }
        await sprite.scrollIntoViewIfNeeded();
        // Aim where the door IS when the press lands, the way a person does. The grounds can still be settling (the strip
        // under the map fills in after its read, and the map resizes), and a press aimed at an earlier box lands in the gap
        // between places: on main that read as a door that would not open (8 to 10 Dec 2026, a different place each time).
        const box = await settledBox(page, sprite);
        let x = box.x + box.width / 2;
        let y = box.y + box.height / 2;
        if (x < 0 || y < 0 || x > vp.width || y > vp.height) {
          rows.push({ width: vp.width, place: key, ok: false, why: `the painting's middle (${x.toFixed(0)}, ${y.toFixed(0)}) is outside the ${vp.width}x${vp.height} window` });
          continue;
        }
        await page.mouse.move(x, y);
        await page.waitForTimeout(250);
        // Hovering opens the place's quick row. If the painting moved under the pointer, aim again at its new middle once.
        const hovered = await settledBox(page, sprite);
        if (Math.abs(hovered.x + hovered.width / 2 - x) > 2 || Math.abs(hovered.y + hovered.height / 2 - y) > 2) {
          x = hovered.x + hovered.width / 2;
          y = hovered.y + hovered.height / 2;
          await page.mouse.move(x, y);
          await page.waitForTimeout(250);
        }
        // What stood at the press: the place it belongs to, and when it is no place's door, the element and its parents, so a
        // failure in CI names what covered the door (a font or a dated line can move the layout there and not here).
        const { top, hit } = await page.evaluate(({ x, y }) => {
          const n = document.elementFromPoint(x, y);
          const chain = [];
          for (let e = n; e && chain.length < 5; e = e.parentElement) {
            const cls = String(e.getAttribute("class") ?? "").slice(0, 60);
            const data = [...e.attributes].filter((a) => a.name.startsWith("data-")).map((a) => a.name).join(" ");
            chain.push(`<${e.tagName.toLowerCase()}${cls ? ` class="${cls}"` : ""}${data ? ` ${data}` : ""}>`);
          }
          return { top: n?.closest(".gd-place")?.getAttribute("data-place") ?? null, hit: chain.join(" in ") || "nothing" };
        }, { x, y });
        await page.mouse.down();
        await page.mouse.up();
        const went = await page.waitForFunction((from) => window.location.pathname + window.location.search !== from, grounds, { timeout: 5000 }).then(() => true, () => false);
        if (!went) rows.push({ width: vp.width, place: key, ok: false, why: `the press at (${x.toFixed(0)}, ${y.toFixed(0)}) did not leave the grounds (${grounds}); what stood there was ${top ? "the place " + top : `no place's door: ${hit}`}` });
        // Recorded where the place finished going, so the next goto never races its redirect (settledAddress).
        else rows.push({ width: vp.width, place: key, ok: true, to: await settledAddress(page) });
      }
    } catch (e) {
      rows.push({ width: vp.width, place: "(page)", ok: false, why: String(e?.message ?? e).split("\n")[0].slice(0, 300) });
    } finally {
      await context.close();
    }
  }
  const bad = rows.filter((r) => !r.ok);
  const pressed = rows.filter((r) => r.ok && !/^closed/.test(r.to ?? "")).length;
  return {
    status: bad.length ? "failed" : "passed",
    detail: bad.length
      ? bad.map((r) => `${r.width} ${r.place}: ${r.why}`).join("; ")
      : `${expected ? `all ${expected.length}` : "every"} places drawn at each width; ${pressed} presses opened their place, at ${GARDEN_WIDTHS.map((v) => v.width).join(" and ")} wide`,
    rows,
  };
}

/** A phone, and the least share of its first screen a room must have (the coordinator, 23 Dec 2026). */
export const GARDEN_PHONE = { width: 390, height: 844 };
export const GARDEN_ROOM_SHARE = 0.65;
/** The places whose every room is measured: the two that were worst, 5% and 12% of the first screen (23 Dec 2026). */
export const GARDEN_PHONE_PLACES = ["hall", "tower"];

/** The old rooms a place holds, from Admin's own table of tabs (shared/adminTabs.ts). Null where a checkout has no shared/. */
export function gardenRoomsOf(place, src = readShared("adminTabs.ts")) {
  if (src === null) return null;
  const tabs = [...src.matchAll(/entry\("([a-z0-9-]+)", "[a-z]+", "([a-z]+)"/g)].filter((m) => m[2] === place).map((m) => m[1]);
  if (!tabs.length) throw new Error(`browser-smoke: no room of the ${place} was found in shared/adminTabs.ts`);
  return tabs;
}

/** The share of the first screen a room has: what is left of it under the room's top and above the bar at the foot. PURE. */
export function roomShare({ top, foot, height }) {
  return Math.max(0, height - foot - Math.max(0, top)) / height;
}

/**
 * ON A PHONE A ROOM IS THE ROOM. Signed in as the village's admin at 390 by 844, every place is opened by its address and
 * every room of the Hall and the Tower, and where the open room begins on the first screen is read: what stands over it
 * (the header, the row of rooms, the place's side tools) and the bar at the foot are what it does not have. A room with
 * less than GARDEN_ROOM_SHARE of the screen fails by name, and so does one that arrives already scrolled.
 *
 * Returns { status, detail, rows: [{ address, ok, share, top, foot | why }] }.
 */
export async function checkGardenPhone(browser, opts, profile = { viewport: GARDEN_PHONE, hasTouch: true, isMobile: true }, addresses = undefined) {
  if (!opts.gardenAdmin) return { status: opts.requireGarden ? "failed" : "skipped", detail: "no admin was given (SMOKE_GARDEN_EMAIL, SMOKE_GARDEN_PASSWORD), so there is no garden to sign in to", rows: [] };
  const rooms = addresses ?? [
    ...(gardenPlaceKeys() ?? []).map((k) => `/admin?place=${k}`),
    ...GARDEN_PHONE_PLACES.flatMap((p) => (gardenRoomsOf(p) ?? []).map((tab) => `/admin?tab=${tab}`)),
  ];
  const rows = [];
  const context = await browser.newContext(profile);
  try {
    const entered = await enterPortal(context, opts);
    if (entered.status === "failed") return { status: "failed", detail: entered.detail, rows };
    const page = await context.newPage();
    page.setDefaultTimeout(Math.max(20000, opts.timeoutMs));
    await page.goto(`${opts.baseUrl}/admin`, { waitUntil: "load" });
    await page.locator('input[autocomplete="username"]').fill(opts.gardenAdmin.email);
    await page.locator('input[autocomplete="current-password"]').fill(opts.gardenAdmin.password);
    await page.locator('form button[type="submit"]').click();
    await page.waitForSelector("[data-garden-home]", { state: "visible" });
    for (const address of rooms) {
      await page.goto(`${opts.baseUrl}${address}`, { waitUntil: "load" });
      const drawn = await page.waitForSelector("[data-place-page], [data-garden-pages]", { state: "visible" }).then(() => true, () => false);
      if (!drawn) {
        rows.push({ address, ok: false, why: "no room was drawn there" });
        continue;
      }
      await settledAddress(page, { quietMs: 400, capMs: 6000 });
      const at = await page.evaluate(() => {
        const room = document.querySelector("[data-place-page], [data-garden-pages]").getBoundingClientRect();
        const bar = document.querySelector("[data-kit-foot]")?.getBoundingClientRect();
        return { top: Math.round(room.top + window.scrollY), foot: bar && bar.height > 0 ? Math.round(window.innerHeight - bar.top) : 0, height: window.innerHeight, scrolled: Math.round(window.scrollY) };
      });
      const share = roomShare(at);
      const why = [
        ...(share < GARDEN_ROOM_SHARE ? [`the room has ${Math.round(share * 100)}% of the first screen (it starts at ${at.top} px and ${at.foot} px stand at the foot), and it must have ${GARDEN_ROOM_SHARE * 100}%`] : []),
        ...(at.scrolled > 0 ? [`the page arrived ${at.scrolled} px down`] : []),
      ].join("; ");
      rows.push({ address, ok: !why, share, top: at.top, foot: at.foot, ...(why ? { why } : {}) });
    }
  } catch (e) {
    rows.push({ address: "(page)", ok: false, why: String(e?.message ?? e).split("\n")[0].slice(0, 300) });
  } finally {
    await context.close();
  }
  const bad = rows.filter((r) => !r.ok);
  const least = rows.filter((r) => typeof r.share === "number").sort((a, b) => a.share - b.share)[0];
  return {
    status: bad.length || !rows.length ? "failed" : "passed",
    detail: bad.length ? bad.map((r) => `${r.address}: ${r.why}`).join("; ") : `${rows.length} rooms at ${GARDEN_PHONE.width} by ${GARDEN_PHONE.height}; the least has ${Math.round((least?.share ?? 0) * 100)}% of the first screen (${least?.address})`,
    rows,
  };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const opts = parseArgs(argv, env);
  const log = (s) => console.log(`browser-smoke: ${s}`);
  if (!/^https?:\/\//.test(opts.baseUrl)) {
    console.error("browser-smoke: give the deploy to test, --base-url https://... or SMOKE_BASE_URL.");
    return EXIT.usage;
  }
  try {
    const res = await fetch(`${opts.baseUrl}/health`, { signal: AbortSignal.timeout(15000) });
    if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    console.error(`browser-smoke: ${opts.baseUrl}/health did not answer (${e?.message ?? e}).`);
    return EXIT.usage;
  }
  const pw = loadPlaywright();
  if (!pw) {
    console.error("browser-smoke: the playwright package is not installed. `npm i -g playwright` (or set PLAYWRIGHT_MODULE), then `npx playwright install --with-deps chromium webkit`.");
    return EXIT.missing;
  }

  const results = { baseUrl: opts.baseUrl, startedAt: new Date().toISOString(), engines: [], pages: [], entrance: [], apply: [], rolePage: [], entranceDoor: [], gardenDoors: [], gardenPhone: [], dictation: [] };
  let failed = false;
  let ran = 0;
  for (const engine of opts.browsers) {
    const type = pw[engine];
    if (!type) {
      console.error(`browser-smoke: unknown browser "${engine}" (chromium, webkit, firefox).`);
      return EXIT.usage;
    }
    let browser;
    try {
      browser = await type.launch();
    } catch (e) {
      const why = String(e?.message ?? e).split("\n")[0];
      if (engine === "webkit" && !opts.requireWebkit) {
        log(`webkit: SKIPPED, it would not launch here (${why}). Install it with \`npx playwright install --with-deps webkit\`; CI passes --require-webkit.`);
        results.engines.push({ engine, status: "skipped", why });
        continue;
      }
      console.error(`browser-smoke: ${engine} would not launch (${why}).`);
      results.engines.push({ engine, status: "missing", why });
      writeJson(opts.json, results);
      return EXIT.missing;
    }
    ran++;
    const passHeaders = opts.entrancePass ? { extraHTTPHeaders: { "x-entrance-pass": opts.entrancePass } } : {};
    const profile = engine === "webkit" ? { ...pw.devices["iPhone 14"], ...passHeaders } : { viewport: { width: 1280, height: 800 }, ...passHeaders };
    const label = engine === "webkit" ? `webkit (iPhone 14, WebKit ${browser.version()})` : `${engine} ${browser.version()}`;
    results.engines.push({ engine, status: "ran", version: browser.version() });
    log(`${label}: ${opts.routes.length} page(s)`);
    for (const route of opts.routes) {
      const context = await browser.newContext(profile);
      const { page, problems, ms } = await checkPage(context, `${opts.baseUrl}${route}`, opts.timeoutMs);
      await page.close();
      await context.close();
      results.pages.push({ engine, route, ok: problems.length === 0, problems, ms });
      if (problems.length) {
        failed = true;
        log(`FAIL ${engine} ${route}: ${problems.join("; ")}`);
      } else {
        log(`ok   ${engine} ${route} (${ms} ms)`);
      }
    }
    // Every apply context passes the portal entrance first, when the village keeps one.
    const through = async (context, what) => {
      const e = await enterPortal(context, opts, engine);
      if (e.status === "none") return true;
      results.entrance.push({ engine, for: what, ...e });
      log(`entrance (${engine}, ${what}): ${e.status === "passed" ? "ok" : e.status.toUpperCase()}, ${e.detail}`);
      if (e.status !== "passed") failed = true;
      return e.status === "passed";
    };
    if (opts.skipApply) {
      log(`apply (${engine}): skipped, --skip-apply`);
    } else if (!opts.token) {
      const line = `apply (${engine}): ${opts.requireApply ? "FAIL" : "skipped"}, SMOKE_TEST_TOKEN is not set here, so no test application can be sent`;
      log(line);
      results.apply.push({ engine, status: opts.requireApply ? "failed" : "skipped", detail: line });
      if (opts.requireApply) failed = true;
    } else {
      const context = await browser.newContext(profile);
      await through(context, "apply");
      const a = await checkApply(context, opts, engine);
      await context.close();
      if (a.status === "skipped" && opts.requireApply) a.status = "failed";
      results.apply.push({ engine, ...a });
      if (a.status === "failed") failed = true;
      log(`apply (${engine}): ${a.status === "passed" ? "ok" : a.status.toUpperCase()}, ${a.detail}`);
    }
    if (opts.requireDictation) {
      // Dictation in a real browser, against the smoke's own server and its stand-in transcription (checkDictation).
      const d = opts.token ? await checkDictation(pw, opts, engine) : { status: "failed", detail: "SMOKE_TEST_TOKEN is not set here, so the smoke's stand-in cannot answer" };
      results.dictation.push({ engine, ...d });
      if (d.status === "failed") failed = true;
      log(`dictation (${engine}): ${d.status === "passed" ? "ok" : d.status.toUpperCase()}, ${d.detail}`);
    }
    if (!opts.skipApply) {
      // In this engine on the phone either way, so WebKit and Chromium each measure the same 390x664 screen.
      const { defaultBrowserType: _ignored, ...phoneBare } = pw.devices[PHONE] ?? {};
      const phone = { ...phoneBare, ...passHeaders };
      const context = await browser.newContext(phone);
      await through(context, "role page");
      const r = await checkRoleApply(context, opts);
      await context.close();
      if (r.status === "skipped" && opts.requireApply) r.status = "failed";
      results.rolePage.push({ engine, device: PHONE, ...r });
      if (r.status === "failed") failed = true;
      log(`role page Apply (${engine}, ${PHONE}): ${r.status === "passed" ? "ok" : r.status.toUpperCase()}, ${r.detail}`);
      // The same Apply inside a card opened on /roles. A village with no founding team skips it, never fails it.
      const listContext = await browser.newContext(phone);
      await through(listContext, "/roles card");
      const l = await checkRolesListApply(listContext, opts);
      await listContext.close();
      results.rolePage.push({ engine, device: PHONE, page: "/roles", ...l });
      if (l.status === "failed") failed = true;
      log(`/roles card Apply (${engine}, ${PHONE}): ${l.status === "passed" ? "ok" : l.status.toUpperCase()}, ${l.detail}`);
    }
    {
      // The entrance's first screen on the phone, for a visitor who has not entered: no pass header, no cookie.
      const { defaultBrowserType: _ignoredDoor, ...doorPhone } = pw.devices[PHONE] ?? {};
      const doorContext = await browser.newContext(doorPhone);
      const e = await checkEntranceDoor(doorContext, opts);
      await doorContext.close();
      results.entranceDoor.push({ engine, device: PHONE, ...e });
      if (e.status === "failed") failed = true;
      log(`entrance Come in (${engine}, ${PHONE}): ${e.status === "passed" ? "ok" : e.status.toUpperCase()}, ${e.detail}`);
    }
    {
      // The garden: a village with the dial on draws /admin as painted places, and every painting must open its place.
      const { defaultBrowserType: _ignoredDesk, ...deskBare } = engine === "webkit" ? (pw.devices["Desktop Safari"] ?? {}) : {};
      const profileFor = (vp) => ({ ...deskBare, viewport: vp, ...passHeaders });
      const g = await checkGardenDoors(browser, opts, profileFor, engine);
      results.gardenDoors.push({ engine, ...g });
      if (g.status === "failed") failed = true;
      for (const r of g.rows) log(`garden door (${engine}, ${r.width}) ${r.place.padEnd(10)} ${r.ok ? "ok  " : "FAIL"} ${r.ok ? r.to : r.why}`);
      log(`garden doors (${engine}): ${g.status === "passed" ? "ok" : g.status.toUpperCase()}, ${g.detail}`);
    }
    if (engine === "chromium") {
      // On a phone a room is the room: one engine, since what is measured is the layout and not the press.
      const p = await checkGardenPhone(browser, opts, { viewport: GARDEN_PHONE, hasTouch: true, isMobile: true, ...passHeaders });
      results.gardenPhone.push({ engine, ...p });
      if (p.status === "failed") failed = true;
      for (const r of p.rows) log(`garden room on a phone ${r.address.padEnd(34)} ${r.ok ? "ok  " : "FAIL"} ${typeof r.share === "number" ? `${Math.round(r.share * 100)}% of the first screen` : ""}${r.why ? ` ${r.why}` : ""}`);
      log(`garden on a phone (${engine}): ${p.status === "passed" ? "ok" : p.status.toUpperCase()}, ${p.detail}`);
    }
    await browser.close();
  }
  if (ran === 0) {
    console.error("browser-smoke: no browser ran.");
    writeJson(opts.json, results);
    return EXIT.missing;
  }
  results.finishedAt = new Date().toISOString();
  writeJson(opts.json, results);
  const bad = results.pages.filter((p) => !p.ok).length;
  log(`${results.pages.length - bad} of ${results.pages.length} page renders clean; apply: ${results.apply.map((a) => `${a.engine} ${a.status}`).join(", ") || "not run"}; role page Apply: ${results.rolePage.map((a) => `${a.engine} ${a.status}`).join(", ") || "not run"}.`);
  return failed ? EXIT.failed : EXIT.ok;
}

function writeJson(file, results) {
  if (file) fs.writeFileSync(file, JSON.stringify(results, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("browser-smoke.mjs")) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error("browser-smoke: crashed", e);
      process.exit(EXIT.failed);
    },
  );
}
