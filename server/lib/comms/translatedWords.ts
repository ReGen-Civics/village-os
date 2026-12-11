/**
 * WHICH WORDS A RENDER USES FOR A LANGUAGE (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 * `renderTemplate` reads the words a village would send (`readLiveWords`: its own row, else the platform default) and asks
 * this seam which words to compose for the recipient's language. The answer is the English words in EVERY case but one:
 *
 *   the language is Spanish, AND the words are still the platform default (`isUneditedDefault`), AND the platform has a
 *   Spanish translation of that key (`shared/comms/defaults/templatesEs.ts`), AND that translation is sound.
 *
 * Everything else falls back to the English words, quietly and by design:
 *   - no language, or English: the words as they were, returned untouched (the same object);
 *   - an unsaved draft, or a village's edited row, or an adopted older default: the village's own text, as written;
 *   - no translation for the key: English;
 *   - a translation that is blank, or that names other fields than the English does: English, and a warning;
 *   - a lookup that throws: English, and a warning. A letter in English always beats no letter.
 *
 * TODAY the platform table is empty, so this returns the English words for every key and language: no recipient sees any
 * change. `lookup` is a parameter so a test can hand it Spanish words and prove each rule above.
 */
import type { TemplateWords } from "./templates";
import { platformTemplate } from "../../../shared/comms/defaults/templates";
import { spanishFor, translationProblems, type TemplateTranslation } from "../../../shared/comms/defaults/templatesEs";
import type { MailLanguage } from "../../../shared/mailLanguage";
import { isUneditedDefault, type WordsFields } from "./uneditedDefault";

/** Where a translation comes from: the platform's table by default; a test passes its own. May answer null, or throw. */
export type TranslationLookup = (templateKey: string, lang: Exclude<MailLanguage, "en">) => TemplateTranslation | null;

const platformLookup: TranslationLookup = (key) => spanishFor(key);

/**
 * The words to compose for `lang`.
 * @param live the words as `readLiveWords` answered them, or null for an editor's draft (`ctx.words`).
 * @param english the words a render would use with no language at all (the live words, or the draft).
 */
export function wordsForLanguage<W extends WordsFields>(input: {
  templateKey: string;
  lang: MailLanguage | null | undefined;
  live: Pick<TemplateWords, "source" | "subject" | "preheader" | "bodyMd"> | null;
  english: W;
  lookup?: TranslationLookup;
}): WordsFields | W {
  const { templateKey, lang, live, english } = input;
  if (!lang || lang === "en") return english;
  if (!live || !isUneditedDefault(live, platformTemplate(templateKey))) return english;
  try {
    const found = (input.lookup ?? platformLookup)(templateKey, lang);
    if (!found) return english;
    const problems = translationProblems(english, found);
    if (problems.length) {
      console.warn(`[comms] the ${lang} words for "${templateKey}" were not used (${problems.join("; ")}); the English was sent`);
      return english;
    }
    return { subject: found.subject, preheader: found.preheader, bodyMd: found.bodyMd };
  } catch (err) {
    console.warn(`[comms] the ${lang} words for "${templateKey}" could not be read; the English was sent`, err);
    return english;
  }
}
