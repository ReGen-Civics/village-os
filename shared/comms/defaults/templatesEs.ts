/**
 * THE PLATFORM'S SPANISH FOR ITS DEFAULT EMAILS (the email-words work, PR 1: the place it will live, still empty).
 *
 * A default email (`shared/comms/defaults/templates.ts`) is English. A village's own copy of it is its own words, in
 * whatever language the village wrote them. This table holds a platform translation for the DEFAULTS only, keyed by
 * template key, and it is used only where the recipient's language is Spanish AND the words about to be sent are still the
 * unedited default (`isUneditedDefault`, server/lib/comms/uneditedDefault.ts). Edited text always wins over a translation.
 *
 * NOTHING IS TRANSLATED YET. Both tables are empty, so a Spanish-language recipient reads exactly what an English one does,
 * which is what they read today. A later pull request adds entries here (marked `needs-native-review` in its fragment and
 * in the pull request); the English hash fixture (server/lib/comms/emailWords.english.hashes.json) holds the English still.
 *
 * THE RULES a translation answers to, checked by `translationProblems` at run time (the renderer falls back to English on
 * any of them) and by shared/comms/defaults/templatesEs.test.ts for every entry:
 *   - every `{{token}}` the English holds, and no other, with the same fields;
 *   - a subject and a body that are not blank;
 *   - the voice rules the English follows (the words test holds each entry to the voice check).
 *
 * Pure and isomorphic.
 */
import type { WhyKey } from "./templates";

/** The words of one email in Spanish: the same three fields a village edits. */
export interface TemplateTranslation {
  subject: string;
  preheader: string | null;
  bodyMd: string;
}

/** A platform translation per template key. A generic path's keys (a fork's own path) have none of their own yet. */
export const ES_TEMPLATES: Readonly<Record<string, TemplateTranslation>> = {};

/** The footer's reason line in Spanish, per reason. Empty: the footer is still English. */
export const ES_WHY_YOU_GOT_THIS: Readonly<Partial<Record<WhyKey, string>>> = {};

/** The platform's Spanish for a key, or null when there is none. */
export function spanishFor(templateKey: string): TemplateTranslation | null {
  return Object.prototype.hasOwnProperty.call(ES_TEMPLATES, templateKey) ? ES_TEMPLATES[templateKey] : null;
}

/** The merge fields a piece of text names, as a sorted list of distinct names: `{{person.firstName}}` gives `person.firstName`. */
export function tokensOf(text: string | null | undefined): string[] {
  const names = new Set<string>();
  for (const m of Array.from(String(text ?? "").matchAll(/\{\{\s*([^{}\s]+?)\s*\}\}/g))) names.add(m[1]);
  return Array.from(names).sort();
}

const fieldsOf = (w: { subject: string; preheader: string | null; bodyMd: string }): string[] => tokensOf(`${w.subject}\n${w.preheader ?? ""}\n${w.bodyMd}`);

/**
 * Every reason a translation may not stand in for an English default, as sentences naming the cause. Empty when it may.
 * The tokens must be the same set across the whole email (a language may move a field between subject and body).
 */
export function translationProblems(english: TemplateTranslation, spanish: TemplateTranslation | null | undefined): string[] {
  if (!spanish || typeof spanish !== "object") return ["there is no translation"];
  const problems: string[] = [];
  if (typeof spanish.subject !== "string" || !spanish.subject.trim()) problems.push("the subject is blank");
  if (typeof spanish.bodyMd !== "string" || !spanish.bodyMd.trim()) problems.push("the body is blank");
  if (spanish.preheader !== null && typeof spanish.preheader !== "string") problems.push("the preview line is not text");
  if (problems.length) return problems;
  const want = fieldsOf(english);
  const got = fieldsOf(spanish);
  const missing = want.filter((t) => !got.includes(t));
  const extra = got.filter((t) => !want.includes(t));
  if (missing.length) problems.push(`it leaves out ${missing.map((t) => `{{${t}}}`).join(", ")}`);
  if (extra.length) problems.push(`it adds ${extra.map((t) => `{{${t}}}`).join(", ")}, which the English does not hold`);
  return problems;
}
