/**
 * The browser smoke's own fixture suite (node scripts/browser-smoke.test.mjs).
 *
 * A smoke nobody has watched fail reports green either way. The first cases
 * need nothing installed: the option parsing, the long answer, and the exit
 * codes for a bad URL and for a missing Playwright. When Playwright and
 * Chromium are present (CI's browser-smoke job installs them, or set
 * PLAYWRIGHT_MODULE), it also serves a tiny site and proves the smoke FAILS a
 * page that throws, a page showing the crash screen and a page that draws
 * nothing, and PASSES a page that renders.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { tapMissed } from "./lib/applyWalker.mjs";
import { DEFAULT_ROUTES, GARDEN_PHONE_PLACES, GARDEN_ROOM_SHARE, applyBoxProblems, cardScrollWords, checkGardenDoors, checkGardenPhone, entranceDoorProblems, gardenCount, gardenPlaceKeys, gardenRoomsOf, longAnswer, roomShare, parseArgs, waitForCardScroll } from "./browser-smoke.mjs";

const SMOKE = path.resolve(import.meta.dirname, "browser-smoke.mjs");
let checks = 0;
let failures = 0;
function expect(name, cond, detail = "") {
  checks++;
  if (cond) return;
  failures++;
  console.error(`FAIL ${name}\n${detail}\n`);
}

const o = parseArgs(["--base-url", "https://staging.example/", "--browsers", "webkit", "--require-apply"], { SMOKE_TEST_TOKEN: "t", SMOKE_WHY_CHARS: "3600" });
expect("parses the options", o.baseUrl === "https://staging.example" && o.browsers.join() === "webkit" && o.requireApply && o.token === "t" && o.whyChars === 3600, JSON.stringify(o));
const d = parseArgs([], {});
expect("defaults to both engines, every key route and a 7500-character why", d.browsers.join() === "chromium,webkit" && d.routes === DEFAULT_ROUTES && d.whyChars === 7500 && DEFAULT_ROUTES.includes("/propose-a-role"), JSON.stringify(d));
// The garden's doors step takes its admin from the environment, and is skipped (not failed) without one unless required.
const g = parseArgs(["--base-url", "https://staging.example/", "--require-garden"], { SMOKE_GARDEN_EMAIL: "a@village.example.test", SMOKE_GARDEN_PASSWORD: "pw" });
expect("reads the garden's admin and whether the step is required", g.requireGarden && g.gardenAdmin?.email === "a@village.example.test" && g.gardenAdmin?.password === "pw", JSON.stringify(g));
expect("no garden admin and not required: the step has nothing to sign in as and is not required", d.gardenAdmin === null && d.requireGarden === false, JSON.stringify(d));
// The garden's count follows shared/gardenArt.ts, and a place missing from the grounds, or one the list does not name, is named.
const places = gardenPlaceKeys();
expect("reads twelve places from GARDEN_PLACE_KEYS, the Fire first and the Watchtower among them", places.length === 12 && places[0] === "fire" && places.includes("watchtower") && new Set(places).size === 12, JSON.stringify(places));
const short = gardenCount(places.filter((k) => k !== "watchtower").concat("well"), places);
expect("names a place the grounds did not draw and one the list does not name", short.missing.join() === "watchtower" && short.unknown.join() === "well", JSON.stringify(short));
expect("a full grounds has nothing missing and nothing unknown", JSON.stringify(gardenCount(places, places)) === JSON.stringify({ missing: [], unknown: [] }));
// A village's deploy runs the smoke from a checkout that carries only scripts/ (no shared/). Train 164's garden step read
// shared/gardenArt.ts even with no garden admin given, and the deploy's staging smoke crashed on ENOENT. The step reads
// the list only when it really walks a garden, and walks without the count when the list is not there.
{
  const fsm = await import("node:fs");
  const os = await import("node:os");
  const lone = fsm.mkdtempSync(path.join(os.tmpdir(), "smoke-lone-"));
  fsm.mkdirSync(path.join(lone, "scripts"));
  fsm.copyFileSync(SMOKE, path.join(lone, "scripts", "browser-smoke.mjs"));
  const m = await import(path.join(lone, "scripts", "browser-smoke.mjs"));
  expect("without shared/ the place list is null, never a crash", m.gardenPlaceKeys() === null);
  const untouchable = { newContext: () => { throw new Error("the browser must not be used without a garden admin"); } };
  let r;
  try { r = await m.checkGardenDoors(untouchable, { gardenAdmin: null, requireGarden: false, timeoutMs: 1000 }); } catch (e) { r = { status: "threw", detail: String(e?.message ?? e) }; }
  expect("without shared/ and without a garden admin the garden step is skipped, not crashed", r.status === "skipped", JSON.stringify(r));
  fsm.rmSync(lone, { recursive: true, force: true });
}
// A room on a phone: the Hall and the Tower are measured in every room, by the table Admin itself reads.
expect("measures every room of the Hall and the Tower", GARDEN_PHONE_PLACES.join() === "hall,tower" && gardenRoomsOf("hall").includes("org-chart") && gardenRoomsOf("hall").includes("drafts") && gardenRoomsOf("tower").includes("calls-admin") && gardenRoomsOf("tower").includes("comms-sent"), JSON.stringify([gardenRoomsOf("hall"), gardenRoomsOf("tower")]));
expect("without shared/ the rooms are null, never a crash", gardenRoomsOf("hall", null) === null);
// The Hall's page as it stood on 23 Dec 2026 (745 of 844 px gone above it, 61 below) fails; a room under one header row and one line passes.
expect("the Hall's old first screen is under the least a room may have", roomShare({ top: 745, foot: 61, height: 844 }) < 0.05 && GARDEN_ROOM_SHARE === 0.65);
expect("a room under a one-row header and one line of rooms has more", roomShare({ top: 117, foot: 61, height: 844 }) > 0.78);
const a = longAnswer(7500);
expect("the long answer is exactly as long as asked and reads like a person", a.length === 7500 && /María/.test(a) && a.split(". ").length > 40);

// The role page's Apply on a phone (the lead, after 1.3.42): whole on the screen AND nothing over it.
const clear = { top: 300, bottom: 348, left: 20, right: 370, vw: 390, vh: 664, covered: false, hit: "<a>", inBar: false };
expect("a whole, uncovered Apply passes", applyBoxProblems(clear).length === 0, JSON.stringify(applyBoxProblems(clear)));
// 1.3.42 exactly: top edge at 606, inside the 664 screen, under the tab bar. The box alone passes; the hit test does not.
const under = applyBoxProblems({ ...clear, top: 606, bottom: 654, covered: true, hit: "<nav>" });
expect("the 1.3.42 Apply under the tab bar fails as covered", under.length === 1 && /covers the Apply/.test(under[0]) && /<nav>/.test(under[0]), JSON.stringify(under));

// The entrance's Come in on an iPhone 13 (1.3.77): the door at 580 to 624 of 664, the tab bar from 599.
const doorOk = { vh: 664, barTop: 599, headerBottom: 97, door: { top: 470, bottom: 514, covered: false, hit: "" }, field: null };
expect("a door above the tab bar passes", entranceDoorProblems(doorOk).length === 0, JSON.stringify(entranceDoorProblems(doorOk)));
const doorUnder = entranceDoorProblems({ ...doorOk, door: { top: 580, bottom: 624, covered: true, hit: "<nav> at 195,602" } });
expect("the 1.3.77 door under the tab bar fails", doorUnder.some((p) => p.includes("runs under the tab bar")) && doorUnder.some((p) => p.includes("covers Come in")), JSON.stringify(doorUnder));
const fieldOk = { ...doorOk, field: { name: "name", top: 160, bottom: 204, covered: false, hit: "" } };
expect("a focused name field below the header passes", entranceDoorProblems(fieldOk).length === 0, JSON.stringify(entranceDoorProblems(fieldOk)));
const fieldUnder = entranceDoorProblems({ ...doorOk, field: { name: "name", top: 40, bottom: 84, covered: true, hit: "<header>" } });
expect("a focused field under the sticky header fails", fieldUnder.some((p) => p.includes("under the sticky header")), JSON.stringify(fieldUnder));
expect("focus left elsewhere fails", entranceDoorProblems({ ...doorOk, field: { name: "email", top: 160, bottom: 204, covered: false, hit: "" } }).some((p) => p.includes("not the name field")));
expect("no door drawn fails", entranceDoorProblems(null).length === 1);
expect("an Apply cut off at the foot fails", /not whole/.test(applyBoxProblems({ ...clear, top: 640, bottom: 688 }).join()));
expect("an Apply that is only the bar along the foot fails", /bar along the foot/.test(applyBoxProblems({ ...clear, inBar: true }).join()));
expect("no Apply fails", /no Apply/.test(applyBoxProblems(null).join()));
expect("the opened card's scroll, never begun, says so", /never scrolled \(it stayed at 0\)/.test(cardScrollWords({ startY: 0, y: 0, moved: false, still: 300, top: 1600, inView: false, ms: 6000 })));
expect("the opened card's scroll, cut off mid-way, says it was still scrolling", /still scrolling after 6000 ms \(from 0, now at 900\)/.test(cardScrollWords({ startY: 0, y: 900, moved: true, still: 0, top: 700, inView: false, ms: 6000 })));
expect("the opened card's scroll, stopped short, gives where the card's top stood", /scrolled from 0 to 900; the card's top at 700, outside the upper half/.test(cardScrollWords({ startY: 0, y: 900, moved: true, still: 40, top: 700, inView: false, ms: 6000 })));
expect("the opened card's scroll, ended in view, gives where it ended", cardScrollWords({ startY: 0, y: 1504, moved: true, still: 5, top: 96, inView: true, ms: 640 }) === "the page scrolled from 0 to 1504; the card's top at 96; read after 640 ms");

/** Async on purpose: the fixture site below is served from this same process, so a blocking spawn would starve it. */
function run(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SMOKE, ...args], { env: { ...process.env, ...env } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => child.kill(), 300_000);
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, out });
    });
  });
}

