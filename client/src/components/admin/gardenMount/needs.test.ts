/**
 * THE ONE RESULT: the lanterns, the Fire's count and the guide's greeting read the same answers, so a plaque can never
 * say something the list does not.
 */
import { describe, expect, it } from "vitest";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { LANTERN_OF } from "@shared/gardenLanternOf";
import { INBOX_SOURCES } from "@shared/reviewInboxSources";
import { gardenNeeds, lightsOf } from "./needs";
import type { Lanterns } from "./useLanterns";

const ready = (bySource: Record<string, number>, extra: Partial<Extract<Lanterns, { phase: "ready" }>> = {}): Lanterns => {
  const decisions = Object.values(bySource).reduce((a, b) => a + b, 0);
  return { phase: "ready", decisions, byPlace: {}, firstAt: {}, bySource, items: [], split: true, ...extra };
};

describe("what needs this person, place by place", () => {
  it("every kind of decision lights exactly one place, so the lit places add up to the one count", () => {
    const bySource = Object.fromEntries(INBOX_SOURCES.map((s, i) => [s, (i % 3) + 1]));
    const n = gardenNeeds(ready(bySource));
    expect(n.fire.waiting).toBe(Object.values(bySource).reduce((a, b) => a + b, 0));
    for (const s of INBOX_SOURCES) expect(lightsOf(LANTERN_OF[s])).toContain(s);
  });

  it("a place is lit exactly when something waits there, dark when nothing does", () => {
    const n = gardenNeeds(ready({ agent: 2, cash: 1 }));
    expect(n.lantern.hall).toBe("lit");
    expect(n.lantern.store).toBe("lit");
    expect(n.lantern.gate).toBe("dark");
    expect(n.fire.lit.sort()).toEqual(["hall", "store"]);
    expect(n.fire.waiting).toBe(3);
  });

  it("a read that failed leaves every place unknown, never quiet", () => {
    const n = gardenNeeds({ phase: "failed" });
    for (const p of GARDEN_PLACE_KEYS) expect(n.lantern[p]).toBe("unknown");
    expect(n.fire.unknown.length).toBe(GARDEN_PLACE_KEYS.length);
  });

  it("an older server: no split puts the count at the Hall; a split by place alone lights by that split", () => {
    expect(gardenNeeds({ phase: "ready", decisions: 4, byPlace: {}, firstAt: {}, bySource: {}, items: [], split: false }).lantern.hall).toBe("lit");
    const byPlace = gardenNeeds({ phase: "ready", decisions: 3, byPlace: { gate: 3 }, firstAt: {}, bySource: {}, items: [], split: true });
    expect(byPlace.lantern.gate).toBe("lit");
    expect(byPlace.lantern.hall).toBe("dark");
  });
});
