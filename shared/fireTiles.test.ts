/**
 * THE FIRE'S OTHER TWO VITALS (6B item 5): counted from the member's own reads, never an applicant.
 */
import { describe, expect, it } from "vitest";
import { WEEK_MS, decidedThisWeek, waitingOnOthers } from "./fireTiles";

describe("waiting on others", () => {
  it("counts a change request in review or a vote and every hand up, and not one still gathering or closed", () => {
    const yours = [
      { kind: "change", state: "in_review" },
      { kind: "change", state: "voting" },
      { kind: "change", state: "gathering" },
      { kind: "change", state: "closed" },
      { kind: "hand", state: null },
      { kind: "hand", state: "reviewing" },
    ];
    expect(waitingOnOthers({ yours })).toBe(4);
    expect(waitingOnOthers({ yours: [] })).toBe(0);
    // Not the Governance read's shape: failed, never a nought.
    expect(waitingOnOthers({ error: "x" })).toBeNull();
  });
});

describe("decided this week", () => {
  const NOW = Date.parse("2026-12-01T12:00:00Z");
  const at = (ms: number) => new Date(NOW - ms).toISOString();
  it("counts votes closed in the last seven days, never one still open and never a vote on somebody applying", () => {
    const ballots = [
      { status: "passed", subjectType: "mechanic", closedAt: at(60_000) },
      { status: "failed", subjectType: "change_request", closedAt: at(WEEK_MS - 60_000) },
      { status: "passed", subjectType: "mechanic", closedAt: at(WEEK_MS + 60_000) },
      { status: "open", subjectType: "mechanic", closedAt: null },
      { status: "passed", subjectType: "role_application", closedAt: at(60_000) },
      { status: "passed", subjectType: "seat_application", closedAt: at(60_000) },
      { status: "passed", subjectType: "mechanic", closedAt: null },
    ];
    expect(decidedThisWeek(ballots, NOW)).toBe(2);
    expect(decidedThisWeek({ error: "x" }, NOW)).toBeNull();
  });
});
