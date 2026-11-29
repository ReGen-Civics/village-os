/**
 * The Ceiba's views are the road and its fourteen stones, under the stones' own ids, and the road's own addresses
 * reach them: the address the road's pages write is the shell's, and an old /admin/road address lands on its view.
 */
import { describe, expect, it } from "vitest";
import { viewAddress, viewWhenOff } from "@/components/admin/gardenMount/placeKit";
import { ceibaFor } from "@/pages/AdminRoad";
import { BACKUP_DRILL_ROW, CEIBA_ROAD_VIEW, ROAD_STONE_IDS, ceibaViewPath } from "@shared/roadStones";
import { PLACE } from "./place";

describe("the Ceiba's views", () => {
  it("are the road, then the fourteen stones in their order", () => {
    expect(PLACE.views?.map((v) => v.key)).toEqual([CEIBA_ROAD_VIEW, ...ROAD_STONE_IDS]);
    expect(PLACE.first).toBe(CEIBA_ROAD_VIEW);
  });

  it("show one button, the road; the stones are opened from the trail and by address", () => {
    expect(PLACE.views?.filter((v) => !v.hidden).map((v) => v.key)).toEqual([CEIBA_ROAD_VIEW]);
  });

  it("are written at the shell's own address", () => {
    for (const view of [CEIBA_ROAD_VIEW, ...ROAD_STONE_IDS]) expect(ceibaViewPath(view)).toBe(viewAddress("ceiba", view));
    expect(ceibaViewPath("host", { item: BACKUP_DRILL_ROW })).toBe(viewAddress("ceiba", "host", { item: BACKUP_DRILL_ROW }));
  });

  it("open on the road's own page when the garden is off", () => {
    expect(viewWhenOff("ceiba", "host")).toBe("/admin/road/host");
  });
});

describe("an old road address", () => {
  it("lands on its stone's view, keeping what it asked for", () => {
    expect(ceibaFor(undefined, "")).toBe(viewAddress("ceiba", "road"));
    expect(ceibaFor("money", "")).toBe(viewAddress("ceiba", "money"));
    expect(ceibaFor(undefined, "?view=list")).toBe(viewAddress("ceiba", "road", { show: "list" }));
    expect(ceibaFor("host", `?item=${BACKUP_DRILL_ROW}`)).toBe(viewAddress("ceiba", "host", { item: BACKUP_DRILL_ROW }));
  });

  it("names the road for a stone that is not one, and for the road's own view key", () => {
    expect(ceibaFor("nowhere", "")).toBe(viewAddress("ceiba", "road"));
    expect(ceibaFor("road", "")).toBe(viewAddress("ceiba", "road"));
  });
});
