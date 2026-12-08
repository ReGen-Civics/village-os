/**
 * A CIRCLE CONSENTS BETWEEN MEETINGS (the lead, 30 Nov 2026). The part with no
 * database and no request in it: the answers, the clock, what "reached" means,
 * the outcome, the record the Hub reads, and every sentence. The design is
 * docs/CIRCLE_CONSENT_DESIGN.md; the SQL is server/repos/circleConsent.ts and
 * the acts are server/lib/circleConsent.ts.
 *
 * The village's own process, as the lead shared it: between meetings a role
 * posts a proposal and sends the link. Members have 48 hours to consent,
 * advise, object or ask for a call (asking pauses the clock). Silence counts
 * only if the message reached you. Anything irreversible, money, legal,
 * children's safety or new data access always needs a clear yes.
 *
 * ── A HUMAN YES IS NEVER A TIMEOUT ──────────────────────────────────────────
 *
 * The outcome counts the people who said yes and the people counted by
 * silence separately, everywhere: on the page, in the decision words and in
 * the Hub's record. A Hub finding showed a "Confirmed" count that mixed human
 * confirmations with automatic promotions; this record keeps them apart.
 *
 * ── THE RECORD NAMES A ROLE, NEVER A PERSON ────────────────────────────────
 *
 * The decision words and the Hub record carry roles (the lead's 2026-09-23
 * ruling on the Saberra boundary). People are named only on the page itself,
 * to the members who were asked.
 */
import { looksLikePaymentDetails } from "./seatSettings";

// ── The kinds that always need a clear yes ─────────────────────────────────

export const CLEAR_YES_KINDS = ["irreversible", "money", "legal", "children_safety", "data_access"] as const;
export type ClearYesKind = (typeof CLEAR_YES_KINDS)[number];

export const CLEAR_YES_WORDS: Record<ClearYesKind, string> = {
  irreversible: "Irreversible",
  money: "Money",
  legal: "Legal",
  children_safety: "Children's safety",
  data_access: "New data access",
};

// ── The answers ─────────────────────────────────────────────────────────────

export const CONSENT_ANSWERS = ["consent", "advise", "object", "call"] as const;
export type ConsentAnswer = (typeof CONSENT_ANSWERS)[number];

/** A human yes. Advice is a yes with a comment that does not block. */
export function isYes(a: ConsentAnswer | null): boolean {
  return a === "consent" || a === "advise";
}

/**
 * HIGH PRIORITY (the lead, 30 Nov 2026: "option A that's the point - if it's
 * set at 'high priority' then it's option B"). By default, silence that
 * reached the person counts as consent even when nobody said yes (option A).
 * A proposal its proposer marks high priority needs at least one person's yes
 * as well (option B). The kinds that need a clear yes never close on silence
 * either way.
 */
export function needsOneYes(highPriority: boolean): boolean {
  return highPriority;
}

// ── The dials ───────────────────────────────────────────────────────────────

export const TRIAL_DIAL = "consent.trial";
export const WINDOW_HOURS_DIAL = "consent.window_hours";
export const DIGEST_DIAL = "consent.daily_digest";
export const WINDOW_HOURS_DEFAULT = 48;
export const WINDOW_HOURS_MIN = 1;
export const WINDOW_HOURS_MAX = 24 * 14;

export function windowHoursFrom(raw: number): number {
  if (!Number.isFinite(raw) || raw < WINDOW_HOURS_MIN) return WINDOW_HOURS_DEFAULT;
  return Math.min(WINDOW_HOURS_MAX, Math.round(raw));
}

// ── Limits ─────────────────────────────────────────────────────────────────

export const TITLE_MAX = 160;
export const TEXT_MAX = 4000;
export const COMMENT_MAX = 1000;

// ── Statuses and outcomes ───────────────────────────────────────────────────

