/**
 * A setting that holds role ids reads as role names (the lead, 8 Dec 2026). Pinned here: the reading itself, the short
 * form a title uses, and that every setting whose own description asks for role ids carries `valueKind: "roleIds"`, so a
 * new one cannot ship showing ids.
 */
import { describe, expect, it } from "vitest";
import { VARIABLES } from "./gameVariables";
import { readRoleIds, roleIdsIn, roleIdsLines, roleIdsShort, roleIdsText, unknownRoles } from "./roleIdsValue";

const CHART = new Map([
  ["3830a88e-1111", "Source Steward"],
  ["4c2b-2222", "Gardener"],
  ["9f1d-3333", "Local Liaison"],
]);
const nameOf = (id: string) => CHART.get(id);

describe("reading a role-id value", () => {
  it("names each role in the order written, and keeps an unknown id as unknown", () => {
    const v = readRoleIds("3830a88e-1111, 4c2b-2222 nope-0000", nameOf);
    expect(v.roles).toEqual([
      { id: "3830a88e-1111", name: "Source Steward" },
      { id: "4c2b-2222", name: "Gardener" },
      { id: "nope-0000", name: null },
    ]);
    expect(roleIdsLines(v)).toEqual(["Source Steward", "Gardener", "unknown role"]);
    expect(roleIdsText(v)).toBe("Source Steward, Gardener, unknown role");
    expect(unknownRoles(v)).toBe(1);
  });

  it("reads the anchor word as every role in the anchor circle, never as an id", () => {
    const v = readRoleIds("anchor, 9f1d-3333", nameOf);
    expect(v.anchor).toBe(true);
    expect(v.roles).toEqual([{ id: "9f1d-3333", name: "Local Liaison" }]);
    expect(roleIdsIn("Anchor, 9f1d-3333")).toEqual(["9f1d-3333"]);
    expect(roleIdsShort(v)).toBe("every role seated in the anchor circle and 1 more");
  });

  it("reads the word all as every role, which the companions' setting takes", () => {
    const v = readRoleIds("all", nameOf);
    expect(v).toEqual({ anchor: false, every: true, roles: [] });
    expect(roleIdsText(v)).toBe("Every role");
    expect(roleIdsShort(v)).toBe("every role");
  });

  it("shortens for a title: the first named role and how many more", () => {
    expect(roleIdsShort(readRoleIds("3830a88e-1111", nameOf))).toBe("the Source Steward");
    expect(roleIdsShort(readRoleIds("3830a88e-1111,4c2b-2222,9f1d-3333", nameOf))).toBe("the Source Steward and 2 more");
    // An unknown id is counted, never named, and a known one leads.
    expect(roleIdsShort(readRoleIds("nope-0000,4c2b-2222", nameOf))).toBe("the Gardener and 1 more");
    expect(roleIdsShort(readRoleIds("nope-0000", nameOf))).toBe("an unknown role");
    expect(roleIdsShort(readRoleIds("", nameOf))).toBe("no role named");
    expect(roleIdsText(readRoleIds("  ", nameOf))).toBe("No role named");
  });
});

describe("which settings hold role ids", () => {
  it("marks every setting whose description asks for role ids, and no other", () => {
    // org.role_short_labels takes "role-id = Label" lines: a label per role, not a list of roles, so it is not marked.
    const asks = (d: (typeof VARIABLES)[number]) => /\bPaste (the|each)? ?role ids?\b/i.test(d.description) && d.key !== "org.role_short_labels";
    const unmarked = VARIABLES.filter((d) => asks(d) && d.valueKind !== "roleIds").map((d) => d.key);
    expect(unmarked).toEqual([]);
    const stray = VARIABLES.filter((d) => d.valueKind === "roleIds" && !asks(d)).map((d) => d.key);
    expect(stray).toEqual([]);
    expect(VARIABLES.filter((d) => d.valueKind === "roleIds").map((d) => d.key)).toEqual(
      expect.arrayContaining(["org.role_proposal_consent_roles", "org.role_proposal_advise_roles", "org.founding_team_roles", "companions.role_ids"]),
    );
  });
});
