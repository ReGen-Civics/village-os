/**
 * THE WIDE MAP'S LAYOUT, AS GEOMETRY (the end-test lane's finding, 28 Nov 2026: the Tower's box overlapped four
 * neighbours at 1440x900). Every place on the wide map is laid out here exactly as garden.css lays it out: its column
 * from the table, its row's top from `wideRows`, its painting `w` units of `--gd-k` wide, its plaque under it and its
 * quick row's line reserved under the plaque, with the stylesheet's own lengths read out of garden.css. Then, at the
 * two lands the real frame measured (scripts/check-garden-doors.mjs: 923x600 at 1440x900, 816x500 at 1280x800, the
 * work two thirds beside the side panel):
 *
 *   - no two places' boxes (painting and plaque) overlap, and none overlaps the ground picker's corner;
 *   - a quick row, open under any one plaque, covers no other place's painting or plaque, nor the picker;
 *   - everything stays inside the land.
 *
 * A plaque's width is not known without a browser, so it is taken at its widest reasonable size from its words (from
 * 8rem to 13rem, as the stylesheet bounds it). The browser check measures the real boxes; this test holds the table
 * and the arithmetic, and fails by name when a spot, a width or a row is moved into a neighbour.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { GARDEN_PLACE_KEYS, GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, type GardenPlaceKey } from "@shared/gardenArt";
import { rowAt, wideRows, wideUnits, wideW } from "./Grounds";
import { GARDEN_PLACES } from "./places";
import { ONE_LINE_LETTERS } from "./Place";

i18n.loadAndActivate({ locale: "en", messages: {} });
const css = fs.readFileSync(path.join(__dirname, "garden.css"), "utf8");
const REM = 16;
const rem = (name: string): number => {
  const m = new RegExp(`${name}:\\s*([0-9.]+)rem`).exec(css);
  if (!m) throw new Error(`garden.css has no ${name}`);
  return Number(m[1]) * REM;
};
const PLAQUE_SHOWS = rem("--gd-plaque");
const QUICK = rem("--gd-quick");
const GAP = rem("--gd-rowgap");
/** The floor under one unit of painting, in px (garden.css `--gd-k-floor`). */
const FLOOR = Number(/--gd-k-floor:\s*([0-9.]+)px/.exec(css)?.[1]);
/**
 * TODAY'S PAINTINGS, MEASURED on D (wt/garden-mount at 36939d67, PR #1954) by the garden lane, 28 Nov 2026: each
 * sprite's box width in px. The Macaw Nest is new; it is held to the Hall's, the painting of its own width.
 */
const TODAY_PX: Record<"1280" | "1440", Record<GardenPlaceKey, number>> = {
  "1280": { fire: 156, hall: 109, gate: 88, library: 88, greenhouse: 97, store: 97, tower: 48, spring: 109, stage: 109, ceiba: 122, nest: 109, watchtower: 48 },
  "1440": { fire: 162, hall: 114, gate: 92, library: 92, greenhouse: 101, store: 101, tower: 48, spring: 114, stage: 114, ceiba: 126, nest: 114, watchtower: 48 },
};
/** The plaque's height as drawn: the name's line, the second line, its padding and its edge. */
const PLAQUE_H = 16 * 1.2 + 12 * (4 / 3) + 0.5625 * REM + 2;
/** Scenery, one small button in the land's lower right corner (measured: about 96 by 32), with its 0.5rem inset. */
const PICKER = { w: 110, h: 34, inset: 8 };
/** How far a plaque stands over its painting's foot (garden.css, the wide map's plaque: margin-top -0.25rem). */
const OVER = 0.25 * REM;
/** Where the name sits inside its plaque: under the top padding (0.25rem) and the edge (1px), inside 0.75rem a side. */
const NAME_TOP = 0.25 * REM + 1;
const NAME_SIDE = 0.75 * REM;
const NAME_H = 16 * 1.2;

type Box = { x: number; y: number; w: number; h: number; who: string };
const hit = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >= 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= 1;