/**
 *   open        a round is open (the clock may be paused for a call)
 *   objected    the round closed with an objection standing; the proposer may amend
 *   consented   settled: the circle consented
 *   withdrawn   the proposer withdrew it
 *   lapsed      the round closed without settling; it goes to the next meeting
 */
export const PROPOSAL_STATUSES = ["open", "objected", "consented", "withdrawn", "lapsed"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/** What a round can end in. `amended` closes a round because a new one opened. */
export const ROUND_OUTCOMES = ["consented", "objected", "amended", "withdrawn", "lapsed"] as const;
export type RoundOutcome = (typeof ROUND_OUTCOMES)[number];

/** The outcomes that put a proposal on the circle's next meeting. */
export function goesToMeeting(o: RoundOutcome): boolean {
  return o === "objected" || o === "lapsed";
}

/** Whether a proposal still takes answers, amendments or a withdrawal. */
export function isSettled(s: ProposalStatus): boolean {
  return s === "consented" || s === "withdrawn";
}

// ── The clock ──────────────────────────────────────────────────────────────

export interface ClockIn {
  windowStartedAt: Date;
  windowHours: number;
  pausedSince: Date | null;
  pausedSeconds: number;
}

/**
 * When the round closes, as things stand now. PURE. While paused the close
 * moves with the clock, so it is read as "now plus what was left".
 */
export function closesAt(c: ClockIn, now: Date): Date {
  const base = c.windowStartedAt.getTime() + c.windowHours * 3600_000 + Math.max(0, c.pausedSeconds) * 1000;
  if (!c.pausedSince) return new Date(base);
  return new Date(base + Math.max(0, now.getTime() - c.pausedSince.getTime()));
}

/** The seconds a pause adds when it ends. PURE. */
export function pauseSeconds(pausedSince: Date, now: Date): number {
  return Math.max(0, Math.round((now.getTime() - pausedSince.getTime()) / 1000));
}

// ── Reached ─────────────────────────────────────────────────────────────────

/**
 * REACHED, the one meaning (the lead, 30 Nov 2026): the in-app notice was
 * written AND the mail service accepted its email. Whether an email was
 * opened is never read. PURE.
 */
export interface ReachIn {
  noticeWritten: boolean;
  /** When the provider accepted the email (`comms_messages.sent_at`), or null. */
  mailAcceptedAt: Date | null;
  /** A bounce or a complaint since: the message did not reach the person after all. */
  bounced: boolean;
}

export function reached(r: ReachIn): boolean {
  return r.noticeWritten && r.mailAcceptedAt != null && !r.bounced;
}

// ── The tally and the outcome ───────────────────────────────────────────────

export interface AskIn {
  answer: ConsentAnswer | null;
  reached: boolean;
  /** A call that was asked for and has been held. A held call is an unanswered ask again. */
  callHeld: boolean;
}

export interface Tally {
  asked: number;
  humanYes: number;
  advised: number;
  objected: number;
  callsOpen: number;
  /** Unanswered (or a held call), reached. */
  silentReached: number;
  /** Unanswered (or a held call), not reached. */
  silentNotReached: number;
}

export function tally(asks: readonly AskIn[]): Tally {
  const t: Tally = { asked: asks.length, humanYes: 0, advised: 0, objected: 0, callsOpen: 0, silentReached: 0, silentNotReached: 0 };
  for (const a of asks) {
    if (isYes(a.answer)) {
      t.humanYes += 1;
      if (a.answer === "advise") t.advised += 1;
    } else if (a.answer === "object") t.objected += 1;
    else if (a.answer === "call" && !a.callHeld) t.callsOpen += 1;
    else if (a.reached) t.silentReached += 1;
    else t.silentNotReached += 1;
  }
  return t;
}

export interface Settlement {
  outcome: Exclude<RoundOutcome, "amended" | "withdrawn">;
  yesCount: number;
  silenceCount: number;
  /** Why it lapsed, when it did. */
  lapseReason: LapseReason | null;
}

export const LAPSE_REASONS = ["tagged", "not_reached", "no_human_yes"] as const;
export type LapseReason = (typeof LAPSE_REASONS)[number];

/**
 * THE OUTCOME OF A ROUND, or null while it is still open. PURE.
 *
 *   - everyone asked said yes: consented at once, the window has nothing left to wait for;
 *   - before the close (or while paused for a call): nothing settles;
 *   - at the close, an objection standing: objected;
 *   - at the close, silence: consented only when every silent person was
 *     reached, the proposal carries no clear-yes kind, and, on a high-priority
 *     proposal only, somebody said yes. Otherwise lapsed, with the reason.
 */
export function settle(asks: readonly AskIn[], tagged: boolean, windowClosed: boolean, paused: boolean, highPriority = false): Settlement | null {
  const t = tally(asks);
  if (t.asked > 0 && t.humanYes === t.asked) return { outcome: "consented", yesCount: t.humanYes, silenceCount: 0, lapseReason: null };
  if (!windowClosed || paused || t.callsOpen > 0) return null;
  if (t.objected > 0) return { outcome: "objected", yesCount: t.humanYes, silenceCount: 0, lapseReason: null };
  const silent = t.silentReached + t.silentNotReached;
  const lapse = (lapseReason: Settlement["lapseReason"]): Settlement => ({ outcome: "lapsed", yesCount: t.humanYes, silenceCount: 0, lapseReason });
  if (silent > 0 && tagged) return lapse("tagged");
  if (t.silentNotReached > 0) return lapse("not_reached");
  if (needsOneYes(highPriority) && t.humanYes === 0) return lapse("no_human_yes");
  return { outcome: "consented", yesCount: t.humanYes, silenceCount: t.silentReached, lapseReason: null };
}

// ── What a reader is sent ──────────────────────────────────────────────────

export interface ViewAsk {
  userId: string | null;
  name: string | null;
  role: string | null;
  answer: ConsentAnswer | null;
  comment: string | null;
  answeredAt: string | null;
  byAgent: boolean;
  reached: boolean;
  callHeld: boolean;
}

export interface ProposalView {
  id: string;
  circle: { id: string; name: string };
  proposerRole: string | null;
  proposerName: string | null;
  isProposer: boolean;
  title: string;
  what: string;
  why: string | null;
  changes: string | null;
  clearYes: ClearYesKind[];
  highPriority: boolean;
  round: number;
  status: ProposalStatus;
  paused: boolean;
  closesAt: string;
  outcome: RoundOutcome | null;
  decidedWords: string | null;
  yesCount: number;
  silenceCount: number;
  trial: boolean;
  tally: Tally;
  myAsk: ViewAsk | null;
  /** Everyone asked, named only for the people asked, the proposer and admins. */
  asks: ViewAsk[];
  timeline: Array<{ kind: string; round: number; role: string | null; name: string | null; body: unknown; byAgent: boolean; at: string }>;
  link: string;
}

/** A short card for the board and for "waiting on you". */
export interface ProposalCard {
  id: string;
  title: string;
  circleName: string;
  status: ProposalStatus;
  round: number;
  closesAt: string;
  paused: boolean;
  clearYes: ClearYesKind[];
  highPriority: boolean;
  decidedWords: string | null;
  yesCount: number;
  silenceCount: number;
  trial: boolean;
  waitingOnMe: boolean;
  isProposer: boolean;
  tally: Tally;
  link: string;
}

// ── Parsing what a member sends ─────────────────────────────────────────────

export interface ProposalInput {
  title: string;
  what: string;
  why: string | null;
  changes: string | null;
  clearYes: ClearYesKind[];
  highPriority: boolean;
  proposerRoleId: string;
}

type Refusal = { ok: false; field: string; error: string };

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function payment(field: string, s: string): Refusal | null {
  return s && looksLikePaymentDetails(s) ? { ok: false, field, error: CONSENT_COPY.noPaymentDetails } : null;
}

export function parseProposal(body: unknown): ({ ok: true } & ProposalInput) | Refusal {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const title = text(b.title);
  const what = text(b.what);
  const why = text(b.why);
  const changes = text(b.changes);
  const proposerRoleId = text(b.proposerRoleId);
  if (!title) return { ok: false, field: "title", error: CONSENT_COPY.titleNeeded };
  if (title.length > TITLE_MAX) return { ok: false, field: "title", error: `Keep the title to ${TITLE_MAX} characters.` };
  if (!what) return { ok: false, field: "what", error: CONSENT_COPY.whatNeeded };
  for (const [field, s] of [["what", what], ["why", why], ["changes", changes]] as const) {
    if (s.length > TEXT_MAX) return { ok: false, field, error: `Keep this to ${TEXT_MAX} characters.` };
    const p = payment(field, s);
    if (p) return p;
  }
  if (!proposerRoleId) return { ok: false, field: "proposerRoleId", error: CONSENT_COPY.roleNeeded };
  const raw = Array.isArray(b.clearYes) ? b.clearYes : [];
  const clearYes: ClearYesKind[] = [];
  for (const k of raw) {
    if (!(CLEAR_YES_KINDS as readonly unknown[]).includes(k)) return { ok: false, field: "clearYes", error: CONSENT_COPY.unknownKind };
    if (!clearYes.includes(k as ClearYesKind)) clearYes.push(k as ClearYesKind);
  }
  return { ok: true, title, what, why: why || null, changes: changes || null, clearYes, highPriority: b.highPriority === true, proposerRoleId };
}

export function parseAnswer(body: unknown): { ok: true; answer: ConsentAnswer; comment: string | null } | Refusal {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const answer = b.answer;
  if (!(CONSENT_ANSWERS as readonly unknown[]).includes(answer)) return { ok: false, field: "answer", error: CONSENT_COPY.answerOneOf };
  const comment = text(b.comment);
  if (answer === "object" && !comment) return { ok: false, field: "comment", error: CONSENT_COPY.reasonNeeded };
  if (answer === "advise" && !comment) return { ok: false, field: "comment", error: CONSENT_COPY.adviceNeeded };
  if (comment.length > COMMENT_MAX) return { ok: false, field: "comment", error: `Keep this to ${COMMENT_MAX} characters.` };
  const p = payment("comment", comment);
  if (p) return p;
  return { ok: true, answer: answer as ConsentAnswer, comment: comment || null };
}

export function parseComment(body: unknown): { ok: true; body: string } | Refusal {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const s = text(b.body);
  if (!s) return { ok: false, field: "body", error: CONSENT_COPY.commentNeeded };
  if (s.length > COMMENT_MAX) return { ok: false, field: "body", error: `Keep this to ${COMMENT_MAX} characters.` };
  const p = payment("body", s);
  if (p) return p;
  return { ok: true, body: s };
}

// ── The timeline ───────────────────────────────────────────────────────────

export const EVENT_KINDS = ["sent", "answer", "comment", "call_held", "amended", "withdrawn", "outcome"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

// ── Words ──────────────────────────────────────────────────────────────────

/** "4 Dec", the day in the village's zone. */
export function shortDay(at: Date, timeZone: string): string {
  return at.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: timeZone || "UTC" });
}

