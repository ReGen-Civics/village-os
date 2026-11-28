/**
 * WHICH ADMIN TABS OPEN IN WHICH PLACE ON THE GROUNDS (the mount of the garden
 * on /admin).
 *
 * DERIVED, never typed again. Every admin tab already says where it lives:
 * `place` on its row in shared/adminTabs.ts, the table the menu, the server
 * and the registry of acts all read. This file only turns that into what the
 * grounds need: the ten places a person walks to, and the tabs behind each
 * door. A tab added to the table has a door the same day, and
 * groundTabs.test.ts fails if one ever has none.
 *
 * TWO PLACES IN THE TABLE ARE NOT GROUND: `guide` (what the guide holds) and
 * `frame` (what the frame itself holds). The guide's dock is where the guide's
 * tabs will open. Until it is mounted they are listed at the Fire, so no tab
 * is without a door. That is the only thing this file decides by itself.
 *
 * THE TABLE IS HANDED IN, NEVER IMPORTED HERE. This file sits in the garden's
 * own lazy chunk. A runtime import of shared/adminTabs.ts from it gave that
 * file one more importer, and the build then moved the admin tab table into a
 * chunk that loads at boot on every route. Admin already holds the table and
 * passes it down; this file imports its TYPES only.
 *
 * WHAT A PERSON SEES behind a door is the menu's own rows, already filtered
 * the way the rail filters them (a module that is off, the simple view), so
 * the grounds never show a tab the rail would hide and never hide one it
 * would show. Nothing here decides who may open anything.
 */
import type { AdminPlace, AdminTabEntry } from "@shared/adminTabs";
import { GARDEN_PLACE_KEYS, type GardenPlaceKey } from "@shared/gardenArt";
import type { NavGroup, NavItem } from "@/components/admin/adminNavGroups";

/** The places in the tab table that are not ground, and the ground their tabs are listed at for now. */
const LISTED_AT: Record<Exclude<AdminPlace, GardenPlaceKey>, GardenPlaceKey> = { guide: "fire", frame: "fire" };

const isGround = (place: AdminPlace): place is GardenPlaceKey => (GARDEN_PLACE_KEYS as readonly string[]).includes(place);

/** The ground a place in the tab table is reached at. */
export function groundOf(place: AdminPlace): GardenPlaceKey {
  return isGround(place) ? place : LISTED_AT[place];
}

/** The table of admin tabs, as Admin hands it down (shared/adminTabs.ts `ADMIN_TABS`). */
export type TabTable = readonly AdminTabEntry[];

/** The ground a tab opens in, or null for a word that is no tab's key. */
export function groundOfTab(tabs: TabTable, key: string): GardenPlaceKey | null {
  const tab = tabs.find((t) => t.key === key);
  return tab ? groundOf(tab.place) : null;
}

/** Every tab behind one door, in the table's order. An old address that opens another tab's page is that tab, not a second one. */
export function tabsOnGround(tabs: TabTable, ground: GardenPlaceKey): AdminTabEntry[] {
  return tabs.filter((tab) => !tab.sameAs && groundOf(tab.place) === ground);
}

/**
 * Where a place leads while it holds no tab of its own. The Ceiba is the road
 * to launch, which has its own page until the road is mounted in the garden.
 */
export const GROUND_LEADS: Partial<Record<GardenPlaceKey, string>> = { ceiba: "/journey-to-launch" };

/** The menu's rows behind one door, in the menu's order: what a person may open there now. */
export function rowsOnGround(tabs: TabTable, ground: GardenPlaceKey, groups: readonly NavGroup[]): NavItem[] {
  const groundBy = new Map(tabs.map((t) => [t.key, groundOf(t.place)]));
  const seen = new Set<string>();
  const out: NavItem[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      if (seen.has(item.key) || groundBy.get(item.key) !== ground) continue;
      seen.add(item.key);
      out.push(item);
    }
  }
  return out;
}

/**
 * THE PAGE A PLACE'S DOOR OPENS, where the place names one. Read before the menu's order, so the number on a door
 * matches what is behind it: the Hall's lantern counts what waits, and its door opens a list of what waits, never the
 * first tab in the menu (which was Compare proposals, a page with no list). A place not named here opens its first
 * row. A tab named here that this person may not open is passed over the same way.
 */
export const GROUND_FIRST: Partial<Record<GardenPlaceKey, string>> = { hall: "submissions" };

/** The tab a person's door opens: the place's own named page if they may open it, else the first the menu shows them there, or null. */
export function firstOnGround(tabs: TabTable, ground: GardenPlaceKey, groups: readonly NavGroup[]): string | null {
  const rows = rowsOnGround(tabs, ground, groups);
  const named = GROUND_FIRST[ground];
  if (named && rows.some((r) => r.key === named)) return named;
  return rows[0]?.key ?? null;
}
