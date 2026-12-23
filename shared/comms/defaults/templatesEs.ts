/**
 * THE PLATFORM'S SPANISH FOR ITS DEFAULT EMAILS (the email-words work: PR 1 made the place, PR 3 onward fills it, group by group).
 *
 * A default email (`shared/comms/defaults/templates.ts`) is English. A village's own copy of it is its own words, in
 * whatever language the village wrote them. This table holds a platform translation for the DEFAULTS only, keyed by
 * template key, and it is used only where the recipient's language is Spanish AND the words about to be sent are still the
 * unedited default (`isUneditedDefault`, server/lib/comms/uneditedDefault.ts). Edited text always wins over a translation.
 *
 * WHAT IS TRANSLATED. The table is the union of one file per group of templates, each written in the site's own Spanish vocabulary and
 * marked `needs-native-review`: group 1 (the gathering and time-vote emails) is esGatherings.ts; group 2 (the resident, steward and
 * prosperity paths) is esPaths.ts; group 4 (the new-member, joining and letters-confirmation emails) is esMembers.ts; group 3 (the investor path, a
 * fork's generic path steps, the step-up email and the investor packet) is esInvestors.ts, whose generic steps are kept under
 * `path.<custom>.<step>` and found by `spanishFor`. `letter.layout` (three fields and no
 * words of the platform's: a letter's words are its author's) is deliberately left without Spanish. A template with no entry here is sent in English to every reader, as
 * before. The English hash fixture (server/lib/comms/emailWords.english.hashes.json) holds the English, and
 * emailWords.spanish.hashes.json holds what a Spanish reader gets from each translated template.
 *
 * THE RULES a translation answers to, checked by `translationProblems` at run time (the renderer falls back to English on
 * any of them) and by shared/comms/defaults/templatesEs.test.ts for every entry:
 *   - every `{{token}}` the English holds, and no other, with the same fields;
 *   - a subject and a body that are not blank;
 *   - the voice rules the English follows (the words test holds each entry to the voice check).
 *
 * Pure and isomorphic.
 */

import { ES_GATHERINGS } from "./esGatherings";
import { ES_INVESTORS } from "./esInvestors";
import { defaultTemplate } from "./templates";
import { ES_MEMBERS } from "./esMembers";
import { ES_PATHS } from "./esPaths";

/** The words of one email in Spanish: the same three fields a village edits. */
export interface TemplateTranslation {
  subject: string;
  preheader: string | null;
  bodyMd: string;
}

/** A platform translation per template key. A generic path's keys (a fork's own path) have none of their own yet. */
export const ES_TEMPLATES: Readonly<Record<string, TemplateTranslation>> = { ...ES_GATHERINGS, ...ES_PATHS, ...ES_MEMBERS, ...ES_INVESTORS };

/** A path a fork adds of its own gets five generic emails (`genericPathTemplate`); their Spanish is kept under `path.<custom>.<step>`. */
const GENERIC_PATH_KEY = /^path\.([a-z0-9][a-z0-9-]{0,62})\.(welcome|first_step|meet_us|stories|check_in)$/;

/** The platform's Spanish for a key, or null when there is none. A fork's own path takes the generic steps' Spanish. */
export function spanishFor(templateKey: string): TemplateTranslation | null {
  const own = (k: string) => (Object.prototype.hasOwnProperty.call(ES_TEMPLATES, k) ? ES_TEMPLATES[k] : null);
  const direct = own(templateKey);
  if (direct) return direct;
  const generic = defaultTemplate(templateKey) ? null : String(templateKey ?? "").match(GENERIC_PATH_KEY);
  return generic ? own(`path.<custom>.${generic[2]}`) : null;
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
