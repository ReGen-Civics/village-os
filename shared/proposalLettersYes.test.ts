import { describe, expect, it } from "vitest";
import { VARIABLES_BY_KEY } from "./gameVariables";
import { LETTERS_TICK_DEFAULT, LETTERS_TICK_VARIABLE, lettersTickWords, lettersYesFrom, lettersYesOf } from "./proposalLettersYes";

describe("the letters tick on the role proposal form (the lead, 1 Dec 2026)", () => {
  it("is a yes only when the form sent exactly true; anything else records nothing", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    expect(lettersYesFrom(true, "", "es", at)).toEqual({ words: LETTERS_TICK_DEFAULT, locale: "es", at: "2026-12-01T10:00:00.000Z" });
    for (const sent of [false, "true", 1, null, undefined, { yes: true }]) expect(lettersYesFrom(sent, "", "en", at)).toBeNull();
  });

  it("carries the village's own words when it wrote some, and the platform's otherwise", () => {
    expect(lettersTickWords("")).toBe(LETTERS_TICK_DEFAULT);
    expect(lettersTickWords("  Yes, write to me.  ")).toBe("Yes, write to me.");
    expect(lettersYesFrom(true, "Yes, write to me.", "fr", new Date())?.locale).toBe("en");
  });

  it("the setting's default is the lead's sentence, word for word", () => {
    expect(VARIABLES_BY_KEY[LETTERS_TICK_VARIABLE]?.default).toBe(LETTERS_TICK_DEFAULT);
    expect(LETTERS_TICK_DEFAULT).toBe("Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time.");
    expect(VARIABLES_BY_KEY[LETTERS_TICK_VARIABLE]?.type).toBe("text");
  });

  it("reads a stored yes back, and nothing from a broken one", () => {
    expect(lettersYesOf({ words: "Yes.", locale: "es", at: "2026-12-01T10:00:00.000Z" })).toEqual({ words: "Yes.", locale: "es", at: "2026-12-01T10:00:00.000Z" });
    expect(lettersYesOf({ words: "", at: "2026-12-01T10:00:00.000Z" })).toBeNull();
    expect(lettersYesOf({ words: "Yes.", at: "not a date" })).toBeNull();
    expect(lettersYesOf(null)).toBeNull();
  });
});
