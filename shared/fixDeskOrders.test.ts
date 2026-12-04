/**
 * THE DESK'S WORDS TO A PERSON (Rye, 4 Dec 2026: "instead of "wrong token" give a more helpful error to non-technical
 * people"). Every refusal in the catalog says what happened in plain words, and what to do where there is something
 * to do, and none of them carries a word a stranger to software would stumble on. The HTTP walk that proves each
 * route answers with these bodies is server/routes/fixDeskOrders.db.test.ts.
 */
import { describe, expect, it } from "vitest";
import { DESK_ERRORS } from "./fixDeskOrders";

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
