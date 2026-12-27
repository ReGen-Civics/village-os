/**
 * LETTERS TO APPLICANTS THROUGH THE PERSON'S OWN AGENT (the lead, 24 Dec 2026: "You definitely need to be able to do
 * this for me from my account when I give you explicit permissions to do so!"). Pure: what a row is, what a row may
 * not do, and every word both sides say.
 *
 * The person names who and what. The agent shows every letter first and sends on the person's quoted yes
 * (server/lib/agentMcpLetters.ts, server/routes/agentApplicantLetters.ts, server/lib/applicantDoorGuard.ts).
 *
 *   reply       sends the letter and marks the application replied
 *   close       sends THIS letter in place of the standard no, and declines the application through the one decision path
 *
 * AN APPLICANT'S ADDRESS IS NEVER HERE. A view carries `mailbox`, a keyed fingerprint made anew by each server process,
 * so two rows to one person can be told apart from two people; the tool drops even that before it answers.
 *
 * WHICH REFERENCES: an outside applicant's application (op-), and a form somebody sent (sub-; the lead, 26 Dec 2026),
 * which takes a reply only, from whoever may write to it on its page (`mayWriteToForm`, shared/formLetter.ts). An
 * investor's form stays a person's. A member's application (sa-) joins at `isLetterRef`, the one place that says which
 * references a row may name, and marking somebody as answered outside the village joins at `AGENT_LETTER_ACTS`.
 */
import { kindOfRef } from "./applicationReview";
import { isFormRef } from "./formLetter";
import { APPLICANT_LETTER_LIMITS, APPLICANT_LETTER_WORDS } from "./applicantLetter";

export const AGENT_LETTER_ACTS = ["reply", "close"] as const;
export type AgentLetterAct = (typeof AGENT_LETTER_ACTS)[number];

/** The most rows one call takes. */
export const AGENT_LETTER_ROWS_MAX = 100;

/** The village's switch for this tool. */
export const AGENT_LETTERS_VARIABLE = "agents.send_applicant_letters";

/** One row as the person approved it, read and cleaned. */
export interface AgentLetterRow {
  ref: string;
  act: AgentLetterAct;
  subject: string;
  body: string;
}

/** Whether a row may name this reference. */
export function isLetterRef(ref: unknown): boolean {
  return kindOfRef(ref) === "open" || isFormRef(ref);
}

