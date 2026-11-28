/**
 * THE TOWER'S DOOR, as the garden on /admin reads it (design/TOWER.md 2.2, step 1 of 5.3).
 *
 * The Tower gets one address of its own in the garden, `?tab=tower`, and its door on the grounds opens it: the desk,
 * ready to type into. Today the door opened the Calendar, the first Tower row in the menu's order (D2).
 *
 * HOW, WITHOUT CHANGING TODAY'S SHELL OR ANY SHARED TABLE:
 *
 *   the tab        handed to the garden only, as one more row of the table Admin already hands it (`towerTabs`). It is
 *                  NOT added to shared/adminTabs.ts: that table is read by the server's registry of acts, by search and
 *                  by a chunk every member page loads, and each of those would change with the switch off.
 *   the door       the garden opens a place's first row in the menu's order (gardenMount/groundTabs.ts), so the Tower
 *                  is given one row of its own, first, in the groups handed to the garden only (`towerGroups`). The old
 *                  rail is drawn from Admin's own groups and never sees it.
 *   who sees it    a person who may open no Tower row today gets no Tower row from here either: the door stays as the
 *                  garden draws it for them.
 *
 * Nothing here decides who may do anything. Every read and every act on the desk is the existing route's, behind its
 * own gate. With the garden's switch off nothing here is used: Admin draws the old shell from its own groups.
 *
 * Small and free of the desk's code on purpose: Admin imports this file statically, and the desk itself is lazy.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { AdminTabEntry } from "@shared/adminTabs";
import type { NavGroup, NavItem } from "@/components/admin/adminNavGroups";

/** The Tower's own address in the garden: `/admin?tab=tower`. */
export const TOWER_TAB = "tower";

/** The keys of the Tower's rooms, today's tabs, which open inside the Tower exactly as they are. */
export const TOWER_ROOMS = ["events-admin", "comms-overview", "comms-journeys", "comms-words", "comms-people", "comms-letters", "comms-sent", "comms-settings"] as const;

const DESK_NAME = msg({ message: "The desk", context: "the Tower, the page that opens first: write to the village" });

const TOWER_ENTRY: AdminTabEntry = {
  key: TOWER_TAB,
  area: "events",
  place: "tower",
  name: "The desk",
  help: "Write to the village, see who it reaches before it goes, and send it now or at a time you choose.",
};

/** The table the garden is handed, with the Tower's own page added once. */
export function towerTabs(tabs: readonly AdminTabEntry[]): readonly AdminTabEntry[] {
  return tabs.some((t) => t.key === TOWER_TAB) ? tabs : [...tabs, TOWER_ENTRY];
}

/** The Tower rooms this person's menu shows them now, in the menu's order. */
export function towerRoomsIn(groups: readonly NavGroup[]): NavItem[] {
  const rooms = new Set<string>(TOWER_ROOMS);
  const seen = new Set<string>();
  const out: NavItem[] = [];
  for (const g of groups) for (const item of g.items) if (rooms.has(item.key) && !seen.has(item.key)) { seen.add(item.key); out.push(item); }
  return out;
}

/**
 * The groups the garden is handed: the Tower's desk first, so its door opens the desk. The desk borrows the Letters
 * room's own picture (no icon is added to any page). A person shown no Tower room is handed the groups unchanged.
 */
export function towerGroups(groups: readonly NavGroup[]): readonly NavGroup[] {
  const rooms = towerRoomsIn(groups);
  if (rooms.length === 0 || groups.some((g) => g.items.some((i) => i.key === TOWER_TAB))) return groups;
  const picture = (rooms.find((r) => r.key === "comms-letters") ?? rooms[0]).icon;
  const desk: NavItem = { key: TOWER_TAB, label: i18n._(DESK_NAME), icon: picture };
  return [{ title: i18n._(DESK_NAME), items: [desk] }, ...groups];
}
