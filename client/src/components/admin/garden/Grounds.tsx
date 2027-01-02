/**
 * THE TWO LENSES' COMPOSITIONS. Both take the same `places`.
 *
 * GROUNDS (lens A): the map is the dashboard. The land is the ground, and each
 * place stands on it where the GARDEN_PLACES table puts it, by percentage, so
 * the map never needs more room than it is given. Where there is no room for a
 * map (a phone), the same places are a plain stacked list: the switch is a
 * container query in garden.css, so it follows the room the Grounds has, not
 * the window.
 *
 * THE LAND, IN THREE LAYERS (Rye, 27 and 28 Nov 2026). Lowest, and always
 * there, the land's own painted colours: garden.css draws them from the
 * garden's tokens, they are no picture, and nothing can fail to load. Over
 * them, one picture: the village's own land art where it has some
 * (`landImageUrl`), otherwise the painted ground this person picked for their
 * own screen (./groundPick.tsx; forest until they pick). Over that, the
 * places, each a lantern and a name in the page itself.
 *
 * SO THE LAND IS NEVER BLANK. While the picture loads, or if it never
 * arrives, the land is its painted colours and every place still shows its
 * lantern and its name. Only the one picture drawn is ever fetched, and where
 * the places are rows (a phone) a picked ground is not drawn or fetched at
 * all. A stock ground shows no village's geography: it is a backdrop a person
 * chose, and one village's land is never drawn under another village.
 *
 * THE PICKER stands above the land, at the end of the row the page's heading
 * starts (`heading`), so it takes almost no height from the map. It is not
 * drawn where the village has its own land art (there is nothing to pick) and
 * not where the places are rows.
 *
 * COMPACT: the same map, small, for a narrow column: every place on its own
 * spot, each plaque its lantern and its name and nothing more. Ask for it with
 * `compact`; the frame asks for it by itself while the guide's dock is
 * expanded (garden.css), so on a laptop the land is still seen as land beside
 * the conversation. What a plaque no longer shows is still in the place's
 * spoken name ("The Hall, needs you").
 *
 * FILL (PASS-2, 28 Nov 2026: "extend the grounds to be 2/3 the screen"): the
 * map takes the whole box it is given, as wide and as tall as that is, with no
 * band of empty ground around it. Each place stands on its `wide` spot: a
 * column across, and one of three rows down. A row is as tall as its tallest
 * painting plus one plaque and one quick row (`wideRows`), so the paintings
 * grow with the height the map has and an open quick row always lands on
 * empty ground. Scenery, one small button, tucks into the land's lower right corner.
 * The host gives the box its height (GroundsHome does, from the space under
 * the shell's header); under 38rem wide the places are rows, as always.
 *
 * DESK (lens B): the same places as a dense list.
 *
 * A place the caller leaves out is not drawn: a new village starts as bare
 * land and one fire.
 */
import type { CSSProperties, ReactNode } from "react";
import { useAdminLook } from "../adminLook";
import { useLingui } from "@lingui/react/macro";
import { GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, gardenGroundUrl } from "@shared/gardenArt";
import { SceneryMenu, useGardenGround } from "./groundPick";
import Place, { type GardenHolders, type GardenRoom } from "./Place";
import { GARDEN_PLACES, type GardenPlaceKey } from "./places";
import "./garden.css";

/** One place as the caller knows it today. */
export interface GardenPlaceState {
  /** Which of the ten places. */
  place: GardenPlaceKey;
  /** How many things wait there. Above zero lights its lantern. */
  waiting?: number;
  /** One line in the caller's own words. Left out, the place says what it holds. */
  note?: string;
  /** Not built yet: drawn under scaffolding. */
  scaffolding?: boolean;
  /** Where it leads. Given, the place is a link. */
  href?: string;
  /** What opening it does. Given without `href`, the place is a button. */
  onOpen?: () => void;
  /** Closed to this person: the full painting, dimmed, with no lantern, and no link or button. The shell decides it; the frame only draws it. */
  closed?: boolean;
  /** Who holds the place, as the shell knows it: roles with their people, and whether it is held only by default. */
  holders?: GardenHolders;
  /** On a closed place, the way to ask to hold it. Given, the place carries an "Ask to hold this" button. */
  onAsk?: () => void;
  /** The place's rooms (`rowsFor(place)` in the shell): its quick row on the map, each room one press away. */
  rooms?: ReadonlyArray<GardenRoom>;
}

