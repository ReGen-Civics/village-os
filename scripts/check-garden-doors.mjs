#!/usr/bin/env node
/**
 * THE GARDEN'S DOORS, IN A REAL BROWSER.
 *
 *   node scripts/check-garden-doors.mjs [--shots <dir>] [--shot-place <key>] [--rooms 1..4]
 *
 * It renders the real <Grounds> (the real components and the real garden.css,
 * through the repository's own vite config) with all ten places open, each
 * with an `href` and a quick row of rooms, and drives it with Playwright at
 * 1440x900 and 1280x800. For every place, in this order, the way a person does:
 *
 *   1. the mouse moves to the centre of the place's painting (`.gd-sprite`),
 *      which opens its quick row, and then it presses. The press must navigate
 *      to that place's href (not to a room, not nowhere);
 *   2. while that row is open, the row's box (`.gd-rooms`) covers no other
 *      place's painting or plaque. Any overlap is printed with both rectangles,
 *      and it fails the check. The place's own painting and plaque are held to
 *      the same line: the row stands under the plaque;
 *   3. `document.elementFromPoint` at the painting's centre, row open, is
 *      inside that place's own `.gd-place` door.
 *
 * It prints one line per place per width and exits 0 when every line passed, 1
 * when any failed, 2 when the harness itself could not run (no playwright, no
 * browser, the page never drew the ten places). `--shots <dir>` saves the
 * hovered row at each width as quickrow-under-<width>.png (`--shot-place`, the
 * place to hover for it, default hall).
 *
 * WHAT IT CANNOT SEE. It is the Grounds alone, on a plain page the width of the
 * window less a 1rem gutter each side: not the admin shell, so not the width
 * the shell gives the map beside its rail, not the compact map the frame asks
 * for while the guide's dock is expanded, and not the page's own heading above
 * the land. The rooms are four short stand-ins, not the shell's `rowsFor(place)`,
 * so a place with more or longer rooms (a row that wraps to a second line) is
 * not measured. It is Chromium only, with a mouse: no touch, no WebKit, no
 * Firefox, and no keyboard-focus opening of the row (focus opens the same row,
 * but this drives hover). The CSS is vite's dev output, not the production
 * build's. The painting art is read from server/assets/garden, where Express serves it
 * from; a place whose art is missing there is reported, not skipped. It is not wired into
 * ci.yml: whether it should be is the founder's word, not a lane's.
 */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
];
/** A rectangle must cover at least this many CSS pixels in BOTH directions to count as covering: sub-pixel edges that touch are not an overlap. */
const MIN_OVERLAP_PX = 1;
const ENTRY_ID = "/@garden-doors/entry.js";
const PAGE_URL = "/__garden-doors.html";

/** The page's script, as a module vite serves: the real Grounds, ten places, each with an href and rooms. No JSX, so no file of its own. */
const ENTRY = `
import React from "react";
import { createRoot } from "react-dom/client";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { Garden, Grounds } from "/client/src/components/admin/garden/index.ts";
import "/client/src/index.css";

i18n.loadAndActivate({ locale: "en", messages: {} });
const ROOMS = ["Overview", "Members", "Settings", "History"].slice(0, __ROOM_COUNT__);
const ALL = GARDEN_PLACE_KEYS.map((place) => ({
  place,
  href: "/admin/" + place,
  waiting: place === "hall" ? 3 : 0,
  rooms: ROOMS.map((label) => ({ key: label.toLowerCase(), label, href: "/admin/" + place + "/" + label.toLowerCase() })),
}));
const h = React.createElement;
createRoot(document.getElementById("root")).render(
  h(I18nProvider, { i18n }, h(Garden, null, h("div", { style: { padding: "1rem" } }, h(Grounds, { places: ALL })))),
);
window.__doorsReady = true;
`;

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>garden doors</title></head>
<body><div id="root"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