/** "4 Dec, 14:00", the moment in the village's zone. */
export function shortMoment(at: Date, timeZone: string): string {
  const day = shortDay(at, timeZone);
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timeZone || "UTC" });
  return `${day}, ${time}`;
}

function people(n: number): string {
  return n === 1 ? "1 person" : `${n} people`;
}

/**
 * THE DECISION IN WORDS. PURE. Names the circle, never a person, and keeps the
 * human yes and the silence apart.
 */
export function decidedWords(outcome: RoundOutcome, at: Date, timeZone: string, circleName: string, yes: number, silence: number, trial: boolean): string {
  const day = shortDay(at, timeZone);
  const circle = circleName.trim() || "the circle";
  const lead = trial ? "Trial: " : "";
  switch (outcome) {
    case "consented":
      return silence > 0
        ? `${lead}Consented on ${day} by ${circle}: ${people(yes)} said yes, ${people(silence)} by silence`
        : `${lead}Consented on ${day} by ${circle}: ${people(yes)} said yes`;
    case "objected":
      return `${lead}An objection stood when the window closed on ${day}; it goes to ${circle}'s next meeting`;
    case "amended":
      return `${lead}Amended on ${day}; ${circle} is asked again`;
    case "withdrawn":
      return `${lead}Withdrawn on ${day} by its proposer`;
    case "lapsed":
      return `${lead}Unsettled when the window closed on ${day}; it goes to ${circle}'s next meeting`;
  }
}

