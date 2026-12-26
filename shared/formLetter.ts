/**
 * A PERSON'S OWN LETTER TO SOMEBODY WHO SENT A FORM (the lead, 24 Dec 2026, about people who propose a quest or write
 * through "Work with us": "Why isn't it set up that the application would give us the ability to connect with them?!").
 *
 * The same letter as to an application (shared/applicantLetter.ts): the same limits, the same press by a person, the same
 * post office and the same record that somebody wrote. Two things differ, and both live here: a form is named by its
 * card's ref (`sub-<id>`, shared/gateInbound.ts), and who may write.
 *
 * WHO MAY: whoever can both OPEN the form today and ANSWER it today, and nobody new.
 *   - opening it: the forms desk's own reader (`GET /api/admin/submissions`), which is where its words and address are;
 *   - answering it: `intake.moderate`, which accepting, declining and inviting ask;
 *   - an investor's form, as its tab on the Gate: an admin or a founder, a person.
 * Never the person who sent it, and never an agent account. A person's own agent sends that person's letters on their
 * quoted yes (shared/agentLetters.ts), asked the same rule, and never to an investor.
 *
 * PURE.
 */
import { adminsOnly, formIdOf, formRefOf, inboundTabOf } from "./gateInbound";
import { APPLICANT_LETTER_WORDS } from "./applicantLetter";
import type { LetterState } from "./letterAnswer";

/** What a reader brings to one form, each asked of the gate that already holds it. */
export interface FormWriter {
  /** The forms desk opens for them. */
  opens: boolean;
  /** They may answer forms (`intake.moderate`). */
  answers: boolean;
  /** An admin or a founder, a person (server/lib/voiceForViewer.ts). */
  adminOrFounder: boolean;
  userId: string;
}

/** Whether this person may write to whoever sent this form. */
export function mayWriteToForm(who: FormWriter, form: { type: string; userId: string | null }): boolean {
  if (!who.opens || !who.answers || form.userId === who.userId) return false;
  const tab = inboundTabOf(form.type);
  return !(tab && adminsOnly(tab)) || who.adminOrFounder;
}

/** The post office's key for one such letter. The story finds it by the form's prefix (`letterKindOf` reads "personal"). */
export const formLetterKey = (id: string, nonce: string): string => `form:${formRefOf(id)}:personal:${nonce}`;

/** The letter's place in the review's record, from the key's last part: never longer than the column holds. */
export const formLetterNonce = (raw: string): string => raw.replace(/[^A-Za-z0-9_-]/g, "").slice(-32);

export const isFormRef = (ref: unknown): boolean => formIdOf(ref) !== null;

/** That somebody here wrote back: when, their first name, and what became of the letter. */
export interface FormReply {
  at: string;
  by: string | null;
  letter: LetterState;
}

/** `GET /api/admin/submissions/letters`: by form id, whether this reader may write to them and the last letter written. */
export interface FormLettersRead {
  mayWrite: string[];
  replies: Record<string, FormReply>;
}

export const FORM_LETTER_WORDS = {
  nonce: APPLICANT_LETTER_WORDS.nonce,
  notAllowed: "Letters to people who sent a form are written by whoever can open that form and answer it.",
  noAddress: "This form has no address to write to.",
  own: "You sent this form, so somebody else writes to you.",
} as const;
