/**
 * EVERY PROPOSAL WAITS AT THE GATE, a member's as much as anyone's (the lead, 30 Nov 2026: "Actually have all
 * applications and proposals be at the gate even if they're already a member. So leave it."; and members' quest
 * proposals go to the Gate with every other proposal). A quest idea on the review list (`quest`) and one sent as a form
 * (`form:quest-proposal`) light the Gate, never the Hall, and each is counted once.
 */
import { describe, expect, it } from "vitest";
import { LANTERN_OF } from "@shared/gardenLanternOf";
import { QUEST_IDEA_FORM } from "@shared/questIdeas";
import { gardenNeeds, lightsOf, wholeLightsOf } from "@/components/admin/gardenMount/needs";
import type { Lanterns } from "@/components/admin/gardenMount/useLanterns";
import { PLACE, QUEST_IDEA_FORM_LIGHT } from "./place";

const read = (bySource: Record<string, number>): Lanterns => ({
  phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource, items: [], split: true,
});

describe("what lights the Gate", () => {
  it("names the quest idea form by its real type", () => {
    expect(QUEST_IDEA_FORM_LIGHT).toBe(`form:${QUEST_IDEA_FORM}`);
  });

  it("is every kind the table puts at the Gate, quest ideas among them, and the quest idea form", () => {
    expect(LANTERN_OF.quest).toBe("gate");
    const table = Object.keys(LANTERN_OF).filter((s) => LANTERN_OF[s as keyof typeof LANTERN_OF] === "gate");
    expect([...(PLACE.lights ?? [])].sort()).toEqual([...table, QUEST_IDEA_FORM_LIGHT].sort());
    expect(wholeLightsOf("gate")).toContain("quest");
    expect(lightsOf("hall")).not.toContain("quest");
  });

  it("a quest idea on the review list lights the Gate and never the Hall", () => {
    const n = gardenNeeds(read({ quest: 1 }));
    expect(n.lantern.gate).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
  });

  it("a quest idea sent as a form lights the Gate alone, and the Hall keeps every other form; each counted once", () => {
    const only = gardenNeeds(read({ form: 1, [QUEST_IDEA_FORM_LIGHT]: 1 }));
    expect(only.lantern.gate).toBe("lit");
    expect(only.lantern.hall).toBe("dark");
    expect(only.fire.waiting).toBe(1);
    const both = gardenNeeds(read({ form: 2, [QUEST_IDEA_FORM_LIGHT]: 1, "form:contact": 1 }));
    expect(both.lantern.gate).toBe("lit");
    expect(both.lantern.hall).toBe("lit");
    expect(both.fire.waiting).toBe(2);
  });
});
