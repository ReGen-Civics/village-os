/**
 * A PERSON'S OWN LETTER TO SOMEBODY PROPOSING (the lead, 30 Nov 2026: "Write to <name>" from the Gate card). The team
 * writes in its own words; the village's post office sends it, in the village's frame, with the link to the person's
 * page; the review records who wrote and when, and the story says so. The words themselves stay in the post office:
 * the story says that a letter was written, by whom and what became of it, never what it said.
 *
 * Pure: the limits, the reading of a press, and the key the post office files it under.
 */

export const APPLICANT_LETTER_LIMITS = { subject: 140, body: 5000 } as const;

/** One press of Send, read. `nonce` is chosen once per letter by the page, so a second press of the same letter sends nothing. */
export interface ApplicantLetterIn {
  subject: string;
  body: string;
  nonce: string;
}

export type ApplicantLetterProblem = "subject" | "body" | "nonce";

/** Read a press, or say which part is missing. PURE. */
export function readApplicantLetter(raw: unknown): { ok: true; value: ApplicantLetterIn } | { ok: false; problem: ApplicantLetterProblem } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const subject = typeof r.subject === "string" ? r.subject.replace(/\s+/g, " ").trim() : "";
  const body = typeof r.body === "string" ? r.body.replace(/\r\n?/g, "\n").trim() : "";
  const nonce = typeof r.nonce === "string" ? r.nonce.trim() : "";
  if (!subject || subject.length > APPLICANT_LETTER_LIMITS.subject) return { ok: false, problem: "subject" };
  if (!body || body.length > APPLICANT_LETTER_LIMITS.body) return { ok: false, problem: "body" };
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(nonce)) return { ok: false, problem: "nonce" };
  return { ok: true, value: { subject, body, nonce } };
}

/** The post office's key for one such letter: the story finds it there by the proposal's prefix. */
export const applicantLetterKey = (ref: string, nonce: string): string => `open-proposal:${ref}:personal:${nonce}`;

/** What the page says when a press is refused, by its part. */
export const APPLICANT_LETTER_WORDS = {
  subject: `Give the letter a subject, up to ${APPLICANT_LETTER_LIMITS.subject} characters.`,
  body: `Write the letter, up to ${APPLICANT_LETTER_LIMITS.body} characters.`,
  nonce: "That letter could not be read. Open the box again and send it once more.",
  notAllowed: "Letters to people proposing are written by the role that welcomes people, or by the holders of the power to fill roles.",
  noAddress: "This proposal has no address to write to.",
  own: "You cannot write to your own proposal from here.",
} as const satisfies Record<ApplicantLetterProblem | "notAllowed" | "noAddress" | "own", string>;
