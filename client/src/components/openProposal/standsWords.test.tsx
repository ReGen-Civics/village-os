// @vitest-environment jsdom
/** The status line (standsWords.ts): the record's own words in English, and the same facts from the key in any other language. */
import { act, renderHook } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { afterEach, describe, expect, it } from "vitest";
import { DECIDE_WORDS, TALK_FIRST_WORDS, TO_CIRCLE_WORDS } from "@shared/openProposalDecide";
import type { Said } from "@shared/said";
import { useAnswerWords, useStandsWords, type ServedStands } from "./standsWords";

const served = (over: Partial<ServedStands> = {}): ServedStands => ({
  stands: "accepted",
  statusWords: "Accepted on 23 December by the Steward Circle, for the moon running now",
  decidedOn: "2026-12-23",
  decidedBy: "Steward Circle",
  consent: { state: "open" },
  ...over,
});
const says = (p: ServedStands) => renderHook(() => useStandsWords()).result.current(p);

describe("where a proposal stands, in the reader's language (23 Dec 2026)", () => {
  afterEach(() => act(() => i18n.loadAndActivate({ locale: "en", messages: {} })));

  it("in English it is what the record says, word for word", () => {
    act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    expect(says(served())).toBe("Accepted on 23 December by the Steward Circle, for the moon running now");
  });

  it("in another language it goes through the catalogue, from the key, the day and who accepted it", () => {
    act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
    // No catalogue is loaded, so each line shows the message it asks for.
    const asked = (over: Partial<ServedStands>) => says(served(over)).replace(/ \d{4}\b/, "");
    expect(asked({})).toBe("Accepted on 23 December by the Steward Circle");
    expect(asked({ consent: { state: "consented" } })).toBe("Accepted on 23 December after the circle consented");
    expect(asked({ decidedBy: null })).toBe("Accepted on 23 December");
    expect([asked({ stands: "not_invited" }), asked({ stands: "declined" }), asked({ stands: "withdrawn" })]).toEqual(["Not invited, on 23 December", "Declined on 23 December", "Withdrawn on 23 December"]);
    expect([asked({ stands: "in_review", decidedOn: null }), asked({ stands: "invited", decidedOn: null }), asked({ stands: "with_circle", decidedOn: null })]).toEqual([DECIDE_WORDS.review.inReview, DECIDE_WORDS.review.invited, TO_CIRCLE_WORDS.status]);
  });

  it("a server that sends no key is shown as it said it", () => {
    act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
    expect(says(served({ stands: undefined, statusWords: "Waiting for the village" }))).toBe("Waiting for the village");
  });
});

describe("what a press answered (23 Dec 2026)", () => {
  afterEach(() => act(() => i18n.loadAndActivate({ locale: "en", messages: {} })));
  const answer = (said: Said[] | undefined) => renderHook(() => useAnswerWords()).result.current(said);
  const accepted: Said[] = [{ says: "adoptedEmailed", days: 14 }, { says: "inviteStartsOn", day: "2037-01-05" }];

  it("each sentence is said by the page, in another language, with its day, its days and its reason", () => {
    act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
    // No catalogue is loaded, so each line shows the message it asks for: the server's own sentence.
    expect(answer(accepted)).toBe(`${DECIDE_WORDS.adoptedEmailed(14)} ${DECIDE_WORDS.inviteStartsOn("5 January 2037")}`);
    expect(answer([{ says: "review.invitedNotEmailed", why: "not_set_up" }])).toBe(DECIDE_WORDS.review.invitedNotEmailed("not_set_up"));
    expect(answer([{ says: "toCircle.emailed" }])).toBe(TO_CIRCLE_WORDS.emailed);
    expect(answer([{ says: "talkFirst.notEmailed", why: "failed" }])).toBe(TALK_FIRST_WORDS.notEmailed("failed"));
  });

  it("in English, from a server that names nothing, and for a sentence this page lacks, the server's own line stands", () => {
    act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
    expect([answer(undefined), answer([]), answer([{ says: "adoptedEmailed", days: 14 }, { says: "somethingNewer" }])]).toEqual([null, null, null]);
    act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    expect(answer(accepted)).toBeNull();
  });
});