export interface GroundsProps {
  /** The places to draw, in reading order. */
  places: readonly GardenPlaceState[];
  /**
   * The village's own land art, where it has some. It comes before any person's pick, and the ground picker is not
   * drawn. Left out (or empty), the land is the painted ground this person picked, forest until they pick.
   */
  landImageUrl?: string;
  /**
   * What stands above the land where it starts: the page's own heading and its legend. Pass them here and they share
   * one row with the ground picker, inside the map's own width, so the picker takes almost no height from the map.
   */
  heading?: ReactNode;
  /** What the map is, for a screen reader. Left out: "The grounds". */
  label?: string;
  /** The small map: each plaque its lantern and its name only. Left out, the frame still asks for it while the dock is expanded. */
  compact?: boolean;
  /** The wide map that fills the box it is given (the work two thirds), with the picker in its corner. The host sets the box's height. */
  fill?: boolean;
  className?: string;
}

export interface DeskProps {
  /** The places to list, in reading order. */
  places: readonly GardenPlaceState[];
  /** The place the person is in now. */
  current?: GardenPlaceKey;
  /** What the list is, for a screen reader. Left out: "Places". */
  label?: string;
  className?: string;
}

/** A URL as a CSS `url()` value that cannot end its own string. */
export function cssUrl(url: string): string {
  return `url("${url.replace(/["\\\n\r\f]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`)}")`;
}

/** Each place once, the first time the caller names it. */
function once(places: readonly GardenPlaceState[]): GardenPlaceState[] {
  const seen = new Set<GardenPlaceKey>();
  return places.filter((p) => (seen.has(p.place) ? false : (seen.add(p.place), true)));
}

/** Where a path meets a place: the middle of its building, a little below its top. */
const foot = (place: GardenPlaceKey) => ({ x: GARDEN_PLACES[place].x, y: GARDEN_PLACES[place].y + 9 });

/** The stepping-stone paths from the fire out to every other place drawn, each bent a little so none is a ruled line. */
export function groundsPaths(places: readonly GardenPlaceKey[]): string[] {
  if (!places.includes("fire")) return [];
  const from = foot("fire");
  return places
    .filter((p) => p !== "fire")
    .map((p) => {
      const to = foot(p);
      const bend = (to.x - from.x) * 0.12;
      const cx = (from.x + to.x) / 2 - (to.y - from.y) * 0.12;
      const cy = (from.y + to.y) / 2 + bend;
      return `M${from.x} ${from.y}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`;
    });
}

/** A place's width on the wide map, in the table's units. */
export const wideW = (place: GardenPlaceKey): number => GARDEN_PLACES[place].wide.w ?? GARDEN_PLACES[place].w;

/** How tall a place's painting stands on the wide map, in the same units as its width (the built painting's shape). */
export const wideUnits = (place: GardenPlaceKey): number => (wideW(place) * GARDEN_SPRITE_HEIGHT) / GARDEN_SPRITE_WIDTHS[place].built;

/**
 * THE WIDE MAP'S THREE ROWS, from the places drawn: each row as tall as its tallest painting, in units. garden.css
 * turns a unit into a length (`--gd-k`): the land's height, less one plaque and one quick row per row, shared out by
 * these units. So the rows always fill the land exactly and never overlap, at any height.
 *
 * For each place: `above`, the painting units over its own painting's top (the rows above it, plus what its row's
 * tallest painting has over its own, so the plaques of one row stand on one line), and `rows`, how many rows stand
 * above it.
 */
export function wideRows(keys: readonly GardenPlaceKey[]): { units: number; at: Record<string, { above: number; rows: number }> } {
  const tallest = [0, 0, 0];
  for (const k of keys) tallest[GARDEN_PLACES[k].wide.row] = Math.max(tallest[GARDEN_PLACES[k].wide.row], wideUnits(k));
  const at: Record<string, { above: number; rows: number }> = {};
  for (const k of keys) {
    const row = GARDEN_PLACES[k].wide.row;
    const over = tallest.slice(0, row).reduce((a, b) => a + b, 0);
    at[k] = { above: Number((over + tallest[row] - wideUnits(k)).toFixed(3)), rows: row };
  }
  return { units: Number(tallest.reduce((a, b) => a + b, 0).toFixed(3)), at };
}

/**
 * Where a place's quick row stands under it on the wide map, as a percent of the place's width: from its left edge in
 * the left quarter, from its right edge in the right quarter, centred between. So a row wider than its place never
 * leaves the land. The row's line under the plaques is reserved across the whole row of places, so it is empty ground.
 */
