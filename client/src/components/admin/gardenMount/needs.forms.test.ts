/**
 * FORMS BY TYPE: every outside form the Gate's board holds lights the Gate (the lead's rooms audit, 1 Dec 2026: a new
 * investor is the Gate's, and so is everyone asking to join or asking a question). The Gate names them in its own
 * place.ts, read from the board's inbound tabs (shared/gateInbound.ts). A form no tab holds lights the Fire, which holds
 * "form" with All forms (the rooms audit, 1 Dec 2026), and no form is counted at two places. Read against the real
 * declarations, never a stand-in.
 */
import { describe, expect, it } from "vitest";
import { INBOUND_TABS, INBOUND_TYPES } from "@shared/gateInbound";
import { gardenNeeds, lightsOf, wholeLightsOf } from "./needs";
import type { Lanterns } from "./useLanterns";

const read = (bySource: Record<string, number>): Lanterns => ({
  phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource, items: [], split: true,
});

/** A real form type no Gate tab holds (shared/proposalIntake.ts), so it is the Fire's. */
const FIRE_FORM = "form:work-with-us";

describe("forms by type", () => {
  it("the Gate names every inbound form type; a reader keyed by whole kinds gets none of them, and the Fire holds \"form\"", () => {
    for (const tab of INBOUND_TABS) for (const type of INBOUND_TYPES[tab]) expect(lightsOf("gate"), type).toContain(`form:${type}`);
    expect(lightsOf("gate")).not.toContain(FIRE_FORM);
    expect(wholeLightsOf("gate").every((s) => !s.startsWith("form:"))).toBe(true);
    expect(wholeLightsOf("fire")).toContain("form");
    expect(wholeLightsOf("hall")).not.toContain("form");
    // The Stage lights for no form: a new investor is the Gate's.
    expect(lightsOf("stage").some((s) => s.startsWith("form:"))).toBe(false);
  });

  it("a membership request lights the Gate and never the Hall", () => {
    const n = gardenNeeds(read({ form: 1, "form:membership-request": 1 }));
    expect(n.lantern.gate).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
    expect(n.fire.waiting).toBe(1);
  });

  it("an investor interest form lights the Gate alone, never the Stage or the Hall, and is counted once", () => {
    const n = gardenNeeds(read({ form: 1, "form:investor-interest": 1 }));
    expect(n.lantern.gate).toBe("lit");
    expect(n.lantern.stage).toBe("dark");
    expect(n.lantern.hall).toBe("dark");
    expect(n.fire.waiting).toBe(1);
  });

  it("a question (a contact form) lights the Gate", () => {
    const n = gardenNeeds(read({ form: 1, "form:contact": 1 }));
    expect(n.lantern.gate).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
  });

  it("a form no Gate tab holds lights the Fire, never the Gate or the Hall", () => {
    const n = gardenNeeds(read({ form: 1, [FIRE_FORM]: 1 }));
    expect(n.lantern.fire).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
    expect(n.lantern.gate).toBe("dark");
    expect(n.fire.waiting).toBe(1);
  });

  it("with a Gate form and a Fire form, each lights its own place and the Fire counts two", () => {
    const n = gardenNeeds(read({ form: 2, "form:investor-interest": 1, [FIRE_FORM]: 1 }));
    expect(n.lantern.gate).toBe("lit");
    expect(n.lantern.fire).toBe("lit");
    expect(n.lantern.hall).toBe("dark");
    expect(n.fire.waiting).toBe(2);
  });
});
