/**
 * THE GARDEN'S TOKENS, MEASURED. garden.css declares the night-first tokens on
 * `.garden`, each read off the night palette in client/src/index.css. This
 * file resolves every one to the colour a page paints and measures each pair
 * the garden draws: words want 4.5:1 (WCAG 1.4.3), and a mark that carries
 * meaning (a lantern, a stone, an edge, the focus ring) wants 3:1 (1.4.11).
 *
 * It also holds the two things a stylesheet can quietly lose: a literal colour
 * (which no village's night could re-tint), and motion outside the
 * reduced-motion guard.
 *
 * And the table of places: all ten keys, each with a name, a line and a spot.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { contrastRatio } from "@shared/brandTokens";
import { GARDEN_PLACE_KEYS, gardenArtFiles } from "@shared/gardenArt";
import { GARDEN_FRAME_TWO_COLUMNS_REM } from "./frame";
import { GARDEN_EXIT } from "@/components/journey/look";
import { GARDEN_PLACES, PLACE_NAME_MAX, tidyPlaceName } from "./places";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
// The scope's tokens live in gardenScope.css, the pieces' rules in garden.css: read as one, scope first.
const gardenCss = strip(["gardenScope.css", "garden.css"].map((f) => readFileSync(path.resolve(__dirname, f), "utf8")).join("\n"));
const indexCss = readFileSync(path.resolve(__dirname, "../../../index.css"), "utf8");

/** The light look's block, the same names in daylight (../adminLook.ts puts the attribute on). */
const DAY = ':root[data-admin-look="day"] .garden {';

/** One block's custom properties, in the order written: `.garden { ... }`, or the light look's. */
function gardenBlock(opens = ".garden {"): Record<string, string> {
  const open = gardenCss.indexOf(opens);
  if (open < 0) throw new Error(`garden.css has no \`${opens}\` block`);
  const block = gardenCss.slice(open, gardenCss.indexOf("\n}", open));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/gi)) out[m[1]] = m[2].trim();
  return out;
}

/** index.css's palette block: every `--pal-*: #rrggbb;` line (the same reading modePalettes.test.ts makes). */
function palette(): Record<string, string> {
  const at = indexCss.indexOf("THE MODE PALETTES");
  const open = indexCss.indexOf(":root {", at);
  const block = indexCss.slice(open, indexCss.indexOf("\n}", open));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--pal-[a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)) out[m[1]] = m[2].toLowerCase();
  return out;
}

