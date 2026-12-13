/**
 * The offer's states and who may move it. Controls in tasks.md (SPEC-C13, C14).
 */
import { describe, expect, it } from "vitest";
import { ENDINGS, MOVES, OPEN_REFUSAL_WORDS, approvalsValid, commitAfterEdit, instantOf, instantOrder, isCalendarDay, visibleText, RECONFIRM_CHANGES, canEditCore, canMove, confirmBy, daysBetween, deliveryState, inTier, lapseDue, offersOpen, takesOffersOn } from "./states";
import { OFFER_STATES } from "./model";

describe("who may move an offer [SPEC-C13]", () => {
  it("only a steward shortlists, waitlists, declines and accepts", () => {
    for (const to of ["shortlisted", "waitlisted", "declined"] as const) {
      expect(canMove("submitted", to, "person", "r").ok).toBe(false);
      expect(canMove("submitted", to, "steward", "r")).toEqual({ ok: true });
    }
    expect(canMove("shortlisted", "accepted", "steward")).toEqual({ ok: true });
    expect(canMove("shortlisted", "accepted", "person")).toEqual({ ok: false, code: "NOT_YOURS" });
  });

  it("only the person confirms, after acceptance (R4)", () => {
    expect(canMove("accepted", "confirmed", "person")).toEqual({ ok: true });
    expect(canMove("accepted", "confirmed", "steward")).toEqual({ ok: false, code: "NOT_YOURS" });
    expect(canMove("shortlisted", "confirmed", "person")).toEqual({ ok: false, code: "NOT_A_MOVE" });
  });

  it("nothing moves on a timer but a lapse (C5)", () => {
    const systemMoves: string[] = [];
    for (const from of OFFER_STATES) for (const [to, who] of Object.entries(MOVES[from])) if (who?.includes("system")) systemMoves.push(`${from}->${to}`);
    expect(systemMoves.sort()).toEqual(["accepted->lapsed", "confirmed->delivering"]);
  });

  it("a waitlist or a decline carries a reason", () => {
    expect(canMove("submitted", "declined", "steward", "  ")).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(canMove("submitted", "waitlisted", "steward")).toEqual({ ok: false, code: "REASON_REQUIRED" });
    expect(canMove("submitted", "declined", "steward", "the lots in this category are taken")).toEqual({ ok: true });
  });

  it("an ending has no way out", () => {
    for (const end of ENDINGS) expect(Object.keys(MOVES[end])).toEqual([]);
  });

  it("one withdrawal rule: the person withdraws until they confirm, a steward records it after (research REC-26)", () => {
    for (const from of ["draft", "submitted", "shortlisted", "waitlisted", "accepted"] as const) expect(canMove(from, "withdrawn", "person")).toEqual({ ok: true });
    for (const from of ["confirmed", "delivering"] as const) {
      expect(canMove(from, "withdrawn", "person")).toEqual({ ok: false, code: "NOT_YOURS" });
      expect(canMove(from, "withdrawn", "steward")).toEqual({ ok: true });
    }
  });

  it("the person edits the offer in place only until it is shortlisted (research REC-18)", () => {
    expect(OFFER_STATES.filter(canEditCore)).toEqual(["draft", "submitted"]);
    expect(RECONFIRM_CHANGES).toEqual(["lot-minimum", "lot-category", "role-terms", "delivery-dates"]);
  });
});

describe("the tiers nest (C6)", () => {
  it("a confirmed offer is in the shortlisted tier too; a waitlisted one is in neither", () => {
    expect(inTier("confirmed", "shortlisted")).toBe(true);
    expect(inTier("confirmed", "confirmed")).toBe(true);
    expect(inTier("accepted", "confirmed")).toBe(false);
    expect(inTier("waitlisted", "shortlisted")).toBe(false);
    expect(inTier("withdrawn", "shortlisted")).toBe(false);
  });
});

describe("the confirmation window (R12) [SPEC-C14]", () => {
  const at = new Date("2027-01-01T00:00:00Z");

  it("lapses exactly at the window, never before", () => {
    expect(lapseDue(at, 14, new Date("2027-01-14T23:59:59Z"))).toBe(false);
    expect(lapseDue(at, 14, new Date("2027-01-15T00:00:00Z"))).toBe(true);
    expect(confirmBy(at, 14)?.toISOString()).toBe("2027-01-15T00:00:00.000Z");
  });

  it("with no window nothing lapses", () => {
    expect(lapseDue(at, null, new Date("2030-01-01T00:00:00Z"))).toBe(false);
    expect(confirmBy(at, null)).toBeNull();
  });
});

describe("the close date and its one extension (clarify Q22)", () => {
  it("takes offers through the close day, or the extension when announced", () => {
    expect(takesOffersOn({ closesOn: "2027-06-30", extendedTo: null }, "2027-06-30")).toBe(true);
    expect(takesOffersOn({ closesOn: "2027-06-30", extendedTo: null }, "2027-07-01")).toBe(false);
    expect(takesOffersOn({ closesOn: "2027-06-30", extendedTo: "2027-09-30" }, "2027-07-01")).toBe(true);
    expect(takesOffersOn({ closesOn: null, extendedTo: null }, "2099-01-01")).toBe(true);
  });
});

