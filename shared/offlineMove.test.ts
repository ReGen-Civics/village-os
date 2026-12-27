/**
 * MOVED ON, DONE OFFLINE (the lead, 11 Dec 2026: "Sam I have already done everything offline ... I want to be able to
 * move him to the final step"): the track's rules in shared/applicantOnboarding.ts and shared/gateBoard.ts.
 */
import { describe, expect, it } from "vitest";
import { jumpedToOf, liveOfflineRound, mayGoToCircle, nextOfflineRound, trackOf, trackStates, type TrackFacts } from "./applicantOnboarding";
import { stepsSkippedNow } from "./openProposalDecide";

const fresh: TrackFacts = { decided: null, reviewStage: null, firstReplied: false, shortlist: null, refsAsked: false, refsGiven: false, references: [], interviews: [], sentToCircle: false, finalExpected: true };
const roles = { welcome: "Ops", followup: null, finalCall: "Visionary", anchorCircle: "Anchor Circle", placing: "Ops" };
const to = (subject: string, stage = "agreement") => ({ kind: "offline_to", subject, detail: { to: stage } });
const undo = (subject: string) => ({ kind: "offline_undo", subject });

describe("which offline move is live", () => {
  it("the latest move not undone; none once it is undone", () => {
    expect(jumpedToOf([])).toBeNull();
    expect(jumpedToOf([to("1")])).toBe("agreement");
    expect(jumpedToOf([to("1"), undo("1")])).toBeNull();
    expect(jumpedToOf([to("1"), undo("1"), to("2")])).toBe("agreement");
    expect(liveOfflineRound([to("1"), undo("1"), to("2")])).toBe("2");
    expect(liveOfflineRound([to("1"), undo("1")])).toBeNull();
    expect(nextOfflineRound([to("1"), undo("1")])).toBe("2");
    expect(jumpedToOf([{ kind: "offline_to", subject: "1", detail: { to: "nowhere" } }])).toBeNull();
  });
});

describe("the track after an offline move to Agreement", () => {
  it("every stage before reads done and Agreement is where it stands; the decision is the deciders' press", () => {
    const before = trackStates(fresh);
    expect(before.now).toBe("review");
    const moved = trackStates({ ...fresh, jumpedTo: "agreement" });
    expect(moved.now).toBe("agreement");
    expect(moved.state).toMatchObject({ received: "done", review: "done", references: "done", final_interview: "done", agreement: "now", start: "later" });
    const t = trackOf({ ...fresh, jumpedTo: "agreement" }, roles);
    expect(t).toMatchObject({ now: "agreement", who: "Visionary", primary: "decide" });
    // Never the circle's: the circle's step was done offline too. CONTROL: sent the usual way, it is the circle's.
    expect(t.waits).toBe("team");
    expect(trackOf({ ...fresh, sentToCircle: true }, roles)).toMatchObject({ now: "agreement", waits: "circle" });
    // Nothing is offered to send to the circle: it is past that.
    expect(mayGoToCircle({ ...fresh, jumpedTo: "agreement" })).toBe(false);
  });

  it("a no is never moved past: it stands where the no left it", () => {
    expect(trackStates({ ...fresh, shortlist: "no", jumpedTo: "agreement" }).now).toBe(trackStates({ ...fresh, shortlist: "no" }).now);
  });

  it("once decided, the decision reads as always (adopted: Start)", () => {
    expect(trackStates({ ...fresh, jumpedTo: "agreement", decided: "adopted" }).now).toBe("start");
  });
});

describe("an acceptance after an offline move names no skipped step", () => {
  it("names what would be skipped while it was not moved", () => {
    expect(stepsSkippedNow({ offline: false, reviewWaits: true, talksIn: false, waitsForSend: true })).toEqual(["review", "conversations", "anchor_circle"]);
    expect(stepsSkippedNow({ offline: false, reviewWaits: false, talksIn: true, waitsForSend: false })).toEqual([]);
  });
  it("none once it was moved to Agreement offline: those steps are recorded as done offline", () => {
    expect(stepsSkippedNow({ offline: true, reviewWaits: true, talksIn: false, waitsForSend: true })).toEqual([]);
  });
});
