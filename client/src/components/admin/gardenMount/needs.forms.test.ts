/**
 * ONE TYPE OF FORM LIGHTS THE STAGE: an investor interest form waiting for this person, and never a membership request.
 * The Stage names it in its place.ts (`lights: ["form:investor-interest"]`); every other form still lights the Hall, and
 * no form is counted at two places.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("./placeKit", async (load) => {
  const real = await load<typeof import("./placeKit")>();
  return { ...real, PLACE_META: { stage: { lights: ["form:investor-interest"] } } };
});

import { gardenNeeds, lightsOf, wholeLightsOf } from "./needs";
import type { Lanterns } from "./useLanterns";

const read = (bySource: Record<string, number>): Lanterns => ({
  phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource, items: [], split: true,
});

describe("forms by type", () => {
  it("a reader keyed by whole kinds gets no form type: the Stage's own light is left out, the Hall keeps \"form\"", () => {
    expect(lightsOf("stage")).toEqual(["form:investor-interest"]);
    expect(wholeLightsOf("stage")).toEqual([]);
    expect(wholeLightsOf("hall")).toContain("form");
    expect(wholeLightsOf("hall").every((s) => !s.startsWith("form:"))).toBe(true);
  });

  it("a membership request lights the Hall and never the Stage", () => {
    const n = gardenNeeds(read({ form: 1, "form:membership-request": 1 }));
    expect(n.lantern.stage).toBe("dark");
    expect(n.lantern.hall).toBe("lit");
    expect(n.fire.waiting).toBe(1);
  });

  it("an investor interest form lights the Stage alone, and is counted once", () => {
    const n = gardenNeeds(read({ form: 1, "form:investor-interest": 1 }));
    expect(n.lantern.stage).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
    expect(n.fire.waiting).toBe(1);
  });

  it("with both, each lights its own place and the Fire counts two", () => {
    const n = gardenNeeds(read({ form: 2, "form:investor-interest": 1, "form:membership-request": 1 }));
    expect(n.lantern.stage).toBe("lit");
    expect(n.lantern.hall).toBe("lit");
    expect(n.fire.waiting).toBe(2);
  });
});
