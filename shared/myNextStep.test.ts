import { describe, expect, it } from "vitest";
import { PRIMARY_ACTIONS } from "./applicantOnboarding";
import { anchorOfPrimary, MY_ACT_ANCHOR, myStepsOf, stepSays, WAITING_ACT_ANCHOR, WAITING_ACTS, waitingOf, type MyStepFacts, type WaitingFacts } from "./myNextStep";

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
  it("lists no write-up while the conversation has no time, nor a shortlist that waits for it", () => {
    for (const turn of ["writes", "unheld"] as const) expect(myStepsOf({ primary: "conversation", turn, mayScore: true, ownsOpenReference: false, you: you({ mayShortlist: true, holdsPower: true }) }), turn).toEqual([]);
    // Booked, or theirs to book: what this reader does after it is on the page already.
    for (const turn of ["books", "ahead", "held"] as const) expect(myStepsOf({ primary: "conversation", turn, mayScore: true, ownsOpenReference: false, you: you({ mayShortlist: true, holdsPower: true }) }), turn).toEqual(["score", "shortlist"]);
    // Somebody else holds the conversation: the shortlist after it is not theirs yet.
    expect(myStepsOf({ primary: "conversation", turn: "held", mayScore: false, ownsOpenReference: false, you: you({ mayShortlist: true, holdsPower: true }) })).toEqual([]);
  });
});

/*
 * WHAT IS DUE NOW (23 Dec 2026): the Gate's "your move". A founder may accept every proposal, so counting what a person MAY do
 * called every card theirs and showed them nothing. Each case here is one a founder would open.
 */
describe("what is due from you now", () => {
  const founder = { mayShortlist: true, holdsPower: true };
  const facts = (more: Partial<WaitingFacts> = {}): WaitingFacts => ({ primary: "none", turn: null, waits: "team", mayScore: false, ownsOpenReference: false, asked: false, claims: false, you: you(), ...more });

  it("our review, the first reply and a decision nobody else is making", () => {
    expect(waitingOf(facts({ primary: "review", you: you(founder) }))).toEqual(["review"]);
    expect(waitingOf(facts({ primary: "first_reply", you: you({ ...founder, mayFirstReply: true }) }))).toContain("first_reply");
    expect(waitingOf(facts({ primary: "decide", you: you({ holdsPower: true }) }))).toEqual(["decide"]);
  });

  it("nothing before the role's review opens, though the act is there to take early", () => {
    for (const [primary, more] of [["review", founder], ["first_reply", { ...founder, mayFirstReply: true }], ["shortlist", founder]] as const) {
      expect(waitingOf(facts({ primary, waits: "day", you: you(more) })), primary).toEqual([]);
      // CONTROL: once it has opened, it is due.
      expect(waitingOf(facts({ primary, waits: "team", you: you(more) })), primary).toContain(primary);
    }
  });

  it("nothing while the applicant books, a call or the review's opening is still to come, or somebody else writes it up", () => {
    for (const turn of ["books", "ahead", "opens"] as const) expect(waitingOf(facts({ primary: "conversation", turn, waits: turn === "books" ? "applicant" : "day", mayScore: true, you: you(founder) })), turn).toEqual([]);
    expect(waitingOf(facts({ primary: "conversation", turn: "held", you: you(founder) }))).toEqual([]);
  });

  it("a conversation nobody can book is its interviewer's, and one nobody can hold is the people's who place somebody", () => {
    expect(waitingOf(facts({ primary: "conversation", turn: "writes", mayScore: true, you: you(founder) }))).toEqual(["write_times"]);
    expect(waitingOf(facts({ primary: "conversation", turn: "writes", you: you(founder) }))).toEqual([]);
    expect(waitingOf(facts({ primary: "conversation", turn: "unheld", you: you(founder) }))).toEqual(["fill_role"]);
  });

  it("a held call is its interviewer's to write up, with the shortlist beside it when both are theirs", () => {
    expect(waitingOf(facts({ primary: "conversation", turn: "held", mayScore: true, you: you(founder) }))).toEqual(["score", "shortlist"]);
    // Beside the references too, where the stage's own act is the applicant's.
    expect(waitingOf(facts({ primary: "wait_applicant", waits: "team", turn: "held", mayScore: true, you: you({ holdsPower: true }) }))).toEqual(["score"]);
    // Every conversation written up: the shortlist alone.
    expect(waitingOf(facts({ primary: "shortlist", you: you(founder) }))).toEqual(["shortlist"]);
  });

  it("references: one they took on, and one nobody has where they are who it waits for", () => {
    expect(waitingOf(facts({ primary: "follow_up", ownsOpenReference: true }))).toEqual(["follow_up"]);
    expect(waitingOf(facts({ primary: "follow_up", claims: true }))).toEqual(["claim"]);
    expect(waitingOf(facts({ primary: "follow_up", you: you({ holdsPower: true }) }))).toEqual([]);
  });

  it("the circle's question is due from the person it asks; the decision only once the circle, or the applicant, has answered", () => {
    expect(waitingOf(facts({ primary: "decide", waits: "circle", asked: true, you: you({ holdsPower: true }) }))).toEqual(["consent"]);
    expect(waitingOf(facts({ primary: "decide", waits: "circle", you: you({ holdsPower: true }) }))).toEqual([]);
    expect(waitingOf(facts({ primary: "decide", waits: "team", you: you({ holdsPower: true }) }))).toEqual(["decide"]);
  });

  it("sending it to the circle is the applicant's to press: a person who may do it for them is never told it waits on them", () => {
    expect(waitingOf(facts({ primary: "send_to_circle", waits: "applicant", you: you({ holdsPower: true, maySendToCircle: true }) }))).toEqual([]);
    // CONTROL: they still may, and the page offers it.
    expect(myStepsOf(facts({ primary: "send_to_circle", waits: "applicant", you: you({ holdsPower: true, maySendToCircle: true }) }))).toEqual(["send_to_circle"]);
  });

  it("every act that can be due has a place on the page", () => {
    for (const act of WAITING_ACTS) expect(WAITING_ACT_ANCHOR[act], act).toMatch(/^[a-z][a-z-]+$/);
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
