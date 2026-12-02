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
// The guide's acts are the Macaw Nest's own now (Rye, 28 Nov 2026: "guide" left the table's places). The frame holds no tab.
const LISTED_AT: Record<Exclude<AdminPlace, GardenPlaceKey>, GardenPlaceKey> = { frame: "fire" };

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
export const GROUND_FIRST: Partial<Record<GardenPlaceKey, string>> = {
  fire: "home",
  // The org chart: the Hall is people, roles and powers (the lead, 2 Dec 2026: "let's go with org chart"). A lit Hall
  // still opens on its first waiting item instead.
  hall: "org-chart",
  // Who entered the portal and who asked for an invitation: the Gate is the outside knocking since the regroup (Rye,
  // 29 Nov 2026). The org chart moved to the Hall. The Gate's own first view still wins over this.
  gate: "portal-visitors",
  library: "pages",
  // What the village needs switched on, never the Module Library door (it leaves for the public /modules).
  greenhouse: "needs-admin",
  // Cash to pay out, the Store's waiting money.
  store: "cash-payouts",
  tower: "comms-letters",
  // What failed, the Spring's waiting work.
  spring: "failures",
  stage: "milestones",
};

/**
 * Tabs whose address leaves Admin for a page of its own (shared/gardenMounts.ts LEAVES_ADMIN, held equal by a test). A
 * door never opens one: pressing a place never takes a person out of the garden. It stays in the place's row.
 */
export const DOOR_NEVER_OPENS: ReadonlySet<string> = new Set([]);

/**
 * A PLACE'S OWN BUILDER NAMES ITS DOOR'S PAGE FROM ITS OWN FOLDER, so nobody edits this file to do it. A place being
 * rebuilt (client/src/components/admin/<place>/, the folder named by its key: hall, gate, greenhouse, tower...) may
 * hold a `door.ts` that exports `DOOR_FIRST`, the tab key its door opens. It wins over GROUND_FIRST above. A folder
 * that is not a place, or a key that is not one of that place's tabs, is refused by groundTabs.test.ts.
 */
const DOORS = import.meta.glob<{ DOOR_FIRST?: string }>("../*/door.ts", { eager: true });
export const REGISTERED_FIRST: Partial<Record<GardenPlaceKey, string>> = Object.fromEntries(
  Object.entries(DOORS)
    .map(([file, mod]) => [file.split("/").slice(-2, -1)[0], mod.DOOR_FIRST] as const)
    .filter((e): e is readonly [string, string] => (GARDEN_PLACE_KEYS as readonly string[]).includes(e[0]) && typeof e[1] === "string"),
);

/** The page each place's door opens when no waiting work names one: the place's own registration, else GROUND_FIRST. */
export const DOOR_PAGE: Partial<Record<GardenPlaceKey, string>> = { ...GROUND_FIRST, ...REGISTERED_FIRST };

/** The tab a person's door opens: the place's own named page if they may open it, else the first the menu shows them there, or null. */
export function firstOnGround(tabs: TabTable, ground: GardenPlaceKey, groups: readonly NavGroup[]): string | null {
  const rows = rowsOnGround(tabs, ground, groups);
  const named = DOOR_PAGE[ground];
  if (named && rows.some((r) => r.key === named)) return named;
  return rows.find((r) => !DOOR_NEVER_OPENS.has(r.key))?.key ?? null;
}

/**
 * The tab a waiting decision's page names, when that page is an Admin tab inside this place that this person may open,
 * else null. `settle` turns an old tab key into the tab that holds it now (adminTabAliases.ts, handed in by Admin).
 */
export function tabOfDoor(decideAt: string, ground: GardenPlaceKey, tabs: TabTable, groups: readonly NavGroup[], settle: (key: string) => string): string | null {
  const [path, query = ""] = decideAt.split("#")[0].split("?");
  if (path !== "/admin") return null;
  const asked = new URLSearchParams(query).get("tab");
  if (!asked) return null;
  const tab = settle(asked);
  return rowsOnGround(tabs, ground, groups).some((r) => r.key === tab) ? tab : null;
}
