/**
 * THE GREENHOUSE'S ONE ROW: its views, then its rooms, then the rest (design GREENHOUSE.md, 2.3 and 2.13).
 *
 * What a person may open is the menu's own rows on the Greenhouse ground, already filtered the way the rail filters
 * them; this file only sorts those rows into the Greenhouse's order. A view or a room this person may not open is left
 * out, and a tab of the ground that is neither (a module's own tab) is kept under More, so nothing the generic row
 * showed is lost.
 *
 * Each view lives on a tab that already exists, so every old address still lands on its page: the shelf on the Module
 * Library's tab, the dials on Game Mechanics', the season on the Season tab's.
 */
import type { AdminPlace, AdminTabEntry } from "@shared/adminTabs";
import type { NavGroup, NavItem } from "@/components/admin/adminNavGroups";
import type { GreenhouseParams } from "./greenhouseNav";

export type ViewId = "shelf" | "dials" | "season";

export interface RowView {
  id: ViewId;
  tab: string;
  params: GreenhouseParams;
}

/** The views, in the row's order. On a phone these three stay in the row and everything else is under More. */
export const VIEWS: readonly RowView[] = [
  { id: "shelf", tab: "modules", params: { view: "shelf" } },
  { id: "dials", tab: "variables", params: {} },
  { id: "season", tab: "season", params: {} },
];

/** The rooms after the views, in the row's order. */
export const ROOMS: readonly string[] = ["quests-admin", "seasons-patterns", "needs-admin", "circles-map", "land", "housing"];

export interface GreenhouseRowModel {
  views: RowView[];
  rooms: string[];
  /** Every other tab of the ground this person may open, in the menu's order. */
  more: string[];
}

/** The row for one person, from the tabs they may open on the Greenhouse ground (in the menu's order). */
export function greenhouseRow(open: readonly string[]): GreenhouseRowModel {
  const may = new Set(open);
  const views = VIEWS.filter((v) => may.has(v.tab));
  const rooms = ROOMS.filter((r) => may.has(r));
  const named = new Set<string>([...VIEWS.map((v) => v.tab), ...ROOMS]);
  return { views, rooms, more: open.filter((k) => !named.has(k)) };
}

/** The kept address for a person's return through the door, or null when it is not one of the Greenhouse's own. */
export function returnAddress(kept: string | null, open: readonly string[]): string | null {
  if (!kept || !kept.startsWith("?")) return null;
  let tab: string | null = null;
  try {
    tab = new URLSearchParams(kept).get("tab");
  } catch {
    return null;
  }
  return tab && open.includes(tab) ? kept : null;
}

/** The door opened the Greenhouse bare: the Module Library's tab with none of the Greenhouse's own words. */
export function openedBare(search: string): boolean {
  try {
    const p = new URLSearchParams(search);
    return p.get("tab") === "modules" && !p.get("view") && !p.get("module");
  } catch {
    return false;
  }
}

/**
 * The menu's rows on one ground, in the menu's order: what a person may open there now. The same reading as
 * `rowsOnGround` in gardenMount/groundTabs.ts, kept here because importing that file from the Greenhouse's chunk splits
 * it into a file of its own, a whole 4 KB block of the dist budget for 573 bytes. greenhouseRow.test.ts holds the two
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
