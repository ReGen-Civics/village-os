/**
 * THE DESK'S WORDS TO A PERSON (Rye, 4 Dec 2026: "instead of "wrong token" give a more helpful error to non-technical
 * people"). Every refusal in the catalog says what happened in plain words, and what to do where there is something
 * to do, and none of them carries a word a stranger to software would stumble on. The HTTP walk that proves each
 * route answers with these bodies is server/routes/fixDeskOrders.db.test.ts.
 */
import { describe, expect, it } from "vitest";
import { DESK_ERRORS, FIX_ORDER_KEYS, MEASURE_FILES_MAX, MEASURE_LINES_MAX, readMeasure } from "./fixDeskOrders";

/*
 * THE ORDER'S KEYS, PINNED BY HAND. The HTTP walk compares an answer with FIX_ORDER_KEYS, which only proves the two
 * agree; this pins the list itself, so a key added to what every builder reads is a deliberate change in two places.
 * `pictures` and `deskReview` were added on 4 Dec 2026 with the builder's before and after pictures (spec 7b).
 */
describe("the order's keys", () => {
  it("are exactly these, in this order", () => {
    expect([...FIX_ORDER_KEYS]).toEqual([
      "id", "state", "claimedBy", "kind", "lane", "title", "brief", "pagePath", "view", "context", "hasPicture", "acceptedHow", "village", "createdAt",
      "pictures", "deskReview",
    ]);
  });
});

describe("a builder's measure (readMeasure)", () => {
  it("is null when none was sent, and the three values when they are well formed", () => {
    expect(readMeasure(undefined)).toBeNull();
    expect(readMeasure(null)).toBeNull();
    expect(readMeasure({ files: 3, lines: 42, migration: false })).toEqual({ files: 3, lines: 42, migration: false });
    expect(readMeasure({ files: 0, lines: 0, migration: true, extra: "ignored" })).toEqual({ files: 0, lines: 0, migration: true });
    expect(readMeasure({ files: MEASURE_FILES_MAX, lines: MEASURE_LINES_MAX, migration: true })).toEqual({ files: MEASURE_FILES_MAX, lines: MEASURE_LINES_MAX, migration: true });
  });

  it("is refused (false) for anything else: fractions, negatives, strings, past the bounds, a missing value, a truthy word", () => {
    for (const bad of [
      "3 files",
      [3, 4, false],
      { files: 1.5, lines: 2, migration: false },
      { files: -1, lines: 2, migration: false },
      { files: "3", lines: 2, migration: false },
      { files: MEASURE_FILES_MAX + 1, lines: 2, migration: false },
      { files: 1, lines: MEASURE_LINES_MAX + 1, migration: false },
      { files: 1, lines: Number.NaN, migration: false },
      { files: 1, lines: Infinity, migration: false },
      { files: 1, lines: 2 },
      { files: 1, lines: 2, migration: "yes" },
      { files: 1, lines: 2, migration: 1 },
    ]) {
      expect(readMeasure(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

/** What no sentence a person reads from the desk may contain (the HTTP walk holds the same list). */
const UNFRIENDLY = /token|unauthori[sz]ed|invalid|payload|bearer|header|authori[sz]ation|\b[1-5]\d\d\b/i;

describe("the desk's refusals", () => {
  it("each has a machine code, a plain message, and plain words for what to do", () => {
    for (const [name, body] of Object.entries(DESK_ERRORS)) {
      expect(body.error, name).toMatch(/^[a-z_]+$/);
      expect(body.message.trim().length, name).toBeGreaterThan(10);
      expect(body.message, name).not.toMatch(UNFRIENDLY);
      if ("whatToDo" in body) {
        expect(body.whatToDo.trim().length, name).toBeGreaterThan(10);
        expect(body.whatToDo, name).not.toMatch(UNFRIENDLY);
      }
      expect(Object.keys(body).every((k) => ["error", "message", "whatToDo"].includes(k)), name).toBe(true);
    }
  });

  it("says the wrong key, the taken work and the missing picture in the founder's chosen words", () => {
    expect(DESK_ERRORS.keyNotRecognised.message).toBe("This village did not recognise that desk key.");
    expect(DESK_ERRORS.keyNotRecognised.whatToDo).toBe(
      "Copy it again from Admin, under Integrations, where it says Fixes & features desk key, and save it where your builder keeps it.",
    );
    expect(DESK_ERRORS.notOnTheList.message).toBe("That piece of work is not on the list any more. It may have been taken, finished or set aside.");
    expect(DESK_ERRORS.alreadyTaken.message).toBe("Someone else has already taken this one.");
    expect(DESK_ERRORS.noPicture.message).toBe("There is no picture a builder may see for this one.");
    expect(DESK_ERRORS.pausedAfterWrongKeys.whatToDo).toMatch(/^Wait an hour/);
  });
});
