/**
 * A PERSON'S OWN AGENT ASKS TO MOVE AN APPLICATION ON (the lead, 15 Dec 2026: "I want you to be able to move it. Can we
 * update the connector for you to be able to assist in this?"; the move itself is shared/moveOn.ts).
 *
 * The agent only ASKS. Rye's door rule stands (server/lib/applicantDoorGuard.ts: "every WRITE is a person's"), so the
 * connector writes nothing on an application:
 *   1. the agent reads what the move would do (`GET /api/governance/applications/:ref/move-on?to=`, which writes nothing);
 *   2. it files ONE waiting ask for that one application, naming the person and the letter in words;
 *   3. the member presses Yes in Your work. Their own session, never the connector, sends the move with the ask's id,
 *      ten seconds after the press so Undo can stop it, exactly as the board's move waits;
 *   4. the move route takes the ask only when it is the presser's own, waiting, for this application and this step,
 *      and the move still reads as the agent showed it (`moveOnEchoOf`). Then it moves, as today, and spends the ask.
 * A No sends nothing. Nothing reaches an applicant before the member's Yes.
 *
 * What the agent and the card read: a first name, the steps, the roles of the conversations marked done offline, the
 * role the new step's letter books, and the letter in words. No email address, no answers, no notes, no scores.
 * PURE: the words and the echo, said once for the route, the connector and the card.
 */
import type { TrackStage } from "./applicantOnboarding";
import type { MoveOnTarget } from "./moveOn";

/** What moving one application on would do, read fresh by the server for the person asking. */
export interface MoveOnPreview {
  ref: string;
  /** The applicant's first name, or null when none is stored. */
  first: string | null;
  from: TrackStage;
  to: MoveOnTarget;
  /** The roles of the conversations marked done offline, no scorecard, notes kept. */
  skipped: string[];
  /** A shortlist with no answer yet is recorded as yes. */
  shortlisted: boolean;
  /** The role whose conversation the new step's letter carries the booking link for, when there is one. */
  bookWith: string | null;
  /** The letter, in words: who gets which, and what it carries. */
  letter: string;
}

export const MOVE_ON_STEP_NAMES: Record<MoveOnTarget, string> = {
  references: "References and proposal",
  final_interview: "Final conversation",
};

const who = (first: string | null): string => first ?? "The applicant";

/** Which letter goes to whom, in one sentence. */
export function moveOnLetterWords(to: MoveOnTarget, first: string | null, bookWith: string | null): string {
  if (to === "references") {
    return bookWith
      ? `${who(first)} gets the References and proposal letter: it asks for their references and carries the booking link for the conversation with the ${bookWith} role.`
      : `${who(first)} gets the References and proposal letter: it asks for their references.`;
  }
  return bookWith
    ? `${who(first)} gets the Final conversation letter, with the booking link for the conversation with the ${bookWith} role, and that role is told.`
    : `${who(first)} gets the Final conversation letter, and the final-call role is told.`;
}

/** The ask's one line: whom it moves and where. */
export const moveOnAskSummary = (p: Pick<MoveOnPreview, "first" | "to">): string => `Move ${who(p.first)} on to ${MOVE_ON_STEP_NAMES[p.to]}`;

/** Everything the move does, in words, for the card and the agent alike. */
export function moveOnAskSays(p: MoveOnPreview): string {
  const parts: string[] = [];
  if (p.skipped.length) parts.push(`The conversation${p.skipped.length === 1 ? "" : "s"} with ${p.skipped.join(", ")} ${p.skipped.length === 1 ? "is" : "are"} marked done offline, with no scorecard and the notes kept.`);
  if (p.shortlisted) parts.push("The shortlist is answered yes.");
  parts.push(p.letter);
  parts.push("The letter cannot be taken back once it goes.");
  return parts.join(" ");
}

/**
 * What the ask is bound to: the move as the agent showed it. Read again at the member's Yes; any difference (a step
 * pressed meanwhile, a conversation done, another role to book) means the Yes would cover a move nobody was shown.
 */
export const moveOnEchoOf = (p: MoveOnPreview): Record<string, unknown> => ({
  move: "move_on",
  ref: p.ref,
  from: p.from,
  to: p.to,
  skipped: p.skipped,
  shortlisted: p.shortlisted,
  bookWith: p.bookWith,
});

/** The move route's refusals of an ask, and the connector's own words. */
export const MOVE_ON_ASK_WORDS = {
  notYours: "That ask is not yours, or it is no longer waiting. Ask your agent again.",
  changed: "This application has changed since your agent asked, so nothing was moved. Ask your agent again to see the move as it is now.",
  pressHere: "A move your agent asked for runs from its own Yes, on its card in Your work.",
  asked: (where: string) => `Nothing was moved and no letter went. This waits for the person who holds this agent to press Yes in the app, at ${where}. Their Yes moves it and sends the letter; a No sends nothing.`,
  closed: "Applicant data stays closed to agents until the Anchor records its approval of AI agents.",
  /** A move the person's agent makes on their quoted word (the lead, 15 Dec 2026, item 116). */
  shownNeeded: "A move through the person's agent carries what it showed them. Read the move again, show it, and send it with their quoted approval.",
  shownChanged: "This application has changed since the agent showed the move, so nothing was moved. Read it again and show the person the move as it is now.",
} as const;

/** The audit line a move through the person's agent leaves: what moved, and the approval as the agent quoted it. */
export function moveOnAgentAuditText(ref: string, to: string, approvedBy: string, approvalNote: string): string {
  return `A person's own agent moved ${ref} on to ${to}, on ${approvedBy}'s word as the agent quoted it: "${approvalNote}"`;
}
