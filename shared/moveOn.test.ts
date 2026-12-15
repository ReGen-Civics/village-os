import { describe, expect, it } from "vitest";
import { moveOnPlan } from "./moveOn";
import type { TrackFacts } from "./applicantOnboarding";

const facts = (more: Partial<TrackFacts> = {}): TrackFacts => ({
  decided: null, reviewStage: "invited", firstReplied: true, shortlist: null, refsAsked: false, refsGiven: false, references: [],
  interviews: [{ state: "open", final: false }, { state: "waiting", final: false }], finalExpected: true, ...more,
});
const ivs = [{ id: 1, position: 1, state: "open", final: false }, { id: 2, position: 2, state: "waiting", final: false }];

describe("moving an application on to a later step (14 Dec 2026)", () => {
  it("to References and proposal: the conversation held now is done offline, shortlisted, references asked", () => {
    expect(moveOnPlan(facts(), ivs, "references", true)).toEqual({ from: "review", to: "references", skip: [ivs[0]], shortlist: true, askReferences: true, openFinal: null });
  });
  it("to Final conversation: every conversation before done offline, and the final added for the final-call role or opened", () => {
    expect(moveOnPlan(facts(), ivs, "final_interview", true)).toMatchObject({ skip: ivs, shortlist: true, askReferences: false, openFinal: "insert" });
    const withFinal = [...ivs, { id: 3, position: 3, state: "waiting", final: true }];
    expect(moveOnPlan(facts(), withFinal, "final_interview", false)).toMatchObject({ openFinal: "open" });
    expect(moveOnPlan(facts(), ivs, "final_interview", false)).toEqual({ refused: "no_final_role" });
  });
  it("never past a no, a decision, our review, or backwards", () => {
    expect(moveOnPlan(facts({ shortlist: "no" }), ivs, "references", true)).toEqual({ refused: "not_shortlisted" });
    expect(moveOnPlan(facts({ reviewStage: "not_invited" }), ivs, "references", true)).toEqual({ refused: "not_shortlisted" });
    expect(moveOnPlan(facts({ decided: "declined" }), ivs, "references", true)).toEqual({ refused: "decided" });
    expect(moveOnPlan(facts({ reviewStage: "review" }), ivs, "references", true)).toEqual({ refused: "review_first" });
    const atRefs = facts({ shortlist: "yes", refsAsked: true, interviews: [{ state: "scored", final: false }, { state: "open", final: false }] });
    expect(moveOnPlan(atRefs, ivs, "references", true)).toEqual({ refused: "already" });
  });
  it("an answer already there is kept, and references already asked are not asked again", () => {
    const atRefs = facts({ shortlist: "yes", refsAsked: true, interviews: [{ state: "scored", final: false }, { state: "open", final: false }] });
    expect(moveOnPlan(atRefs, [{ ...ivs[0], state: "scored" }, { ...ivs[1], state: "open" }], "final_interview", true)).toMatchObject({ from: "references", shortlist: false, skip: [{ id: 2 }] });
  });
});
