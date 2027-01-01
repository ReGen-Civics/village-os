/**
 * WHAT THE GARDEN MOUNTS: which Admin tabs and which pages open INSIDE a place of the Admin Garden.
 *
 * The running garden lane's mount fills it (wave 2 of the Admin Garden plan: "every existing tab opening inside its
 * place"), from the same table the mount itself reads (`ADMIN_TABS[].place`, shared/adminTabs.ts), so the two cannot
 * disagree. client/src/components/admin/gardenMount/groundTabs.test.ts holds every tab named here to the place the
 * mount really opens it in. Pages beside Admin are added here by the lane that moves each one into its place.
 *
 * WHAT IS NAMED: a tab whose own place is one of the ten grounds, which the mount opens inside that place. NOT named:
 * a tab that is another tab's old address (`sameAs`: the tab it opens is named), a tab whose place is not a ground
 * (`guide`: the guide's tab opens at the Fire until her dock is mounted, which is not its place), and a tab whose
 * address leaves Admin for a page of its own (LEAVES_ADMIN).
 *
 * The scoreboard (shared/gardenScore.ts) reads it for two of its counts:
 *
 *   Functions   a row of the parity ledger works in its garden place when every act that carries it opens on a tab
 *               or a page this list mounts, in the place the act names
 *   Old doors   an old address lands inside the garden when the tab or the page it settles on is mounted here
 *
 * An empty list means nothing is in the garden, and both counts say so. Nothing here decides access: a mount is a
 * word about where a thing is drawn.
 *
 * Pure: no I/O, no clock.
 */
import { ADMIN_TABS, type AdminPlace } from "./adminTabs";
import { GARDEN_PLACE_KEYS } from "./gardenArt";
import { GARDEN_OUTSIDE_PAGES } from "./gardenOutsidePages";

/** One place of the garden and what opens inside it. */
export interface GardenMount {
  place: AdminPlace;
  /** The Admin tab keys (shared/adminTabs.ts) that open inside this place. */
  tabs: readonly string[];
  /** The pages beside Admin that open inside this place: each a path, with no query and no hash. */
  pages: readonly string[];
}

/**
 * Tabs in the table whose address does not open inside Admin: Admin sends the visitor to the page itself, as it does
 * today. None, in the garden: the Module Library's tab draws the Greenhouse in place (GARDEN_DRAWS_MODULES in
 * client/src/components/admin/gardenMount/useGardenDial.ts); the old shell still sends it to the public library.
 */
export const LEAVES_ADMIN: readonly string[] = [];

/**
 * The pages beside Admin that open inside a place, by place: the outside pages' own table (shared/gardenOutsidePages.ts),
 * each as its route path, so a page is named once.
 */
const PAGES: Partial<Record<AdminPlace, readonly string[]>> = Object.fromEntries(
  GARDEN_OUTSIDE_PAGES.map((m) => [m.place, m.pages.filter((p) => !p.door).map((p) => p.path)]),
);

/** What the garden on /admin opens inside each of the ten places, derived from the tab table. */
export const GARDEN_MOUNTS: readonly GardenMount[] = GARDEN_PLACE_KEYS.map((place) => ({
  place,
  tabs: ADMIN_TABS.filter((t) => t.place === place && !t.sameAs && !LEAVES_ADMIN.includes(t.key)).map((t) => t.key),
  pages: PAGES[place] ?? [],
})).filter((m) => m.tabs.length > 0 || m.pages.length > 0);

/** A path as a mount names it: its query and its hash taken off. */
export function barePath(address: string): string {
  return address.replace(/[?#].*$/, "");
}

/** The place a tab or a page opens inside, or null when the garden does not mount it. */
export function gardenPlaceOf(at: { tab?: string; path?: string }, mounts: readonly GardenMount[] = GARDEN_MOUNTS): AdminPlace | null {
  for (const m of mounts) {
    if (at.tab && m.tabs.includes(at.tab)) return m.place;
    if (!at.tab && at.path && m.pages.includes(barePath(at.path))) return m.place;
  }
  return null;
}

/**
 * A ROW OF THE PARITY LEDGER THE FOUNDER RULED OUT. Each entry carries the ruling itself: the day it was given and
 * its words. A row named here counts as settled on the scoreboard without a place in the garden. Empty today: a
 * function that was folded into another page is still counted where it lives now.
 */
export interface CutByRuling {
  /** The ledger row, by its id (shared/adminActs/ledger.ts). */
  row: string;
  /** The day of the ruling, as YYYY-MM-DD. */
  date: string;
  /** The ruling, in the founder's own words. */
  words: string;
}

export const CUT_BY_RULING: readonly CutByRuling[] = [];

/**
 * THE PLACE A KIND OF DIAL GOVERNS, by the dial's category (the `category` of a dial in shared/gameVariables.ts).
 *
 * Every dial has its HOME in the Greenhouse, on the Game mechanics tab, as the plan says, and the scoreboard's
 * Settings count stands on that. This table is for something beside it: showing a dial ALSO in the place it
 * governs, the mail dials in the Tower and the money dials in the Store.
 *
 * IT IS EMPTY ON PURPOSE AND NEEDS THE FOUNDER'S EYE. Which category belongs to which place is a judgement about
 * how the village is governed, and nobody but the founder fills it. Do not fill it to move a number.
 *
 * The scoreboard prints one line from it, "dials also shown in the place they govern", and holds nothing to it:
 * the ratchet does not read this line. A category named here moves that line for every dial it holds.
 */
export const DIAL_PLACE_BY_CATEGORY: Readonly<Record<string, AdminPlace>> = {};

/** The place a dial's category governs, or null while the table does not say. */
export function placeADialGoverns(category: string, table: Readonly<Record<string, AdminPlace>> = DIAL_PLACE_BY_CATEGORY): AdminPlace | null {
  return Object.prototype.hasOwnProperty.call(table, category) ? table[category] : null;
}
