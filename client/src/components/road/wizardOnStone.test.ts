/**
 * ONE SETUP JOURNEY (the lead, 2 Dec 2026, item 40): the stone that draws a Make this yours step is the stone the road
 * counts it on, read from the one table, and each step sits where the lead placed it.
 */
import { describe, expect, it } from "vitest";
import { ROAD_WIZARD_STEPS, WIZARD_STEP_STONES } from "@shared/roadStones";
import { WIZARD_ON_STONE } from "./StoneControls";

describe("Make this yours on the road", () => {
  it("draws every step on exactly the stone the road counts it on, and nowhere else", () => {
    const drawn = Object.entries(WIZARD_ON_STONE).flatMap(([stone, steps]) => (steps ?? []).map((step) => [step, stone]));
    expect(drawn.map(([s]) => s).sort()).toEqual([...ROAD_WIZARD_STEPS].sort());
    for (const [step, stone] of drawn) expect(WIZARD_STEP_STONES[step as keyof typeof WIZARD_STEP_STONES].stone, step).toBe(stone);
  });

  it("puts the guide and Map & styling on Say what it is for, and Go live's hosting on Host", () => {
    expect(WIZARD_ON_STONE.purpose).toEqual(["guide", "needs", "map"]);
    expect(WIZARD_ON_STONE.host).toEqual(["technical"]);
    expect(WIZARD_ON_STONE.connect).toBeUndefined();
    expect(WIZARD_ON_STONE.rehearse).toBeUndefined();
  });
});
