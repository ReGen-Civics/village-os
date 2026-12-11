import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { accountMailWords } from "../../../shared/accountMailWords";
import { passwordMailWords } from "../../../shared/passwordMailWords";
import type { MailLanguage } from "../../../shared/mailLanguage";

/**
 * THE ACCOUNT LETTERS, PINNED (the email-words work, PR 1: tests only, no change to them).
 *
 * The password reset, the sign-in code and the address proof are hand-built, typed English and Spanish tables
 * (shared/passwordMailWords.ts, shared/accountMailWords.ts). The email-words work does not touch them, and it must not change
 * them by accident: every string each language says, with each function called on placeholder arguments, is reduced to a
 * SHA-256 and held here. A changed word, in either language, fails by letter and language. (server/passwordMail.test.ts and
 * server/accountMail.test.ts hold the rendered letters; these hold the words under them in both languages.)
 */

type Leaf = string | ((...args: any[]) => string);
const flatten = (value: unknown, at = "", out: Record<string, string> = {}): Record<string, string> => {
  if (typeof value === "string") out[at] = value;
  else if (typeof value === "function") out[at] = (value as Leaf as (...a: unknown[]) => string)(...Array.from({ length: (value as Function).length }, (_, i) => `<arg${i + 1}>`));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) flatten(v, at ? `${at}.${k}` : k, out);
  return out;
};
const sha = (words: unknown): string => crypto.createHash("sha256").update(JSON.stringify(flatten(words)), "utf8").digest("hex");

const PINNED: Record<string, Record<MailLanguage, string>> = {
  "password reset, first password, founder letters and the address code": {
    en: "07bd35b61ae8eb28b1218d18ae3fc5f8fa0cd57355394585ede5ce2b3868ac11",
    es: "f5521a596733d6e3eed102a64b8a9355e33e396fe612a92dd5a3a9ca397dadb6",
  },
  "sign-in code, address proof and the Google sign-in notice": {
    en: "95fe640e32dc85a624bf6aa3d917e71f748ad4664973afc2f17326559be49099",
    es: "1dc0cef51acf5c8726d3e9170af1034959cb6e55eda86859f2204d1e86537f81",
  },
};

describe("the hand-built account letters say what they said, in both languages", () => {
  for (const lang of ["en", "es"] as const) {
    it(`the password letters and the address code, in ${lang}`, () => {
      expect(sha(passwordMailWords(lang))).toBe(PINNED["password reset, first password, founder letters and the address code"][lang]);
    });
    it(`the sign-in code, the address proof and the Google notice, in ${lang}`, () => {
      expect(sha(accountMailWords(lang))).toBe(PINNED["sign-in code, address proof and the Google sign-in notice"][lang]);
    });
  }

  it("holds every string of every letter (not a handful), and the two languages differ", () => {
    for (const words of [passwordMailWords, accountMailWords]) {
      const en = flatten(words("en"));
      const es = flatten(words("es"));
      expect(Object.keys(en).length).toBeGreaterThanOrEqual(10);
      expect(Object.keys(es)).toEqual(Object.keys(en));
      expect(sha(words("en"))).not.toBe(sha(words("es")));
    }
  });

  it("a changed word moves the hash (the control)", () => {
    const words = JSON.parse(JSON.stringify(flatten(passwordMailWords("en"))));
    const changed = { ...words, setNew: `${words.setNew}.` };
    expect(crypto.createHash("sha256").update(JSON.stringify(changed)).digest("hex")).not.toBe(crypto.createHash("sha256").update(JSON.stringify(words)).digest("hex"));
  });
});