/** A slot named in square brackets, in English or Spanish. Any other use of square brackets is an ordinary sentence. */
const SQUARE_SLOT = /\[\s*(?:(?:your|the|their|applicant'?s?|su|tu|el|la)\s+)?(?:(?:first|last|full|given|family|role)[\s_-]*name|name|surname|role|(?:primer|segundo)\s+nombre|nombre(?:\s+(?:completo|del\s+rol|de\s+pila))?|apellidos?|rol)\s*\]/i;

/**
 * A slot nobody filled in, as it stands in the words, or null: anything in braces, a stray brace, or a square bracket
 * around a name or a role. A letter goes word for word, so the applicant would read "Hi {first name},". PURE.
 */
export function unfilledSlot(words: string): string | null {
  const found = /\{+[^{}]*\}+/.exec(words) ?? /[{}]/.exec(words) ?? SQUARE_SLOT.exec(words);
  return found ? found[0].replace(/\s+/g, " ").slice(0, 60) : null;
}

/** Read one row, or say what is wrong with it. PURE. */
export function readLetterRow(raw: unknown): { ok: true; value: AgentLetterRow } | { ok: false; error: string } {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const ref = typeof r.ref === "string" ? r.ref.trim() : "";
  if (!isLetterRef(ref)) return { ok: false, error: AGENT_LETTER_WORDS.ref };
  if (!(AGENT_LETTER_ACTS as readonly unknown[]).includes(r.act)) return { ok: false, error: AGENT_LETTER_WORDS.act };
  if (r.act === "close" && isFormRef(ref)) return { ok: false, error: AGENT_LETTER_WORDS.formReplyOnly };
  const subject = typeof r.subject === "string" ? r.subject.replace(/\s+/g, " ").trim() : "";
  const body = typeof r.body === "string" ? r.body.replace(/\r\n?/g, "\n").trim() : "";
  if (!subject || subject.length > APPLICANT_LETTER_LIMITS.subject) return { ok: false, error: APPLICANT_LETTER_WORDS.subject };
  if (!body || body.length > APPLICANT_LETTER_LIMITS.body) return { ok: false, error: APPLICANT_LETTER_WORDS.body };
  const slot = unfilledSlot(subject) ?? unfilledSlot(body);
  if (slot) return { ok: false, error: AGENT_LETTER_WORDS.placeholder(slot) };
  return { ok: true, value: { ref, act: r.act as AgentLetterAct, subject, body } };
}

/** Why a row the person may press cannot go as it stands. */
export const AGENT_LETTER_BLOCKS = ["no_address", "suppressed", "decided", "mail_not_ready", "already_sent", "tried_before"] as const;
export type AgentLetterBlock = (typeof AGENT_LETTER_BLOCKS)[number];

/** What the person should know before their yes, on a row that can go. */
export const AGENT_LETTER_FLAGS = ["no_first_name", "writes_in_spanish", "same_mailbox", "written_last_day", "replied_before", "form_replied_before", "form_answered"] as const;
export type AgentLetterFlag = (typeof AGENT_LETTER_FLAGS)[number];

/** Which answer a close gives now: our review's not-invited while it waits, the decision's own no after it. */
export type AgentCloseAs = "declined" | "not_invited";

/** One row as the village reads it for this person, before anything is done. */
export interface AgentLetterView {
  ref: string;
  act: AgentLetterAct;
  first: string | null;
  /** A keyed fingerprint of where the letter goes. Never the address, and never passed on to the agent. */
  mailbox: string | null;
  closesAs: AgentCloseAs | null;
  /** The sender line the post office uses now, or null when none is set. A letter carries no other reply address. */
  sender: string | null;
  /** The language kept on the application, or null when none is. It is the site's language they applied in, or what the
   * village knew of them then, or its default: the record does not say which, so nothing here says that they asked. */
  language: "en" | "es" | null;
  blocked: AgentLetterBlock | null;
  flags: Exclude<AgentLetterFlag, "same_mailbox" | "no_first_name" | "writes_in_spanish">[];
}

/**
 * What a yes is bound to for one row: who, what is done, where it goes, where answers go and the whole letter.
 *
 * A ROW WHOSE LETTER WAS ALREADY TRIED READS AS IT DID BEFORE, so the same yes can finish a batch that stopped part way:
 * that row is only ever left alone. The flags stay out for the same reason, because a letter sent by this batch changes
 * them. Every other difference is a change, and refuses.
 */
export const agentLetterEchoOf = (v: AgentLetterView, row: AgentLetterRow): Record<string, unknown> => ({
  letter: "agent_letter",
  ref: v.ref,
  act: v.act,
  first: v.first,
  mailbox: v.mailbox,
  closesAs: v.closesAs,
  sender: v.sender,
  language: v.language,
  blocked: v.blocked === "already_sent" || v.blocked === "tried_before" ? null : v.blocked,
  subject: row.subject,
  body: row.body,
});

/** The kept language as a person reads it. */
export const agentLetterLanguageWords = (l: AgentLetterView["language"]): string => (l === "es" ? "Spanish" : l === "en" ? "English" : "not kept on the application");

/** Who every letter comes from and where an answer lands, once for the batch. `address` is the sender's own. */
export const agentLetterMailWords = (from: string | null, address: string): string =>
  from ? `Each letter comes from ${from}. An answer goes to ${address || from}.` : "This village has set no sender, so no letter can go. An admin sets one in Admin, Email config.";

/** What became of one row once the person said yes. */
export const AGENT_LETTER_OUTCOMES = ["sent", "closed_and_sent", "closed_not_sent", "failed", "skipped", "not_tried", "unknown"] as const;
export type AgentLetterOutcome = (typeof AGENT_LETTER_OUTCOMES)[number];

export const AGENT_LETTER_BLOCK_WORDS: Record<AgentLetterBlock, string> = {
  no_address: "This application has no address to write to.",
  suppressed: "This person's address is on the list the village does not write to.",
  decided: "This application is already decided.",
  mail_not_ready: "This village cannot send email yet.",
  already_sent: "The village's mail record shows that this letter, or this application's closing letter, already went. Nothing more goes.",
  tried_before: "This letter was tried before and did not go. It is not tried again by itself. A person can write to them from the application's card.",
};

export const AGENT_LETTER_FLAG_WORDS: Record<AgentLetterFlag, string> = {
  no_first_name: "This application holds no first name, so check how the letter greets them.",
  writes_in_spanish: "The village writes to this person in Spanish.",
  same_mailbox: "Another row here goes to the same person.",
  written_last_day: "The village wrote to this person in the last 24 hours.",
  form_replied_before: "Somebody here already wrote to this person about this form. The letter still goes.",
  form_answered: "This form was already accepted or declined. The letter still goes, and changes nothing about that answer.",
  replied_before: "This application was already marked replied. The letter still goes.",
};

export const AGENT_LETTER_WORDS = {
  ref: "ref is an outside application's reference, op- and twenty characters, or a form's, sub- and the form's id. Members' applications (sa-) are not open to this tool yet.",
  formReplyOnly: "A form takes a reply only. Accepting or declining one is done on the forms desk.",
  formNotAllowed: "The person who holds this agent could not write to this form themselves, so their agent cannot.",
  investorForm: "An investor's form is answered by a person, from its card.",
  needsForms: "This agent was not given letters to people who sent a form. Its person connects it again and ticks 'Send your replies to the people who sent a form'.",
  needsApplicants: "This agent was not given letters to applicants. Its person connects it again and ticks 'Send your letters to the applicants you name'.",
  formMissing: "There is no form by that reference.",
  formOwn: "They sent this form themselves, so somebody else writes back.",
  formSent: "The letter went, and the form's card says who wrote.",
  formSentUnrecorded: "The letter went. Recording it on the form's card failed.",
  act: "act is reply or close.",
  placeholder: (found: string) => `The letter still holds ${found}. It goes word for word, so write the name or the role in full.`,
  off: "This village has switched off letters to applicants sent by a person's own agent.",
  connectorOnly: "This door is for a person's own agent. Write to them, or decide, from the application's card.",
  notAllowed: "The person who holds this agent could not do this themselves, so their agent cannot.",
  own: "Nobody writes to or decides their own application.",
  shownNeeded: "A letter through the person's agent carries what it showed them. Show it again, and send it with their quoted approval.",
  shownChanged: "This has changed since it was shown, so nothing was done. Show it to the person again as it is now.",
  tooMany: "That is a lot of letters in a few minutes. Wait a little and go on.",
  sentUnrecorded: "The letter went. Marking the application replied failed, so a person marks it on its card.",
  sent: "The letter went, and the application is marked replied.",
  closedAndSent: "The application is closed as declined, and this letter went in place of the standard one.",
  closedNotSent: "The application is closed as declined, and the letter did NOT go. A person can write to them from the application's card.",
  notSent: "The letter did not go, and nothing was marked.",
  unknown: "The village did not answer in time, so it is not known whether this went. Call again without confirmToken: a letter that went says so, and never goes twice.",
  notTried: "Not reached in this call. Nothing was sent or changed for this person. Call again with the same rows and the same confirmToken to go on.",
} as const;

/** The audit line each row leaves BEFORE it is done: what is about to be done, and the approval as the agent quoted it. Never a name or an address. */
export function agentLetterAuditText(ref: string, act: AgentLetterAct, approvedBy: string, approvalNote: string): string {
  const what: Record<AgentLetterAct, string> = {
    reply: `sending the person's letter to ${ref}`,
    close: `closing ${ref} as declined, with the person's own letter in place of the standard one`,
  };
  return `A person's own agent is ${what[act]}, on ${approvedBy}'s word as the agent quoted it: "${approvalNote}"`;
}

/** The second line, when a letter the first one names did not go. */
export const agentLetterNotSentText = (ref: string): string => `The letter to ${ref} through a person's own agent did not go.`;
