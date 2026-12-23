import { describe, expect, it } from "vitest";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { PROPOSAL_WORDS, SUBMIT_REFUSALS, type SubmitRefusalKey } from "@shared/roleProposals";
import { STEP_DONE } from "@shared/stepDone";
import { BLOCKED_AT, BLOCKED_MIRROR, STEP_DONE_MIRROR } from "./stepWords";

describe("the step cards and the reasons, in the reader's language", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(STEP_DONE, STEP_DONE_MIRROR);
    const english = Object.fromEntries(SUBMIT_REFUSALS.map((k) => [k, PROPOSAL_WORDS[k]])) as Pick<typeof PROPOSAL_WORDS, SubmitRefusalKey>;
    expectMirrorMatches(english, BLOCKED_MIRROR);
  });

  it("leads somewhere from every reason the member can put right", () => {
    // Waiting for the village's dates, or for a new season, is all there is to do about these two.
    expect(SUBMIT_REFUSALS.filter((k) => !BLOCKED_AT[k])).toEqual(["noTargetSubmit", "targetEnded"]);
  });
});
