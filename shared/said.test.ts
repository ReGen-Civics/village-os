import { describe, expect, it } from "vitest";
import { ONBOARDING_WORDS } from "./applicantOnboarding";
import { DECIDE_WORDS, TALK_FIRST_WORDS, TO_CIRCLE_WORDS } from "./openProposalDecide";
import { answersFrom, sayFrom } from "./said";

describe("what a press answered, by the names of its sentences (23 Dec 2026)", () => {
  const decided = answersFrom({ ...DECIDE_WORDS, toCircle: TO_CIRCLE_WORDS, talkFirst: TALK_FIRST_WORDS }, (civil) => `the day ${civil}`);

  it("the message is the English it always was, and each sentence is named beside it", () => {
    expect(decided({ says: "adoptedEmailed", days: 14 }, { says: "inviteStartsOn", day: "2037-01-05" })).toEqual({
      message: `${DECIDE_WORDS.adoptedEmailed(14)} ${DECIDE_WORDS.inviteStartsOn("the day 2037-01-05")}`,
      said: [{ says: "adoptedEmailed", days: 14 }, { says: "inviteStartsOn", day: "2037-01-05" }],
    });
    expect(decided({ says: "review.invitedNotEmailed", why: "failed" }).message).toBe(DECIDE_WORDS.review.invitedNotEmailed("failed"));
    expect(decided({ says: "toCircle.emailed" }).message).toBe(TO_CIRCLE_WORDS.emailed);
    expect(answersFrom(ONBOARDING_WORDS)({ says: "startNow.chosen" }).message).toBe(ONBOARDING_WORDS.startNow.chosen);
  });

  it("a wrong name, or the wrong thing for it, does not compile", () => {
    // @ts-expect-error there is no such sentence
    decided({ says: "adoptedEmailled", days: 14 });
    // @ts-expect-error it says how many days
    decided({ says: "adoptedEmailed" });
    // @ts-expect-error it gives a reason, and this is none
    decided({ says: "declinedNotEmailed", why: "the cat" });
  });

  it("says nothing when the table lacks one sentence of the answer, never half of it", () => {
    const day = (civil: string) => civil;
    expect(sayFrom({ one: "One." }, [{ says: "one" }, { says: "two" }], day)).toBeNull();
    expect([sayFrom({ one: "One." }, [], day), sayFrom({ one: "One." }, undefined, day), sayFrom({ a: { b: "Deep." } }, [{ says: "a.b" }], day)]).toEqual([null, null, "Deep."]);
  });
});
