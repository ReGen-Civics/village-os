/**
 * ONE SETUP JOURNEY (the lead, 2 Dec 2026, item 40): the stone that draws a Make this yours step is the stone the road
 * counts it on, read from the one table, and each step sits where the lead placed it.
 */
import { describe, expect, it } from "vitest";
import { CONTENT_EDITOR_STONES, CONTENT_STONES, ROAD_WIZARD_STEPS, WIZARD_STEP_STONES } from "@shared/roadStones";
import { SETUP_CONTENT_EDITORS } from "@/components/admin/setupProgress";
import { WIZARD_ON_STONE } from "./StoneControls";

describe("Make this yours on the road", () => {
  it("draws every step but Content on exactly the stone the road counts it on, and nowhere else", () => {
    const drawn = Object.entries(WIZARD_ON_STONE).flatMap(([stone, steps]) => (steps ?? []).map((step) => [step, stone]));
    expect(Array.from(new Set(drawn.map(([s]) => s))).sort()).toEqual([...ROAD_WIZARD_STEPS].sort());
    for (const [step, stone] of drawn.filter(([s]) => s !== "content")) expect(WIZARD_STEP_STONES[step as keyof typeof WIZARD_STEP_STONES].stone, step).toBe(stone);
  });

  it("draws Content on every stone that holds published words, and only those (40b)", () => {
    const withContent = Object.entries(WIZARD_ON_STONE).filter(([, steps]) => steps?.includes("content")).map(([stone]) => stone).sort();
    expect(withContent).toEqual([...CONTENT_STONES].sort());
  });

  it("places every editor of published words on a stone, and names no editor that does not exist", () => {
    const tabs = SETUP_CONTENT_EDITORS.map((c) => c.tab);
    for (const tab of tabs) expect(CONTENT_EDITOR_STONES, tab).toHaveProperty(tab);
    expect(Object.keys(CONTENT_EDITOR_STONES).sort()).toEqual([...tabs, "archetypes"].sort());
  });

  it("puts the guide and Map & styling on Say what it is for, and Go live's hosting on Host", () => {
    expect(WIZARD_ON_STONE.purpose).toEqual(["guide", "needs", "content", "map"]);
    expect(WIZARD_ON_STONE.host).toEqual(["technical"]);
    expect(WIZARD_ON_STONE.connect).toBeUndefined();
    expect(WIZARD_ON_STONE.rehearse).toBeUndefined();
  });
});
