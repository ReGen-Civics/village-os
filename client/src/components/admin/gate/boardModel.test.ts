/**
 * WHICH ROLE APPLICATIONS A CARD'S VOTES ARE FOR, AND WHICH ONE IT RANKS BY (the lead, 8 Dec 2026, 2.2; boardModel.ts).
 */
import { describe, expect, it } from "vitest";
import { bestRoleOf, roleIdIn, voteRolesOf } from "./boardModel";

const ana = { ref: "op-1", roles: ["Operations Steward", "Community Steward"], roleIds: ["r-ops", "r-com"] };

describe("a card's votes are for its role applications", () => {
  it("is the section's own role in a role's section, every role elsewhere, and the card itself when it names none", () => {
    expect(voteRolesOf(ana, "Community Steward")).toEqual([{ id: "r-com", name: "Community Steward" }]);
    expect(voteRolesOf(ana, null)).toEqual([{ id: "r-ops", name: "Operations Steward" }, { id: "r-com", name: "Community Steward" }]);
    expect(voteRolesOf({ roles: [], roleIds: [] }, null)).toBeUndefined();
  });

  it("finds the role id a section stands for by its name", () => {
    expect(roleIdIn(ana, "Operations Steward")).toBe("r-ops");
    expect(roleIdIn(ana, "Another")).toBeNull();
    expect(roleIdIn(ana, null)).toBeNull();
  });

  it("ranks a card standing once by its best role application", () => {
    const read = { cards: { "op-1": { rank: 0, mine: "none" as const, comments: 0, roles: { "r-ops": { rank: -1, mine: "none" as const }, "r-com": { rank: 2, mine: "none" as const } } } } };
    expect(bestRoleOf(ana, read)).toBe("r-com");
    expect(bestRoleOf({ ref: "op-9", roleIds: [] }, read)).toBeNull();
  });
});
