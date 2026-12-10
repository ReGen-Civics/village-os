import { describe, expect, it } from "vitest";
import { SECTION_WORDS } from "@shared/roleCardSections";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { SECTION_READER_MIRROR, SECTION_READER_WORDS } from "./sectionWords";

describe("the full card's section headings in the reader's language (9 Dec 2026)", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(SECTION_READER_WORDS, SECTION_READER_MIRROR, { lastEdited: [["Rye", "9 December 2026"], [null, "9 December 2026"]] });
  });

  it("is the shared table's own words, so the card and the editor cannot drift apart", () => {
    for (const [key, english] of Object.entries(SECTION_READER_WORDS)) expect(english).toBe(SECTION_WORDS[key as keyof typeof SECTION_WORDS]);
  });
});
