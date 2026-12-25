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
 *   mark_only   sends nothing, and records that the person was answered outside the village, and on which day
 *
 * AN ADDRESS IS NEVER HERE. A view carries `mailbox`, a keyed fingerprint made anew by each server process, so two rows
 * to one person can be told apart from two people; the tool drops even that before it answers.
 *
 * WHICH REFERENCES: an outside applicant's (op-) and a member's application (sa-). A submitted form's (sub-) joins when
 * its own letters are built: `letterRefKind` is the one place that says which references a row may name.
 */
import { kindOfRef, type ApplicationKind } from "./applicationReview";
import { APPLICANT_LETTER_LIMITS, APPLICANT_LETTER_WORDS } from "./applicantLetter";

export const AGENT_LETTER_ACTS = ["reply", "close", "mark_only"] as const;
export type AgentLetterAct = (typeof AGENT_LETTER_ACTS)[number];

/** The most rows one call takes. */
export const AGENT_LETTER_ROWS_MAX = 100;

/** The village's switch for this tool. */
export const AGENT_LETTERS_VARIABLE = "agents.send_applicant_letters";

/** One row as the person approved it, read and cleaned. `on` is mark_only's day alone; the words are the other two's. */
export interface AgentLetterRow {
  ref: string;
  act: AgentLetterAct;
  subject: string | null;
  body: string | null;
  on: string | null;
}

/** The kind of a reference a row may name, or null. A submitted form (sub-) is refused until its letters are built. */
export function letterRefKind(ref: unknown): ApplicationKind | null {
  return kindOfRef(ref);
}

/** A real day written YYYY-MM-DD, or null. */
export function readLetterDay(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

/** Read one row, or say what is wrong with it. PURE. */
export function readLetterRow(raw: unknown): { ok: true; value: AgentLetterRow } | { ok: false; error: string } {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const ref = typeof r.ref === "string" ? r.ref.trim() : "";
  if (!letterRefKind(ref)) return { ok: false, error: AGENT_LETTER_WORDS.ref };
  if (!(AGENT_LETTER_ACTS as readonly unknown[]).includes(r.act)) return { ok: false, error: AGENT_LETTER_WORDS.act };
  const act = r.act as AgentLetterAct;
  const given = (v: unknown) => v !== undefined && v !== null && v !== "";
  if (act === "mark_only") {
    if (given(r.subject) || given(r.body)) return { ok: false, error: AGENT_LETTER_WORDS.markHasWords };
    const on = readLetterDay(r.on);
    return on ? { ok: true, value: { ref, act, subject: null, body: null, on } } : { ok: false, error: AGENT_LETTER_WORDS.on };
  }
  if (given(r.on)) return { ok: false, error: AGENT_LETTER_WORDS.onOnlyMark };
  const subject = typeof r.subject === "string" ? r.subject.replace(/\s+/g, " ").trim() : "";
  const body = typeof r.body === "string" ? r.body.replace(/\r\n?/g, "\n").trim() : "";
  if (!subject || subject.length > APPLICANT_LETTER_LIMITS.subject) return { ok: false, error: APPLICANT_LETTER_WORDS.subject };
  if (!body || body.length > APPLICANT_LETTER_LIMITS.body) return { ok: false, error: APPLICANT_LETTER_WORDS.body };
  return { ok: true, value: { ref, act, subject, body, on: null } };
}

/** Why a row the person may press cannot go as it stands. */
export const AGENT_LETTER_BLOCKS = ["no_address", "suppressed", "decided", "mail_not_ready", "already_sent", "tried_before", "already_replied", "no_close_here", "no_record_here", "day"] as const;
export type AgentLetterBlock = (typeof AGENT_LETTER_BLOCKS)[number];

/** What the person should know before their yes, on a row that can go. */
export const AGENT_LETTER_FLAGS = ["same_mailbox", "written_last_day", "replied_before"] as const;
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
  blocked: AgentLetterBlock | null;
  flags: Exclude<AgentLetterFlag, "same_mailbox">[];
}

/**
 * What a yes is bound to for one row: who, what is done, where it goes and the whole letter. The flags stay out of it:
 * a letter to somebody with two applications would change the second row's "written to" while the batch is going.
 */
