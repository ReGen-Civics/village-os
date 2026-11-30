/** QA P4-3: one answer for the letters an act posted, read the same way on both sides. */
import { describe, expect, it } from "vitest";
import { answerOfPost, letterAnswerOf, readLetterAnswer, readMailReadiness } from "./letterAnswer";

describe("letterAnswerOf", () => {
  it("folds the post office's answers into one", () => {
    expect(letterAnswerOf([])).toEqual({ state: "none" });
    expect(letterAnswerOf([{ status: "sent" }])).toEqual({ state: "sent" });
    expect(letterAnswerOf([{ status: "delivered" }, { status: "sending" }])).toEqual({ state: "sent" });
    expect(letterAnswerOf([{ status: "duplicate" }])).toEqual({ state: "sent", earlier: true });
    expect(letterAnswerOf([{ status: "duplicate" }, { status: "sent" }])).toEqual({ state: "sent" });
    expect(letterAnswerOf([{ status: "sent" }, { status: "queued" }])).toEqual({ state: "queued" });
    expect(letterAnswerOf([{ status: "queued" }, { status: "skipped", reason: "bad_address" }])).toEqual({ state: "not_sent", why: "bad_address" });
  });

  it("says why a letter did not go", () => {
    expect(answerOfPost({ status: "skipped", reason: "no_api_key" })).toEqual({ state: "not_sent", why: "not_set_up" });
    expect(answerOfPost({ status: "skipped", reason: "not_configured" })).toEqual({ state: "not_sent", why: "not_set_up" });
    expect(answerOfPost({ status: "skipped", reason: "no_sender" })).toEqual({ state: "not_sent", why: "not_set_up" });
    expect(answerOfPost({ status: "skipped", reason: "suppressed" })).toEqual({ state: "not_sent", why: "failed" });
    expect(answerOfPost({ status: "failed" })).toEqual({ state: "not_sent", why: "failed" });
    // A rehearsal never reached the applicant.
    expect(answerOfPost({ status: "rehearsed" })).toEqual({ state: "not_sent", why: "failed" });
  });
});

describe("reading an answer", () => {
  it("reads a route's letter, and nothing from an answer without one or with a shape it does not know", () => {
    expect(readLetterAnswer({ letter: { state: "not_sent", why: "not_set_up" } })).toEqual({ state: "not_sent", why: "not_set_up" });
    expect(readLetterAnswer({ letter: { state: "sent", earlier: true } })).toEqual({ state: "sent", earlier: true });
    expect(readLetterAnswer({ success: true })).toBeNull();
    expect(readLetterAnswer(null)).toBeNull();
    expect(readLetterAnswer({ letter: { state: "told" } })).toBeNull();
    expect(readLetterAnswer({ letter: { state: "not_sent", why: "made-up" } })).toEqual({ state: "not_sent" });
  });

  it("reads the walkthrough's mail, unknown when it cannot", () => {
    expect(readMailReadiness("ready")).toBe("ready");
    expect(readMailReadiness("not_connected")).toBe("not_connected");
    expect(readMailReadiness(undefined)).toBe("unknown");
    expect(readMailReadiness("yes")).toBe("unknown");
  });
});
