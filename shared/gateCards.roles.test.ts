/**
 * A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026, 2.2; shared/gateCards.ts): each role's votes person by
 * person, the votes from before standing in for a role nobody has voted on by role.
 */
import { describe, expect, it } from "vitest";
import { parseVoteRole, roleVoteKey, roleVotesOf, tallyOf, votesForRole, wholeVotes } from "./gateCards";

describe("a vote is for one role application", () => {
  const before = [{ ref: "op-1", userId: "u1", vote: 1 }, { ref: "op-1", userId: "u2", vote: -1 }];

  it("counts a role's own votes in front of the votes from before, and only on that role", () => {
    const byRole = roleVotesOf(before, [{ ref: "op-1", roleId: "r-a", userId: "u1", vote: -1 }]);
    expect(tallyOf(byRole.get(roleVoteKey("op-1", "r-a")))).toEqual({ up: 0, down: 2 });
    // A role nobody has voted on by role counts the votes from before.
    expect(byRole.has(roleVoteKey("op-1", "r-b"))).toBe(false);
    expect(tallyOf(wholeVotes(before).get("op-1"))).toEqual({ up: 1, down: 1 });
  });

  it("keeps a none on a role as a 0, which counts for neither and stands in front of the vote from before", () => {
    const byRole = roleVotesOf(before, [{ ref: "op-1", roleId: "r-a", userId: "u1", vote: 0 }]);
    expect(tallyOf(byRole.get(roleVoteKey("op-1", "r-a")))).toEqual({ up: 0, down: 1 });
  });

  it("reads a role's votes from a card as served: the role's own, else the card's", () => {
    const card = { rank: 1, mine: "up" as const, comments: 0, up: 2, down: 0, roles: { "r-a": { rank: -1, mine: "down" as const, up: 0, down: 1 } } };
    expect(votesForRole(card, "r-a")).toEqual({ rank: -1, mine: "down", up: 0, down: 1 });
    expect(votesForRole(card, "r-b")).toEqual({ rank: 1, mine: "up", up: 2, down: 0 });
    expect(votesForRole(undefined, "r-a")).toBeUndefined();
  });

  it("takes '' or a role id, and nothing else", () => {
    expect(parseVoteRole(undefined)).toBe("");
    expect(parseVoteRole("")).toBe("");
    expect(parseVoteRole("gc-role-lead")).toBe("gc-role-lead");
    expect(parseVoteRole("../x")).toBeNull();
    expect(parseVoteRole(7)).toBeNull();
  });
});