/** The widest a plaque may be on the wide map, read out of the stylesheet. */
const PLAQUE_MAX = Number(/\.gd-grounds\[data-fill="true"\] \.gd-place\[data-lens="grounds"\] > \.gd-plaque \{\s*min-width: 8rem;\s*max-width: ([0-9.]+)rem;/.exec(css)?.[1]) * REM;
/**
 * A plaque's width from its words, as the stylesheet bounds it: 8rem to its widest, padding 0.75rem a side. On the map it
 * holds the name and one short line: the place's own word, "Needs you" or "Not built yet" (Place.tsx), never what it holds
 * in full.
 */
function plaqueWidth(place: GardenPlaceKey): number {
  const name = i18n._(GARDEN_PLACES[place].name).length * 9.2;
  const line = Math.max(i18n._(GARDEN_PLACES[place].short).length, "Needs you".length, "Not built yet".length) * 6.6 + 16;
  return Math.min(PLAQUE_MAX, Math.max(8 * REM, Math.max(name, line) + 24));
}

/** The land's height at the least: its rows at the floor (garden.css, the land's min-height). */
const floorHeight = (units: number) => Math.max(22 * REM, units * FLOOR + 3 * (PLAQUE_SHOWS + QUICK) + 4 * GAP);

function lay(W: number, given: number) {
  const keys = [...GARDEN_PLACE_KEYS];
  const rows = wideRows(keys);
  // The land never draws shorter than its floor needs: on a short screen it takes the height.
  const H = Math.max(given, floorHeight(rows.units));
  const k = Math.max(FLOOR, Math.min((H - 3 * (PLAQUE_SHOWS + QUICK) - 4 * GAP) / rows.units, (W / 4 - 12) / 26));
  return {
    k,
    H,
    places: keys.map((place) => {
      const at = rows.at[place];
      const top = at.above * k + at.rows * (PLAQUE_SHOWS + QUICK + GAP) + GAP;
      const cx = (GARDEN_PLACES[place].wide.x / 100) * W;
      const sw = wideW(place) * k;
      const sh = wideUnits(place) * k;
      const pw = plaqueWidth(place);
      const width = Math.max(sw, pw);
      const sprite: Box = { x: cx - sw / 2, y: top, w: sw, h: sh, who: `${place}'s painting` };
      const plaque: Box = { x: cx - pw / 2, y: top + sh - OVER, w: pw, h: PLAQUE_H, who: `${place}'s plaque` };
      const name: Box = { x: plaque.x + NAME_SIDE, y: plaque.y + NAME_TOP, w: pw - 2 * NAME_SIDE, h: NAME_H, who: `${place}'s name` };
      const box: Box = { x: cx - width / 2, y: top, w: width, h: sh + PLAQUE_SHOWS, who: `${place}'s box` };
      // The row at its widest (14rem), standing from the edge garden.css stands it from.
      const rw = Math.max(width, 14 * REM);
      const from = rowAt(GARDEN_PLACES[place].wide.x) / 100;
      const row: Box = { x: cx - width / 2 + width * from - rw * from, y: top + sh + PLAQUE_SHOWS, w: rw, h: QUICK, who: `${place}'s quick row` };
      return { place, sprite, plaque, name, box, row };
    }),
  };
}

describe("the wide map's signs", () => {
  it("hold every place's name on one line: a second line stood a sign over its own quick row and its neighbour's", () => {
    expect(PLAQUE_MAX).toBeGreaterThan(0);
    for (const k of GARDEN_PLACE_KEYS) {
      const name = i18n._(GARDEN_PLACES[k].name);
      expect(name.length, `${name}: past this many letters a name takes the smaller size`).toBeLessThanOrEqual(ONE_LINE_LETTERS);
      expect(name.length * 9.2 + 24 + 2, name).toBeLessThanOrEqual(PLAQUE_MAX);
    }
  });
});

describe("the wide map's rows", () => {
  it("are as tall as their tallest painting, and a shorter painting stands on the same line as its row's plaques", () => {
    const rows = wideRows([...GARDEN_PLACE_KEYS]);
    const tallest = [0, 1, 2].map((r) => Math.max(...GARDEN_PLACE_KEYS.filter((k) => GARDEN_PLACES[k].wide.row === r).map(wideUnits)));
    expect(rows.units).toBeCloseTo(tallest[0] + tallest[1] + tallest[2], 2);
    for (const k of GARDEN_PLACE_KEYS) {
      const r = GARDEN_PLACES[k].wide.row;
      const foot = rows.at[k].above + wideUnits(k);
      expect(foot, k).toBeCloseTo(tallest.slice(0, r + 1).reduce((a, b) => a + b, 0), 2);
      expect(rows.at[k].rows, k).toBe(r);
    }
  });

  it("size each painting by its built shape", () => {
    for (const k of GARDEN_PLACE_KEYS) expect(wideUnits(k), k).toBeCloseTo((wideW(k) * GARDEN_SPRITE_HEIGHT) / GARDEN_SPRITE_WIDTHS[k].built, 6);
  });

  it("put the Macaw Nest at the edge beside the side panel, a little apart, in the middle row", () => {
    expect(GARDEN_PLACES.nest.wide.x).toBeGreaterThanOrEqual(85);
    expect(GARDEN_PLACES.nest.wide.row).toBe(1);
  });
});

describe.each([
  // The lands the frame measures in KitPage beside the side panel (scripts/check-garden-doors.mjs, 28 Nov 2026: 340 px
  // from 1280 to 1440): band in its own row, and band folded into the header.
  { at: "1440x900", W: 923, H: 611, today: "1440" as const },
  { at: "1440x900, band folded", W: 923, H: 682, today: "1440" as const },
  { at: "1280x800", W: 884, H: 520, today: "1280" as const },
  { at: "1280x800, band folded", W: 884, H: 590, today: "1280" as const },
])("the wide map at $at (land $W by $H)", ({ W, H: given, today }) => {
  const { places, H } = lay(W, given);

  it("draws no painting smaller than today's on D, each one measured", () => {
    const short: string[] = [];
    for (const p of places) if (p.sprite.w < TODAY_PX[today][p.place] - 0.5) short.push(`${p.place} ${p.sprite.w.toFixed(1)} < ${TODAY_PX[today][p.place]}`);
    expect(short).toEqual([]);
  });
  const picker: Box = { x: W - PICKER.inset - PICKER.w, y: H - PICKER.inset - PICKER.h, w: PICKER.w, h: PICKER.h, who: "the ground picker" };
  const land: Box = { x: 0, y: 0, w: W, h: H, who: "the land" };
  const inLand = (b: Box) => b.x >= 0 && b.y >= 0 && b.x + b.w <= land.w && b.y + b.h <= land.h;

  it("has no two places' boxes overlapping, and none on the ground picker", () => {
    const found: string[] = [];
    for (let i = 0; i < places.length; i++) {
      for (let j = i + 1; j < places.length; j++) if (hit(places[i].box, places[j].box)) found.push(`${places[i].box.who} overlaps ${places[j].box.who}`);
      if (hit(places[i].box, picker)) found.push(`${places[i].box.who} overlaps the ground picker`);
    }
    expect(found).toEqual([]);
  });

  it("opens every quick row on empty ground: no other painting, no plaque, not the picker", () => {
    const found: string[] = [];
    for (const p of places) {
      for (const q of places) {
        if (q === p) continue;
        for (const b of [q.sprite, q.plaque]) if (hit(p.row, b)) found.push(`${p.row.who} covers ${b.who}`);
      }
      if (hit(p.row, picker)) found.push(`${p.row.who} covers the ground picker`);
    }
    expect(found).toEqual([]);
  });

  it("draws no painting across any plaque's name, its own included: a plaque stands in front of its painting's foot or below it", () => {
    const found: string[] = [];
    for (const p of places) for (const q of places) if (hit(p.sprite, q.name)) found.push(`${p.sprite.who} crosses ${q.name.who}`);
    expect(found).toEqual([]);
    // The plaque shows under the painting no more than the stylesheet reserves for it.
    expect(PLAQUE_H - OVER).toBeLessThanOrEqual(PLAQUE_SHOWS + 0.5);
  });

  it("keeps every place and its quick row inside the land", () => {
    for (const p of places) {
      expect(inLand(p.box), p.box.who).toBe(true);
      expect(inLand(p.row), p.row.who).toBe(true);
    }
  });
});