export const rowAt = (x: number): number => (x < 25 ? 0 : x > 75 ? 100 : 50);

/** The wide map's paths: from the fire to every other place, foot to foot, in percent (a row taken as a third of the land). */
export function widePaths(places: readonly GardenPlaceKey[]): string[] {
  if (!places.includes("fire")) return [];
  const foot = (p: GardenPlaceKey) => ({ x: GARDEN_PLACES[p].wide.x, y: GARDEN_PLACES[p].wide.row * 33.3 + 14 });
  const from = foot("fire");
  return places
    .filter((p) => p !== "fire")
    .map((p) => {
      const to = foot(p);
      const cx = (from.x + to.x) / 2 - (to.y - from.y) * 0.12;
      const cy = (from.y + to.y) / 2 + (to.x - from.x) * 0.06;
      return `M${from.x} ${from.y}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`;
    });
}

export function Grounds({ places, landImageUrl, heading, label, compact = false, fill = false, className = "" }: GroundsProps) {
  const { t } = useLingui();
  const { ground, setGround } = useGardenGround();
  const day = useAdminLook() === "day";
  const shown = once(places);
  const own = landImageUrl?.trim() ? landImageUrl : undefined;
  // ONE picture, named once: the village's own, or the ground this person picked. The stylesheet lays it over the
  // land's painted colours, so a picture that is slow or missing leaves the land as it always was.
  const rows = fill ? wideRows(shown.map((p) => p.place)) : null;
  const land = { "--gd-land-image": cssUrl(own ?? gardenGroundUrl(ground, day)), ...(rows ? { "--gd-units": rows.units } : {}) } as CSSProperties;
  const picker = own ? null : <SceneryMenu ground={ground} onChange={setGround} />;
  return (
    <nav aria-label={label ?? t({ message: "The grounds", context: "garden lens" })} className={`gd-grounds ${className}`.trim()} data-compact={compact ? "true" : undefined} data-fill={fill ? "true" : undefined} data-picker={own ? undefined : "true"}>
      {fill ? (
        heading ? (
          <div className="gd-grounds-head">
            <div className="gd-grounds-heading">{heading}</div>
          </div>
        ) : null
      ) : heading || !own ? (
        <div className="gd-grounds-head">
          {heading ? <div className="gd-grounds-heading">{heading}</div> : null}
          {picker}
        </div>
      ) : null}
      <div className="gd-land rounded-2xl" data-land={own ? "own" : "ground"} data-ground={own ? undefined : ground} style={land}>
        <svg className="gd-paths" aria-hidden="true" focusable="false" viewBox="0 0 100 100" preserveAspectRatio="none">
          {(fill ? widePaths : groundsPaths)(shown.map((p) => p.place)).map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
        <ul className="gd-places">
          {shown.map((p) => {
            const spot = GARDEN_PLACES[p.place];
            const wide: Record<string, number> = rows ? { "--gd-row-at": rowAt(spot.wide.x), "--gd-wx": spot.wide.x, "--gd-ww": wideW(p.place), "--gd-wh": Number(wideUnits(p.place).toFixed(3)), "--gd-above": rows.at[p.place].above, "--gd-rows": rows.at[p.place].rows } : {};
            return (
              <li key={p.place} data-row={rows ? spot.wide.row : undefined} style={{ "--gd-x": spot.x, "--gd-y": spot.y, "--gd-w": spot.w, ...wide } as CSSProperties}>
                <Place lens="grounds" {...p} />
              </li>
            );
          })}
        </ul>
        {/* The wide map's ground picker, small, in the land's lower right corner: no height taken from the map. */}
        {fill && picker ? <div className="gd-picker-corner">{picker}</div> : null}
      </div>
    </nav>
  );
}

export function Desk({ places, current, label, className = "" }: DeskProps) {
  const { t } = useLingui();
  return (
    <nav aria-label={label ?? t({ message: "Places", context: "garden desk" })} className={`gd-panel gd-desk rounded-2xl p-2 ${className}`.trim()}>
      {/* Rye, 28 Nov 2026: keep the Desk for now, and stamp it. A note, so it is heard once; the stylesheet lets every click through. */}
      <p role="note" className="gd-desk-stamp" data-testid="garden-desk-stamp">
        {t({ message: "Under construction", context: "garden desk, stamp over the lens while it is being rebuilt" })}
      </p>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {once(places).map((p) => (
          <li key={p.place}>
            <Place lens="desk" current={current === p.place} {...p} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
