/**
 * THE FULL CARD'S SECTION HEADINGS IN THE READER'S LANGUAGE (Nikita's review of the Spanish roles pages, 9 Dec 2026).
 *
 * The card drew these straight from `SECTION_WORDS` (shared/roleCardSections.ts), which is English, so a Spanish
 * reader met "How compensation works" and "Ideal background" in the middle of a Spanish card. These are the words of
 * that table a READER sees; the editor's own labels stay where they are. "Digital Companion" is the same catalog
 * entry the card's tooltips match (CardTips.tsx), so its tooltip still finds it in Spanish.
 * sectionWords.test.ts holds the English equal to the shared table and every entry to the catalog.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { SECTION_WORDS } from "@shared/roleCardSections";
import { drawWords, useWords, type WordMirror } from "@/i18n/wordTable";

/** The headings a reader of the card sees, read from the shared table so the two cannot differ. */
export const SECTION_READER_WORDS = {
  idealBackground: SECTION_WORDS.idealBackground,
  qualities: SECTION_WORDS.qualities,
  aiSupport: SECTION_WORDS.aiSupport,
  companionLink: SECTION_WORDS.companionLink,
  payShape: SECTION_WORDS.payShape,
  lastEdited: SECTION_WORDS.lastEdited,
};

export const SECTION_READER_MIRROR: WordMirror<typeof SECTION_READER_WORDS> = {
  idealBackground: msg({ message: "Ideal background", context: "role card: a section heading" }),
  qualities: msg({ message: "Qualities we're looking for", context: "role card: a section heading" }),
  aiSupport: msg({ message: "Digital Companion", context: "role card tooltip: the word" }),
  companionLink: msg({ message: "Talk to this role's companion", context: "role card: the companion's link" }),
  payShape: msg({ message: "How compensation works", context: "founding application compensation" }),
  lastEdited: (who, day) =>
    who
      ? msg({ message: `Last edited by ${who} on ${day}`, context: "role card: who last edited it, and when" })
      : msg({ message: `Last edited on ${day}`, context: "role card: when it was last edited" }),
};

/** The headings in `i18n`'s language, for code outside a component. */
export function sectionReaderWords(i18n: I18n = appI18n) {
  return drawWords(SECTION_READER_MIRROR, i18n);
}

/** The headings in the reader's language. */
export function useSectionReaderWords() {
  return useWords(SECTION_READER_MIRROR);
}