expect("no URL is a usage error (2)", (await run([])).status === 2);

function serve(pages) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/health") return res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
    if (url.pathname === "/api/client-crash") return res.writeHead(204).end();
    const body = pages[url.pathname];
    if (body === undefined) return res.writeHead(404).end("nope");
    if (typeof body === "object") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><body><div id="root"></div>${body}</body></html>`);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

const site = await serve({
  "/good": `<script>document.getElementById("root").innerHTML = "<h1>Welcome</h1>";</script>`,
  "/throws": `<script>document.getElementById("root").innerHTML = "<h1>Half</h1>"; setTimeout(() => { null.x; }, 10);</script>`,
  "/crash": `<script>document.getElementById("root").innerHTML = "<h2 role='alert'>This page didn't load. Reload to try again.</h2>";</script>`,
  "/blank": ``,
  "/reports": `<script>document.getElementById("root").innerHTML = "<p>ok</p>"; navigator.sendBeacon("/api/client-crash", JSON.stringify({ source: "error", message: "boom" }));</script>`,
});

const missing = await run(["--base-url", site.base, "--routes", "/good", "--skip-apply"], { PLAYWRIGHT_MODULE: "/nonexistent/playwright" });
expect("a missing Playwright exits 3", missing.status === 3 && /not installed/.test(missing.out), missing.out);

let havePlaywright = false;
try {
  const pw = process.env.PLAYWRIGHT_MODULE ? createRequire(import.meta.url)(path.resolve(process.env.PLAYWRIGHT_MODULE)) : createRequire(path.join(process.cwd(), "x.js"))("playwright");
  const b = await pw.chromium.launch();
  await b.close();
  havePlaywright = true;
} catch {
  console.log("browser-smoke.test: Playwright or Chromium is not available here, so the in-browser cases are skipped (CI's browser-smoke job runs them).");
}

if (havePlaywright) {
  const base = ["--base-url", site.base, "--browsers", "chromium", "--skip-apply"];
  const good = await run([...base, "--routes", "/good"]);
  expect("a page that renders passes (0)", good.status === 0, good.out);
  for (const [route, words] of [
    ["/throws", /uncaught error/],
    ["/crash", /crash screen/],
    ["/blank", /drew nothing/],
    ["/reports", /sent a crash report/],
    ["/missing", /HTTP 404/],
  ]) {
    const r = await run([...base, "--routes", route]);
    expect(`${route} fails (1) and says why`, r.status === 1 && words.test(r.out), r.out);
  }
  // A role page whose Apply's lower edge sits under a fixed tab bar fails, though its centre is clear; the same page with the Apply clear of it passes.
  const roleSite = (applyTop) =>
    serve({
      "/roles": `<script>document.getElementById("root").innerHTML = "<h1>Roles</h1>";</script>`,
      "/api/open-proposals/form": { open: true, roles: [{ id: "gate" }] },
      "/roles/gate": `<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style><script>document.getElementById("root").innerHTML = '<a href="/apply" data-apply-role="gate" style="position:absolute;top:${applyTop}px;left:20px;width:350px;height:48px;display:block">Apply for this role</a><nav style="position:fixed;bottom:0;left:0;right:0;height:100px;background:#000"></nav>';</script>`,
    });
  const covered = await roleSite(560);
  const hidden = await run(["--base-url", covered.base, "--browsers", "chromium", "--routes", "/roles"]);
  expect("a role page whose Apply is under the tab bar fails (1) and says what covers it", hidden.status === 1 && /role page Apply \(chromium, iPhone 13\): FAILED.*covers the Apply.*<nav>/.test(hidden.out), hidden.out);
  covered.server.close();
  const uncovered = await roleSite(300);
  const shown = await run(["--base-url", uncovered.base, "--browsers", "chromium", "--routes", "/roles"]);
  expect("a role page whose Apply is clear of the tab bar passes (0)", shown.status === 0 && /role page Apply \(chromium, iPhone 13\): ok/.test(shown.out), shown.out);
  uncovered.server.close();
  const noToken = await run(["--base-url", site.base, "--browsers", "chromium", "--routes", "/good", "--require-apply"], { SMOKE_TEST_TOKEN: "" });
  expect("--require-apply without a token fails", noToken.status === 1 && /SMOKE_TEST_TOKEN is not set/.test(noToken.out), noToken.out);

  // A GARDEN WHOSE DOORS SEND THEMSELVES ON, the way the Greenhouse goes to ?place=greenhouse and then to
  // &view=shelf. #2039's first run: WebKit at 1280, the step's goto back to the grounds "is interrupted by
  // another navigation" to the place's redirect. Here each door pushes ?place=<key> and replaces itself with
  // &view=x 400ms later, and the grounds answer after 1500ms, so a goto back is certainly still in flight
  // when the redirect fires. The step must wait for the place to finish going there, and record where it went.
  const GROUNDS = `<!doctype html><html><body style="margin:0">