describe("delivery over years (research REC-34, REC-35) [SPEC-C26]", () => {
  const due = { dueOn: "2027-03-01", saidDelivered: false, confirmed: false, paused: false };

  it("upcoming, due, then behind past the village's point", () => {
    expect(daysBetween("2027-03-01", "2027-03-31")).toBe(30);
    expect(deliveryState(due, "2027-02-28", 30)).toBe("upcoming");
    expect(deliveryState(due, "2027-03-31", 30)).toBe("due");
    expect(deliveryState(due, "2027-04-01", 30)).toBe("behind");
  });

  it("with no behind point nothing is ever behind", () => {
    expect(deliveryState(due, "2030-01-01", null)).toBe("due");
  });

  it("the person says delivered, a steward confirms; confirmed wins over everything, a pause stops behind", () => {
    expect(deliveryState({ ...due, saidDelivered: true }, "2030-01-01", 30)).toBe("delivered");
    expect(deliveryState({ ...due, saidDelivered: true, confirmed: true }, "2030-01-01", 30)).toBe("confirmed");
    expect(deliveryState({ ...due, paused: true }, "2030-01-01", 30)).toBe("paused");
  });
});

describe("offers open only with approvals, until the close (R33, Q22) [SPEC-C44]", () => {
  const approvals = { recordedBy: "s1", recordedAt: "2027-01-01T00:00:00.000Z", approved: true, note: "counsel" };

  it("refuses with no approvals, whatever the date", () => {
    expect(offersOpen({ approvals: null, closesOn: null, extendedTo: null }, "2027-01-01")).toEqual({ ok: false, code: "APPROVALS_MISSING" });
  });

  it("opens with approvals, and closes after the close day", () => {
    expect(offersOpen({ approvals, closesOn: "2027-06-30", extendedTo: null }, "2027-06-30")).toEqual({ ok: true });
    expect(offersOpen({ approvals, closesOn: "2027-06-30", extendedTo: null }, "2027-07-01")).toEqual({ ok: false, code: "CAMPAIGN_CLOSED" });
  });

  it("each refusal has its words", () => {
    for (const code of ["APPROVALS_MISSING", "CAMPAIGN_CLOSED"] as const) expect(OPEN_REFUSAL_WORDS[code].length).toBeGreaterThan(10);
  });
});

describe("a confirmed delivery held by the legal switch reads held (R35) [SPEC-C50]", () => {
  it("held while its units wait, confirmed once they issue", () => {
    const d = { dueOn: "2027-03-01", saidDelivered: true, confirmed: true, paused: false };
    expect(deliveryState({ ...d, issueHeld: true }, "2027-03-02", 30)).toBe("held");
    expect(deliveryState(d, "2027-03-02", 30)).toBe("confirmed");
  });
});

describe("explicit means explicit (K12) [SPEC-C66, C67]", () => {
  it("opens nothing on an empty, blank, negative or invisible record", () => {
    for (const a of [{}, "no", { recordedBy: "", recordedAt: "", approved: true, note: "" }, { recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: "yes", note: "x" }, { recordedBy: "s1", recordedAt: "not a time", approved: true, note: "x" }, { recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: true, note: " \u200B\uFEFF " }]) {
      expect(approvalsValid(a)).toBe(false);
      expect(offersOpen({ approvals: a, closesOn: null, extendedTo: null }, "2027-01-01")).toEqual({ ok: false, code: "APPROVALS_MISSING" });
    }
    expect(approvalsValid({ recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: true, note: "counsel" })).toBe(true);
  });

  it("text a person cannot see is no text", () => {
    expect(visibleText("\u200B \u200D\t")).toBe("");
    expect(visibleText(" a b ")).toBe("ab");
  });

  it("times compare as instants: precision and offsets never reorder them", () => {
    expect(instantOrder("2027-01-01T10:00:00Z", "2027-01-01T10:00:00.500Z")).toBeLessThan(0);
    expect(instantOrder("2027-01-01T10:15:00Z", "2027-01-01T05:30:00-05:00")).toBeLessThan(0);
    expect(instantOrder("garbage", "2027-01-01T10:00:00Z")).toBeGreaterThan(0);
  });
});

describe("moving to a dearer category takes a new place in line (X13) [SPEC-C68]", () => {
  const min = (id: string) => ({ "cat-a": 50, "cat-b": 120 })[id] ?? null;
  const before = { categoryId: "cat-a", committedAt: "2027-01-01T00:00:00Z" };

  it("keeps the place within the category or toward a cheaper one", () => {
    expect(commitAfterEdit(before, { categoryId: "cat-a", meetsMinimum: true }, min, "2027-02-01T00:00:00Z")).toBe("2027-01-01T00:00:00Z");
    expect(commitAfterEdit({ categoryId: "cat-b", committedAt: "2027-01-01T00:00:00Z" }, { categoryId: "cat-a", meetsMinimum: true }, min, "2027-02-01T00:00:00Z")).toBe("2027-01-01T00:00:00Z");
  });

  it("starts again from when the offer first meets the dearer category", () => {
    expect(commitAfterEdit(before, { categoryId: "cat-b", meetsMinimum: true }, min, "2027-02-01T00:00:00Z")).toBe("2027-02-01T00:00:00Z");
    expect(commitAfterEdit(before, { categoryId: "cat-b", meetsMinimum: false }, min, "2027-02-01T00:00:00Z")).toBeNull();
  });
});