/** The line a member pastes into a group chat: the link and one sentence. PURE. */
export function shareLine(title: string, circleName: string, closes: Date, timeZone: string, url: string): string {
  return `${title}: consent asked of ${circleName.trim() || "the circle"} by ${shortMoment(closes, timeZone)}. ${url}`;
}

export const CONSENT_HREF = (id: string) => `/governance/consent/${id}`;

/** The outcomes a circle's decision log carries: a round that settled, or closed with an objection or a lapse. */
export const LOGGED_OUTCOMES = ["consented", "withdrawn", "objected", "lapsed"] as const;
export const isLoggedOutcome = (o: unknown): boolean => (LOGGED_OUTCOMES as readonly unknown[]).includes(o);

/** A consent round as one line of the circle's decision log. One builder, so the session entry and the log's read agree. */
export const consentDecisionText = (title: string, words: string): string => `Between meetings, ${title}: ${words}`.slice(0, 600);
export const NOTICE_TYPE = "consent_ask";
export const TASK_SOURCE = "consent";

export const CONSENT_COPY = {
  trialBanner: "Trial: nothing here binds yet. Everything runs so the circle can practise, and the outcome is a record only.",
  needsOneYes: "High priority: needs at least one person's yes.",
  clearYesNote: "Tagged proposals always need a clear yes: silence never counts for them.",
  notReachedNote: "Not reached, so silence does not count.",
  reachedNote: "Reached: the notice was delivered and the mail service accepted the email.",
  paused: "Paused for a call. The clock starts again when the call is marked held.",
  titleNeeded: "Give the proposal a title.",
  whatNeeded: "Say what you are proposing.",
  roleNeeded: "Choose the role you are proposing from.",
  unknownKind: "That is not one of the kinds that need a clear yes.",
  noPaymentDetails: "This looks like a bank or card number. Payment details are never stored here.",
  answerOneOf: "Answer consent, advise, object or ask for a call.",
  reasonNeeded: "An objection needs a reason, so the proposer can amend.",
  adviceNeeded: "Write the advice you want to give.",
  commentNeeded: "Write a comment first.",
  notAsked: "This proposal did not ask you.",
  notFound: "There is no such proposal, or it was not shared with you.",
  closed: "This proposal is no longer open for answers.",
  notProposer: "Only the proposer can do this.",
  noSeat: "Sending for consent opens to members who hold a role.",
  notYourSeat: "That role is not one you hold today.",
  noCircle: "This village has not marked an anchor circle in its org chart yet, so there is nobody to ask.",
  nobodyToAsk: "Nobody else holds a role in the anchor circle, so there is nobody to ask.",
  noCallToHold: "There is no call waiting to be held.",
  agentAccount: "An agent account cannot send, answer or comment. A person does, or their own assistant with their yes.",
  askTitle: (title: string) => `Consent asked: ${title}`,
  askBody: (circleName: string, closes: string) => `${circleName} is asked to consent, advise, object or ask for a call by ${closes}.`,
  againTitle: (title: string) => `Amended, consent asked again: ${title}`,
  outcomeTitle: (title: string) => `Consent outcome: ${title}`,
  objectionTitle: (title: string) => `An objection to your proposal: ${title}`,
  callTitle: (title: string) => `A call is asked for: ${title}`,
  digestTitle: (n: number) => (n === 1 ? "1 proposal is waiting on your answer" : `${n} proposals are waiting on your answer`),
  lapseWords: {
    tagged: "It carries a kind that always needs a clear yes, and not everyone said yes.",
    not_reached: "Somebody stayed silent whom the message never reached.",
    no_human_yes: "Nobody said yes, and a high-priority proposal needs at least one person's yes.",
  } as Record<LapseReason, string>,
} as const;

