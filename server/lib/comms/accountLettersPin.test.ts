import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { accountMailWords } from "../../../shared/accountMailWords";
import { passwordMailWords as setLinkLetterWords } from "../../../shared/passwordMailWords";
import type { MailLanguage } from "../../../shared/mailLanguage";

/**
 * THE ACCOUNT LETTERS, PINNED (the email-words work, PR 1: tests only, no change to them).
 *
 * The set-a-new-password letters, the sign-in code and the address proof are hand-built, typed English and Spanish tables
 * (shared/passwordMailWords.ts, shared/accountMailWords.ts). The email-words work does not touch them, and it must not change
 * them by accident: every string each language says, with each function called on placeholder arguments, is held in
 * accountLetters.pin.json, and a changed word, in either language, fails by letter and language. (server/passwordMail.test.ts and
 * server/accountMail.test.ts hold the rendered letters; these hold the words under them in both languages.)
 *
 * To change a word on purpose, change the table and this file's JSON in the same pull request: a reviewer sees both.
 */

const PIN = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "accountLetters.pin.json"), "utf8")) as Record<string, Record<MailLanguage, Record<string, string>>>;

type Leaf = string | ((...args: any[]) => string);
const flatten = (value: unknown, at = "", out: Record<string, string> = {}): Record<string, string> => {
  if (typeof value === "string") out[at] = value;
  else if (typeof value === "function") out[at] = (value as Leaf as (...a: unknown[]) => string)(...Array.from({ length: (value as Function).length }, (_, i) => `<arg${i + 1}>`));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) flatten(v, at ? `${at}.${k}` : k, out);
  return out;
};

const SETS = { "set-link letters and the address code": setLinkLetterWords, "sign-in code, address proof and the Google sign-in notice": accountMailWords } as const;

describe("the hand-built account letters say what they said, in both languages", () => {
  for (const [name, words] of Object.entries(SETS)) {
    for (const lang of ["en", "es"] as const) {
      it(`${name}, in ${lang}`, () => {
        expect(flatten(words(lang))).toEqual(PIN[name][lang]);
      });
    }
  }

  it("holds every string of every letter (not a handful), and the two languages say different things", () => {
    for (const [name, words] of Object.entries(SETS)) {
      const en = flatten(words("en"));
      const es = flatten(words("es"));
      expect(Object.keys(en).length, name).toBeGreaterThanOrEqual(10);
      expect(Object.keys(es), name).toEqual(Object.keys(en));
      expect(Object.keys(PIN[name].en), name).toEqual(Object.keys(en));
      expect(es, name).not.toEqual(en);
    }
  });

  it("a changed word fails the comparison, by its path (the control)", () => {
    const words = flatten(setLinkLetterWords("en"));
    const changed = { ...words, setNew: `${words.setNew}.` };
    expect(changed).not.toEqual(PIN["set-link letters and the address code"].en);
    expect(Object.entries(changed).filter(([k, v]) => PIN["set-link letters and the address code"].en[k] !== v).map(([k]) => k)).toEqual(["setNew"]);
  });
});