describe("into a category for the first time takes a place from now (X13, ADV on v1.2.2) [SPEC-C112]", () => {
  const min = (id: string) => ({ "cat-a": 50, "cat-c": 250 })[id] ?? null;

  it("from no category it commits now when it meets the minimum, null until it does", () => {
    expect(commitAfterEdit({ categoryId: null, committedAt: "2027-01-01T00:00:00Z" }, { categoryId: "cat-c", meetsMinimum: true }, min, "2027-03-01T00:00:00Z")).toBe("2027-03-01T00:00:00Z");
    expect(commitAfterEdit({ categoryId: null, committedAt: null }, { categoryId: "cat-c", meetsMinimum: true }, min, "2027-03-01T00:00:00Z")).toBe("2027-03-01T00:00:00Z");
    expect(commitAfterEdit({ categoryId: null, committedAt: "2027-01-01T00:00:00Z" }, { categoryId: "cat-c", meetsMinimum: false }, min, "2027-03-01T00:00:00Z")).toBeNull();
  });

  it("leaving every category keeps its time, and coming back takes a new one", () => {
    const left = commitAfterEdit({ categoryId: "cat-a", committedAt: "2027-01-01T00:00:00Z" }, { categoryId: null, meetsMinimum: true }, min, "2027-02-01T00:00:00Z");
    expect(left).toBe("2027-01-01T00:00:00Z");
    expect(commitAfterEdit({ categoryId: null, committedAt: left }, { categoryId: "cat-a", meetsMinimum: true }, min, "2027-03-01T00:00:00Z")).toBe("2027-03-01T00:00:00Z");
  });
});

describe("a day that does not exist is no day (ADV on v1.2.2) [SPEC-C113 to C115]", () => {
  it("reads back as itself or is refused", () => {
    for (const d of ["2027-02-28", "2028-02-29", "2027-12-31"]) expect(isCalendarDay(d)).toBe(true);
    for (const d of ["2027-02-30", "2045-13-45", "2099-99-99", "2027-2-3", "", null]) expect(isCalendarDay(d)).toBe(false);
  });

  it("a part due on a day that does not exist is never quietly on time", () => {
    const facts = { confirmed: false, saidDelivered: false, paused: false, dueOn: "2045-13-45" };
    expect(deliveryState(facts as never, "2046-06-01", 30)).toBe("behind");
  });

  it("a time on a day that does not exist is no instant", () => {
    expect(instantOf("2027-02-30T10:00:00Z")).toBeNull();
    expect(instantOf("2027-02-28T10:00:00Z")).toBe(Date.parse("2027-02-28T10:00:00Z"));
  });
});

describe("every default-ignorable character is invisible (ADV on v1.2.2) [SPEC-C117]", () => {
  it("Hangul fillers, selectors, joiners, tag characters and the Braille blank are no text", () => {
    for (const t of ["\u3164", "\u115F\u1160\uFFA0", "\u034F", "\uFE0F", "\u180B", "\u17B4", "\u{E0020}", "\u{1BCA0}", "\u2800"]) expect(visibleText(t)).toBe("");
    expect(visibleText("a\u3164b")).toBe("ab");
  });

  it("so an approvals note of one Hangul filler opens nothing", () => {
    expect(approvalsValid({ recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: true, note: "\u3164" })).toBe(false);
  });
});

describe("control and format characters are no text (ADV on v1.2.3) [SPEC-C124]", () => {
  it("C0 and C1 controls, and the invisible format controls, are stripped", () => {
    for (const t of ["\u0001\u0007", "\u007F\u0085\u009F", "\uFFF9\uFFFA\uFFFB", "\u{13430}\u{13431}", "\u0600"]) expect(visibleText(t)).toBe("");
    expect(visibleText("a\u0007b")).toBe("ab");
    expect(visibleText("\u{1F469}\u200D\u{1F33E}")).toBe("\u{1F469}\u{1F33E}");
  });

  it("so an approvals note of control characters opens nothing", () => {
    expect(approvalsValid({ recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: true, note: "\u0001\u0002" })).toBe(false);
  });
});

describe("visibleText knows every blank the name rule refuses (K28 (g)) [SPEC-C177]", () => {
  it("the half fill space and the null notehead are no text", () => {
    expect(visibleText("\u303F\u{1D159}")).toBe("");
    expect(approvalsValid({ recordedBy: "s1", recordedAt: "2027-01-01T00:00:00Z", approved: true, note: "\u303F" })).toBe(false);
  });
});