// ── The Hub record ─────────────────────────────────────────────────────────

export const HUB_SCHEMA = "village.consent_outcome.v1";

/** The idempotency key of one record: one per proposal, round and outcome. */
export function outcomeKey(proposalId: string, round: number, outcome: RoundOutcome): string {
  return `cp:${proposalId}:${round}:${outcome}`;
}

export interface HubRecord {
  schema: typeof HUB_SCHEMA;
  key: string;
  proposalId: string;
  round: number;
  circle: { id: string; name: string };
  proposerRole: string | null;
  title: string;
  what: string;
  why: string | null;
  changes: string | null;
  clearYesTags: ClearYesKind[];
  /** Set by the proposer: at least one person's yes was needed. */
  highPriority: boolean;
  outcome: RoundOutcome;
  counts: { asked: number; humanYes: number; advised: number; bySilence: number; objected: number; notReached: number };
  answersByRole: Array<{ role: string | null; answer: ConsentAnswer | "none"; comment: string | null; reached: boolean }>;
  decidedWords: string;
  trial: boolean;
  openedAt: string;
  closedAt: string;
  link: string;
}

/** Read a queued record back; null when the payload is not one. PURE. */
export function readHubRecord(p: Record<string, unknown>): HubRecord | null {
  if (!p || p.schema !== HUB_SCHEMA || typeof p.key !== "string" || typeof p.proposalId !== "string") return null;
  return p as unknown as HubRecord;
}

