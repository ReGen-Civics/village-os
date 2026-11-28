/**
 * A LEAF'S DOORS (design GREENHOUSE.md, 2.4 item 9 and 2.5): rooms derived from TAB_MODULE, places that are real
 * grounds, modules that exist, and the value tools named as the Store's, never drawn as controls.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { TAB_MODULE } from "@shared/adminTabModules";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { MODULES_BY_ID } from "@shared/modules";
import { MODULE_PAGE, MODULE_PLACE, roomsOf, STORE_VALUE_TOOLS } from "./leafDoors";
import { rungBarred } from "@/components/modules/useModuleSwitch";

describe("a leaf's doors", () => {
  it("opens every tab that follows a module from that module's leaf, once", () => {
    const all = Object.keys(MODULES_BY_ID).flatMap((id) => roomsOf(id));
    expect(all.slice().sort()).toEqual(Object.keys(TAB_MODULE).sort());
    for (const tab of all) expect(ADMIN_TABS.some((t) => t.key === tab), tab).toBe(true);
  });

  it("names only modules that exist and places that are grounds", () => {
    for (const [id, place] of Object.entries(MODULE_PLACE)) {
      expect(MODULES_BY_ID[id], id).toBeTruthy();
      expect(GARDEN_PLACE_KEYS as readonly string[], id).toContain(place);
    }
    for (const id of [...Object.keys(MODULE_PAGE), ...STORE_VALUE_TOOLS]) expect(MODULES_BY_ID[id], id).toBeTruthy();
  });
});

describe("the switch's dead rungs, as the steward panel has them", () => {
  const v = (canSwitch: boolean, canPause: boolean) => ({ mode: "steward" as const, launched: true, canSwitch, canPause });
  it("bars a wider rung without the power, a narrower one without the pause, and every wider rung of a withdrawn module", () => {
    expect(rungBarred({}, "off", "members", v(false, true))).toBe(true);
    expect(rungBarred({}, "off", "members", v(true, false))).toBe(false);
    expect(rungBarred({}, "members", "off", v(true, false))).toBe(true);
    expect(rungBarred({}, "members", "members", v(false, false))).toBe(false);
    expect(rungBarred({ withdrawn: { since: "2026" } }, "off", "preview", v(true, true))).toBe(true);
  });
});
