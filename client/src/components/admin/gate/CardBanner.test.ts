/**
 * THE STATUS LINE NAMES WHO REALLY MOVES (23 Dec 2026). To anybody who may accept a proposal every card read "Next: you,
 * references and a time to talk", on cards only the applicant could move; and where a role had no booking link, the
 * interviewer read that the applicant books while the applicant waited to be written to. One case for each state a card
 * can be in, with who the line names.
 */
import { describe, expect, it } from "vitest";
import { bannerOf, callOn, opensOn, type BannerFacts } from "./CardBanner";

const NOW = Date.parse("2026-12-23T18:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000 - 60_000).toISOString();
const facts = (more: Partial<BannerFacts> = {}): BannerFacts => ({
  firstName: "Rowan",
  who: "Stewards",
  mine: null,
  primary: "conversation",
  waits: "team",
  stage: "review",
  turn: null,
  talk: null,
  callAt: null,
  latest: { kind: "invited", at: ago(2) },
  arrived: ago(20),
  ...more,
});
const next = (more: Partial<BannerFacts>) => bannerOf(facts(more), NOW).next;

describe("who acts next, on a card", () => {
  it("the applicant books: they are named, whoever reads it", () => {
    const booking = { who: "The applicant", waits: "applicant", turn: "books", talk: "Hiring Role" } as const;
    expect(bannerOf(facts(booking), NOW)).toMatchObject({ tone: "applicant", said: "Invitation sent", next: "Next: Rowan, book a time to talk" });
    // CONTROL: the same card for a reader who holds that conversation still waits on the applicant.
    expect(bannerOf(facts({ ...booking, withYou: true }), NOW)).toMatchObject({ tone: "applicant", next: "Next: Rowan, book a time to talk" });
  });

  it("nobody can book: the interviewer's role is named, and the interviewer reads that it is them", () => {
    const writes = { who: "Hiring Role", turn: "writes", talk: "Hiring Role" } as const;
    expect(next(writes)).toBe("Next: Hiring Role, send them times to talk");
    expect(bannerOf(facts({ ...writes, mine: "write_times" }), NOW)).toMatchObject({ tone: "yours", next: "Next: you, send them times to talk" });
  });

  it("a call still to come says when and with whom, and is never late", () => {
    const callAt = "2026-12-29T16:00:00Z";
    const ahead = { who: "Hiring Role", waits: "day", turn: "ahead", talk: "Hiring Role", callAt, latest: { kind: "booked", at: ago(12) } } as const;
    expect(bannerOf(facts(ahead), NOW)).toMatchObject({ tone: "day", late: null, next: `Talks with Hiring Role on ${callOn(callAt)}` });
    expect(next({ ...ahead, withYou: true })).toBe(`Talks with you on ${callOn(callAt)}`);
  });

  it("before the role's review opens, the day it opens, and nobody is told to act", () => {
    // The first moment of 27 December, wherever it is read: the day never slips to the 26th.
    const opens = "2026-12-27T00:00:00.000Z";
    expect(opensOn(opens, "en")).toBe("December 27");
    expect(opensOn(opens, "es")).toBe("27 de diciembre");
    expect(bannerOf(facts({ who: "Hiring Role", waits: "day", turn: "opens", talk: "Hiring Role", opens, latest: { kind: "invited", at: ago(12) } }), NOW)).toMatchObject({ tone: "day", late: null, next: `Review opens ${opensOn(opens)}` });
    // The same for our own review: the act is there to take early, and it is not owed before the day.
    expect(bannerOf(facts({ primary: "review", waits: "day", turn: null, opens, latest: null }), NOW)).toMatchObject({ tone: "day", late: null, next: `Review opens ${opensOn(opens)}` });
  });

  it("LATE IS COUNTED FROM WHAT WE PROMISED (RT-24): the review's opening, when it is later than the last step", () => {
    const review = { primary: "review", waits: "team", latest: null, arrived: ago(30) } as const;
    // CONTROL: no role of theirs names a day, so a month since they arrived is late.
    expect(bannerOf(facts(review), NOW)).toMatchObject({ tone: "late", late: 30 });
    expect(bannerOf(facts({ ...review, opens: ago(3) }), NOW)).toMatchObject({ tone: "team", late: null });
    expect(bannerOf(facts({ ...review, opens: ago(9) }), NOW)).toMatchObject({ tone: "late", late: 9 });
    // A step taken since is what counts, once it is the later of the two.
    expect(bannerOf(facts({ ...review, opens: ago(20), latest: { kind: "wrote", at: ago(1) } }), NOW)).toMatchObject({ tone: "team", late: null });
  });

  it("a held call waits on the write-up from the time of the call, however long ago it was booked", () => {
    const held = { who: "Hiring Role", turn: "held", talk: "Hiring Role", callAt: ago(1), latest: { kind: "booked", at: ago(12) } } as const;
    expect(bannerOf(facts(held), NOW)).toMatchObject({ tone: "team", late: null, next: "Next: Hiring Role, write up the conversation" });
    // CONTROL: a call nine days ago, still not written up, is late by nine.
    expect(bannerOf(facts({ ...held, callAt: ago(9), mine: "score" }), NOW)).toMatchObject({ tone: "late", late: 9, next: "Next: you, write up the conversation" });
  });

  it("a conversation nobody can hold names whoever can place somebody", () => {
    expect(next({ turn: "unheld", talk: "Stewards" })).toBe("Next: Stewards, seat somebody to talk with them");
    expect(next({ turn: "unheld", talk: "Stewards", mine: "fill_role" })).toBe("Next: you, seat somebody to talk with them");
  });

  describe("beside the references", () => {
    const refs = { stage: "references", primary: "wait_applicant", who: "The applicant", waits: "applicant", latest: { kind: "refs_asked", at: ago(1) } } as const;
    it("one line for the applicant while both are theirs", () => {
      expect(next({ ...refs, turn: "books", talk: "Community Role" })).toBe("Next: Rowan, references and a time to talk");
    });
    it("names the applicant and whoever on our side owes them something, each with their own part", () => {
      expect(next({ ...refs, who: "The applicant, and Community Role", waits: "team", turn: "writes", talk: "Community Role" })).toBe("Next: Rowan, their references · Community Role, send them times to talk");
      expect(next({ ...refs, who: "The applicant, and Community Role", waits: "team", turn: "held", talk: "Community Role", callAt: ago(1), mine: "score" })).toBe("Next: you, write up the conversation · Rowan, their references");
      expect(next({ ...refs, who: "The applicant, and Stewards", waits: "team", turn: "unheld", talk: "Stewards" })).toBe("Next: Rowan, their references · Stewards, seat somebody to talk with them");
    });
    it("following up is the owners', and a reference the reader took on is said as theirs", () => {
      const given = { ...refs, primary: "follow_up", who: "People and Operations and the other follow-up owners", waits: "team" } as const;
      expect(next(given)).toBe("Next: People and Operations and the other follow-up owners, follow up the references");
      expect(next({ ...given, mine: "follow_up" })).toBe("Next: you, follow up your reference");
    });
  });

  it("with the circle: the circle, the one it asks, or the applicant who has our counter-offer", () => {
    const circle = { stage: "agreement", primary: "decide", who: "The Anchor Circle", waits: "circle", latest: { kind: "to_circle", at: ago(1) } } as const;
    expect(bannerOf(facts(circle), NOW)).toMatchObject({ tone: "circle", next: "Next: The Anchor Circle, accept or decline" });
    expect(next({ ...circle, mine: "consent" })).toBe("Next: you, say whether you consent");
    expect(bannerOf(facts({ ...circle, primary: "wait_applicant", who: "The applicant", waits: "applicant", latest: { kind: "to_circle", at: ago(30) } }), NOW)).toMatchObject({ tone: "applicant", late: null, next: "Next: Rowan, answer our counter-offer" });
  });
});
