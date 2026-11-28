/**
 * THE TOWER'S DOOR AND ITS DESK (design/TOWER.md D2, step 1). On this base the door opens the Letters room, the page
 * door.ts names (the shared test refuses a key outside the shared table), and the desk is the first pill of the row.
 *
 * Read through the garden's own rule for a door (gardenMount/groundTabs.ts), on the table and the groups Admin hands
 * the garden, so what is held here is what the grounds really do.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { ADMIN_TABS } from "@shared/adminTabs";
import { navGroups } from "@/components/admin/adminNavGroups";
import { firstOnGround, groundOfTab, rowsOnGround } from "@/components/admin/gardenMount/groundTabs";
import { TOWER_ROOMS, TOWER_TAB, towerGroups, towerRoomsIn, towerTabs } from "./towerMount";
import { DOOR_FIRST } from "./door";

const menu = navGroups(true);
beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

describe("the Tower's door", () => {
  it("opens the Letters room, never the Calendar, and the desk opens inside the Tower", () => {
    expect(firstOnGround(towerTabs(ADMIN_TABS), "tower", towerGroups(menu))).toBe(DOOR_FIRST);
    expect(DOOR_FIRST).toBe("comms-letters");
    expect(groundOfTab(towerTabs(ADMIN_TABS), TOWER_TAB)).toBe("tower");
  });

  it("opens the desk where the Letters room is not open to the person (comms off: only Sent mail and Mail settings)", () => {
    const sentOnly = menu.map((g) => ({ ...g, items: g.items.filter((i) => !TOWER_ROOMS.includes(i.key as never) || i.key === "comms-sent") }));
    expect(firstOnGround(towerTabs(ADMIN_TABS), "tower", towerGroups(sentOnly))).toBe(TOWER_TAB);
  });

  it("gives no door to a person who may open no Tower room today", () => {
    const none = menu.map((g) => ({ ...g, items: g.items.filter((i) => !TOWER_ROOMS.includes(i.key as never)) }));
    expect(towerGroups(none)).toBe(none);
    expect(firstOnGround(towerTabs(ADMIN_TABS), "tower", towerGroups(none))).toBeNull();
  });

  it("changes no other door, and keeps every room behind the Tower", () => {
    const tabs = towerTabs(ADMIN_TABS);
    const groups = towerGroups(menu);
    for (const place of ["fire", "hall", "gate", "library", "greenhouse", "store", "spring", "stage", "ceiba"] as const) {
      expect(firstOnGround(tabs, place, groups), place).toBe(firstOnGround(ADMIN_TABS, place, menu));
    }
    const behind = rowsOnGround(tabs, "tower", groups).map((r) => r.key);
    expect(behind[0]).toBe(TOWER_TAB);
    expect(behind.slice(1)).toEqual(rowsOnGround(ADMIN_TABS, "tower", menu).map((r) => r.key));
    expect(towerRoomsIn(groups).map((r) => r.key)).toEqual(behind.slice(1));
  });

  it("leaves the shared table and the old menu as they are", () => {
    expect(ADMIN_TABS.some((t) => t.key === TOWER_TAB)).toBe(false);
    expect(menu.some((g) => g.items.some((i) => i.key === TOWER_TAB))).toBe(false);
    // Handed twice, it is added once.
    expect(towerTabs(towerTabs(ADMIN_TABS)).filter((t) => t.key === TOWER_TAB)).toHaveLength(1);
    expect(towerGroups(towerGroups(menu)).flatMap((g) => g.items).filter((i) => i.key === TOWER_TAB)).toHaveLength(1);
  });

  it("borrows the Letters room's picture, so no icon is added to any page", () => {
    const letters = menu.flatMap((g) => g.items).find((i) => i.key === "comms-letters")!;
    const desk = towerGroups(menu)[0].items[0];
    expect(desk.icon).toBe(letters.icon);
  });
});
