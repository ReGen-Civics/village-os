#!/usr/bin/env node
/**
 * THE GARDEN'S DOORS, IN A REAL BROWSER, INSIDE THE REAL TWO THIRDS.
 *
 *   node scripts/check-garden-doors.mjs [--rooms 1..4] [--shots <dir>] [--shot-place <key>] [--fold-band] [--panel-width <px>]
 *
 * `--panel-width <px>` draws the side panel at a width a person dragged it to (Rye, 29 Nov 2026), held by the kit to its
 * limits: 1 is the narrowest (320 px) and 99999 the widest (60% of the window), so the doors are proven at both.
 *
 * `--fold-band` draws the band folded into the header's row (the garden lane's fold below about 860 tall), so the
 * map's height with the fold can be measured before the shell has it.
 *
 * It renders the real Grounds as the shell will: the garden's scope, a stand-in for Admin's header, the real status
 * band (its short line, the lens toggle, the road's door and the old admin's door), and under them the shared kit's
 * page skeleton (KitPage) with the real SidePanel as its panel and the real GroundsHome (the wide map over the "Needs
 * you" strip) as its work. So the map has the width the work two thirds really has beside the side panel. Every place
 * is open, with an `href` and a quick row of rooms (`--rooms N` stand-ins, default 4). It drives the page with
 * Playwright at 1440x900 and 1280x800. For every place, the way a person does:
 *
 *   1. the mouse moves to the centre of the place's painting (`.gd-sprite`), which opens its quick row, and then it
 *      presses. The press must navigate to that place's href (not to a room, not nowhere);
 *   2. while that row is open, the row's box (`.gd-rooms`) covers no place's painting or plaque (its own included:
 *      the row stands under the plaque) and not the ground picker, and it stands on ONE line;
 *   3. `document.elementFromPoint` at the painting's centre, row open, is inside that place's own `.gd-place` door.
 *
 * And once per width, with no row open:
 *
 *   4. no two places' boxes (`.gd-place`, the painting and its plaque) overlap, and none overlaps the Scenery button;
 *      no painting's box crosses any plaque's name box (`.gd-place-name`), its own included; and nothing on a plaque
 *      or a strip card is cut (its text wider than its box, or drawn with an ellipsis or a line clamp);
 *   5. every place stands inside the land, with its quick row's reserved line;
 *   6. it prints each painting's width against today's (the map before this layout: as wide as
 *      max(38rem, (window height - 19rem - 1.75rem) * 10 / 9), each painting `w` percent of that), and the smallest.
 *
 * It prints one line per place per width and exits 0 when every line passed, 1 when any failed, 2 when the harness
 * itself could not run (no playwright, no browser, the page never drew the places). `--shots <dir>` also saves the
 * whole page at 1440x900, 1280x800 and 390x844 (grounds2-real-<width>.png, and at 390 the sheet open too), and the
 * hovered row of `--shot-place` (default hall) at each wide width (quickrow-under-<width>.png).
 *
 * WHAT IT CANNOT SEE. The header above the band is a stand-in of Admin's height (88px), not Admin's own header, so
 * the map's height is the shell's only if the shell's header is that tall; the panel's Find anything and Scarlet are
 * stand-ins inside the real SidePanel (a field and two lines, and the real composer). The rooms are short stand-ins,
 * not the shell's `rowsFor(place)`. It is Chromium only, with a mouse: no touch, no WebKit, no Firefox, and no
 * keyboard-focus opening of the row. The CSS is vite's dev output, not the production build's. The painting art is
 * read from server/assets/garden, where Express serves it from; a place whose art is missing is reported. It is not
 * wired into ci.yml: whether it should be is the founder's word, not a lane's.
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
const PHONE = { width: 390, height: 844 };
/** A rectangle must cover at least this many CSS pixels in BOTH directions to count as covering: sub-pixel edges that touch are not an overlap. */
const MIN_OVERLAP_PX = 1;
const ENTRY_ID = "/@garden-doors/entry.js";
const PAGE_URL = "/__garden-doors.html";