<form id="f"><input autocomplete="username"><input type="password" autocomplete="current-password"><button type="submit">Sign in</button></form>
<div id="g" data-garden-home hidden style="min-height:300px">
<div class="gd-place" data-place="a" style="position:absolute;left:100px;top:100px"><div class="gd-sprite" style="width:120px;height:120px;background:#3a5"></div></div>
<div class="gd-place" data-place="b" style="position:absolute;left:400px;top:100px"><div class="gd-sprite" style="width:120px;height:120px;background:#a53"></div></div>
</div>
<script>
const show = () => { document.getElementById("f").hidden = true; document.getElementById("g").hidden = false; };
if (document.cookie.includes("in=1")) show();
document.getElementById("f").addEventListener("submit", (e) => { e.preventDefault(); document.cookie = "in=1; path=/"; show(); });
for (const s of document.querySelectorAll(".gd-sprite")) s.addEventListener("click", () => {
  const k = s.parentElement.dataset.place;
  history.pushState({}, "", "/admin?place=" + k);
  setTimeout(() => location.replace("/admin?place=" + k + "&view=x"), 400);
});
</script></body></html>`;
  const gardenServer = http.createServer((req, res) => {
    const u = new URL(req.url, "http://fixture.invalid");
    if (u.pathname !== "/admin") {
      res.writeHead(404);
      return res.end();
    }
    const place = u.searchParams.get("place");
    const room = u.searchParams.get("room");
    if (room) {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>A room</title><body style="margin:0"><div style="height:${room === "high" ? 117 : 600}px"></div><main data-place-page style="height:2000px">A room</main><div data-kit-foot style="position:fixed;left:0;right:0;bottom:0;height:60px"></div>`);
    }
    if (place) {
      res.writeHead(200, { "content-type": "text/html" });
      // A fixed page: nothing from the request is written back into it.
      return res.end("<!doctype html><title>A place</title><main>A place</main>");
    }
    setTimeout(() => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(GROUNDS);
    }, 1500);
  });
  const gardenBase = await new Promise((resolve) => gardenServer.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${gardenServer.address().port}`)));
  const pwm = process.env.PLAYWRIGHT_MODULE ? createRequire(import.meta.url)(path.resolve(process.env.PLAYWRIGHT_MODULE)) : createRequire(path.join(process.cwd(), "x.js"))("playwright");
  const gb = await pwm.chromium.launch();
  const doors = await checkGardenDoors(gb, { baseUrl: gardenBase, gardenAdmin: { email: "founder@village.example", password: "pw" }, requireGarden: true, timeoutMs: 20000, entrancePass: "fixture" }, undefined, "chromium", ["a", "b"]);
  // The same sign-in, then rooms measured on a phone: one with its page at the top passes, one under a tall head fails by name.
  const phone = await checkGardenPhone(gb, { baseUrl: gardenBase, gardenAdmin: { email: "founder@village.example", password: "pw" }, requireGarden: true, timeoutMs: 20000, entrancePass: "fixture" }, undefined, ["/admin?room=high", "/admin?room=low"]);
  expect("a room with too little of a phone's first screen fails by its address and its number", phone.status === "failed" && phone.rows[0].ok && !phone.rows[1].ok && /the room has \d+% of the first screen \(it starts at 600 px and 60 px stand at the foot\)/.test(phone.rows[1].why ?? ""), JSON.stringify(phone));
  await gb.close();
  gardenServer.close();
  expect("a door whose place sends itself on is waited for, and the next goto back is never cut off by its redirect", doors.status === "passed", JSON.stringify(doors));
  const opened = doors.rows.filter((r) => r.ok);
  expect("each door is recorded where its place finished going, never half-way", opened.length === 4 && opened.every((r) => r.to === `/admin?place=${r.place}&view=x`), JSON.stringify(doors.rows));
}

if (havePlaywright) {
  // THE OPENED CARD'S SCROLL, waited for in a real browser: the card scrolls into view smoothly after a frame, as
  // FoundingTeam does, and the wait returns only once it is in view and still. CONTROL: a card that never scrolls is
  // reported as never scrolled, and the wait gives up at its limit rather than hanging.
  const pwm = process.env.PLAYWRIGHT_MODULE ? createRequire(import.meta.url)(path.resolve(process.env.PLAYWRIGHT_MODULE)) : createRequire(path.join(process.cwd(), "x.js"))("playwright");
  const b = await pwm.chromium.launch();
  const page = await b.newPage({ viewport: { width: 390, height: 664 } });
  const html = (go) => `<!doctype html><html><body style="margin:0"><div style="height:2400px"></div><div data-founding-card-slot style="height:900px;scroll-margin-top:96px">card</div><div style="height:2400px"></div><button id="open" onclick="${go ? "requestAnimationFrame(() => document.querySelector('[data-founding-card-slot]').scrollIntoView({ block: 'start', behavior: 'smooth' }))" : ""}">open</button><script>document.getElementById('open').style.cssText='position:fixed;top:0;left:0'</script></body></html>`;
  await page.setContent(html(true));
  await page.click("#open");
  const s = await waitForCardScroll(page, "[data-founding-card-slot]", 0);
  expect("the wait returns once the smoothly scrolled card is in view and still", s.moved && s.inView && s.still >= 5 && s.top === 96, JSON.stringify(s));
  const still = await b.newPage({ viewport: { width: 390, height: 664 } });
  await still.setContent(html(false));
  await still.click("#open");
  const never = await waitForCardScroll(still, "[data-founding-card-slot]", 0, 800);
  expect("CONTROL: a card that never scrolls is reported as never scrolled, at the wait's limit", !never.moved && !never.inView && never.ms >= 800 && /never scrolled/.test(cardScrollWords(never)), JSON.stringify(never));
  // A TAP THAT CANNOT LAND KEEPS ITS REASON (work with us, #2142): a bar over the choice is named; CONTROL: uncovered, it lands.
  const tap = await b.newPage({ viewport: { width: 390, height: 664 } });
  await tap.setContent(`<!doctype html><body><button id="choice" type="button" style="position:fixed;top:300px;left:40px;width:200px;height:60px">Choice</button><div id="bar" class="foot-bar" style="position:fixed;top:280px;left:0;width:390px;height:120px;background:#000"></div></body>`);
  const why = await tap.locator("#choice").click({ timeout: 1500 }).then(() => "", (e) => tapMissed(tap.locator("#choice"), e));
  expect("a covered tap names what sits over the choice's middle", /on top of its middle: div#bar.foot-bar/.test(why) && /Playwright: .*intercepts pointer events/.test(why), why);
  await tap.evaluate(() => document.getElementById("bar")?.remove());
  const landed = await tap.locator("#choice").click({ timeout: 1500 }).then(() => "", (e) => tapMissed(tap.locator("#choice"), e));
  expect("CONTROL: the same choice uncovered takes the tap", landed === "", landed);
  await b.close();
}

site.server.close();
console.log(`browser-smoke.test: ${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
