// @vitest-environment jsdom
/**
 * THE GREENHOUSE DOOR AND ITS ADDRESSES STAY IN THE GARDEN (design GREENHOUSE.md, D1; Release 2's place views).
 *
 * The door opens the place's own first view, the shelf. Every old address the Greenhouse serves lands on the matching
 * view in the garden, with its words, and the view's address can be shared. With the garden off, Admin draws today's
 * page for the old addresses (greenhouseAddress.ts).
 */
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { LEAVES_ADMIN } from "@shared/gardenMounts";
import { firstView, hasView, viewFromSearch, viewsOf } from "@/components/admin/gardenMount/placeKit";
import { GARDEN_DRAWS_MODULES } from "@/components/admin/gardenMount/useGardenDial";
import { modulesTabIsGreenhouse } from "./greenhouseAddress";
import { goView, oldAddressView, viewOf, viewSearch } from "./greenhouseNav";
import { PLACE } from "./place";
import { DOOR_FIRST } from "./door";

describe("the Greenhouse's own views", () => {
  it("are read by the shell, the door opens the shelf, and none is an old tab's key", () => {
    expect(viewsOf("greenhouse").map((v) => v.key)).toEqual(PLACE.views!.map((v) => v.key));
    expect(firstView("greenhouse")).toBe("shelf");
    for (const v of PLACE.views!) expect(ADMIN_TABS.some((t) => t.key === v.key), v.key).toBe(false);
    // door.ts still names the old tab the place stood on, for an old-tab door.
    expect(ADMIN_TABS.find((t) => t.key === DOOR_FIRST)?.place).toBe("greenhouse");
  });

  it("have an address a person can share, which keeps the module or the dial", () => {
    const leaf = viewSearch("shelf", { module: "library" });
    expect(viewFromSearch(leaf)).toEqual({ place: "greenhouse", view: "shelf" });
    expect(new URLSearchParams(leaf).get("module")).toBe("library");
    expect(viewOf(viewSearch("dials", { variable: "a.b" }))).toBe("dials");
    expect(hasView("greenhouse", "dials")).toBe(true);
  });
});

describe("every old address lands on its view in the garden", () => {
  it("the Module Library's address lands on the shelf, with its module", () => {
    expect(oldAddressView("?tab=modules")).toBe(viewSearch("shelf"));
    expect(oldAddressView("?tab=modules&module=saberra")).toBe(viewSearch("shelf", { module: "saberra" }));
  });

  it("Game Mechanics' address lands on the dials, with its dial (Ctrl K's dial entries among them)", () => {
    expect(oldAddressView("?tab=variables")).toBe(viewSearch("dials"));
    expect(oldAddressView("?tab=variables&variable=gratitude.pool_per_cycle")).toBe(viewSearch("dials", { variable: "gratitude.pool_per_cycle" }));
  });

  it("any other address is left alone", () => {
    expect(oldAddressView("?tab=season")).toBeNull();
    expect(oldAddressView("")).toBeNull();
  });

  it("in the garden Admin draws the landing; with it off, today's line", () => {
    expect(modulesTabIsGreenhouse(true, "?tab=modules")).toBe(true);
    expect(modulesTabIsGreenhouse(false, "?tab=modules")).toBe(false);
    expect(GARDEN_DRAWS_MODULES).toBe(true);
    expect(LEAVES_ADMIN).not.toContain("modules");
  });
});

describe("moving inside a view", () => {
  it("keeps the view and changes only the Greenhouse's words, without asking the shell", () => {
    window.history.replaceState({}, "", `/admin${viewSearch("shelf")}`);
    let opened = 0;
    goView(() => opened++, "shelf", { module: "forum" });
    expect(opened).toBe(0);
    expect(window.location.search).toBe(viewSearch("shelf", { module: "forum" }));
    goView(() => opened++, "shelf");
    expect(window.location.search).toBe(viewSearch("shelf"));
  });
});