/** The page's script, as a module vite serves. No JSX, so no file of its own. */
const ENTRY = `
import React, { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import Garden from "/client/src/components/admin/garden/Garden.tsx";
import GroundsHome from "/client/src/components/admin/garden/GroundsHome.tsx";
import StatusBand, { useLaunchShortLine } from "/client/src/components/admin/garden/StatusBand.tsx";
import { LensToggle } from "/client/src/components/admin/garden/lens.tsx";
import { SeeOldAdmin } from "/client/src/components/admin/garden/oldAdmin.tsx";
import { GARDEN_PLACES } from "/client/src/components/admin/garden/places.ts";
import { KitPage } from "/client/src/components/kit/KitPage.tsx";
import { SidePanel } from "/client/src/components/kit/SidePanel.tsx";
import KitComposer from "/client/src/components/chat/ChatComposer.tsx";
import "/client/src/index.css";
import "@fontsource/montserrat/latin-400.css";
import "@fontsource/montserrat/latin-500.css";
import "@fontsource/montserrat/latin-600.css";
import "@fontsource/montserrat/latin-700.css";
import "@fontsource/raleway/latin-400.css";
import "@fontsource/raleway/latin-600.css";
import "@fontsource/josefin-sans/latin-400.css";
import "@fontsource/josefin-sans/latin-600.css";
import "@fontsource/cormorant-garamond/latin-400.css";

i18n.loadAndActivate({ locale: "en", messages: {} });
const ROOMS = ["Overview", "Members", "Settings", "History"].slice(0, __ROOM_COUNT__);
const LIT = new Set(["hall", "gate", "tower", "fire", "ceiba"]);
const ALL = GARDEN_PLACE_KEYS.map((place) => ({
  place,
  href: "/admin/" + place,
  waiting: LIT.has(place) ? 1 : 0,
  rooms: ROOMS.map((label) => ({ key: label.toLowerCase(), label, href: "/admin/" + place + "/" + label.toLowerCase() })),
}));
const NEEDS = [
  { key: "p1", place: "hall", what: "Proposal: winter work days", who: { name: "Gus" }, since: "Since 21 Nov", door: { href: "/admin/review/p1" } },
  { key: "a1", place: "gate", what: "Asks to join the village", who: { name: "Tomas" }, since: "Since Tue 24 Nov", door: { href: "/admin/gate/a1" } },
  { key: "m1", place: "tower", what: "Two emails failed", who: { name: "Eli" }, since: "Since Thu 26 Nov", door: { href: "/admin/tower/m1" } },
];
const h = React.createElement;

function Find() {
  return h("div", { style: { display: "flex", flexDirection: "column", gap: ".5rem" } },
    h("input", { "aria-label": "Find anything", placeholder: "Find anything", style: { minHeight: "2.75rem", padding: "0 .75rem", borderRadius: ".75rem", border: "1px solid var(--garden-line)", background: "var(--garden-band)", color: "var(--garden-ink)", font: "inherit" } }),
    h("p", { style: { margin: 0, fontSize: ".8125rem", color: "var(--garden-ink-soft)" } }, "Every admin page, setting, person and act, and the village."));
}
function Guide() {
  const [text, setText] = useState("");
  return h("div", { style: { display: "flex", flexDirection: "column", gap: ".75rem", flex: "1 1 auto", minHeight: 0 } },
    h("p", { style: { margin: 0, fontWeight: 600 } }, "Scarlet"),
    h("p", { style: { margin: 0, padding: ".625rem .8125rem", borderRadius: ".75rem", background: "var(--garden-raised)", fontSize: ".875rem" } }, "Evening, Rosa. Gus's proposal for winter work days lapses Monday. Shall I open it?"),
    h("div", { style: { flex: "1 1 auto" } }),
    h(KitComposer, { id: "doors-ask", value: text, onChange: setText, onSend: () => setText(""), label: "Ask Scarlet", labelClassName: "sr-only", sendLabel: "Ask Scarlet" }));
}

const FOLD = __FOLD_BAND__;
function Page() {
  const [lens, setLens] = useState("grounds");
  const top = useRef(null);
  const [above, setAbove] = useState(0);
  useLayoutEffect(() => {
    const read = () => setAbove(top.current ? top.current.offsetHeight : 0);
    read();
    const watch = new ResizeObserver(read);
    if (top.current) watch.observe(top.current);
    return () => watch.disconnect();
  }, []);
  const short = useLaunchShortLine();
  // What the shell passes: --kit-panel-top and --kit-sticky-top, the height above the page (its header and band) plus the page's own top padding.
  const vars = { "--kit-panel-top": (above + 16) + "px", "--kit-sticky-top": (above + 16) + "px" };
  return h(Garden, null,
    h("div", { ref: top },
      h("header", { style: { height: "88px", display: "flex", alignItems: "center", gap: "1rem", padding: "0 2rem", borderBottom: "1px solid var(--garden-line)" } },
        h("div", { style: { display: "flex", flexDirection: "column", justifyContent: "center", flex: "none" } },
          h("p", { style: { margin: 0, fontSize: ".75rem", letterSpacing: ".08em", textTransform: "uppercase", color: "var(--garden-ink-soft)" } }, "Stand-in for Admin's header"),
          h("h1", { className: "font-display", style: { margin: 0, fontSize: "1.5rem", color: "var(--garden-ink)" } }, "The grounds")),
        // --fold-band: the band's line and its doors folded into the header's own row.
        FOLD ? h("div", { style: { flex: "1 1 auto", minWidth: 0 } }, h(StatusBand, {
          label: "Launch · 10 open",
          sentence: "Journey to Launch: 10 blocking items open · 11 recommended remaining",
          short: short(10, 11),
          action: { label: "See the road to launch", href: "/journey-to-launch" },
          switches: h(LensToggle, { lens, onChange: setLens }),
          exit: h(SeeOldAdmin, { onPress: () => {} }),
          className: "doors-folded-band",
        })) : null),
      FOLD ? null : h(StatusBand, {
        label: "Launch · 10 open",
        sentence: "Journey to Launch: 10 blocking items open · 11 recommended remaining",
        short: short(10, 11),
        action: { label: "See the road to launch", href: "/journey-to-launch" },
        switches: h(LensToggle, { lens, onChange: setLens }),
        exit: h(SeeOldAdmin, { onPress: () => {} }),
      })),
    h("div", { style: { padding: "1rem", ...vars } },
      h(KitPage, {
        panel: h(SidePanel, { findLabel: "Find anything", guideLabel: "Scarlet", find: h(Find), guide: h(Guide) }),
        panelName: "Scarlet and Find anything",
        barLabel: "Ask Scarlet or find anything",
        ...(__PANEL_WIDTH__ ? { panelWidth: __PANEL_WIDTH__, onPanelWidthChange: () => {} } : {}),
      }, h(GroundsHome, { grounds: { places: ALL }, needs: { items: NEEDS, seeAll: { href: "/admin/fire" } } }))));
}

window.__placeCount = GARDEN_PLACE_KEYS.length;
window.__todayW = Object.fromEntries(GARDEN_PLACE_KEYS.map((k) => [k, GARDEN_PLACES[k].w]));
createRoot(document.getElementById("root")).render(h(I18nProvider, { i18n }, h(Page)));
`;

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>garden doors</title></head>
<body style="margin:0"><div id="root"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

