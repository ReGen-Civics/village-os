/**
 * The stage floor, shown while holding (shared/stageFloor.ts). A read: it names who holds a group below the stage
 * the group asks for, directly or through a seat, and decides nothing.
 */
import { describe, expect, it } from "vitest";
import { belowStageFloor } from "./stageFloor";

const LADDER = ["visitor", "guest", "member", "contributor"];
const idx = (s: string) => LADDER.indexOf(s);
const STAGES: Record<string, string> = { low: "guest", high: "contributor", seated: "visitor", even: "member" };
const at = (id: string) => STAGES[id] ?? null;
const GROUPS = [
  { id: "treasury", name: "Treasury", minStage: "member" },
  { id: "open", name: "Open group", minStage: null },
  { id: "odd", name: "Odd floor", minStage: "no-such-stage" },
  { id: "sample", name: "Example", minStage: "member", isExample: true },
];

describe("belowStageFloor", () => {
  it("names a direct holder below the floor, with the stage they are at and the stage it asks for", () => {
    expect(belowStageFloor(GROUPS, [{ roleId: "treasury", userId: "low" }], at, idx)).toEqual([
      { userId: "low", roleId: "treasury", roleName: "Treasury", minStage: "member", stage: "guest", viaOrgRoleId: null },
    ]);
  });

  it("names a holder through a seat too, and says which seat", () => {
    expect(belowStageFloor(GROUPS, [{ roleId: "treasury", userId: "seated", viaOrgRoleId: "seat-keeper" }], at, idx)).toEqual([
      { userId: "seated", roleId: "treasury", roleName: "Treasury", minStage: "member", stage: "visitor", viaOrgRoleId: "seat-keeper" },
    ]);
  });

  it("control: a holder at or above the floor is not named", () => {
    expect(belowStageFloor(GROUPS, [{ roleId: "treasury", userId: "even" }, { roleId: "treasury", userId: "high" }], at, idx)).toEqual([]);
  });

  it("control: a group with no floor, a floor the ladder does not know, or an example group names nobody", () => {
    const h = ["open", "odd", "sample"].map((roleId) => ({ roleId, userId: "low" }));
    expect(belowStageFloor(GROUPS, h, at, idx)).toEqual([]);
  });

  it("control: a person whose stage is unknown is not named, and a group held twice is named once", () => {
    expect(belowStageFloor(GROUPS, [{ roleId: "treasury", userId: "nobody-known" }], at, idx)).toEqual([]);
    const twice = belowStageFloor(GROUPS, [{ roleId: "treasury", userId: "low" }, { roleId: "treasury", userId: "low", viaOrgRoleId: "seat" }], at, idx);
    expect(twice).toHaveLength(1);
  });
});
