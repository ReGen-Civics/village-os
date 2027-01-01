/**
 * WHOM ONLY A VOTE OF THE VILLAGE CAN CARRY ON (server/lib/seatVoteWatch.ts), with the reads handed in.
 */
import { describe, expect, it } from "vitest";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { seatVoteWatch, type SeatVoteWatchDeps } from "./seatVoteWatch";
import { seatVoteLandsAt } from "./seatTermLanding";

const landing = { vetoHours: () => 72, nextBoundaryAfter: (after: Date) => LUNAR_CLOCK.nextBoundaryAfter(after) };
const deps = (over: Partial<SeatVoteWatchDeps> & { deciders?: string[]; held?: string[] } = {}): SeatVoteWatchDeps => ({
  governanceOn: () => true,
  landing,
  timezone: "America/Costa_Rica",
  roles: () => [{ id: "game-steward", capabilities: ["steward.veto", "ballot.open"] }, { id: "treasury", capabilities: ["exchange.manage"] }],
  villageHeld: async () => over.held ?? ["proposal.decide"],
  liveHoldersOf: async () => over.deciders ?? [],
  isAdminAccount: async () => false,
  ...over,
});
const steward = { roleId: "game-steward", userId: "u-ana" };
const treasurer = { roleId: "treasury", userId: "u-ana" };

describe("whom only a vote can carry on", () => {
  it("a steward, always: whoever else may seat people", async () => {
    for (const d of [deps(), deps({ held: [] }), deps({ deciders: ["u-ben"] })]) expect((await seatVoteWatch(d))?.onlyByVote(steward)).toBe(true);
  });

  it("somebody in another group, once the village holds the power to seat people and nobody holds it live", async () => {
    expect((await seatVoteWatch(deps()))?.onlyByVote(treasurer)).toBe(true);
    expect((await seatVoteWatch(deps({ held: [] })))?.onlyByVote(treasurer), "an admin seats people until then").toBe(false);
    expect((await seatVoteWatch(deps({ deciders: ["u-ben"] })))?.onlyByVote(treasurer), "Ben can seat her").toBe(false);
  });

  it("the one person left who holds that power, because nobody seats themselves", async () => {
    const watch = await seatVoteWatch(deps({ deciders: ["u-ana"] }));
    expect(watch?.onlyByVote(treasurer)).toBe(true);
    expect(watch?.onlyByVote({ roleId: "treasury", userId: "u-cam" }), "she can seat Cam").toBe(false);
    expect((await seatVoteWatch(deps({ deciders: ["u-ana", "u-ben"] })))?.onlyByVote(treasurer)).toBe(false);
    expect((await seatVoteWatch(deps({ deciders: ["u-ana"], isAdminAccount: async () => true })))?.onlyByVote(treasurer), "an admin's own account may").toBe(false);
  });

  it("nobody, and nothing about votes, while the village has its votes switched off", async () => {
    expect(await seatVoteWatch(deps({ governanceOn: () => false }))).toBeNull();
  });

  it("the days are the ones a real vote is stamped with, and such a vote may be opened on any day by default", async () => {
    const watch = await seatVoteWatch(deps());
    const opened = new Date("2027-02-20T12:00:00Z");
    // A village's vote lasts seven days until it says otherwise.
    expect(watch?.landsAt(opened)).toEqual(seatVoteLandsAt(landing, 7, opened));
    expect(watch?.mayOpen(opened)).toBe(true);
    expect(watch?.timezone).toBe("America/Costa_Rica");
  });
});
