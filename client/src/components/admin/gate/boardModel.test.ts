/**
 * WHICH ROLE APPLICATIONS A CARD'S VOTES ARE FOR, AND WHICH ONE IT RANKS BY (the lead, 8 Dec 2026, 2.2; boardModel.ts).
 */
import { describe, expect, it } from "vitest";
import { bestRoleOf, draggableCard, dropOf, nextStage, roleIdIn, voteRolesOf } from "./boardModel";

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

describe("what a drop does (the lead, 11 Dec 2026: move them to any spot by dragging)", () => {
  const at = (stage: any, more: Record<string, unknown> = {}) => ({ kind: "outside" as const, stage, jumped: false, jumpedFrom: null, ...more });
  it("forward: the next step's own act, the decision done offline, and a step between moved on with its email", () => {
    expect(dropOf(at("review"), "references", true)).toBe("next");
    expect(dropOf(at("review"), "agreement", true)).toBe("offline");
    // Any later step (14 Dec 2026, shared/moveOn.ts): the steps before done offline, and that step's letter goes.
    expect(dropOf(at("review"), "final_interview", true)).toBe("jump");
    expect(dropOf(at("references"), "final_interview", true)).toBe("next");
    expect(dropOf(at("review"), "start", true)).toBe("no-start");
    expect(dropOf(at("review"), "review", true)).toBe("same");
    // An older answer that still says received stands in our review's column, and moves on from it.
    expect(dropOf(at("received"), "review", true)).toBe("same");
    expect(dropOf(at("received"), "references", true)).toBe("next");
    expect(nextStage("received")).toBe("references");
  });
  it("backward: only onto the column an offline move came from", () => {
    expect(dropOf(at("agreement", { jumped: true, jumpedFrom: "references" }), "references", true)).toBe("back");
    expect(dropOf(at("agreement", { jumped: true, jumpedFrom: "references" }), "review", true)).toBe("no-back");
    expect(dropOf(at("references"), "review", true)).toBe("no-back");
  });
  it("only whoever may decide, and only an outside proposal", () => {
    expect(dropOf(at("review"), "agreement", false)).toBe("no-power");
    expect(dropOf(at("review"), "references", false)).toBe("no-power");
    expect(draggableCard(at("review"), true)).toBe(true);
    expect(draggableCard(at("review"), false)).toBe(false);
    expect(draggableCard(at("agreement"), true)).toBe(false);
    expect(draggableCard(at("agreement", { jumped: true }), true)).toBe(true);
  });
});
