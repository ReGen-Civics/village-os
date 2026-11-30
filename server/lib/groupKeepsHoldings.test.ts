/**
 * A group's power list keeps every key the group holds for the village
 * (`holdingsARemovalWouldStrand`, `groupKeepsHoldingsRefusal`). Pure; the
 * route half is in server/handover.routes.e2e.test.ts.
 */
import { describe, expect, it } from "vitest";
import { groupKeepsHoldingsRefusal, holdingsARemovalWouldStrand } from "./capabilityHolding";

const holdings = [
  { capability: "intake.moderate", holderRoleId: "steward-circle" },
  { capability: "library.keep", holderRoleId: "librarians" },
];

describe("holdingsARemovalWouldStrand", () => {
  it("names a removed key this group holds for the village", () => {
    expect(holdingsARemovalWouldStrand("steward-circle", ["intake.moderate", "forum.post"], holdings)).toEqual(["intake.moderate"]);
  });

  it("control: a removed key another group holds is not this group's to keep", () => {
    expect(holdingsARemovalWouldStrand("steward-circle", ["library.keep"], holdings)).toEqual([]);
  });

  it("control: a removed key nobody holds for the village passes", () => {
    expect(holdingsARemovalWouldStrand("steward-circle", ["forum.post"], holdings)).toEqual([]);
  });

  it("control: removing nothing strands nothing", () => {
    expect(holdingsARemovalWouldStrand("steward-circle", [], holdings)).toEqual([]);
  });
});

describe("groupKeepsHoldingsRefusal", () => {
  it("says who looks after it, what it does, that nothing changed, and the two votes that free it", () => {
    const body = groupKeepsHoldingsRefusal("Steward Circle", ["intake.moderate"], () => "work the village's queues");
    expect(body.error).toContain("Steward Circle looks after this for the village: work the village's queues");
    expect(body.error).toContain("nothing has changed");
    expect(body.error).toContain("power_transfer");
    expect(body.error).toContain("power_return");
    expect(body.villageHolds).toEqual(["intake.moderate"]);
    expect(body.ballotRoutes).toEqual(["/api/governance/power-transfers", "/api/governance/power-returns"]);
  });
});
