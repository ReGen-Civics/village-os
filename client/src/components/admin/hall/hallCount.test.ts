import { describe, expect, it } from "vitest";
import { gardenNeeds } from "@/components/admin/gardenMount/needs";
import type { Lanterns } from "@/components/admin/gardenMount/useLanterns";
import { hallCount } from "./hallCount";

const read = (bySource: Record<string, number>): Lanterns => ({
  phase: "ready",
  decisions: Object.values(bySource).reduce((a, b) => a + b, 0),
  byPlace: {},
  firstAt: {},
  bySource,
  items: [],
  split: true,
});

describe("the Hall's one number", () => {
  it("is the plaque's own: the Hall's kinds counted, other places' said apart", () => {
    // The end test's case: forms, finished work and feedback in the Hall, a departure that belongs to the Store.
    const r = read({ form: 5, claim: 1, feedback: 2, report: 1, exit: 1 });
    const count = hallCount(r);
    // Narrowed by the needs reader's own union (shared/gardenLanterns.ts PlaceWaits), never cast, so it follows that type.
    // The review list's own work is the Hall's plaque and the Fire's (6B, Q12: finished work is decided at the Fire).
    const { hall, fire } = gardenNeeds(r).waits;
    expect(count.here).toBe(hall.known && fire.known ? hall.waiting.length + fire.waiting.length : -1);
    expect(count.here).toBe(9);
    expect(count.here + count.elsewhere).toBe(r.phase === "ready" ? r.decisions : -1);
    expect(count.kinds.map((k) => k.source)).not.toContain("exit");
    expect(count.kinds.find((k) => k.source === "form")?.count).toBe(5);
  });

  it("never names applicants with a number", () => {
    const count = hallCount(read({ application: 3, open: 2, form: 1 }));
    expect(count.kinds.map((k) => k.source)).not.toContain("application");
    expect(count.kinds.map((k) => k.source)).not.toContain("intake");
  });

  it("says a failed read is unknown, never quiet", () => {
    expect(hallCount({ phase: "failed" })).toMatchObject({ known: false, here: 0 });
    expect(hallCount({ phase: "loading" }).known).toBe(false);
  });
});
