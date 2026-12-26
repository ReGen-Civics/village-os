/**
 * WHERE A MODULE'S WORK LIVES OUTSIDE ITS LEAF (design GREENHOUSE.md, 2.4 item 9 and the table in 2.5).
 *
 * Three kinds of door, each a way to a page that already exists behind its own gate:
 *
 *   rooms    the Admin tabs that follow this module, DERIVED from TAB_MODULE (shared/adminTabModules.ts), never typed
 *   places   the garden place its work belongs to (the Tower for mail, the Store for money, the Hall for powers and
 *            reports, the Gate for door requests), from the design's table and the regroup (6B)
 *   pages    a page of its own outside Admin (the map editor, the season's places), from the same table
 *
 * Value tools (library credits and sweep, stay corrections) are the Store's: the leaf says so in a line and draws no
 * control for them (the overseer, 28 Nov 2026). Pure: no I/O.
 */
import { TAB_MODULE } from "@shared/adminTabModules";
import type { AdminPlace, AdminTabEntry } from "@shared/adminTabs";
import type { NavGroup, NavItem } from "@/components/admin/adminNavGroups";
import type { GardenPlaceKey } from "@shared/gardenArt";

/** The place a module's work belongs to, where it is not the Greenhouse. */
export const MODULE_PLACE: Partial<Record<string, GardenPlaceKey>> = {
  comms: "tower",
  events: "tower",
  camp: "tower",
  messaging: "tower",
  commerce: "store",
  redemption: "store",
  resources: "store",
  "funding-rounds": "store",
  "moon-review": "store",
  // Powers, seats and the governance canvas are the Hall's since the regroup (6B steps 2 and 3; Rye, 29 Nov 2026: "the
  // Hall is all about organising the village, players, accounts, powers, etc."). Door requests stay at the Gate (the
  // inventory's Q9, 30 Nov: "Go with the rest of your suggestions").
  governance: "hall",
  canvas: "hall",
  rites: "gate",
  forum: "hall",
};

export type LeafPage = "mapEditor" | "seasonPlaces" | "hiddenMap" | "network" | "photos" | "camp";

/** A module whose work is on a page of its own. */
export const MODULE_PAGE: Partial<Record<string, { page: LeafPage; href: string }>> = {
  map: { page: "mapEditor", href: "/map" },
  "season-places": { page: "seasonPlaces", href: "/season-places/circles" },
  "hidden-map": { page: "hiddenMap", href: "/hidden-map" },
  network: { page: "network", href: "/network" },
  camp: { page: "camp", href: "/camp/admin" },
  places: { page: "photos", href: "/places#reports" },
};

/** The modules whose value tools are set in the Store. */
export const STORE_VALUE_TOOLS: readonly string[] = ["library", "stays"];

/** The Admin tabs that follow one module, in the table's order. */
export function roomsOf(moduleId: string): string[] {
  return Object.entries(TAB_MODULE)
    .filter(([, m]) => m === moduleId)
    .map(([tab]) => tab);
}

/**
 * The menu's rows on one ground, in the menu's order: what a person may open there now. The same reading as
 * `rowsOnGround` in gardenMount/groundTabs.ts, kept here because importing that file from the Greenhouse's chunk splits
 * it into a file of its own, a whole 4 KB block of the dist budget for 573 bytes. leafDoors.test.ts holds the two
 * equal on every ground.
 */
export function rowsOnPlace(tabs: readonly AdminTabEntry[], place: AdminPlace, groups: readonly NavGroup[]): NavItem[] {
  const placeOf = new Map(tabs.map((t) => [t.key, t.place]));
  const seen = new Set<string>();
  const out: NavItem[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      if (seen.has(item.key) || placeOf.get(item.key) !== place) continue;
      seen.add(item.key);
      out.push(item);
    }
  }
  return out;
}
