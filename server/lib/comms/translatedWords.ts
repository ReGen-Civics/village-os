/**
 * THE ONE DECISION OF A RENDER'S LANGUAGE (the email-words work, PR 1 and PR 2; docs/I18N.md, "Email words").
 *
 * `renderTemplate` reads the words a village would send (`readLiveWords`: its own row, else the platform default) and the
 * recipient's preferred language, and asks `decideWords` what to compose. The answer is a pair, `{ words, lang }`, made in this
 * one function and handed to every part of the email:
 *
 *   lang is "es" ONLY when the words composed are the platform's Spanish translation of this template: the recipient prefers
 *   Spanish, AND the words are still the platform default (`isUneditedDefault`), AND the platform has a Spanish translation of
 *   that key (`shared/comms/defaults/templatesEs.ts`), AND that translation is sound.
 *
 * Otherwise `lang` is "en" and the words are the English words, whatever the recipient prefers, so no mail is ever half
 * translated: the body, the footer's link, its reason line, the document's \`lang\` and every date and clock in a merge field
 * (\`MergeValues\`' \`{ localized }\`, resolved by \`composeEmail\`) all take this one \`lang\`, and none decides on its own.
 *
 * The English words come back in every other case, quietly and by design:
 *   - no language, or English: the words untouched (the same object);
 *   - an unsaved draft, a village's edited row, or an adopted older default: the village's own text, as written, in English;
 *   - no translation for the key: English;
 *   - a translation that is blank, or that names other fields than the English does: English, and a warning;
 *   - a lookup that throws: English, and a warning. A letter in English always beats no letter.
 *
 * TODAY the platform table is empty, so \`lang\` is "en" for every key and recipient: no recipient sees any change. \`lookup\` is a
 * parameter so a test can hand it Spanish words and prove each rule above.
 */
import type { TemplateWords } from "./templates";
import { platformTemplate } from "../../../shared/comms/defaults/templates";
import { spanishFor, translationProblems, type TemplateTranslation } from "../../../shared/comms/defaults/templatesEs";
import type { MailLanguage } from "../../../shared/mailLanguage";
import { isUneditedDefault, type WordsFields } from "./uneditedDefault";

/** Where a translation comes from: the platform's table by default; a test passes its own. May answer null, or throw. */
export type TranslationLookup = (templateKey: string, lang: Exclude<MailLanguage, "en">) => TemplateTranslation | null;

const platformLookup: TranslationLookup = (key) => spanishFor(key);

/** The words to compose and the language the WHOLE email is in: the one decision. */
export interface DecidedWords<W extends WordsFields> {
  words: WordsFields | W;
  lang: MailLanguage;
}

/**
 * Decide the words and the language of one render.
 * @param live the words as `readLiveWords` answered them, or null for an editor's draft (`ctx.words`).
 * @param english the words a render would use with no language at all (the live words, or the draft).
 */
export function decideWords<W extends WordsFields>(input: {
  templateKey: string;
  /** The recipient's preferred language. It never reaches the email on its own: only the decision does. */
  lang: MailLanguage | null | undefined;
  live: Pick<TemplateWords, "source" | "subject" | "preheader" | "bodyMd"> | null;
  english: W;
  lookup?: TranslationLookup;
}): DecidedWords<W> {
  const { templateKey, lang, live, english } = input;
  const inEnglish: DecidedWords<W> = { words: english, lang: "en" };
  if (!lang || lang === "en") return inEnglish;
  if (!live || !isUneditedDefault(live, platformTemplate(templateKey))) return inEnglish;
  try {
    const found = (input.lookup ?? platformLookup)(templateKey, lang);
    if (!found) return inEnglish;
    const problems = translationProblems(english, found);
    if (problems.length) {
      console.warn(`[comms] the ${lang} words for "${templateKey}" were not used (${problems.join("; ")}); the English was sent`);
      return inEnglish;
    }
    return { words: { subject: found.subject, preheader: found.preheader, bodyMd: found.bodyMd }, lang };
  } catch (err) {
    console.warn(`[comms] the ${lang} words for "${templateKey}" could not be read; the English was sent`, err);
    return inEnglish;
  }
}