/**
 * The memory service's `save_document` arguments for one outcome: a Governance
 * record, kept whole, naming roles. The human yes and the silence are two
 * separate lines, so nobody downstream sums them. PURE.
 */
export function hubRecordDocument(r: HubRecord): { args: Record<string, unknown>; minimal: Record<string, unknown> } {
  const title = `${r.trial ? "Trial consent" : "Consent"}: ${r.title} (${r.outcome})`.slice(0, 200);
  const tags = r.clearYesTags.map((k) => CLEAR_YES_WORDS[k]).join(", ");
  const keyPoints = [
    `Circle: ${r.circle.name}`,
    `Proposed from the role: ${r.proposerRole ?? "a role no longer held"}`,
    `Round: ${r.round}`,
    `Outcome: ${r.outcome}`,
    `Said yes (people): ${r.counts.humanYes}, of which with advice: ${r.counts.advised}`,
    `Counted by silence (reached, untagged): ${r.counts.bySilence}`,
    `Objections: ${r.counts.objected}. Not reached: ${r.counts.notReached}. Asked: ${r.counts.asked}`,
    tags ? `Needs a clear yes: ${tags}` : null,
    r.highPriority ? "High priority: at least one person's yes was needed." : null,
    r.trial ? "Trial mode: this outcome binds nothing." : null,
    `Record: ${r.key}`,
  ]
    .filter(Boolean)
    .join("\n");
  const args = {
    title,
    summary: r.decidedWords,
    key_points: keyPoints,
    category: "Governance",
    asserted_by: "the village platform",
    source_date: r.closedAt.slice(0, 10),
    external_key: r.key,
  };
  return { args, minimal: { title, key_points: keyPoints } };
}
