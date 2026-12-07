/**
 * What a member hears when the bug or the idea they sent in is triaged.
 *
 * Scoped to `feedbackStatusNotice` and nothing else in the feedback spine:
 * relay mechanics and fingerprinting are DB-backed and live in the route
 * suites. Everything here is a copy and privacy judgement, so it runs without
 * a database on any machine.
 *
 * The load-bearing assertion is that none of the queue's own five words
 * reaches the member. They reported a broken thing; they are owed a sentence
 * about their report, never a status code from somebody's admin panel.
 */
import { describe, expect, it } from "vitest";
import { feedbackStatusNotice, liveNotice } from "./feedback";

const QUEUE_WORDS = ["new", "seen", "planned", "done", "declined"];
const SPEAKING = ["seen", "planned", "done", "declined"];

describe("feedbackStatusNotice", () => {
  it("says nothing about a founder correcting their own filing", () => {
    expect(feedbackStatusNotice("new", "bug")).toBeNull();
    expect(feedbackStatusNotice("new", "idea")).toBeNull();
  });

  it("speaks for every landing place a member is waiting on", () => {
    for (const kind of ["bug", "idea"]) {
      for (const status of SPEAKING) {
        const notice = feedbackStatusNotice(status, kind);
        expect(notice, `${kind} at ${status} said nothing`).toBeTruthy();
        // A headline is words, never a queue word: "Live now" (8) is the shortest, and it is followed by the report's title.
        expect(notice!.headline.length).toBeGreaterThanOrEqual(8);
        expect(notice!.line.length).toBeGreaterThan(10);
      }
    }
  });

  it("calls a bug a report and an idea an idea", () => {
    expect(feedbackStatusNotice("seen", "bug")!.headline).toBe("Someone read your report");
    expect(feedbackStatusNotice("seen", "idea")!.headline).toBe("Someone read your idea");
    expect(feedbackStatusNotice("planned", "idea")!.headline).toContain("build");
    expect(feedbackStatusNotice("planned", "bug")!.headline).toContain("fix");
    expect(feedbackStatusNotice("done", "bug")!.line).toBe("The change for your report is live on the village. Is it fixed? Open it and say Yes or Not yet.");
    expect(feedbackStatusNotice("done", "idea")!.line).toContain("your idea is live");
  });

  it("calls the third kind, how something felt, feedback (the guide's panel, 26 Nov 2026)", () => {
    for (const status of SPEAKING) expect(feedbackStatusNotice(status, "feedback"), status).toBeTruthy();
    expect(feedbackStatusNotice("seen", "feedback")!.headline).toBe("Someone read your feedback");
    expect(feedbackStatusNotice("planned", "feedback")!.headline).not.toContain("fix");
    expect(feedbackStatusNotice("done", "feedback")!.line).toContain("your feedback is live");
  });

  it("says a live report the same way whoever made it live: a person at the desk, or the live job (liveNotice)", () => {
    for (const kind of ["bug", "idea", "feedback", ""]) expect(feedbackStatusNotice("done", kind)).toEqual(liveNotice(kind));
    expect(liveNotice("bug").headline).toBe("Live now");
  });

  it("treats an unknown kind as a report, which is the safer of the two", () => {
    expect(feedbackStatusNotice("seen", "")!.headline).toBe("Someone read your report");
    expect(feedbackStatusNotice("seen", "wishlist")!.headline).toBe("Someone read your report");
  });

  it("says no plainly, and invites the next one", () => {
    const declined = feedbackStatusNotice("declined", "idea")!;
    expect(declined.line).toContain("keep sending them");
  });

  it("never leaks a queue word into anything the member reads", () => {
    for (const kind of ["bug", "idea"]) {
      for (const status of SPEAKING) {
        const notice = feedbackStatusNotice(status, kind)!;
        const whole = `${notice.headline} ${notice.line}`.toLowerCase();
        for (const word of QUEUE_WORDS) {
          expect(whole, `${kind} at ${status} said "${word}" at the member`).not.toContain(word);
        }
      }
    }
  });

  it("refuses to speak for a status it does not know", () => {
    expect(feedbackStatusNotice("archived", "bug")).toBeNull();
    expect(feedbackStatusNotice("", "bug")).toBeNull();
  });
});
