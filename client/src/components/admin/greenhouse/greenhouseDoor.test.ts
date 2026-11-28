/**
 * THE GREENHOUSE DOOR STAYS IN THE GARDEN (design GREENHOUSE.md, D1 and step 1 of 5.3).
 *
 * The door on the grounds opens the first Greenhouse row the menu shows, which is the Module Library's tab. In the old
 * shell that address leaves for the public library; in the garden it opens the Greenhouse in place. Both halves are
 * held here: the garden half, and the old shell's, which must stay exactly as it is today.
 */
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { gardenPlaceOf } from "@shared/gardenMounts";
import { leftAdminTarget } from "@/components/admin/adminTabAliases";
import { navGroups } from "@/components/admin/adminNavGroups";
import { firstOnGround } from "@/components/admin/gardenMount/groundTabs";
import { modulesTabIsGreenhouse, modulesTabLeavesAdmin } from "./greenhouseAddress";
import { DOOR_FIRST } from "./door";

describe("the Greenhouse door", () => {
  it("opens the Module Library's tab, which is a Greenhouse tab", () => {
    expect(firstOnGround(ADMIN_TABS, "greenhouse", navGroups(true))).toBe("modules");
    expect(firstOnGround(ADMIN_TABS, "greenhouse", navGroups(false))).toBe("modules");
    expect(gardenPlaceOf({ tab: "modules" })).toBe("greenhouse");
    // No folded-tab redirect takes the address away either.
    expect(leftAdminTarget("modules")).toBeNull();
    // The garden lane's door.ts convention names the same page, a tab of this place.
    expect(DOOR_FIRST).toBe("modules");
    expect(ADMIN_TABS.find((t) => t.key === DOOR_FIRST)?.place).toBe("greenhouse");
  });

  it("in the garden, opens the Greenhouse in place and never leaves Admin", () => {
    for (const search of ["?tab=modules", "?tab=modules&view=shelf", "?tab=modules&module=library"]) {
      expect(modulesTabLeavesAdmin(true, search), search).toBe(false);
      expect(modulesTabIsGreenhouse(true, search), search).toBe(true);
    }
  });

  it("with the garden off, sends the address out exactly as today, and keeps Sera's old door", () => {
    expect(modulesTabLeavesAdmin(false, "?tab=modules")).toBe(true);
    expect(modulesTabLeavesAdmin(false, "?tab=modules&module=library")).toBe(true);
    expect(modulesTabIsGreenhouse(false, "?tab=modules")).toBe(false);
    // Sera's "Back to admin" lands on today's one line in the old shell.
    expect(modulesTabLeavesAdmin(false, "?tab=modules&module=saberra")).toBe(false);
    expect(modulesTabLeavesAdmin(true, "?tab=modules&module=saberra")).toBe(false);
    // In the garden Sera's old door opens her leaf in the Greenhouse.
    expect(modulesTabIsGreenhouse(true, "?tab=modules&module=saberra")).toBe(true);
    expect(modulesTabIsGreenhouse(false, "?tab=modules&module=saberra")).toBe(false);
  });
});
