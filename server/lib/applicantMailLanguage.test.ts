import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chooseApplicantLanguage } from "../../shared/applicantLanguage";

/**
 * THE APPLICANT LETTERS ARE WRITTEN IN THEIR OWN LANGUAGE, decided by their own rule (shared/applicantLanguage.ts: what the applicant wrote
 * in, the address book, the browser, the village default), and a village's list of offered languages does not change them. This pins it from
 * the other side: none of the code that writes or sends an applicant's or an open proposal's letter reads the platform's email-language
 * rule (shared/mailLanguage.ts, server/lib/mailLanguage.ts, the recipient reader), which does consult that list.
 */
const root = path.resolve(__dirname, "../..");
const read = (file: string): string => fs.readFileSync(path.join(root, file), "utf8");

const RULE_READERS = ["mailLanguage", "languageForAddress", "languageOfMember", "recipientLanguages", "recipientLanguage", "villageOffered", "villageLanguage"];

const APPLICANT_SENDERS = [
  ...fs.readdirSync(path.join(root, "server/lib")).filter((f) => /^applicant[A-Za-z]*\.ts$/.test(f)).map((f) => `server/lib/${f}`),
  "server/lib/openProposalKept.ts",
  "server/lib/applicationDraftMail.ts",
  "server/routes/openProposals.ts",
  "server/routes/openProposalDecide.ts",
  "server/routes/applicationReview.ts",
  "server/routes/applicationDrafts.ts",
  "server/routes/seatApplications.ts",
];

/** The module names a file imports (static `import ... from "x"` and `export ... from "x"`). */
const importsOf = (source: string): string[] => [...source.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/g)].map((m) => m[1]);

describe("the applicant letters do not read the platform's email-language rule", () => {
  it("finds the senders it means to check", () => {
    expect(APPLICANT_SENDERS.length).toBeGreaterThan(14);
    for (const file of APPLICANT_SENDERS) expect(fs.existsSync(path.join(root, file)), file).toBe(true);
  });

  it("imports none of the rule, its readers, or the recipient-language reader, in any sender", () => {
    const found: string[] = [];
    for (const file of APPLICANT_SENDERS) {
      const source = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      for (const name of importsOf(source)) {
        if (RULE_READERS.some((r) => path.basename(name) === r)) found.push(`${file} imports ${name}`);
      }
      for (const reader of ["languageForAddress", "languageOfMember", "recipientLanguages", "villageOffered", "villageLanguage"]) {
        if (new RegExp(`\\b${reader}\\b`).test(source)) found.push(`${file} uses ${reader}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("decides an applicant's language from their own sources, whatever the village offers", () => {
    // The rule has no list of offered languages to consult: what they chose on the site, the address book, the profile, the browser, the default.
    expect(chooseApplicantLanguage({ chosenOnSite: "es", villageDefault: "en" })).toEqual({ language: "es", source: "chosen_on_site" });
    expect(chooseApplicantLanguage({ emailList: "es-CR" })).toEqual({ language: "es", source: "email_list" });
    expect(chooseApplicantLanguage({ browser: ["fr", "es"] })).toEqual({ language: "es", source: "browser" });
    expect(chooseApplicantLanguage({})).toEqual({ language: "en", source: "english" });
  });
});
