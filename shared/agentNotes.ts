/**
 * A CONVERSATION'S NOTES, ADDED THROUGH THE PERSON'S OWN AGENT (the lead, 15 Dec 2026, items 116, 121 to 123; the
 * lane's own person approved the connector on 16 Dec 2026: "YEs to them all you have permission to make a connector for
 * these three").
 *
 * A person who may add notes to one conversation of an application may have their own agent add them, on their word
 * quoted from the chat. Two kinds:
 *
 *   notes       the agent's cleaned notes of the conversation, kept as a written note. They may carry the agent's read
 *               of the person's fit for the role (item 121: "yes though not dogmatically ... humans will always make the
 *               final judge anyway"), marked as the agent's. The people who hold the conversation edit them and decide.
 *   transcript  the conversation's whole text, kept privately beside the notes as a file, read by the same people.
 *
 * Each one opens with a line saying it came through the person's agent and on whose quoted word, so nobody reads it as
 * a person's own writing. The applicant reads none of it, as with every conversation note.
 */
import { CONVERSATION_NOTE_MAX } from "./conversationNotes";
import { WHOLE_CALL_MAX } from "./wholeCall";

export const AGENT_NOTE_KINDS = ["notes", "transcript"] as const;
export type AgentNoteKind = (typeof AGENT_NOTE_KINDS)[number];

export function isAgentNoteKind(v: unknown): v is AgentNoteKind {
  return typeof v === "string" && (AGENT_NOTE_KINDS as readonly string[]).includes(v);
}

/** The room the opening line takes inside a written note: who approved it (200) and their words (1200), and the sentence around them. */
const HEADER_ROOM = 2000;

/** The longest cleaned notes the agent may send: a written note's own limit, less the opening line. */
export const AGENT_NOTES_MAX = CONVERSATION_NOTE_MAX - HEADER_ROOM;

/**
 * The longest transcript: as long as anything a person may paste (shared/wholeCall.ts; it was 150,000). An hour of
 * conversation is about 9,000 to 10,000 spoken words, about 60,000 characters with speakers' names and times, so three
 * hours fit, and the whole call stays well inside the server's 1 MB limit on a request.
 */
export const AGENT_TRANSCRIPT_MAX = WHOLE_CALL_MAX;

export const agentNoteMax = (kind: AgentNoteKind): number => (kind === "transcript" ? AGENT_TRANSCRIPT_MAX : AGENT_NOTES_MAX);

/** The body as the agent sent it: trimmed, inside its kind's limit. */
export function readAgentNoteBody(kind: AgentNoteKind, raw: unknown): { ok: true; body: string } | { ok: false; error: "empty" | "too_long" } {
  const body = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "";
  if (!body) return { ok: false, error: "empty" };
  if (body.length > agentNoteMax(kind)) return { ok: false, error: "too_long" };
  return { ok: true, body };
}

/** The line every note or transcript from an agent opens with. */
export function agentNoteHeader(kind: AgentNoteKind, approvedBy: string, approvalNote: string): string {
  return kind === "transcript"
    ? `Transcript added by ${approvedBy}'s own agent, on their word as the agent quoted it: "${approvalNote}". Check it against the conversation.`
    : `Drafted by ${approvedBy}'s own agent, on their word as the agent quoted it: "${approvalNote}". Check it and change what is wrong. Any read of fit for the role below is the agent's own; the people who hold this conversation make every judgement.`;
}

/** The name a transcript from an agent is kept under. */
export const AGENT_TRANSCRIPT_NAME = "Transcript, added through the agent.txt";

export const AGENT_NOTES_WORDS = {
  kind: "kind is notes (the agent's cleaned notes, kept as a written note for the person to check) or transcript (the whole text, kept privately beside the notes).",
  empty: "There is nothing to add: body is empty.",
  tooLong: (kind: AgentNoteKind) => `body is longer than ${agentNoteMax(kind).toLocaleString("en")} characters, the limit for ${kind === "transcript" ? "a transcript" : "notes"}.`,
} as const;

/** The audit line a note from an agent leaves: what was added where, and the approval as the agent quoted it. */
export function agentNoteAuditText(ref: string, position: number, kind: AgentNoteKind, approvedBy: string, approvalNote: string): string {
  return `A person's own agent added ${kind === "transcript" ? "a transcript" : "notes"} to conversation ${position} of ${ref}, on ${approvedBy}'s word as the agent quoted it: "${approvalNote}"`;
}

// ── What the agent reads of the conversations ───────────────────────────────

/** One conversation of an application, as a person's own agent reads it: never a note's words, an answer or a score. */
export interface AgentConversationRow {
  id: number;
  position: number;
  role: string | null;
  final: boolean;
  state: string;
  bookedAt: string | null;
  heldAt: string | null;
  /** How many notes and files it holds. */
  notes: number;
  /** Whether notes can be added now: it is open or held, and the application is not decided. */
  mayAddNotes: boolean;
}

export interface AgentConversations {
  ref: string;
  first: string | null;
  conversations: AgentConversationRow[];
}
