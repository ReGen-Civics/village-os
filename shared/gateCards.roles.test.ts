/**
 * A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026, 2.2; shared/gateCards.ts): each role's votes person by
 * person, the votes from before standing in for a role nobody has voted on by role.
 */
import { describe, expect, it } from "vitest";
import { parseVoteRole, roleVoteKey, roleVotesOf, sumOfVotes, tallyOf, votedOnAll, votesAcross, votesForRole, wholeVotes } from "./gateCards";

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

describe("a card that stands once, for all of its roles", () => {
  const roles = ["r-a", "r-b"];
  const role = (mine: "up" | "down" | "none", up: number, down: number) => ({ rank: 0, mine, up, down });

  it("adds the roles' votes up, and gives the reader's own only while their votes agree", () => {
    const card = { rank: 0, mine: "none" as const, comments: 0, roles: { "r-a": role("up", 2, 1), "r-b": role("up", 1, 0), "r-left": role("down", 0, 9) } };
    expect(votesAcross(card, roles)).toEqual({ up: 3, down: 1, mine: "up" });
    // One role voted on and one not is no agreement, so no single mark is given.
    expect(votesAcross(card, ["r-a", "r-c"])).toEqual({ up: 2, down: 1, mine: null });
    expect(votesAcross({ ...card, roles: { "r-a": role("up", 1, 0), "r-b": role("down", 0, 1) } }, roles)).toEqual({ up: 1, down: 1, mine: null });
    expect(votesAcross(undefined, roles)).toEqual({ up: 0, down: 0, mine: "none" });
  });

  it("counts a vote from before once, however many roles it stands for", () => {
    expect(votesAcross({ rank: 1, mine: "up", up: 2, down: 1, comments: 0 }, roles)).toEqual({ up: 2, down: 1, mine: "up" });
    // With votes by role beside it, the server's own sum is the count.
    expect(votesAcross({ rank: 1, mine: "none", up: 1, down: 0, comments: 0, roles: { "r-a": role("none", 2, 0) }, sum: { up: 2, down: 0 } }, roles)).toEqual({ up: 2, down: 0, mine: "none" });
    // A card that names no role has the card's own votes.
    expect(votesAcross({ rank: 1, mine: "down", up: 0, down: 1, comments: 0 }, [])).toEqual({ up: 0, down: 1, mine: "down" });
  });

  it("sums people, not rows: a vote from before counts while it stands for one of the roles", () => {
    const before = new Map([["u1", 1], ["u2", -1]]);
    expect(sumOfVotes(roles, before, [])).toEqual({ up: 1, down: 1 });
    // u3 votes on one role: u1 and u2 still stand on both, and count once each.
    expect(sumOfVotes(roles, before, [{ roleId: "r-a", userId: "u3", vote: 1 }])).toEqual({ up: 2, down: 1 });
    // u1 votes down on one role: that vote, and the one from before that still stands on the other.
    expect(sumOfVotes(roles, before, [{ roleId: "r-a", userId: "u1", vote: -1 }])).toEqual({ up: 1, down: 2 });
    // u1 has now voted on both, so nothing of theirs from before is left; a role no longer applied for counts nothing.
    expect(sumOfVotes(roles, before, [{ roleId: "r-a", userId: "u1", vote: -1 }, { roleId: "r-b", userId: "u1", vote: 0 }, { roleId: "r-left", userId: "u4", vote: 1 }])).toEqual({ up: 0, down: 2 });
  });

  it("says a reader has voted only when no role is left without their vote", () => {
    const card = { rank: 0, mine: "none" as const, comments: 0, roles: { "r-a": role("up", 1, 0) } };
    expect(votedOnAll(card, ["r-a"])).toBe(true);
    expect(votedOnAll(card, roles)).toBe(false);
    expect(votedOnAll({ rank: 1, mine: "down", comments: 0 }, roles)).toBe(true);
    expect(votedOnAll(undefined, [])).toBe(false);
  });
});
