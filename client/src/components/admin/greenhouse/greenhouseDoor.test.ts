// @vitest-environment jsdom
/**
 * THE GREENHOUSE DOOR AND ITS ADDRESSES STAY IN THE GARDEN (design GREENHOUSE.md, D1; Release 2's place views).
 *
 * The door opens the place's own first view, the shelf. Every old address the Greenhouse serves lands on the matching
 * view in the garden, with its words, and the view's address can be shared. With the garden off, Admin draws today's
 * page for the old addresses (the shell's `serves` applies in the garden only).
 */
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { LEAVES_ADMIN } from "@shared/gardenMounts";
import { firstView, hasView, viewAddress, viewForTab, viewFromSearch, viewsOf } from "@/components/admin/gardenMount/placeKit";
import { GARDEN_DRAWS_MODULES } from "@/components/admin/gardenMount/useGardenDial";
import { goView, paramOf, viewOf, viewSearch } from "./greenhouseNav";
import { PLACE } from "./place";
import { DOOR_FIRST } from "./door";

describe("the Greenhouse's own views", () => {
  it("are read by the shell, the door opens the shelf, and none is an old tab's key", () => {
    expect(viewsOf("greenhouse").map((v) => v.key)).toEqual(PLACE.views!.filter((v) => !v.hidden).map((v) => v.key));
    expect(firstView("greenhouse")).toBe("shelf");
    for (const v of PLACE.views!) expect(ADMIN_TABS.some((t) => t.key === v.key), v.key).toBe(false);
    // door.ts still names the old tab the place stood on, for an old-tab door.
    expect(ADMIN_TABS.find((t) => t.key === DOOR_FIRST)?.place).toBe("greenhouse");
  });

  it("have an address a person can share, which keeps the module or the dial", () => {
    const leaf = viewSearch("shelf", { module: "library" });
    expect(viewFromSearch(leaf)).toEqual({ place: "greenhouse", view: "shelf", params: { module: "library" } });
    expect(new URLSearchParams(leaf).get("module")).toBe("library");
    expect(viewOf(viewSearch("dials", { variable: "a.b" }))).toBe("dials");
    expect(hasView("greenhouse", "dials")).toBe(true);
  });
});

describe("every old address lands on its view in the garden (the shell's `serves`, against the real registry)", () => {
  it("the Module Library's address opens the shelf, its module as the view's params", () => {
    expect(viewForTab("modules", "?tab=modules")).toEqual({ place: "greenhouse", view: "shelf", params: {} });
    expect(viewForTab("modules", "?tab=modules&module=saberra")).toEqual({ place: "greenhouse", view: "shelf", params: { module: "saberra" } });
  });

  it("Game Mechanics' address opens the dials, its dial as the view's params (Ctrl K's dial entries among them)", () => {
    expect(viewForTab("variables", "?tab=variables&variable=gratitude.pool_per_cycle")).toEqual({ place: "greenhouse", view: "dials", params: { variable: "gratitude.pool_per_cycle" } });
    // The Greenhouse reads its words from that same address, so the card opens whether or not the address was rewritten.
    expect(paramOf("?tab=variables&variable=gratitude.pool_per_cycle", "variable")).toBe("gratitude.pool_per_cycle");
  });

  it("the old Modules address is rewritten to the Shelf's own address, as Admin rewrites it on landing (Release 7)", () => {
    const land = (search: string) => {
      const served = viewForTab(new URLSearchParams(search).get("tab")!, search)!;
      return viewAddress(served.place, served.view, served.params);
    };
    expect(land("?tab=modules")).toBe("/admin?place=greenhouse&view=shelf");
    expect(land("?tab=modules&module=library")).toBe("/admin?place=greenhouse&view=shelf&module=library");
    expect(land("?tab=variables&variable=a.b")).toBe("/admin?place=greenhouse&view=dials&variable=a.b");
    // A link to one of a module's dials (`&setting=`) keeps it, and the leaf opens on it (dialRange.test.tsx).
    expect(land("?tab=modules&module=events&setting=events.limit")).toBe("/admin?place=greenhouse&view=shelf&module=events&setting=events.limit");
    expect(paramOf("?place=greenhouse&view=shelf&module=events&setting=events.limit", "setting")).toBe("events.limit");
  });

  it("one module's page is a hidden view, opened by its address only", () => {
    expect(viewsOf("greenhouse").map((v) => v.key)).not.toContain("module");
    expect(hasView("greenhouse", "module")).toBe(true);
    expect(viewFromSearch(viewSearch("module", { module: "forum" }))).toEqual({ place: "greenhouse", view: "module", params: { module: "forum" } });
  });

  it("no other old tab of the Greenhouse is taken over", () => {
    expect(viewForTab("season", "?tab=season")).toBeNull();
    expect(viewForTab("quests-admin", "?tab=quests-admin")).toBeNull();
  });

  it("the old address still waits for the garden instead of leaving for /modules, where the device has seen it", () => {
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
