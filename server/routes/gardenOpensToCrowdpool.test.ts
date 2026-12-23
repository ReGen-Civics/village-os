/**
 * THE STORE OPENS TO A CROWDPOOL STEWARD (the crowdpool coordinator, 13 Dec 2026, E2E phase 2's HIGH gap): a person who
 * is not an admin and holds only `crowdpool.manage` saw "The Store, Closed to you", and the room never drew for them.
 * `shared/gardenOpensTo.ts` now opens the Store to that key, its door the room.
 *
 * `crowdpool.manage` is ENGINE's key (`shared/capabilities.ts` on wt/crowdpool-engine). On a tree without ENGINE the
 * gate's list of keys is lent that one key here, so the same rule is read on ROOM's branch alone; on the composed tree
 * the list already holds it, and the lend changes nothing.
 */
import { describe, expect, it, vi } from "vitest";
import type { CapabilityCtx } from "../../shared/capabilities";
import { gardenFor } from "./myCapabilities";
import { PLACE_OPENS_TO } from "../../shared/gardenOpensTo";

vi.mock("../../shared/capabilities", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../shared/capabilities")>();
  const keys: readonly string[] = real.ALL_CAPABILITIES;
  return keys.includes("crowdpool.manage") ? real : { ...real, ALL_CAPABILITIES: [...real.ALL_CAPABILITIES, "crowdpool.manage"] };
});

const ROOM = "/admin?place=store&view=crowdpool";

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

describe("the Store opens to a crowdpool steward who is not an admin", () => {
  it("a member holding only crowdpool.manage opens the Store, its door the crowdpool room", () => {
    const g = gardenFor("member", seated(["crowdpool.manage"]), false, true);
    expect(g.member).toBe(true);
    expect(g.places).toContain("store");
    expect(g.doors.store).toBe(ROOM);
    // Beside the Fire every member opens, the Store is the one place this key reaches.
    expect(g.places.filter((p) => p !== "fire")).toEqual(["store"]);
  });

  it("a member without crowdpool.manage keeps the Store closed, and an agent account gets no garden for holding it", () => {
    expect(gardenFor("member", seated([]), false, true).places).not.toContain("store");
    const agent = gardenFor("member", seated(["crowdpool.manage"]), false, true, { agent: true, welcoming: false });
    expect(agent.places).toEqual([]);
  });

  it("the Store's opening names crowdpool.manage and only that key, and its door is the room's own view", () => {
    expect(PLACE_OPENS_TO.store).toEqual({ powers: ["crowdpool.manage"], door: ROOM });
  });
});
