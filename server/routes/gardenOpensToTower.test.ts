/**
 * THE TOWER OPENS TO A MEMBER WHO RUNS THE MAIL (the lead, 17 Dec 2026: "So Via just got the comms and onboarding
 * powergroup but the comms tower isn't open to her, what's going on here?"). A member who is not an admin and holds the
 * "Comms and joining" group's keys (`intake.moderate`, `applicants.read`, `comms.manage`) opened the Gate and saw "The
 * Tower, Closed to you": every Tower act was an Admin tab, and `shared/gardenOpensTo.ts` named no Tower. It now opens to
 * `comms.manage`, its door the desk, and its Connection view stays an admin's.
 */
import { describe, expect, it } from "vitest";
import type { CapabilityCtx } from "../../shared/capabilities";
import { gardenFor } from "./myCapabilities";
import { PLACE_OPENS_TO, memberMayOpenView } from "../../shared/gardenOpensTo";

const DESK = "/admin?place=tower&view=desk";

/** A member on the member rung, seated with these keys and nothing else. */
const seated = (roleCapabilities: string[]): CapabilityCtx =>
  ({
    stageIndex: 3,
    stageIndexOf: (id: string) => (id === "member" ? 2 : 0),
    roleCapabilities,
    badgeCapabilities: [],
    badgeVoteCapabilities: [],
    badgeDenies: [],
    stageUnlockOverrides: {},
    isAdmin: false,
    isFounder: false,
    villageHeld: [],
    alignedConfidentiality: false,
  }) as unknown as CapabilityCtx;

describe("the Tower opens to a member who runs the mail and is not an admin", () => {
  it("a member holding comms.manage opens the Tower, its door the desk", () => {
    const g = gardenFor("member", seated(["comms.manage"]), false, true);
    expect(g.member).toBe(true);
    expect(g.places).toContain("tower");
    expect(g.doors.tower).toBe(DESK);
    // Beside the Fire every member opens, the Tower is the one place this key reaches.
    expect(g.places.filter((p) => p !== "fire")).toEqual(["tower"]);
  });

  it("the Comms and joining group opens both the Gate and the Tower", () => {
    const g = gardenFor("member", seated(["intake.moderate", "applicants.read", "comms.manage"]), false, true);
    expect(g.places).toContain("gate");
    expect(g.places).toContain("tower");
    expect(g.doors.tower).toBe(DESK);
  });

  it("a member without comms.manage keeps the Tower closed, and an agent account gets no garden for holding it", () => {
    expect(gardenFor("member", seated([]), false, true).places).not.toContain("tower");
    expect(gardenFor("member", seated(["intake.moderate"]), false, true).places).not.toContain("tower");
    const agent = gardenFor("member", seated(["comms.manage"]), false, true, { agent: true, welcoming: false });
    expect(agent.places).toEqual([]);
    expect(agent.doors).toEqual({});
  });

  it("the Tower's opening names comms.manage alone, its door the desk, and leaves Connection out of its views", () => {
    expect(PLACE_OPENS_TO.tower).toEqual({ powers: ["comms.manage"], door: DESK, views: ["desk", "week", "automatic", "record"] });
    expect(memberMayOpenView("tower", "connection")).toBe(false);
    for (const v of ["desk", "week", "automatic", "record"]) expect(memberMayOpenView("tower", v)).toBe(true);
    // A place whose opening names no views keeps every one of them (the Store's crowdpool room, the Gate's board).
    expect(memberMayOpenView("store", "crowdpool")).toBe(true);
    expect(memberMayOpenView("gate", "board")).toBe(true);
  });
});
