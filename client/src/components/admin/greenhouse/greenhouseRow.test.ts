/**
 * THE ONE ROW (design GREENHOUSE.md, 2.3 and step 2 of 5.3): every Greenhouse tab a person may open is in the row
 * exactly once, as a view, a room or under More, and the door's return only ever reopens one of them.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { navGroups } from "@/components/admin/adminNavGroups";
import { rowsOnGround } from "@/components/admin/gardenMount/groundTabs";
import { greenhouseRow, openedBare, returnAddress, ROOMS, rowsOnPlace, VIEWS } from "./greenhouseRow";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { searchFor } from "./greenhouseNav";

const open = rowsOnGround(ADMIN_TABS, "greenhouse", navGroups(true)).map((r) => r.key);

describe("the Greenhouse's one row", () => {
  it("holds every tab of the ground the menu shows, each exactly once", () => {
    const m = greenhouseRow(open);
    const drawn = [...m.views.map((v) => v.tab), ...m.rooms, ...m.more];
    expect(drawn.slice().sort()).toEqual(open.slice().sort());
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it("puts the views first and the rooms after, in the design's order", () => {
    const m = greenhouseRow(open);
    expect(m.views.map((v) => v.id)).toEqual(["shelf", "dials", "season"]);
    expect(m.rooms).toEqual(ROOMS.filter((r) => open.includes(r)));
  });

  it("leaves out what this person may not open", () => {
    const m = greenhouseRow(open.filter((k) => k !== "variables" && k !== "land"));
    expect(m.views.map((v) => v.id)).toEqual(["shelf", "season"]);
    expect(m.rooms).not.toContain("land");
  });

  it("names every view and room as a real tab of the Greenhouse", () => {
    for (const key of [...VIEWS.map((v) => v.tab), ...ROOMS]) {
      expect(ADMIN_TABS.find((t) => t.key === key)?.place, key).toBe("greenhouse");
    }
  });
});

describe("the remembered return", () => {
  it("reopens only a Greenhouse page this person may open", () => {
    expect(returnAddress("?tab=season", open)).toBe("?tab=season");
    expect(returnAddress("?tab=modules&module=library", open)).toBe("?tab=modules&module=library");
    expect(returnAddress("?tab=ledger", open)).toBeNull();
    expect(returnAddress("tab=season", open)).toBeNull();
    expect(returnAddress(null, open)).toBeNull();
  });

  it("starts only when the door opened the Greenhouse bare", () => {
    expect(openedBare("?tab=modules")).toBe(true);
    expect(openedBare("?tab=modules&view=shelf")).toBe(false);
    expect(openedBare("?tab=modules&module=forum")).toBe(false);
    expect(openedBare("?tab=season")).toBe(false);
  });

  it("a view's address names the view, so a pill is never sent elsewhere by the return", () => {
    for (const v of VIEWS) expect(openedBare(searchFor("?tab=home", v.tab, v.params)), v.id).toBe(false);
  });
});

describe("the Greenhouse's own reading of the menu's rows", () => {
  it("is the mount's reading on every ground but the Fire (which also lists the guide's tabs), for the full and the simple menu", () => {
    for (const full of [true, false]) {
      for (const place of GARDEN_PLACE_KEYS.filter((p) => p !== "fire")) {
        expect(rowsOnPlace(ADMIN_TABS, place, navGroups(full)).map((r) => r.key), place).toEqual(rowsOnGround(ADMIN_TABS, place, navGroups(full)).map((r) => r.key));
      }
    }
  });
});
