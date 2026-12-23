import { describe, expect, it } from "vitest";
import { PRIMARY_ACTIONS } from "./applicantOnboarding";
import { anchorOfPrimary, MY_ACT_ANCHOR, myStepsOf, stepSays, type MyStepFacts } from "./myNextStep";

const you = (more: Partial<MyStepFacts["you"]> = {}): MyStepFacts["you"] => ({ mayShortlist: false, mayAskReferences: false, mayAddFinal: false, holdsPower: false, isFinalCall: false, ...more });

describe("what waits on you (14 Dec 2026)", () => {
  it("names the conversation and the shortlist together on the review-first track, where the page's act names only the conversation", () => {
    expect(myStepsOf({ primary: "conversation", mayScore: true, ownsOpenReference: false, you: you({ mayShortlist: true, holdsPower: true }) })).toEqual(["score", "shortlist"]);
  });
  it("names nothing for a reader with no act here", () => {
    expect(myStepsOf({ primary: "conversation", mayScore: false, ownsOpenReference: false, you: you() })).toEqual([]);
    // The decision is the deciders' only: a reader without the power is not told to decide.
    expect(myStepsOf({ primary: "decide", mayScore: false, ownsOpenReference: false, you: you() })).toEqual([]);
  });
  it("keeps the order the acts are done in", () => {
    expect(myStepsOf({ primary: "decide", mayScore: false, ownsOpenReference: true, you: you({ holdsPower: true, mayAskReferences: true, mayFirstReply: true }) })).toEqual(["first_reply", "ask_references", "follow_up", "decide"]);
    expect(myStepsOf({ primary: "review", mayScore: false, ownsOpenReference: false, you: you({ holdsPower: true }) })).toEqual(["review"]);
    expect(myStepsOf({ primary: "decide", mayScore: false, ownsOpenReference: false, you: you({ isFinalCall: true }) })).toEqual(["decide"]);
  });
});

describe("where an act is, and whether it is said already (23 Dec 2026)", () => {
  it("the review's answer and the decision are both given in the decision card, never at a signpost to it", () => {
    expect([MY_ACT_ANCHOR.review, anchorOfPrimary("review"), anchorOfPrimary("decide")]).toEqual(["op-decide-panel", "op-decide-panel", "op-decide-panel"]);
    expect([anchorOfPrimary("conversation"), anchorOfPrimary("follow_up"), anchorOfPrimary("shortlist")]).toEqual(["scorecards", "walk-references", "walk-act"]);
  });
  it("a step says the stage's own act, and nothing says it for a turn that is not the reader's", () => {
    expect([stepSays("review", ["review"]), stepSays("conversation", ["score", "shortlist"]), stepSays("conversation", ["shortlist"])]).toEqual([true, true, false]);
    const nobodys = PRIMARY_ACTIONS.filter((p) => !stepSays(p, ["review", "first_reply", "score", "shortlist", "ask_references", "follow_up", "add_final", "send_to_circle", "decide"]));
    expect(nobodys).toEqual(["wait_applicant", "welcome", "none"]);
  });
});
