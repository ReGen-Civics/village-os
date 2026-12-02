/**
 * A YES TO LETTERS ON THE ROLE PROPOSAL FORM (the lead, 1 Dec 2026): one tick, unticked, on the full application and
 * on "Start a conversation". Ticked, the address said yes to the village's letters; unticked, nothing is recorded and
 * nothing else changes. It never blocks sending the proposal.
 *
 * The words are a village setting (`proposals.letters_tick`), with the lead's sentence as the platform's default. The
 * form shows that default in the reader's language, and a village's own words as they wrote them. The server, never
 * the form, writes what was agreed to onto the proposal: the setting's words, the reader's language, and when. The yes
 * itself is recorded against the address only once the address is confirmed (server/lib/applicantLettersYes.ts),
 * through the same answer the post office reads for every letter, so the count and the stop link work as they always
 * did.
 *
 * Pure and isomorphic.
 */
import { isApplicantLanguage, type ApplicantLanguage } from "./applicantWords";

/** The setting that holds the tick's words. */
export const LETTERS_TICK_VARIABLE = "proposals.letters_tick";

/** The platform's words for the tick, as the lead wrote them. A village may reword it. */
export const LETTERS_TICK_DEFAULT = "Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time.";

/** The longest a village's own words may be. */
export const LETTERS_TICK_MAX = 240;

/** What a ticked box agreed to, kept on the proposal. */
export interface LettersYes {
  /** The words the form showed, as the setting held them when the proposal was sent. */
  words: string;
  /** The language the form was read in: the platform's default words were shown translated into it. */
  locale: ApplicantLanguage;
  /** When the proposal was sent, ISO. */
  at: string;
}

/** The setting's words, or the platform's when it is empty. */
export function lettersTickWords(setting: unknown): string {
  const v = typeof setting === "string" ? setting.trim() : "";
  return v ? v.slice(0, LETTERS_TICK_MAX) : LETTERS_TICK_DEFAULT;
}

/** The yes a sent form carries: only a tick that is exactly `true`. Anything else records nothing. */
export function lettersYesFrom(sent: unknown, words: string, locale: unknown, at: Date): LettersYes | null {
  if (sent !== true) return null;
  return { words: lettersTickWords(words), locale: isApplicantLanguage(locale) ? locale : "en", at: at.toISOString() };
}

/** A stored yes, or null. Never throws. */
export function lettersYesOf(raw: unknown): LettersYes | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || typeof o.words !== "string" || !o.words.trim() || typeof o.at !== "string" || !Number.isFinite(Date.parse(o.at))) return null;
  return { words: o.words.slice(0, LETTERS_TICK_MAX), locale: isApplicantLanguage(o.locale) ? o.locale : "en", at: o.at };
}