export const agentLetterEchoOf = (v: AgentLetterView, row: AgentLetterRow): Record<string, unknown> => ({
  letter: "agent_letter",
  ref: v.ref,
  act: v.act,
  first: v.first,
  mailbox: v.mailbox,
  closesAs: v.closesAs,
  blocked: v.blocked,
  subject: row.subject,
  body: row.body,
  on: row.on,
});

/** What became of one row once the person said yes. */
export const AGENT_LETTER_OUTCOMES = ["sent", "marked", "closed_and_sent", "closed_not_sent", "failed", "skipped", "not_tried", "unknown"] as const;
export type AgentLetterOutcome = (typeof AGENT_LETTER_OUTCOMES)[number];

export const AGENT_LETTER_BLOCK_WORDS: Record<AgentLetterBlock, string> = {
  no_address: "This application has no address to write to.",
  suppressed: "This person's address is on the list the village does not write to.",
  decided: "This application is already decided.",
  mail_not_ready: "This village cannot send email yet.",
  already_sent: "This same letter already went to this person, so it does not go again.",
  tried_before: "This same letter was tried before and did not go. It is not tried again by itself. A person can write to them from the application's card.",
  already_replied: "This application is already marked replied.",
  no_close_here: "A member's own application has no decline to press. It ends by an acceptance, a village vote or its own withdrawal.",
  no_record_here: "This application keeps no record of a reply, so there is nothing to mark.",
  day: "The day they were answered is between the day they applied and today.",
};

export const AGENT_LETTER_FLAG_WORDS: Record<AgentLetterFlag, string> = {
  same_mailbox: "Another row here goes to the same person.",
  written_last_day: "The village wrote to this person in the last 24 hours.",
  replied_before: "This application was already marked replied. The letter still goes.",
};

export const AGENT_LETTER_WORDS = {
  ref: "ref is one application's reference: op- and twenty characters, or a member's application, sa-. Submitted forms (sub-) are not open to this tool yet.",
  act: "act is reply, close or mark_only.",
  on: "mark_only needs on, the day the person was answered, as YYYY-MM-DD.",
  onOnlyMark: "on belongs to mark_only alone.",
  markHasWords: "mark_only sends nothing, so it takes no subject and no body.",
  off: "This village has switched off letters to applicants sent by a person's own agent.",
  connectorOnly: "This door is for a person's own agent. Write to them, or decide, from the application's card.",
  notAllowed: "The person who holds this agent could not do this themselves, so their agent cannot.",
  own: "Nobody writes to or decides their own application.",
  shownNeeded: "A letter through the person's agent carries what it showed them. Show it again, and send it with their quoted approval.",
  shownChanged: "This has changed since it was shown, so nothing was done. Show it to the person again as it is now.",
  tooMany: "That is a lot of letters in a few minutes. Wait a little and go on.",
  sent: "The letter went, and the application is marked replied.",
  sentUnmarked: "The letter went. This application keeps no record of a reply.",
  marked: "Nothing was sent. The application is marked replied, as answered outside the village.",
  closedAndSent: "The application is closed as declined, and this letter went in place of the standard one.",
  closedNotSent: "The application is closed as declined, and the letter did NOT go. A person can write to them from the application's card.",
  notSent: "The letter did not go, and nothing was marked.",
  unknown: "The village did not answer in time, so it is not known whether this went. Call again without confirmToken: a letter that went says so, and never goes twice.",
  notTried: "Not reached in this call. Nothing was sent or changed for this person. Call again with the rows that are left.",
} as const;

/** The audit line each row leaves BEFORE it is done: what is about to be done, and the approval as the agent quoted it. Never a name or an address. */
export function agentLetterAuditText(ref: string, act: AgentLetterAct, on: string | null, approvedBy: string, approvalNote: string): string {
  const what: Record<AgentLetterAct, string> = {
    reply: `sending the person's letter to ${ref}`,
    close: `closing ${ref} as declined, with the person's own letter in place of the standard one`,
    mark_only: `marking ${ref} as answered outside the village${on ? ` on ${on}` : ""}, and sending nothing`,
  };
  return `A person's own agent is ${what[act]}, on ${approvedBy}'s word as the agent quoted it: "${approvalNote}"`;
}

/** The second line, when a letter the first one names did not go. */
export const agentLetterNotSentText = (ref: string): string => `The letter to ${ref} through a person's own agent did not go.`;