/** The vite plugin that serves the page and its entry, and nothing else. */
function doorsPage() {
  return {
    name: "garden-doors-page",
    resolveId: (id) => (id === ENTRY_ID ? "\0garden-doors-entry.js" : null),
    load: (id) => (id === "\0garden-doors-entry.js" ? ENTRY.replace("__ROOM_COUNT__", String(roomCount)).replace("__FOLD_BAND__", String(foldBand)).replaceAll("__PANEL_WIDTH__", String(panelWidth)) : null),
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
/** How many of the four stand-in rooms each place carries (`--rooms N`, default 4). */
const roomCount = Math.min(4, Math.max(1, Number(flag("--rooms") ?? 4) || 4));
const foldBand = args.includes("--fold-band");
/** `--panel-width <px>`: the side panel as a person dragged it (KitPage clamps it to 320 px and 60% of the window). 0 is the standard width. */
const panelWidth = Math.max(0, Number(flag("--panel-width") ?? 0) || 0);

const rectText = (r) => `[x ${r.x.toFixed(1)}..${(r.x + r.w).toFixed(1)}, y ${r.y.toFixed(1)}..${(r.y + r.h).toFixed(1)}]`;
const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >= MIN_OVERLAP_PX && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= MIN_OVERLAP_PX;
const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
/** Today's map width at a window (garden.css before this layout, the shell's 19rem above it and the picker's line). */
const todayWidth = (vp) => Math.max(608, ((vp.height - 304 - 28) * 10) / 9);
/**
 * TODAY'S PAINTINGS, MEASURED: each sprite's box width on D (wt/garden-mount at 36939d67, PR #1954), on a real server
 * by the garden lane (28 Nov 2026). The Macaw Nest is new and has no figure there; it is held to the Hall's, the
 * painting of its own width. Check 7: no painting here is narrower than its figure.
 */
const TODAY_PX = {
  1280: { fire: 156, hall: 109, gate: 88, library: 88, greenhouse: 97, store: 97, tower: 48, spring: 109, stage: 109, ceiba: 122, nest: 109, watchtower: 48 },
  1440: { fire: 162, hall: 114, gate: 92, library: 92, greenhouse: 101, store: 101, tower: 48, spring: 114, stage: 114, ceiba: 126, nest: 114, watchtower: 48 },
};

/** Runs in the page: where every place's door, painting, plaque and row stand right now (viewport coordinates). */
function measure() {
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  const land = document.querySelector(".gd-land");
  const picker = document.querySelector(".gd-picker-corner");
  // Text that is cut: wider than its own box, or drawn with an ellipsis or a line clamp.
  const cut = [...document.querySelectorAll(".gd-place-name, .gd-place-text, .gd-need-what, .gd-need-name, .gd-need-door")]
    .filter((el) => {
      const cs = getComputedStyle(el);
      const clipped = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1;
      return clipped || cs.textOverflow === "ellipsis" || (cs.webkitLineClamp && cs.webkitLineClamp !== "none");
    })
    .map((el) => `${el.className.split(" ")[0]} "${el.textContent}"`);
  return {
    cut,
    units: land ? Number(land.style.getPropertyValue("--gd-units")) || 0 : 0,
    land: land ? box(land) : null,
    picker: picker && picker.offsetParent ? box(picker) : null,
    places: [...document.querySelectorAll("a.gd-place[href]")].map((door) => {
      const wrap = door.closest(".gd-place-wrap");
      const sprite = door.querySelector(".gd-sprite");
      const plaque = door.querySelector(".gd-plaque");
      const rows = wrap?.querySelector(":scope > .gd-rooms");
      const items = rows ? [...rows.querySelectorAll(":scope > li")] : [];
      const name = door.querySelector(".gd-place-name");
      return {
        name: name ? box(name) : null,
        href: door.getAttribute("href"),
        key: door.getAttribute("data-place"),
        open: wrap?.getAttribute("data-rooms-open") === "true",
        door: box(door),
        sprite: sprite ? box(sprite) : null,
        plaque: plaque ? box(plaque) : null,
        rows: rows ? box(rows) : null,
        rowLines: new Set(items.map((li) => Math.round(li.getBoundingClientRect().top))).size,
        rowItems: items.map((li) => li.textContent),
      };
    }),
  };
}

/** Runs in the page: is whatever is on top at (x, y) inside the door with this href? */
function topAt({ x, y, href }) {
  const el = document.elementFromPoint(x, y);
  const door = el?.closest(".gd-place");
  return { inside: !!door && door.getAttribute("href") === href, what: el ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}` : "nothing" };
}

async function openPage(browser, base, viewport) {
  const page = await browser.newPage({ viewport });
  const problems = [];
  page.setDefaultTimeout(180000); // the first view makes vite compile the whole garden and its stylesheet: minutes on a cold cache
  page.on("pageerror", (err) => problems.push(`uncaught error: ${String(err?.message ?? err).split("\n")[0].slice(0, 300)}`));
  const drawn = () => document.querySelectorAll("a.gd-place[href]").length === window.__placeCount && window.__placeCount > 0;
  try {
    await page.goto(`${base}${PAGE_URL}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(drawn, null, { timeout: 180000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    // vite may re-optimise its dependencies on first sight and reload the page once: draw it again if it did.
    await page.waitForFunction(drawn, null, { timeout: 30000 });
    await page.waitForFunction(() => [...document.querySelectorAll("img.gd-sprite")].every((i) => i.complete), null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(300);
  } catch (err) {
    await page.close();
    throw new Error(`the places did not draw at ${viewport.width}x${viewport.height}: ${String(err?.message ?? err).split("\n")[0]}${problems.length ? " (" + problems.join("; ") + ")" : ""}`);
  }
  return { page, problems };
}

async function checkWidth(browser, base, viewport, results, scales) {
  const { page, problems } = await openPage(browser, base, viewport);
  if (shotsDir) {
    fs.mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({ path: path.join(shotsDir, `grounds2-real-${viewport.width}${foldBand ? "-folded" : ""}${panelWidth ? `-panel${panelWidth}` : ""}.png`) });
  }
  // 4, 5 and 6: the resting map.
  const rest = await page.evaluate(measure);
  const todayW = await page.evaluate(() => window.__todayW);
  const mapFails = [];
  const placeBox = (p) => p.door;
  for (let i = 0; i < rest.places.length; i++) {
    const a = rest.places[i];
    for (let j = i + 1; j < rest.places.length; j++) {
      const b = rest.places[j];
      if (overlaps(placeBox(a), placeBox(b))) mapFails.push(`${a.key}'s box ${rectText(placeBox(a))} overlaps ${b.key}'s box ${rectText(placeBox(b))}`);
    }
    if (rest.picker && overlaps(placeBox(a), rest.picker)) mapFails.push(`${a.key}'s box ${rectText(placeBox(a))} overlaps the Scenery button ${rectText(rest.picker)}`);
    if (rest.land && !inside(placeBox(a), rest.land)) mapFails.push(`${a.key}'s box ${rectText(placeBox(a))} leaves the land ${rectText(rest.land)}`);
    for (const b of rest.places) if (a.sprite && b.name && overlaps(a.sprite, b.name)) mapFails.push(`${a.key}'s painting ${rectText(a.sprite)} crosses ${b.key}'s name ${rectText(b.name)}`);
  }
  for (const c of rest.cut) mapFails.push(`cut: ${c}`);
  const tw = todayWidth(viewport);
  const scale = rest.places
    .filter((p) => p.sprite && p.key !== "nest")
    .map((p) => ({ key: p.key, scale: p.sprite.w / ((todayW[p.key] * tw) / 100), px: p.sprite.w }));
  // What the land's height would need to be for every painting to be at least today's: one unit of painting is today's
  // width over 100, and the rows hold `units` of them (the plaques and quick rows stay as they are).
  const fire = rest.places.find((p) => p.key === "fire");
  const kNow = fire?.sprite ? fire.sprite.w / 26 : 0;
  const kToday = tw / 100;
  const short = rest.units && kNow ? Math.max(0, rest.units * (kToday - kNow)) : 0;
  scales.push({ width: viewport.width, land: rest.land, scale, short, kNow, kToday, units: rest.units });
  // 7. no painting narrower than today's on D.
  const today = TODAY_PX[viewport.width] ?? {};
  const table = [];
  for (const p of rest.places) {
    if (!p.sprite || !(p.key in today)) continue;
    table.push(`${p.key} ${p.sprite.w.toFixed(1)}/${today[p.key]} (${(p.sprite.w / today[p.key]).toFixed(2)})`);
    if (p.sprite.w < today[p.key] - 0.5) mapFails.push(`${p.key}'s painting is ${p.sprite.w.toFixed(1)}px wide, under today's ${today[p.key]}px on D`);
  }
  const stripBox = await page.evaluate(() => {
    const el = document.querySelector(".gd-needs");
    return el ? { top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom } : null;
  });
  const strip = stripBox?.bottom ?? null;
  // 8. the land never stands over the strip: the strip moves down below the land, and below the fold if it must.
  if (stripBox && rest.land && stripBox.top < rest.land.y + rest.land.h - 0.5) mapFails.push(`the land (to ${(rest.land.y + rest.land.h).toFixed(0)}) stands over the strip (from ${stripBox.top.toFixed(0)})`);
  results.push({ width: viewport.width, key: "(today)", opened: true, fails: [], note: [`against D: ${table.join(", ")}; strip ends at ${strip == null ? "none" : strip.toFixed(0)} of ${viewport.height}`] });
  results.push({ width: viewport.width, key: "(map)", opened: true, fails: mapFails, note: [`${rest.places.length} places, land ${rest.land ? `${rest.land.w.toFixed(1)}x${rest.land.h.toFixed(1)}` : "none"}${foldBand ? ", band folded" : ""}`] });

  for (const href of rest.places.map((p) => p.href)) {
    const key = href.replace("/admin/", "");
    const fails = [];
    const note = [];
    await page.mouse.move(2, 2);
    await page.waitForFunction(() => !document.querySelector('.gd-place-wrap[data-rooms-open="true"]'), null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => window.history.replaceState(null, "", "/"));
    let all = await page.evaluate(measure);
    let me = all.places.find((p) => p.href === href);
    if (!me.sprite) {
      results.push({ width: viewport.width, key, opened: false, fails: ["the place drew no .gd-sprite (its art did not load, or it drew its fallback), so there is no painting to press"], note: [] });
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
    await page.waitForTimeout(250); // the row's own settle (and its fit), so its box is where it stays
    all = await page.evaluate(measure);
    me = all.places.find((p) => p.href === href);
    if (!opened) fails.push("hovering the painting did not open the quick row");
    // 2. the row covers no place's painting or plaque, nor the picker, and is one line
    if (me.rows && opened) {
      for (const other of all.places) {
        for (const part of ["sprite", "plaque"]) {
          if (other[part] && overlaps(me.rows, other[part])) {
            const who = other.href === href ? "its OWN" : `${other.key}'s`;
            fails.push(`the row ${rectText(me.rows)} covers ${who} ${part} ${rectText(other[part])}`);
          }
        }
      }
      if (all.picker && overlaps(me.rows, all.picker)) fails.push(`the row ${rectText(me.rows)} covers the Scenery button ${rectText(all.picker)}`);
      if (all.land && !inside(me.rows, all.land)) fails.push(`the row ${rectText(me.rows)} leaves the land ${rectText(all.land)}`);
      if (me.rowLines !== 1) fails.push(`the row stands on ${me.rowLines} lines`);
      note.push(`row ${rectText(me.rows)} [${me.rowItems.join(" | ")}]`);
    } else if (opened) fails.push("the place has no quick row box");
    // 3. what is on top at the painting's centre
    const top = await page.evaluate(topAt, { x: cx, y: cy, href });
    if (!top.inside) fails.push(`at the painting's centre (${cx.toFixed(0)}, ${cy.toFixed(0)}) the top element is ${top.what}, outside this place's door`);
    if (shotsDir && key === shotPlace) await page.screenshot({ path: path.join(shotsDir, `quickrow-under-${viewport.width}.png`) });
    // 1. the press
    await page.mouse.down();
    await page.mouse.up();
    const went = await page
      .waitForFunction((h) => window.location.pathname === h, href, { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    const at = await page.evaluate(() => window.location.pathname);
    if (!went) fails.push(`the press at (${cx.toFixed(0)}, ${cy.toFixed(0)}) did not open ${href} (the page is at ${at})`);
    results.push({ width: viewport.width, key, opened: went, fails, note });
  }
  if (problems.length) results.push({ width: viewport.width, key: "(page)", opened: true, fails: problems, note: [] });
  await page.close();
}

async function phoneShots(browser, base) {
  const { page } = await openPage(browser, base, PHONE);
  await page.screenshot({ path: path.join(shotsDir, `grounds2-real-${PHONE.width}.png`), fullPage: true });
  await page.click("[data-kit-bar]").catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotsDir, `grounds2-real-${PHONE.width}-sheet.png`) });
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
  const scales = [];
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
    for (const vp of VIEWPORTS) await checkWidth(browser, `http://127.0.0.1:${port}`, vp, results, scales);
    if (shotsDir && !foldBand) await phoneShots(browser, `http://127.0.0.1:${port}`);
  } catch (err) {
    console.error(`check-garden-doors: the harness could not run: ${String(err?.message ?? err)}`);
    return 2;
  } finally {
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
  }
  let failed = 0;
  console.log(`rooms per place: ${roomCount}`);
  for (const r of results) {
    const ok = r.fails.length === 0;
    if (!ok) failed++;
    console.log(`${r.width} ${r.key.padEnd(10)} click opened it: ${r.opened ? "yes" : "no "}  ${ok ? "ok  " : "FAIL"} ${r.note.join(" ")}`);
    for (const f of r.fails) console.log(`    - ${f}`);
  }
  for (const s of scales) {
    const min = s.scale.reduce((a, b) => (b.scale < a.scale ? b : a), s.scale[0]);
    console.log(`${s.width} painting scale against today's: smallest ${min.scale.toFixed(2)} (${min.key}); ${s.scale.map((x) => `${x.key} ${x.scale.toFixed(2)}`).join(", ")}`);
    console.log(`${s.width} land ${s.land ? `${s.land.w.toFixed(1)}x${s.land.h.toFixed(1)}` : "none"}: one unit ${s.kNow.toFixed(3)}px, today's ${s.kToday.toFixed(3)}px, ${s.units} units; ${s.short > 0 ? `the map needs ${s.short.toFixed(1)}px more height for 1.00` : "every painting at least today's"}`);
  }
  console.log(failed ? `check-garden-doors: ${failed} of ${results.length} lines FAILED` : `check-garden-doors: all ${results.length} lines passed`);
  return failed ? 1 : 0;
}

main().then((code) => process.exit(code));