/** Split on the commas that are not inside brackets. */
function splitTop(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) {
      parts.push(s.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(s.slice(from));
  return parts.map((p) => p.trim());
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;

const TOKENS = gardenBlock();
const DAY_TOKENS = gardenBlock(DAY);
const SCOPE: Record<string, string> = { ...palette(), ...TOKENS };
const DAY_SCOPE: Record<string, string> = { ...SCOPE, ...DAY_TOKENS };

/** The colour a value paints, for the two forms garden.css allows itself: var(--name, fallback) and color-mix(in srgb, A n%, B). */
function resolve(value: string, scope = SCOPE, depth = 0): string {
  if (depth > 12) throw new Error(`"${value}" does not settle`);
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (v === "black") return "#000000";
  if (v === "white") return "#ffffff";
  const asVar = /^var\(([\s\S]*)\)$/.exec(v);
  if (asVar) {
    const [name, ...fallback] = splitTop(asVar[1]);
    if (scope[name] !== undefined) return resolve(scope[name], scope, depth + 1);
    if (fallback.length > 0) return resolve(fallback.join(", "), scope, depth + 1);
    throw new Error(`${name} is set nowhere and has no fallback`);
  }
  const asMix = /^color-mix\(in srgb,([\s\S]*)\)$/.exec(v);
  if (asMix) {
    const [first, second] = splitTop(asMix[1]);
    const weighted = /^([\s\S]*?)\s+(\d+(?:\.\d+)?)%$/.exec(first);
    if (!weighted || !second) throw new Error(`"${v}" is not "A n%, B"`);
    const share = Number(weighted[2]) / 100;
    const a = rgb(resolve(weighted[1], scope, depth + 1));
    const b = rgb(resolve(second, scope, depth + 1));
    return hex(a.map((n, i) => n * share + b[i] * (1 - share)));
  }
  throw new Error(`"${v}" is neither a var() nor a color-mix(in srgb, A n%, B)`);
}

const token = (name: string) => {
  const value = TOKENS[`--garden-${name}`];
  if (value === undefined) throw new Error(`garden.css declares no --garden-${name}`);
  return resolve(value);
};
const dayToken = (name: string) => resolve(DAY_SCOPE[`--garden-${name}`], DAY_SCOPE);

const TEXT = 4.5;
const MARK = 3;
type Pair = [what: string, fg: string, bg: string, wanted: number];

/** Every surface the garden sets words on. Words on the land always sit on a plaque (wood), never on the land. */
const SURFACES = ["ground", "band", "surface", "raised", "wood", "warm"] as const;

const PAIRS: Pair[] = [
  ...SURFACES.flatMap((s): Pair[] => [
    [`text on ${s}`, "ink", s, TEXT],
    [`quiet text on ${s}`, "ink-soft", s, TEXT],
    [`gold words (a status label, an eyebrow, a link) on ${s}`, "gold", s, TEXT],
    [`a place's name on ${s}`, "gold-lit", s, TEXT],
    [`a lit lantern on ${s}`, "lantern-lit", s, MARK],
    [`a dark lantern on ${s}`, "lantern-dark", s, MARK],
    [`a walked stone's ring on ${s}`, "stone-walked", s, MARK],
    [`the stone you stand on, on ${s}`, "stone-current", s, MARK],
    [`a stone ahead on ${s}`, "stone-ahead", s, MARK],
    [`firefly light on ${s}`, "firefly", s, MARK],
    [`an edge or a field on ${s}`, "line", s, MARK],
    [`the focus ring on ${s}`, "gold-lit", s, MARK],
  ]),
  ["the main act's label, and the chosen lens's (ground on gold)", "ground", "gold", TEXT],
  ["an error on a panel", "warn", "surface", TEXT],
  ["an error on a tile", "warn", "raised", TEXT],
  ["held or done on a panel", "living", "surface", TEXT],
  ["held or done on a tile", "living", "raised", TEXT],
  // The way back to the grounds (the lead, 1 Dec 2026): its words on its own solid fill, and the fill against what it
  // stands on, so the control reads as a shape on the place's ground and on the band.
  ["the way back's words on its fill", "way-ink", "way", TEXT],
  ["the way back's fill on the ground", "way", "ground", MARK],
  ["the way back's fill on the band", "way", "band", MARK],
  // A place closed to you (Rye, 28 Nov 2026): its plaque is the cold wood, and everything on it is measured there.
  ["a closed place's name, and its 'Closed to you', on the cold wood", "closed-ink", "closed-wood", TEXT],
  ["a closed place's latch on the cold wood", "closed-ink", "closed-wood", MARK],
  ["who holds a closed place, on the cold wood", "ink", "closed-wood", TEXT],
  ["'Ask to hold this' words on the cold wood", "gold", "closed-wood", TEXT],
  ["the 'Ask to hold this' button's edge on its ring of cold wood", "gold", "closed-wood", MARK],
  ["the 'Ask to hold this' focus ring on its ring of cold wood", "gold", "closed-wood", MARK],
  ["a closed place's focus ring on the ground", "closed-ink", "ground", MARK],
  ["a closed place's focus ring on the band", "closed-ink", "band", MARK],
];

describe("the garden's tokens", () => {
  it("names every token the look is built from", () => {
    for (const name of ["ground", "surface", "raised", "ink", "ink-soft", "line", "lantern-lit", "lantern-dark", "stone-walked", "stone-current", "stone-ahead", "firefly"]) {
      expect(TOKENS[`--garden-${name}`], `--garden-${name}`).toBeDefined();
    }
  });

  it("derives every one from the night palette: each resolves, through var() and color-mix only", () => {
    for (const [name, value] of Object.entries(TOKENS)) {
      if (!name.startsWith("--garden-")) continue;
      expect(resolve(value), name).toMatch(/^#[0-9a-f]{6}$/);
    }
    // The base seven are the palette's own lines, with nothing mixed in.
    const P = palette();
    expect(token("ground")).toBe(P["--pal-night-ground"]);
    expect(token("surface")).toBe(P["--pal-night-panel"]);
    expect(token("raised")).toBe(P["--pal-night-panel-raised"]);
    expect(token("ink")).toBe(P["--pal-night-ink"]);
    expect(token("ink-soft")).toBe(P["--pal-night-ink-dim"]);
    expect(token("line")).toBe(P["--pal-night-edge"]);
    expect(token("gold")).toBe(P["--pal-night-accent"]);
  });

  it.each(PAIRS)("%s", (_what, fg, bg, wanted) => {
    const ratio = contrastRatio(token(fg), token(bg));
    expect(ratio, `${token(fg)} on ${token(bg)} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(wanted);
  });

  it.each(PAIRS)("in the light look, %s", (_what, fg, bg, wanted) => {
    const ratio = contrastRatio(dayToken(fg), dayToken(bg));
    expect(ratio, `${dayToken(fg)} on ${dayToken(bg)} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(wanted);
  });

  it("the light look sets the garden's own names and no other, each off the day palette, and leaves none of them at night", () => {
    const names = Object.keys(DAY_TOKENS);
    expect(names.filter((n) => TOKENS[n] === undefined)).toEqual([]);
    const night = Object.entries(palette()).filter(([n]) => n.startsWith("--pal-night-")).map(([, v]) => v);
    for (const n of Object.keys(TOKENS).filter((t) => t.startsWith("--garden-"))) expect(night, n).not.toContain(resolve(DAY_SCOPE[n], DAY_SCOPE));
    // The land's own band, panel and ink are the day's, unmixed; and it is day, not the night turned inside out.
    const P = palette();
    expect(dayToken("ground")).toBe(P["--pal-day-ground"]);
    expect(dayToken("surface")).toBe(P["--pal-day-panel"]);
    expect(dayToken("ink")).toBe(P["--pal-day-ink"]);
    expect(dayToken("gold")).toBe(P["--pal-day-accent"]);
  });

  it("by day the names on the map and every focus ring are deepened from the accent, so a village that sets its own has them too", () => {
    expect(DAY_TOKENS["--garden-gold-lit"]).toBe("color-mix(in srgb, var(--garden-gold) 65%, black)");
    // A brown accent gives brown names, and they read on every ground a name stands on.
    const own = { ...DAY_SCOPE, "--day-accent": "#7a4a1e" };
    const names = resolve(DAY_TOKENS["--garden-gold-lit"], own);
    expect(names).not.toBe(dayToken("gold-lit"));
    for (const s of ["ground", "surface", "raised"]) expect(contrastRatio(names, dayToken(s)), s).toBeGreaterThanOrEqual(TEXT);
  });

  it("by day no lights drift: brown specks on cream, where the lit lantern says the same", () => {
    expect(gardenCss).toMatch(/:root\[data-admin-look="day"\] \.garden \.nk-ff-layer \{\s*display: none;/);
  });

  it("hands the page's own tokens the garden's, so semantic classes draw in its night", () => {
    expect(TOKENS["--background"]).toBe("var(--garden-ground)");
    expect(TOKENS["--foreground"]).toBe("var(--garden-ink)");
    expect(TOKENS["--card"]).toBe("var(--garden-surface)");
    expect(TOKENS["--muted"]).toBe("var(--garden-raised)");
    expect(TOKENS["--muted-foreground"]).toBe("var(--garden-ink-soft)");
    expect(TOKENS["--border"]).toBe("var(--garden-line)");
    expect(TOKENS["--sheet-notice"]).toBe("var(--garden-gold)");
    // The trail's stones read a name of their own, settled where it is declared: 2.35 to 1 on the stone you stand on until it was said here.
    expect(TOKENS["--jw-gold"]).toBe("var(--garden-gold)");
  });

  it("by day a lit lantern is a flame, larger than the hollow one, with the dark edge that keeps it 3:1 off its plaque", () => {
    const rule = (selector: string) => gardenCss.slice(gardenCss.indexOf(`${selector} {`), gardenCss.indexOf("}", gardenCss.indexOf(`${selector} {`)));
    const hollow = rule("\n.gd-lantern");
    const lit = rule(':root[data-admin-look="day"] .gd-lantern[data-lit="true"]');
    const size = (r: string) => Number(/width: ([\d.]+)rem/.exec(r)![1]);
    expect(size(lit)).toBeGreaterThanOrEqual(size(hollow) * 1.4);
    // A drop with its point up, filled, in the flame's own amber: never told from the hollow one by colour alone.
    expect(lit).toMatch(/border-radius: 6% 56% 56% 56%;\s*transform: rotate\(45deg\);/);
    expect(lit).toContain("background-color: var(--gd-flame)");
    // Its edge stays the measured lantern token (the day pairs above hold it to 3:1 on the plaque).
    expect(lit).not.toMatch(/border-color/);
  });

  it("carries no literal colour, so a village's night re-tints all of it", () => {
    expect(gardenCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(gardenCss).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch)\(/);
  });

  it("keeps the map's promise: a column of 26% of the land for each place", () => {
    expect(gardenCss).toContain("width: min(12rem, 26cqw);");
  });

  it("moves nothing outside the reduced-motion guard", () => {
    const at = gardenCss.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(at).toBeGreaterThan(0);
    const outside = gardenCss.slice(0, at);
    expect(outside).not.toMatch(/\b(?:transition|animation)(?:-[a-z-]+)?\s*:/);
    // The guard is the last block in the file, so nothing follows it unguarded.
    expect(gardenCss.slice(at).match(/@media/g)).toHaveLength(1);
  });
});

describe("the places", () => {
  i18n.loadAndActivate({ locale: "en", messages: {} });

  it("has a row for every key, and no other", () => {
    expect(Object.keys(GARDEN_PLACES).sort()).toEqual([...GARDEN_PLACE_KEYS].sort());
    expect(GARDEN_PLACE_KEYS).toEqual(["fire", "hall", "gate", "library", "greenhouse", "store", "tower", "spring", "stage", "ceiba", "nest", "watchtower"]);
  });

  it("names each place and says what it holds, with no two names the same", () => {
    const names = GARDEN_PLACE_KEYS.map((k) => i18n._(GARDEN_PLACES[k].name));
    expect(names).toEqual(["The Fire", "The Hall", "The Gate", "The Library", "The Greenhouse", "The Store", "The Tower", "The Spring", "The Stage", "The Ceiba", "The Macaw Nest", "The Sun Watchtower"]);
    expect(new Set(names).size).toBe(GARDEN_PLACE_KEYS.length);
    for (const k of GARDEN_PLACE_KEYS) expect(i18n._(GARDEN_PLACES[k].holds).length, k).toBeGreaterThan(0);
  });

  it("puts each place on the land by percentage, inside it, each on a spot of its own", () => {
    const spots = new Set<string>();
    for (const k of GARDEN_PLACE_KEYS) {
      const { x, y, w } = GARDEN_PLACES[k];
      expect(x, k).toBeGreaterThan(0);
      expect(x, k).toBeLessThan(100);
      expect(y, k).toBeGreaterThanOrEqual(0);
      expect(y, k).toBeLessThan(80);
      expect(w, k).toBeGreaterThan(0);
      // garden.css gives each place a column at most 26% of the land wide, centred on x:
      // the building fits its column, and the column never leaves the land.
      expect(w, k).toBeLessThanOrEqual(26);
      expect(x, k).toBeGreaterThanOrEqual(13);
      expect(x, k).toBeLessThanOrEqual(87);
      spots.add(`${x},${y}`);
    }
    expect(spots.size).toBe(GARDEN_PLACE_KEYS.length);
  });

  it("has two paintings for every place in the art table", () => {
    for (const k of GARDEN_PLACE_KEYS) {
      expect(gardenArtFiles()).toContain(`${k}.webp`);
      expect(gardenArtFiles()).toContain(`${k}-scaffold.webp`);
    }
  });

  it("tidies a typed name: trimmed, one space, never past the longest allowed", () => {
    expect(tidyPlaceName("  The   Long\nHouse ")).toBe("The Long House");
    expect(tidyPlaceName("   ")).toBe("");
    expect(tidyPlaceName("x".repeat(90))).toHaveLength(PLACE_NAME_MAX);
  });
});

describe("what the garden's stylesheet promises a host page", () => {
  /** The first rule for one selector, as `property: value` pairs. */
  const rule = (selector: string): Record<string, string> => {
    const at = gardenCss.indexOf(`${selector} {`);
    expect(at, `${selector} has a rule`).toBeGreaterThanOrEqual(0);
    const body = gardenCss.slice(gardenCss.indexOf("{", at) + 1, gardenCss.indexOf("}", at));
    return Object.fromEntries(
      body
        .split(";")
        .map((d) => d.trim())
        .filter(Boolean)
        .map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]),
    );
  };

  it("paints its own ground, so its night ink never lands on a host page that is still light", () => {
    // Measured before this rule: a heading drawn straight on the scope read 1.01 to 1 on a white admin root.
    const garden = rule(".garden");
    expect(garden["background-color"]).toBe("var(--garden-ground)");
    expect(garden.color).toBe("var(--garden-ink)");
  });

  it("re-orders nothing: what is drawn is the document's own order, so the frame alone decides where the dock stands", () => {
    // No rule anywhere pulls a thing ahead or pushes it behind by `order`. Docked in two columns the dock used to be
    // drawn second while standing first in the document; the frame now puts it second in the document (frame.tsx).
    expect(gardenCss).not.toMatch(/(?:^|[\s;{])order\s*:/);
    // And the frame's own two-column rules place nothing by hand either: the grid fills in the document's order.
    const flat = gardenCss.replace(/\r\n/g, "\n");
    const wide = flat.slice(flat.indexOf(`@container (min-width: ${GARDEN_FRAME_TWO_COLUMNS_REM}rem)`));
    expect(wide).toContain('.gd-frame[data-dock="docked"] .gd-frame-body');
    expect(wide).not.toMatch(/grid-(?:column|row|area)(?:-start|-end)?\s*:|(?:row|column)-reverse|direction\s*:\s*rtl/);
  });

  it("lays the two columns out from the same width the frame orders the document by: one number, two readers", () => {
    const flat = gardenCss.replace(/\r\n/g, "\n");
    // The container rule that holds the docked columns, whatever its number is.
    const columns = flat.indexOf('.gd-frame[data-dock="docked"] .gd-frame-body');
    expect(columns).toBeGreaterThan(0);
    const open = flat.lastIndexOf("@container", columns);
    expect(flat.slice(open, flat.indexOf("{", open)).trim()).toBe(`@container (min-width: ${GARDEN_FRAME_TWO_COLUMNS_REM}rem)`);
    expect(GARDEN_FRAME_TWO_COLUMNS_REM).toBe(64);
    // Measured on the frame's own width, which is what the frame observes: never the window's.
    expect(rule(".gd-frame")["container-type"]).toBe("inline-size");
    // There is one such rule: no second width at which the layout changes without the document following.
    expect(flat.match(/@container \(min-width: 64rem\)/g)).toHaveLength(1);
  });

  /**
   * A PLACE CLOSED TO YOU (Rye, 28 Nov 2026): "not a silhouette, I still want every user to benefit from the beautiful
   * village look". The painting stays, dimmed, and the closed state is said by light, edge, mark and words, never by
   * hue alone.
   */
  describe("a place closed to you", () => {
    const flat = gardenCss.replace(/\r\n/g, "\n");

    it("keeps the painting and dims it: darker and duller, so it reads as closed in grey-scale too", () => {
      const closed = rule(".gd-closed");
      expect(closed["--gd-sprite-dim"]).toBe("var(--gd-closed-dim)");
      const [dim, byDay] = Array.from(flat.matchAll(/--gd-closed-dim: ([^;]+);/g), (m) => m[1]);
      // In daylight a closed place is paler where at night it is darker, and duller in both.
      expect(byDay).toMatch(/grayscale\(0?\.\d+\).*opacity\(0?\.[6-9]\d*\)/);
      expect(dim).toMatch(/grayscale\(0?\.\d+\)/);
      const bright = Number(/brightness\((0?\.\d+)\)/.exec(dim)?.[1]);
      expect(bright).toBeGreaterThan(0.3); // still the painting, never a silhouette
      expect(bright).toBeLessThanOrEqual(0.6); // its lit windows go dark
      // Every rule that draws a building reads the dimming first, so the map, the rows and the small map all dim it.
      const sprites = Array.from(flat.matchAll(/\.gd-sprite \{([^}]*)\}/g)).map((m) => m[1]).filter((b) => /filter:/.test(b));
      expect(sprites.length).toBeGreaterThanOrEqual(3);
      for (const body of sprites.filter((b) => !/--gd-glow/.test(b))) expect(body).toMatch(/filter: var\(--gd-sprite-light, \) var\(--gd-sprite-dim, \) /);
      // Not a picture swapped for a shape: no opacity, no hidden building.
      expect(closed.opacity).toBeUndefined();
      expect(closed.display).toBeUndefined();
    });

    it("says it with an edge and a mark as well as a colour: a dashed edge on the place and on its plaque", () => {
      expect(rule(".gd-closed")["border-style"]).toBe("dashed");
      expect(rule(".gd-closed .gd-plaque")["border-style"]).toBe("dashed");
      // A long line of who holds it never pushes a closed building's words under its painting (seen at 390, 23 Dec 2026):
      // the words' basis is the row without the painting's own width and the gap, as those two are written.
      expect([rule(".gd-place .gd-sprite").width, rule(".gd-place").gap, rule(".gd-closed .gd-plaque")["flex-basis"]]).toEqual(["3.5rem", "0.75rem", "calc(100% - 4.25rem)"]);
      expect(rule(".gd-latch").color).toBe("var(--garden-closed-ink)");
    });

    it("re-points the wood and the name's gold for everything inside it, so every lens draws it with no rule of its own", () => {
      const closed = rule(".gd-closed");
      expect(closed["--garden-wood"]).toBe("var(--garden-closed-wood)");
      expect(closed["--garden-gold-lit"]).toBe("var(--garden-closed-ink)");
      // Both are the night palette's own, mixed only by the forms the garden allows.
      expect(token("closed-wood")).toMatch(/^#[0-9a-f]{6}$/);
      expect(token("closed-ink")).toBe(token("ink-soft"));
    });

    it("rings the Ask button's gold edge with the wood, so on the brightest painting the edge still meets the wood", () => {
      const ask = rule(".gd-ask");
      expect(ask.border).toBe("1px solid var(--garden-gold)");
      expect(ask["box-shadow"]).toBe("0 0 0 3px var(--garden-wood)");
      expect(ask["background-color"]).toBe("var(--garden-wood)");
      // Its focus ring is drawn on that wood ring, inside it.
      expect(rule(".gd-ask:focus-visible")["outline-offset"]).toBe("1px");
    });

    it("shows who holds a place in every row, and on the map only while the place is pointed at, focused or tapped", () => {
      // Where the places are rows (a phone) the line is simply there: nothing outside a map's own block hides it.
      expect(rule(".gd-held").display).toBe("block");
      const rows = flat.replace(/@(?:container|media)[^{]*\{[\s\S]*?\n\}\n/g, "");
      expect(rows).toMatch(/\n\.gd-held \{/);
      for (const [, body] of rows.matchAll(/\.gd-held[^{,]*\{([^}]*)\}/g)) expect(body).not.toMatch(/visibility: hidden|display: none/);
      // On the full map it is a plate over the painting, out of sight at rest, and never in the way of a press.
      const plate = rule('.gd-place[data-lens="grounds"] .gd-held');
      expect([plate.visibility, plate["pointer-events"]]).toEqual(["hidden", "none"]);
      expect(flat).toMatch(/:is\(:hover, :focus-visible\) \.gd-held,[^{]*\[data-open="true"\] \.gd-held,[^{]*\{\s*visibility: visible;/);
    });

    it("stays still: no motion in its rules, and a closed place never lifts under the hand", () => {
      const at = flat.indexOf("@media (prefers-reduced-motion: no-preference)");
      const guarded = flat.slice(at);
      expect(guarded).toContain(".gd-place:not(.gd-closed):hover .gd-sprite");
      expect(guarded).toContain(".gd-place:not(.gd-closed):focus-visible .gd-sprite");
      expect(guarded).not.toMatch(/\.gd-place:hover|\.gd-place:focus-visible/);
      for (const sel of [".gd-closed", ".gd-held", ".gd-ask", ".gd-latch"]) expect(Object.keys(rule(sel)).join(" "), sel).not.toMatch(/transition|animation/);
    });
  });

  /**
   * THE QUICK ROW (the coordinator, for Rye, 28 Nov 2026: no task takes more steps than on the old rail). Drawn only on
   * the map, over the place's own building and inside its own column, on the plaque's wood.
   */
  describe("the quick row", () => {
    const flat = gardenCss.replace(/\r\n/g, "\n");
    const everywhere = flat.replace(/@(?:container|media)[^{]*\{[\s\S]*?\n\}\n/g, "");
    const fullMap = flat.slice(flat.indexOf("@container (min-width: 38rem)"), flat.indexOf("\n}\n", flat.indexOf("@container (min-width: 38rem)")));
    const smallMap = flat.slice(flat.indexOf("@container (min-width: 28rem)"), flat.indexOf("\n}\n", flat.indexOf("@container (min-width: 28rem)")));

    it("is never drawn where the places are rows (a phone): only the full map's container rule draws it", () => {
      expect(everywhere).toMatch(/\n\.gd-rooms \{\s*display: none;\s*\}/);
      expect(everywhere).not.toMatch(/\.gd-rooms \{[^}]*display: flex/);
      expect(fullMap).toMatch(/\.gd-place-wrap\[data-rooms-open="true"\] > \.gd-rooms \{[^}]*display: flex;/);
      expect(smallMap).not.toContain(".gd-rooms");
      expect(gardenCss.match(/@media/g)).toHaveLength(1);
    });

    it("stands under the place's plaque, inside its own column, and never over the painting the door is", () => {
      const row = /\.gd-place-wrap\[data-rooms-open="true"\] > \.gd-rooms \{([^}]*)\}/.exec(fullMap)?.[1] ?? "";
      // Flush under the place: a press on the building or the plaque is always the door's.
      expect(row).toMatch(/position: absolute;\s*top: 100%;\s*left: 0;\s*right: 0;/);
      expect(row).not.toMatch(/top: 0;|bottom:/);
      // ONE line, always (the coordinator, 28 Nov 2026: a second line covered a neighbour). What does not fit gives way to "More".
      expect(row).toMatch(/flex-wrap: nowrap;\s*overflow: hidden;/);
      expect(row).toMatch(/background-color: var\(--garden-wood\);/);
      // The column is the place's own: the wrapper fills it and no wider.
      expect(fullMap).toMatch(/\.gd-place-wrap \{\s*align-items: center;\s*width: 100%;/);
    });

    it("draws each room in the place name's gold on the wood, a finger's width tall, with a ring for focus", () => {
      expect(rule(".gd-room").color).toBe("var(--garden-gold-lit)");
      expect(rule(".gd-room")["min-height"]).toBe("2rem");
      expect(rule(".gd-room:focus-visible").outline).toBe("2px solid var(--garden-gold-lit)");
      expect(contrastRatio(token("gold-lit"), token("wood"))).toBeGreaterThanOrEqual(TEXT);
      expect(contrastRatio(token("gold"), token("wood"))).toBeGreaterThanOrEqual(MARK);
      for (const sel of [".gd-rooms", ".gd-room", ".gd-place-wrap"]) expect(Object.keys(rule(sel)).join(" "), sel).not.toMatch(/transition|animation/);
    });
  });

  it("fills and ticks a walked stone, so it never reads as an empty box", () => {
    expect(rule('[data-state="walked"] > .gd-stone')["background-color"]).toContain("var(--garden-stone-walked)");
    expect(rule('[data-state="walked"] > .gd-stone::after')["border-width"]).toBe("0 2px 2px 0");
  });

  /**
   * THE COMPACT GROUNDS (the overseer, for the founder: on a new village's first evening the land has to be seen as
   * land on a laptop). With the dock expanded what you see sits in two fifths of the width, where the full map has
   * no room; the compact one does.
   */
  describe("the compact grounds", () => {
    const COMPACT = ':is(.gd-grounds[data-compact="true"], .gd-frame[data-dock="expanded"] .gd-frame-main .gd-grounds)';
    // One line ending, whichever the checkout has.
    const flat = gardenCss.replace(/\r\n/g, "\n");
    const open = flat.indexOf("@container (min-width: 28rem)");
    const block = flat.slice(open, flat.indexOf("\n}\n", open));

    it("is asked for by hand or by the frame's expanded dock, and by a container query, never the window's width", () => {
      expect(open).toBeGreaterThan(0);
      // Every rule in the block is for the compact map and nothing else.
      const selectors = block.split("\n").filter((l) => /\{\s*$/.test(l) && !l.startsWith("@container"));
      expect(selectors.length).toBeGreaterThan(8);
      for (const line of selectors) expect(line.trim().startsWith(COMPACT), line).toBe(true);
      // Smaller than the full map's own threshold, so it draws where the full one cannot.
      expect(gardenCss.indexOf("@container (min-width: 38rem)")).toBeGreaterThan(0);
      expect(gardenCss.match(/@media/g)).toHaveLength(1);
    });

    it("puts each place on its own spot by the same percentages, in the same column of 26% of the land", () => {
      expect(block).toContain("left: calc(var(--gd-x) * 1%);");
      expect(block).toContain("top: calc(var(--gd-y) * 1%);");
      expect(block).toContain("width: min(12rem, 26cqw);");
      // The full map is tall by rule; the compact one takes the height its width gives it.
      expect(block).toMatch(/\.gd-land \{\s*aspect-ratio: 10 \/ 9;\s*min-height: 0;\s*max-height: none;/);
    });

    it("shows the name and the lantern on one line and nothing more, on the plaque's wood", () => {
      // The lantern keeps its own size while the words beside it take none; they are in the place's spoken name.
      expect(block).toMatch(/\.gd-place-line \{[^}]*font-size: 0;/);
      expect(block).toMatch(/\.gd-plaque > span:not\(\.gd-place-name, \.gd-place-line\) \{\s*display: none;/);
      expect(block).toMatch(/\.gd-plaque \{[^}]*flex-direction: row-reverse;[^}]*background-color: var\(--garden-wood\);/);
      // Never pulled ahead by order: the plaque's own direction puts the lantern first.
      expect(block).not.toMatch(/(?:^|[\s;{])order:/);
    });

    it("keeps a place a full finger tall", () => {
      expect(block).toMatch(/\.gd-place\[data-lens="grounds"\] \{[^}]*min-height: 2\.75rem;/);
    });
  });

  /**
   * THE DOCK'S PLACE AND THE MAP'S SIZE ARE THE FRAME'S (the overseer's review of the first photographs: the slot
   * gave the dock no height, so a host had to wrap it; and docked at 1440 by 900 the map's last row fell under the
   * fold).
   */
  describe("the dock's slot and the map's size", () => {
    const flat = gardenCss.replace(/\r\n/g, "\n");
    const wide = flat.slice(flat.indexOf("@container (min-width: 64rem)"));

    it("gives the dock's slot a bounded height in one column, so the places below it stay within reach", () => {
      expect(flat).toMatch(/\n\.gd-frame-dock \{\s*height: min\(36rem, 78dvh\);/);
    });

    it("fills the window under the band in two columns, never too short for the talk box, and stays put", () => {
      expect(wide).toMatch(
        /\.gd-frame-dock \{\s*position: sticky;\s*top: calc\(var\(--gd-frame-top, 0px\) \+ 0\.75rem\);\s*align-self: start;\s*height: max\(24rem, calc\(100dvh - var\(--gd-frame-top, 0px\) - var\(--gd-frame-above, 4\.5rem\) - 1\.5rem\)\);/,
      );
      // The allowance is a band of one row WITH its switches (72px): measured, a 56px one left the slot 3px under the fold.
    });

    it("gives the slot its own edge, so what is passed as the dock only has to fill it", () => {
      expect(flat).toMatch(/\n\.gd-frame-dock \{[^}]*overflow: hidden;[^}]*border-radius: 1rem;/);
    });

    it("bounds the map's WIDTH by the height the window has left, so the land keeps its shape and the whole map scales together", () => {
      expect(flat).toMatch(/\.gd-grounds \{\s*container-type: inline-size;\s*max-width: max\(38rem, calc\(\(100dvh - var\(--gd-grounds-above, 10rem\)\) \* 10 \/ 9\)\);\s*margin-inline: auto;/);
      // The land's own shape and the pictures' sizing are untouched: nothing is squeezed by height.
      expect(flat).toMatch(/\.gd-land \{\s*aspect-ratio: 10 \/ 9;\s*min-height: 34rem;/);
      expect(flat).toContain("calc(var(--gd-w) * 1cqw)");
    });

    it("does all of it with the window's own units and container rules: still one @media, the reduced-motion guard", () => {
      expect(gardenCss.match(/@media/g)).toHaveLength(1);
    });
  });

  /**
   * THE GROUND BEHIND THE PLACES, AND ITS PICKER (the founder, 28 Nov 2026). The land is never blank: its painted
   * colours are its own and no rule takes them away; the one picture is a layer over them. A picked ground is drawn,
   * and so fetched, only where the places are a map, and the picker is drawn only there too.
   */
  describe("the ground behind the places, and its picker", () => {
    const COMPACT = ':is(.gd-grounds[data-compact="true"], .gd-frame[data-dock="expanded"] .gd-frame-main .gd-grounds)';
    const flat = gardenCss.replace(/\r\n/g, "\n");
    /** One container rule's whole block, by its condition. */
    const containerBlock = (condition: string) => {
      const open = flat.indexOf(`@container (${condition})`);
      expect(open, condition).toBeGreaterThan(0);
      return flat.slice(open, flat.indexOf("\n}\n", open));
    };
    const fullMap = containerBlock("min-width: 38rem");
    const smallMap = containerBlock("min-width: 28rem");
    /** Everything that holds at every width: the stylesheet with its container rules and its one @media taken out. */
    const everywhere = flat.replace(/@(?:container|media)[^{]*\{[\s\S]*?\n\}\n/g, "");

    it("paints the land from the tokens alone: gradients over a solid ground, and no picture among them", () => {
      const land = /\n\.gd-land \{([^}]*)\}/.exec(everywhere)?.[1] ?? "";
      expect(land).toMatch(/background-color: var\(--garden-band\);/);
      expect(land).toMatch(/background-image:[^;]*linear-gradient\(var\(--garden-ground\), var\(--garden-ground\)\);/);
      expect(land).not.toContain("url(");
      expect(land).not.toContain("--gd-land-image");
      // No other rule anywhere gives the land a background, so nothing can take its colours away.
      const others = Array.from(flat.matchAll(/([^{}\n]*\.gd-land) \{([^}]*)\}/g)).filter((m) => /background/.test(m[2]));
      expect(others.map((m) => m[1].trim())).toEqual([".gd-land"]);
    });

    it("lays the one picture over the land as a layer of its own, at a little over half its strength", () => {
      const layer = /\n\.gd-land::before \{([^}]*)\}/.exec(everywhere)?.[1] ?? "";
      expect(layer).toMatch(/position: absolute;\s*inset: 0;/);
      expect(layer).toMatch(/background-size: cover;\s*background-position: center;/);
      expect(layer).toMatch(/pointer-events: none;/);
      // THE VEIL: the land's own night shows through the picture. One number, in one place.
      expect(layer).toMatch(/opacity: var\(--gd-veil\);/);
      expect(Array.from(gardenCss.matchAll(/--gd-veil: ([\d.]+);/g), (m) => m[1])).toEqual(["0.58", "0.94"]); // night, then day, when the picture is the light
      expect(gardenCss.match(/opacity:/g)).toHaveLength(2); // this, and the building under scaffolding
      // A picture that never arrives draws nothing: the layer has no colour of its own to leave behind.
      expect(layer).not.toMatch(/background-color|background:/);
    });

    it("names a picked ground only where the places are a map, so where they are rows it is neither drawn nor fetched", () => {
      // At every width the layer makes no box and names no picture...
      const layer = /\n\.gd-land::before \{([^}]*)\}/.exec(everywhere)?.[1] ?? "";
      expect(layer).toMatch(/content: none;/);
      expect(layer).not.toContain("--gd-land-image");
      // ...but for a village's own land art, drawn at every width as it always was.
      expect(everywhere).toMatch(/\n\.gd-land\[data-land="own"\]::before \{\s*content: "";\s*background-image: var\(--gd-land-image, none\);\s*\}/);
      expect(everywhere.match(/--gd-land-image/g)).toHaveLength(1);
      // The map's own container rules draw it: the full map, and the small one.
      expect(fullMap).toMatch(/\n  \.gd-land::before \{\s*content: "";\s*background-image: var\(--gd-land-image, none\);\s*\}/);
      expect(smallMap).toContain(`${COMPACT} .gd-land::before {\n    content: "";\n    background-image: var(--gd-land-image, none);\n  }`);
      expect(gardenCss.match(/--gd-land-image/g)).toHaveLength(3);
    });

    it("draws the picker only where a ground is drawn: never where the places are rows, and by container rules alone", () => {
      // Standing alone (a settings page) the picker is drawn; in the Grounds' own row it waits for the map.
      expect(everywhere).toMatch(/\n\.gd-ground-picker \{\s*display: flex;/);
      expect(everywhere).toMatch(/\n\.gd-grounds-head \.gd-ground-picker \{\s*display: none;\s*\}/);
      expect(fullMap).toMatch(/\n  \.gd-grounds-head \.gd-ground-picker \{\s*display: flex;\s*\}/);
      expect(smallMap).toContain(`${COMPACT} .gd-grounds-head .gd-ground-picker {\n    display: flex;\n  }`);
      // The window's width decides none of it.
      expect(gardenCss.match(/@media/g)).toHaveLength(1);
    });

    it("gives the land back the height the picker's line takes, so the picker never pushes the map under the fold", () => {
      expect(flat).toMatch(/\n\.gd-grounds\[data-picker="true"\] \{\s*max-width: max\(38rem, calc\(\(100dvh - var\(--gd-grounds-above, 10rem\) - 1\.75rem\) \* 10 \/ 9\)\);\s*\}/);
      // The row above the land: the heading where it starts, the picker where it ends, wrapping where there is no room.
      expect(everywhere).toMatch(/\n\.gd-grounds-head \{\s*display: flex;\s*flex-wrap: wrap;\s*align-items: flex-end;\s*justify-content: space-between;/);
    });
  });
});

/**
 * A WAY OUT OF WHAT IS DRAWN (components/journey/look.ts): the member's garden and the road to launch draw it, inside the garden's night
 * and outside it, so its words and their underline are the page's own text colour (`text-foreground`), with no fill and
 * no edge of its own. What must hold is each page's own pair: its ink on the surfaces it draws, in both mode palettes.
 */
describe("a way out: readable in the band and outside the garden", () => {
  const P = palette();

  it("draws from the page's own tokens: its text colour for the words, and nothing only the garden defines", () => {
    const classes = GARDEN_EXIT.split(" ");
    expect(classes).toContain("text-foreground");
    // No fill and no edge: nothing of its own to be unreadable against.
    expect(classes.filter((c) => /bg-|border/.test(c))).toEqual([]);
    expect(GARDEN_EXIT).not.toMatch(/gd-|--garden|var\(|notice/);
    // A full finger tall, with the journey button's focus ring, which is the page's own --ring.
    expect(classes).toEqual(expect.arrayContaining(["jw-btn", "min-h-11"]));
    expect(indexCss).toMatch(/\.jw-btn:focus-visible \{\s*outline: 2px solid var\(--ring\);/);
  });

  it.each([
    ["day, on the page", "--pal-day-ink", "--pal-day-ground"],
    ["day, on a panel", "--pal-day-ink", "--pal-day-panel"],
    ["day, on a tile", "--pal-day-ink", "--pal-day-panel-raised"],
    ["night, on the page", "--pal-night-ink", "--pal-night-ground"],
    ["night, on a panel", "--pal-night-ink", "--pal-night-panel"],
    ["night, on a tile", "--pal-night-ink", "--pal-night-panel-raised"],
    ["night, on the band", "--pal-night-ink", "--pal-night-band"],
  ])("outside the garden, the page's own ink is readable: %s", (_where, ink, ground) => {
    expect(P[ink], ink).toBeDefined();
    expect(P[ground], ground).toBeDefined();
    const ratio = contrastRatio(P[ink], P[ground]);
    expect(ratio, `${P[ink]} on ${P[ground]} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(TEXT);
  });

  it("in the band, the same class is the garden's ink on the band, and its focus ring the garden's gold", () => {
    expect(TOKENS["--foreground"]).toBe("var(--garden-ink)");
    expect(TOKENS["--ring"]).toBe("var(--garden-gold)");
    expect(contrastRatio(token("ink"), token("band"))).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(token("gold"), token("band"))).toBeGreaterThanOrEqual(MARK);
  });
});

/*
 * THE SCOPE TRAVELS ALONE (28 Nov 2026). The guide's dock imports Garden.tsx on the road to launch, a member route,
 * so whatever Garden.tsx imports is paid on the members' side. It imports gardenScope.css only; the pieces import
 * garden.css themselves, so a new look for a place or the Grounds never rides the road.
 */
describe("the garden's scope and its pieces are two stylesheets", () => {
  const read = (f: string) => readFileSync(path.resolve(__dirname, f), "utf8");
  const cssImports = (f: string) => Array.from(read(f).matchAll(/^import\s+["']\.\/([\w.-]+\.css)["'];?\s*$/gm), (m) => m[1]);

  it("Garden.tsx imports the scope's stylesheet and never the pieces'", () => {
    expect(cssImports("Garden.tsx")).toEqual(["gardenScope.css"]);
  });

  it("the scope holds the tokens, the plaque and the circle, and garden.css none of their own rules", () => {
    const scope = strip(read("gardenScope.css"));
    const pieces = strip(read("garden.css"));
    for (const rule of [".garden {", ".gd-plaque {", ".gd-ring {"]) {
      expect(scope, rule).toContain(rule);
      expect(pieces.split("\n").some((l) => l.startsWith(rule)), rule).toBe(false);
    }
  });

  it("a piece that draws the plaque or the circle imports the scope's stylesheet itself", () => {
    for (const f of ["Place.tsx", "Circle.tsx"]) expect(cssImports(f), f).toEqual(["gardenScope.css", "garden.css"]);
  });
});
