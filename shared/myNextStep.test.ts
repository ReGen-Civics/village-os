import { describe, expect, it } from "vitest";
import { myStepsOf, type MyStepFacts } from "./myNextStep";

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
