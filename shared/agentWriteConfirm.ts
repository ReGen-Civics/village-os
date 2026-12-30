/**
 * A PERSON'S YES, PRESSED IN THE APP (30 Nov 2026; the coordinator's design on Rye's "Go with the rest of your
 * suggestions", answers 2 to 4).
 *
 * A write that carries an approval waits until the person who holds the agent presses Yes in the app on exactly what
 * will be written. The agent's confirm token is bound to that yes: its echo carries the waiting row's id, and the
 * second call spends it only when the holder has pressed Yes. So a token the agent minted can never also be the yes,
 * and the approval the agent types (`approvedBy`, `approvalNote`) stays its statement beside the person's press.
 *
 *   WHO PRESSES: the holder, and only the holder (answer 2): the person who gave the agent its access. Never through
 *   the connector or an agent token, and never an agent account.
 *   WHICH WRITES: every full-access write and every `accept_proposals` (full access), now; and the lead-approved
 *   writes while `LEAD_APPROVED_NEEDS_PRESS` is true (answer 3: Rye's answer sets it; until then, true).
 *   WHERE: Your work (`AGENT_CONFIRM_HREF`), counted in the review inbox with no applicant data, and the bell.
 *   HOW LONG: `YES_GOOD_FOR_MS`, an hour to press, and an hour from the press. A token is still ten minutes: after the
 *   press the agent asks again and its fresh token binds the same yes.
 */

/** Rye's answer sets this one switch: whether the lead-approved writes also wait for the holder's press. */
export const LEAD_APPROVED_NEEDS_PRESS = true;

/**
 * HOW LONG A YES LIVES (the coordinator, 30 Nov 2026): a waiting yes waits this long for the press, and a pressed yes
 * stays good this long FROM the press. The agent's confirm token lives ten minutes, so after the press it asks again
 * and gets a fresh token bound to the same yes (the row id rides in the echo). After this, the agent asks again.
 */
export const YES_GOOD_FOR_MS = 60 * 60 * 1000;

/** What kind of write waits for the press. */
/**
 * `move_on` (the lead, 15 Dec 2026; shared/moveOnAsk.ts): an application moved on to a later step. Its Yes is pressed on
 * its own card and runs the move from the person's own session; the agent never makes it, and the plain Yes refuses it.
 */
export const CONFIRM_KINDS = ["full_access", "lead_approved", "accept_proposals", "batch", "move_on"] as const;

/**
 * ONE YES FOR A BATCH (the lead, 8 Dec 2026: "Go with your suggestions", Option A). The connector's `admin_batch`
 * gathers several admin writes under ONE card: every write is checked before the person is asked and again before
 * any is made, the card lists each one in full, one press makes them in order, and the first refusal stops the rest.
 * Money, secrets, erasure, the veto, the agent accounts and the power list never reach it (the floor refuses them),
 * and a power-group write or an email send goes alone, through admin_request. Each write is recorded with this card's
 * id, who pressed it and when.
 */
export const BATCH_MIN = 2;
export const BATCH_MAX = 20;

/** One write on a card, shown in full: the agent's sentence, the platform's line, and exactly what is sent. */
export interface ConfirmWrite {
  method: string;
  path: string;
  summary: string;
  platformSays: string | null;
  body: unknown;
  agentSays: { by: string; note: string } | null;
}
export type ConfirmKind = (typeof CONFIRM_KINDS)[number];

/** A row's states. `waiting` is the only one the holder presses; `confirmed` is the only one a write spends. */
export const CONFIRM_STATES = ["waiting", "confirmed", "declined", "spent"] as const;
export type ConfirmState = (typeof CONFIRM_STATES)[number];

/** Where the holder presses Yes or No. */
export const AGENT_CONFIRM_HREF = "/governance/work#agent-confirmations";

/** One waiting yes, as the holder's own read gives it. Only the holder ever reads it. */
export interface AgentConfirmation {
  id: string;
  kind: ConfirmKind;
  tool: string;
  method: string | null;
  path: string | null;
  summary: string;
  platformSays: string | null;
  /** For a send: who it goes to and how many. For accept_proposals: the changes by code and summary. */
  detail: {
    recipients?: { to: string; count: number };
    items?: Array<{ code: string | null; summary: string }>;
    /** A power-group write (the lead, 1 Dec 2026; shared/agentPowerDoor.ts): which group, which powers, which person. */
    power?: { group: string; adds: string[]; removes: string[]; person: string | null; action: "add" | "remove" | null; sentence: string };
    /** Every write this yes covers, in the order it is made, with exactly what it sends (8 Dec 2026). */
    writes?: ConfirmWrite[];
    /** One application moved on (shared/moveOnAsk.ts): its first name, the steps, and everything the move does in words. */
    move?: { ref: string; first: string | null; from: string; to: "references" | "final_interview"; says: string };
  } | null;
  /** What the agent says was approved: its statement, never a fact. */
  agentSays: { by: string; note: string } | null;
  createdAt: string;
  expiresAt: string;
}

/** The most an approval card can hold, in bytes: its column takes 65,535 (0449), and what does not fit is refused in words. */
export const CONFIRM_DETAIL_MAX = 60_000;
export const detailTooLong = (detail: unknown): boolean => new TextEncoder().encode(JSON.stringify(detail ?? null)).length > CONFIRM_DETAIL_MAX;

export const AGENT_CONFIRM_WORDS = {
  tooLong: "This is too long for one approval card, so nothing was asked. Send it in smaller parts.",
  waiting: (where: string) => `Nothing was written. This waits for the person who holds this agent to press Yes in the app, at ${where}. When they have, call again with the same arguments and this confirmToken, or, if it has lapsed, call once without it for a fresh one.`,
  pressed: "The person who holds this agent has pressed Yes for exactly this. Call again with the same arguments and this confirmToken to make it. Nothing was written yet.",
  stillWaiting: "The person who holds this agent has not pressed Yes in the app yet, so nothing was written. Ask them to, then call again with the same token.",
  declined: "The person who holds this agent pressed No in the app, so nothing was written.",
  notAsked: "No yes was asked for this write, or it lapsed. Call again without confirmToken to ask for one. Nothing was written.",
  notWired: "This server cannot ask for a person's yes in the app, so nothing was written.",
  notYours: "Only the person who holds this agent presses Yes or No here.",
  personOnly: "A person presses Yes or No in the app, never an agent.",
  gone: "That yes is no longer waiting: it was pressed, or it lapsed after an hour.",
  batchAlone: "A power-group change or an email send goes alone, through admin_request, so the person reads it on its own card. Nothing was asked.",
  batchNoPress: "This write needs no press of its own, so it goes through admin_request. A batch carries only writes that wait for the person's yes, so each one's record names the card. Nothing was asked.",
  batchCampAlone: "The camp's set-up goes under its own yes: a batch that holds a write to the camp's desk holds only those and the camp's own switch. Send the others on their own. Nothing was asked.",
  batchSize: `Send between ${BATCH_MIN} and ${BATCH_MAX} writes. One write goes through admin_request.`,
} as const;