/** The vite plugin that serves the page and its entry, and nothing else. */
function doorsPage() {
  return {
    name: "garden-doors-page",
    resolveId: (id) => (id === ENTRY_ID ? "\0garden-doors-entry.js" : null),
    load: (id) => (id === "\0garden-doors-entry.js" ? ENTRY.replace("__ROOM_COUNT__", String(roomCount)) : null),
    configureServer(server) {
      // The painted art ships in server/assets/garden and the Express server hands it out at /images/garden.
      server.middlewares.use((req, res, next) => {
        const m = /^\/images\/garden\/([a-z0-9-]+\.webp)$/.exec((req.url ?? "").split("?")[0]);
        const file = m && path.join(ROOT, "server", "assets", "garden", m[1]);
        if (!file || !fs.existsSync(file)) return next();
        res.setHeader("Content-Type", "image/webp");
        res.end(fs.readFileSync(file));
      });
      server.middlewares.use(async (req, res, next) => {
        if ((req.url ?? "").split("?")[0] !== PAGE_URL) return next();
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(await server.transformIndexHtml(PAGE_URL, PAGE));
      });
    },
  };
}

function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) {
    try {
      return createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE);
    } catch {
      /* next */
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

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const shotsDir = flag("--shots");
const shotPlace = flag("--shot-place") ?? "hall";
/** How many of the four stand-in rooms each place carries (`--rooms N`, default 4: the most a row is likely to hold). */
const roomCount = Math.min(4, Math.max(1, Number(flag("--rooms") ?? 4) || 4));

const rectText = (r) => `[x ${r.x.toFixed(1)}..${(r.x + r.w).toFixed(1)}, y ${r.y.toFixed(1)}..${(r.y + r.h).toFixed(1)}]`;
const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >= MIN_OVERLAP_PX && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= MIN_OVERLAP_PX;

/** Runs in the page: where every place's painting, plaque and row stand right now (viewport coordinates). */
function measure() {
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  return [...document.querySelectorAll("a.gd-place[href]")].map((door) => {
    const wrap = door.closest(".gd-place-wrap");
    const sprite = door.querySelector(".gd-sprite");
    const plaque = door.querySelector(".gd-plaque");
    const rows = wrap?.querySelector(":scope > .gd-rooms");
    return {
      href: door.getAttribute("href"),
      open: wrap?.getAttribute("data-rooms-open") === "true",
      sprite: sprite ? box(sprite) : null,
      plaque: plaque ? box(plaque) : null,
      rows: rows ? box(rows) : null,
    };
  });
}

/** Runs in the page: is whatever is on top at (x, y) inside the door with this href? */
function topAt({ x, y, href }) {
  const el = document.elementFromPoint(x, y);
  const door = el?.closest(".gd-place");
  return { inside: !!door && door.getAttribute("href") === href, what: el ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}` : "nothing" };
}

async function checkWidth(browser, base, viewport, results) {
  const page = await browser.newPage({ viewport });
  const problems = [];
  page.setDefaultTimeout(180000); // the first view makes vite compile the whole garden and its stylesheet: minutes on a cold cache
  page.on("pageerror", (err) => problems.push(`uncaught error: ${String(err?.message ?? err).split("\n")[0].slice(0, 300)}`));
  try {
    await page.goto(`${base}${PAGE_URL}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("a.gd-place[href]").length === 10, null, { timeout: 180000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    // vite may re-optimise its dependencies on first sight and reload the page once: draw it again if it did.
    await page.waitForFunction(() => document.querySelectorAll("a.gd-place[href]").length === 10, null, { timeout: 30000 });
  } catch (err) {
    await page.close();
    throw new Error(`the ten places did not draw at ${viewport.width}x${viewport.height}: ${String(err?.message ?? err).split("\n")[0]}${problems.length ? " (" + problems.join("; ") + ")" : ""}`);
  }
  const hrefs = (await page.evaluate(measure)).map((p) => p.href);
  const rows = [];
  for (const href of hrefs) {
    const key = href.replace("/admin/", "");
    const fails = [];
    const note = [];
    await page.mouse.move(2, 2);
    await page.waitForFunction(() => !document.querySelector('.gd-place-wrap[data-rooms-open="true"]'), null, { timeout: 5000 }).catch(() => {});
    await page.evaluate((h) => {
      window.history.replaceState(null, "", "/");
      document.querySelector(`a.gd-place[href="${h}"] .gd-sprite`)?.scrollIntoView({ block: "center", inline: "center" });
    }, href);
    let me = (await page.evaluate(measure)).find((p) => p.href === href);
    if (!me.sprite) {
      rows.push({ width: viewport.width, key, opened: false, fails: ["the place drew no .gd-sprite (its art did not load, or it drew its fallback), so there is no painting to press"], note: [] });
      continue;
    }
    const cx = me.sprite.x + me.sprite.w / 2;
    const cy = me.sprite.y + me.sprite.h / 2;
    if (cx < 0 || cy < 0 || cx > viewport.width || cy > viewport.height) fails.push(`the painting's centre (${cx.toFixed(0)}, ${cy.toFixed(0)}) is outside the ${viewport.width}x${viewport.height} window`);
    // HOVER FIRST: the row opens on the pointer arriving, which is the real sequence.
    await page.mouse.move(cx, cy);
    const opened = await page
      .waitForFunction((h) => document.querySelector(`a.gd-place[href="${h}"]`)?.closest(".gd-place-wrap")?.getAttribute("data-rooms-open") === "true", href, { timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    await page.waitForTimeout(250); // the row's own settle, so its box is where it stays
    const all = await page.evaluate(measure);
    me = all.find((p) => p.href === href);
    if (!opened) fails.push("hovering the painting did not open the quick row");
    // 2. the row covers no place's painting or plaque
    if (me.rows && opened) {
      for (const other of all) {
        for (const part of ["sprite", "plaque"]) {
          if (other[part] && overlaps(me.rows, other[part])) {
            const who = other.href === href ? "its OWN" : `${other.href}'s`;
            fails.push(`the row ${rectText(me.rows)} covers ${who} ${part} ${rectText(other[part])}`);
          }
        }
      }
      note.push(`row ${rectText(me.rows)}`);
    } else if (opened) fails.push("the place has no quick row box");
    // 3. what is on top at the painting's centre
    const top = await page.evaluate(topAt, { x: cx, y: cy, href });
    if (!top.inside) fails.push(`at the painting's centre (${cx.toFixed(0)}, ${cy.toFixed(0)}) the top element is ${top.what}, outside this place's door`);
    if (shotsDir && key === shotPlace) {
      fs.mkdirSync(shotsDir, { recursive: true });
      await page.screenshot({ path: path.join(shotsDir, `quickrow-under-${viewport.width}.png`) });
    }
    // 1. the press
    await page.mouse.down();
    await page.mouse.up();
    const went = await page
      .waitForFunction((h) => window.location.pathname === h, href, { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    const at = await page.evaluate(() => window.location.pathname);
    if (!went) fails.push(`the press at (${cx.toFixed(0)}, ${cy.toFixed(0)}) did not open ${href} (the page is at ${at})`);
    rows.push({ width: viewport.width, key, opened: went, fails, note });
  }
  if (problems.length) rows.push({ width: viewport.width, key: "(page)", opened: true, fails: problems, note: [] });
  results.push(...rows);
  await page.close();
}

async function main() {
  const pw = loadPlaywright();
  if (!pw) {
    console.error("check-garden-doors: the playwright package is not installed. `npm i -g playwright` (or set PLAYWRIGHT_MODULE), then `npx playwright install chromium`.");
    return 2;
  }
  const { createServer } = await import("vite");
  const port = 7400 + Math.floor(Math.random() * 400); // 7400-7799: no port in it is one fetch() refuses
  let server;
  let browser;
  const results = [];
  try {
    server = await createServer({
      configFile: path.join(ROOT, "vite.config.ts"),
      root: ROOT,
      publicDir: path.join(ROOT, "client", "public"),
      logLevel: "error",
      clearScreen: false,
      plugins: [doorsPage()],
      server: { host: "127.0.0.1", port, strictPort: true, hmr: false, watch: null, open: false },
    });
    await server.listen();
    browser = await pw.chromium.launch();
    for (const vp of VIEWPORTS) await checkWidth(browser, `http://127.0.0.1:${port}`, vp, results);
  } catch (err) {
    console.error(`check-garden-doors: the harness could not run: ${String(err?.message ?? err)}`);
    return 2;
  } finally {
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
  }
  let failed = 0;
  for (const r of results) {
    const ok = r.fails.length === 0;
    if (!ok) failed++;
    console.log(`${r.width} ${r.key.padEnd(10)} click opened it: ${r.opened ? "yes" : "no "}  ${ok ? "ok  " : "FAIL"} ${r.note.join(" ")}`);
    for (const f of r.fails) console.log(`    - ${f}`);
  }
  console.log(failed ? `check-garden-doors: ${failed} of ${results.length} lines FAILED` : `check-garden-doors: all ${results.length} lines passed`);
  return failed ? 1 : 0;
}

main().then((code) => process.exit(code));
