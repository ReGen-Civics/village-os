/**
 * THE GATE BOARD'S STATUS LINE, STAMPS AND ARCHIVE (the lead, 11 Dec 2026): the pure rules in shared/gateBoard.ts.
 */
import { describe, expect, it } from "vitest";
import { archiveRefsOf, bannerToneOf, countLineOf, decisionLetterKeys, isStamped, LATE_AFTER_DAYS, letterStateOf, outcomeOf, waitsOnOf } from "./gateBoard";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-11T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const REF = "op-0123456789abcdef0123";

describe("who the next act waits on, read from the track's act and stage, never its words", () => {
  it("the applicant when the track waits on them or they send it to the circle", () => {
    expect(waitsOnOf({ now: "references", primary: "wait_applicant" })).toBe("applicant");
    expect(waitsOnOf({ now: "final_interview", primary: "send_to_circle" })).toBe("applicant");
  });
  it("the circle when Agreement waits on its decision; a decision earlier in the path is the team's", () => {
    expect(waitsOnOf({ now: "agreement", primary: "decide" })).toBe("circle");
    expect(waitsOnOf({ now: "review", primary: "decide" })).toBe("team");
  });
  it("the team otherwise", () => {
    for (const primary of ["first_reply", "review", "shortlist", "conversation", "ask_references", "follow_up", "welcome", "none"] as const) expect(waitsOnOf({ now: "received", primary })).toBe("team");
  });
});

describe("the banner's tone", () => {
  it("the reader's own move, else who acts", () => {
    expect(bannerToneOf({ yours: true, waits: "team", since: ago(1) }, NOW)).toBe("yours");
    expect(bannerToneOf({ yours: false, waits: "team", since: ago(1) }, NOW)).toBe("team");
    expect(bannerToneOf({ yours: false, waits: "applicant", since: ago(1) }, NOW)).toBe("applicant");
    expect(bannerToneOf({ yours: false, waits: "circle", since: ago(1) }, NOW)).toBe("circle");
  });
  it("amber once it has waited on the village MORE than seven days, yours included; never for the applicant's wait", () => {
    expect(LATE_AFTER_DAYS).toBe(7);
    expect(bannerToneOf({ yours: false, waits: "team", since: ago(7) }, NOW)).toBe("team");
    expect(bannerToneOf({ yours: false, waits: "team", since: ago(7.01) }, NOW)).toBe("late");
    expect(bannerToneOf({ yours: true, waits: "team", since: ago(9) }, NOW)).toBe("late");
    expect(bannerToneOf({ yours: false, waits: "circle", since: ago(30) }, NOW)).toBe("late");
    expect(bannerToneOf({ yours: false, waits: "applicant", since: ago(30) }, NOW)).toBe("applicant");
  });
  it("a card with no date is never late", () => {
    expect(bannerToneOf({ yours: false, waits: "team", since: null }, NOW)).toBe("team");
    expect(bannerToneOf({ yours: false, waits: "team", since: "not a date" }, NOW)).toBe("team");
  });
});

describe("the stamp waits on the decision letter", () => {
  it("sent once any row for it went; a row that did not go keeps it waiting", () => {
    expect(letterStateOf(["failed", "sent"], true)).toBe("sent");
    expect(letterStateOf(["delivered"], true)).toBe("sent");
    expect(letterStateOf(["rehearsed"], true)).toBe("sent");
    for (const s of ["queued", "sending", "failed", "skipped", "bounced", "expired", "cancelled"]) expect(letterStateOf([s], true)).toBe("waiting");
  });
  it("no row: waiting when there is an address to write to, none owed when there is none", () => {
    expect(letterStateOf([], true)).toBe("waiting");
    expect(letterStateOf([], false)).toBe("none");
  });
  it("a card is stamped when its letter went or none is owed, never while it waits", () => {
    expect(isStamped("sent")).toBe(true);
    expect(isStamped("none")).toBe(true);
    expect(isStamped("waiting")).toBe(false);
  });
  it("the letters' keys are the ones the decide routes and the teller send under", () => {
    expect(decisionLetterKeys(REF, "accepted")).toEqual({ exact: [`open-proposal:${REF}:adopted`], prefix: `open-proposal:${REF}:adopted:` });
    // A no while our review waits goes as the not-invited letter (found walking the rehearsal village, 11 Dec 2026).
    expect(decisionLetterKeys(REF, "declined")).toEqual({ exact: [`open-proposal:${REF}:declined`, `open-proposal:${REF}:not-invited`], prefix: null });
    expect(decisionLetterKeys(REF, "withdrawn")).toEqual({ exact: [`open-proposal:${REF}:update:withdrawn`], prefix: null });
  });
  it("the stamp names adopted as Accepted, and nothing still open", () => {
    expect(outcomeOf("adopted")).toBe("accepted");
    expect(outcomeOf("declined")).toBe("declined");
    expect(outcomeOf("withdrawn")).toBe("withdrawn");
    expect(outcomeOf("confirmed")).toBeNull();
    expect(outcomeOf("unconfirmed")).toBeNull();
  });
});

describe("a remove names proposals' own refs only", () => {
  it("each once, at most a hundred", () => {
    expect(archiveRefsOf([REF, REF])).toEqual([REF]);
    expect(archiveRefsOf([])).toBeNull();
    expect(archiveRefsOf(Array.from({ length: 101 }, () => REF))).toBeNull();
  });
  it("refuses anything else: a member's application, a form, a path, a number", () => {
    expect(archiveRefsOf(["sa-abcd"])).toBeNull();
    expect(archiveRefsOf(["sub-1"])).toBeNull();
    expect(archiveRefsOf(["../x"])).toBeNull();
    expect(archiveRefsOf([1])).toBeNull();
    expect(archiveRefsOf(REF)).toBeNull();
  });
});

describe("the count line", () => {
  it("in review, your move, and decided still on the board", () => {
    expect(countLineOf([{ yours: true }, { yours: false }, { yours: true }], [{ archived: null }, { archived: { by: "u", at: "t" } }])).toEqual({ review: 3, yours: 2, decided: 1 });
  });
});
