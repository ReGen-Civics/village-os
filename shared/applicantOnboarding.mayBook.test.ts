/** A BOOKING LINK ONLY AFTER A SHORTLIST (the lead, 30 Nov 2026): the one rule every applicant-facing link asks. */
import { describe, expect, it } from "vitest";
import { mayBookOf } from "./applicantOnboarding";

const confirmed = (reviewFirst = false) => ({ kind: "confirmed", detail: { reviewFirst } });
const shortlist = (answer: "yes" | "no") => ({ kind: "shortlist", detail: { answer } });
const review = (answer: string) => ({ kind: "review", detail: { answer } });

describe("mayBookOf", () => {
  it("the default track: only after the shortlist's yes", () => {
    expect(mayBookOf([confirmed()])).toBe(false);
    expect(mayBookOf([confirmed(), { kind: "first_reply" }])).toBe(false);
    expect(mayBookOf([confirmed(), shortlist("yes")])).toBe(true);
    expect(mayBookOf([confirmed(), shortlist("no")])).toBe(false);
  });

  it("the review-first track: the invitation stands in the shortlist's place, and a later shortlist still answers", () => {
    expect(mayBookOf([confirmed(true)])).toBe(false);
    expect(mayBookOf([confirmed(true), review("review")])).toBe(false);
    expect(mayBookOf([confirmed(true), review("not_invited")])).toBe(false);
    expect(mayBookOf([confirmed(true), review("invited")])).toBe(true);
    expect(mayBookOf([confirmed(true), review("invited"), shortlist("no")])).toBe(false);
    expect(mayBookOf([confirmed(true), review("invited"), shortlist("yes")])).toBe(true);
  });

  it("never once the proposal is decided, and an invitation means nothing on the default track", () => {
    expect(mayBookOf([confirmed(), shortlist("yes"), { kind: "decided", detail: { how: "declined" } }])).toBe(false);
    expect(mayBookOf([confirmed(false), review("invited")])).toBe(false);
    expect(mayBookOf([])).toBe(false);
  });
});
