/**
 * ONE APPLICANT'S WHOLE STORY, IN ORDER (the lead, 30 Nov 2026: "make sure we can see, track, interact, and engage
 * with applications and applicants in an easy way and track every point of interaction in this process").
 *
 * His rulings on it, accepted as written:
 *   - the timeline is seen by the same people who see the card today; no new power;
 *   - it holds only what the platform itself records (submitted, edited, replied, booked, voted, commented, moved,
 *     letter sent or queued, decided, and the like); no email-open tracking.
 *
 * The contract, read by both sides. The server reads what is already recorded (server/lib/applicantTimeline.ts) and
 * sends typed events; the client says each one in words (client/src/components/admin/gate/CardTimeline.tsx), keyed by
 * `TimelineEvent` so an event added here cannot render as an empty line.
 *
 * NEVER IN IT: a score, a level, a gut answer, a scorecard's words, a reference's contact or notes, a conversation
 * note's words, a recusal's reason, an objection's reason. The timeline says that something happened, who did it and
 * when; the content stays behind the doors that already guard it. No software ranks or judges anyone here.
 */
import type { SkippableStep } from "./openProposalDecide";
import type { LetterState, LetterAnswer } from "./letterAnswer";
import type { CalendarFlag } from "./calendarBooking";

export const TIMELINE_EVENTS = [
  "submitted",
  "confirmed",
  "first_reply",
  "answered_outside",
  "invited",
  "not_invited",
  "conversation_opened",
  "conversation_booked",
  "calendar_booked",
  "calendar_rescheduled",
  "calendar_cancelled",
  "conversation_written",
  "conversation_skipped",
  "conversations_done",
  "no_conversations",
  "stepped_out",
  "conversation_note",
  "shortlisted",
  "not_shortlisted",
  "shortlist_reopened",
  "references_asked",
  "references_given",
  "reference_claimed",
  "reference_followed_up",
  "refined",
  "sent_to_circle",
  "put_to_vote",
  "consent_asked",
  "consented",
  "objected",
  "terms_offered",
  "terms_answered",
  "start_now",
  "adopted",
  "seat_began",
  "declined",
  "withdrawn",
  "closed_quietly",
  "invitation_made",
  "invitation_used",
  "invitation_remade",
  "applied_as_member",
  "came_by_proposal",
  "wrote_letter",
  "letter",
  "voted",
  "vote_changed",
  "vote_withdrawn",
  "commented",
  "guide_helped",
  "comment_removed",
  "note_removed",
  "cleared",
  // Moved on, done offline (the lead, 11 Dec 2026): who moved it to which stage, and the stages marked done offline.
  "moved_offline",
  "offline_undone",
  // Moved on to a later step with its letter (14 Dec 2026, shared/moveOn.ts), and each conversation it marked done offline.
  "moved_on",
  "conversation_offline",
] as const;
export type TimelineEvent = (typeof TIMELINE_EVENTS)[number];

/** Who acted: the applicant, a named person of the village, the village's own process, or nobody the record names. */
export type TimelineActor = "applicant" | "person" | "system" | "unknown";

/** The letters an applicant is sent, by the part of the key that names them (`open-proposal:<id>:<part>`). */
export const LETTER_KINDS = ["personal", "confirm", "again", "status", "first_reply", "conversation", "consent", "terms", "references", "stage", "nudge", "to_circle_ready", "invited", "not_invited", "declined", "adopted", "closed", "other"] as const;
export type LetterKind = (typeof LETTER_KINDS)[number];

export interface TimelineEntry {
  /** ISO time. */
  at: string;
  event: TimelineEvent;
  actor: TimelineActor;
  /** The person's first name when `actor` is "person" and the record names them; null otherwise. */
  by: string | null;
  /** A conversation's place in order (1, 2, ...), when the event is about one. */
  n?: number;
  /** The role a conversation is held with, or the role an invitation was made under. */
  role?: string;
  /** A booked conversation's own time (ISO), beside `at`, the time it was recorded. */
  when?: string;
  /** The day a person was answered outside the village's own mail (YYYY-MM-DD), as it was said. */
  day?: string;
  /** How many: references given. Never a count of applicants or of votes. */
  count?: number;
  /** A vote's direction (only to the readers who see vote totals). */
  vote?: "up" | "down";
  /** A letter's kind and what became of it (shared/letterAnswer.ts). */
  letter?: LetterKind;
  letterState?: LetterState;
  letterWhy?: LetterAnswer["why"];
  /** The stage a stage letter belongs to (`references`, `final_interview`, `agreement`). */
  stage?: string;
  /** Why a booking from the calendar was flagged, never silently taken (shared/calendarBooking.ts). */
  flag?: CalendarFlag;
  /** An acceptance before every step (the lead, 30 Nov 2026): which were skipped (shared/openProposalDecide.ts). */
  skipped?: SkippableStep[];
  /** An act a person approved from the guide's card (`guide_helped`): which act (shared/guideActs.ts, `GuideActKind`). */
  act?: string;
  /** The guide's name when that act was approved, as the village named her that day. */
  guide?: string;
  /** An offline move: the stages it marked done offline, in order (TRACK keys). */
  stages?: string[];
  /** A move the person's own agent made on their word: who the agent says approved it, and their words as it quoted them. */
  agent?: { approvedBy: string; note: string };
  /** The same person's other application, by its ref: the member application an open proposal led to, or the open proposal a member arrived by. */
  other?: string;
}

export interface ApplicantTimeline {
  ref: string;
  /** The applicant's first name, or null when it was taken off. */
  first: string | null;
  entries: TimelineEntry[];
}

/** The letter kind a key's tail names. PURE. */
export function letterKindOf(key: string): { kind: LetterKind; stage?: string } {
  const tail = key.split(":").slice(2);
  const head = tail[0] ?? "";
  if (head === "update") {
    const k = tail[1] ?? "";
    return (LETTER_KINDS as readonly string[]).includes(k) ? { kind: k as LetterKind } : { kind: "other" };
  }
  if (head === "stage") return { kind: "stage", ...(tail[1] ? { stage: tail[1] } : {}) };
  if (head === "confirm" || head === "confirm-again") return { kind: "confirm" };
  if (head === "to-circle-ready") return { kind: "to_circle_ready" };
  if (head === "not-invited") return { kind: "not_invited" };
  return (LETTER_KINDS as readonly string[]).includes(head) ? { kind: head as LetterKind } : { kind: "other" };
}

/**
 * In time order, TO THE SECOND; entries in the same second keep the order they were given in. PURE; returns a new array.
 *
 * Why the second: some records keep whole seconds and MySQL rounds a fraction to the nearest (the application's own row,
 * the post office's letters), while the review's steps keep milliseconds. A letter written 17 ms after the act that sent
 * it can therefore read a fraction of a second BEFORE it. A rounded time is never earlier than the act's own second, so
 * comparing whole seconds and giving the acts before the letters they cause keeps every story in its true order.
 */
export function inOrder(entries: readonly TimelineEntry[]): TimelineEntry[] {
  const sec = (e: TimelineEntry) => Math.floor(Date.parse(e.at) / 1000);
  return entries.map((e, i) => ({ e, i })).sort((a, b) => sec(a.e) - sec(b.e) || a.i - b.i).map((x) => x.e);
}
