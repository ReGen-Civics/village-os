import { describe, expect, it } from "vitest";
import { setupI18n } from "@lingui/core";
import { drawWords } from "@/i18n/wordTable";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { PROPOSAL_WORDS, SUBMIT_REFUSALS } from "@shared/roleProposals";
import { STEP_DONE } from "@shared/stepDone";
import { BLOCKED_AT, BLOCKED_MIRROR, STEP_DONE_MIRROR } from "./progressWords";

describe("the step cards and the reasons, in the reader's language", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(STEP_DONE, STEP_DONE_MIRROR);
    // The reasons are a part of a larger shared table, so each is held to its own entry there.
    const ids = SUBMIT_REFUSALS.map((k) => (BLOCKED_MIRROR[k] as { id: string }).id);
    const english = drawWords(BLOCKED_MIRROR, setupI18n({ locale: "en", messages: { en: {} } }));
    const marked = drawWords(BLOCKED_MIRROR, setupI18n({ locale: "xx", messages: { xx: Object.fromEntries(ids.map((id) => [id, "XX"])) } }));
    for (const k of SUBMIT_REFUSALS) {
      expect(english[k], k).toBe(PROPOSAL_WORDS[k]);
      expect(marked[k], k).toBe("XX");
    }
  });

  it("leads somewhere from every reason the member can put right", () => {
    // Waiting for the village's dates, or for a new season, is all there is to do about these two.
    expect(SUBMIT_REFUSALS.filter((k) => !BLOCKED_AT[k])).toEqual(["noTargetSubmit", "targetEnded"]);
  });
});
