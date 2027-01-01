/**
 * REVIEW, INTERVIEWS AND SELECTION (role journey, lane L5): the pure half.
 *
 * Everything the server and the pages must agree on lives here with no clock,
 * no database and no request in it: the steps an application passes through,
 * the ordered list of interviewers a role names, the four levels of a
 * scorecard, who may read a scorecard, and the clocks.
 *
 * ── ONE APPLICATION REF ─────────────────────────────────────────────────────
 *
 * An open proposal (`op-...`) and a member's role application (`sa-...`) share
 * these tables. The ref is the existing id: its prefix says which door it came
 * through, so nothing new has to be minted and nothing can point at both.
 *
 * ── THE INTERVIEWERS ARE ROLES, IN ORDER (Rye, 9 Nov 2026, answer 7) ───────
 *
 * A role names an ordered list of interviewing roles, each with its own
 * minutes, and may mark one as the final approval. The next interviewer is
 * asked only after the previous one has scored. The list is stored on the role
 * as JSON, `[{ roleId, minutes, final }]`, and read only through
 * `parseInterviewerRoles`, which drops what it cannot read and never throws.
 *
 * ── SCORES ARE PRIVATE ──────────────────────────────────────────────────────
 *
 * Four levels and one line of evidence per criterion. Never on a ballot, never
 * public, never shown to the applicant. A scorecard is hidden from every other
 * interviewer until their own is in (`mayReadScorecards`).
 *
 * No AI reads any of it: see `SELECTION_IS_HUMAN` and the refusal test.
 */
import { addBusinessDays } from "./businessDays";
import type { CycleClock } from "./cycleClock";
import { civilDateKey } from "./lunar";
import type { OpenProposalTerm } from "./openProposalTerm";

// ── The ref ─────────────────────────────────────────────────────────────────

export type ApplicationKind = "open" | "member";

const OPEN_REF = /^op-[0-9a-f]{20}$/;
const MEMBER_REF = /^sa-[A-Za-z0-9_-]{4,60}$/;

/** The door a ref came through, or null for something that is not an application ref. */
export function kindOfRef(ref: unknown): ApplicationKind | null {
  if (typeof ref !== "string") return null;
  if (OPEN_REF.test(ref)) return "open";
  if (MEMBER_REF.test(ref)) return "member";
  return null;
}

// ── The steps ───────────────────────────────────────────────────────────────

/**
 * THE REVIEW (Phase A, 11 Nov 2026): when the village reviews before the
 * conversations (`org.review_before_conversations`, recorded on the confirmed
 * step as `reviewFirst` so a later change never moves an application in
 * flight), the first conversation opens only when a decider invites.
 *
 * Our answer is ONE `review` step whose detail says `invited` or `not_invited`.
 * One kind with one empty subject means the table's unique key admits exactly
 * one answer, so an invitation and a not-invited letter pressed at once cannot
 * both win. `invited`, `not_invited` and `first_cycle` are words on the status
 * page and are never stamped. Every kind fits the column's 16 characters, so
 * no migration.
 */
/**
 * THE ONBOARDING STEPS (shared/applicantOnboarding.ts): `shortlist` (one answer,
 * yes or no, in the detail), `refs_asked` (references were asked for) and
 * `refs_given` (the applicant gave them). Each fits the column's 16 characters.
 */
export const STEP_KINDS = ["confirmed", "first_reply", "review", "invited", "not_invited", "interview", "scores_in", "consent", "decided", "first_cycle", "cleared", "shortlist", "refs_asked", "refs_given", "to_circle", "stage_mail", "start_now", "booked", "unbooked", "wrote", "reopened", "reissued", "ref_claimed", "to_village", "offline_to", "offline_undo", "roles_changed", "moved_on"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export const STEP_WORDS: Record<StepKind, string> = {
  confirmed: "Received",
  first_reply: "First reply",
  review: "Our review",
  invited: "Invitation",
  not_invited: "Not invited",
  interview: "Conversation",
  scores_in: "Conversations done",
  consent: "The circle's consent",
  decided: "Decision",
  first_cycle: "First cycle",
  cleared: "Cleared",
  shortlist: "Shortlist",
  refs_asked: "References",
  refs_given: "References given",
  // Ruling 7 (the lead, 27 Nov 2026): the proposal sent to the anchor circle, which begins Agreement.
  to_circle: "Sent to the circle",
  // One attempt at a stage's letter (subject "<stage>:<n>"), whether it went: the retry pass reads these.
  stage_mail: "Stage letter",
  // Ops directed "start now" (ruling 8: "or immediately if directed by Ops"): the next all-hands day, not the next season's.
  start_now: "Start now",
  // A conversation's time was said, by the applicant or the team (subject "<position>:<n>", detail {at, by}): the time
  // the interviews row keeps is overwritten on a correction, so each saying is kept here (the lead, 30 Nov 2026).
  booked: "Booked",
  unbooked: "Booking cancelled",
  // A person of the team wrote to the applicant in their own words (subject the letter's nonce; the words stay in the post office).
  wrote: "Wrote to the applicant",
  // A shortlist "no" reopened by a person who may answer it (subject the round, "1", "2"...): the next answer stands.
  reopened: "Shortlist reopened",
  // An invitation made again by a holder (subject "<n>"): the invitation row keeps only the latest maker.
  reissued: "Invitation made again",
  // The applicant changed the roles they applied for (lane C3; subject the save's time). Detail: the roles before and
  // after, and how many answers each removed circle had given (never who, never why: those went with the asks).
  roles_changed: "Roles changed",
  // A member claimed a reference to follow up (subject: the reference's id; actor: who). Its name and contact never ride here.
  ref_claimed: "Reference claimed",
  // A member's application put to the village's vote (actor: who put it). The ballot itself decides; this says who asked.
  to_village: "Put to the village",
  // MOVED ON, DONE OFFLINE (the lead, 11 Dec 2026): a decider moved the application straight to Agreement because the
  // steps before were done offline (subject the round "1", "2"...; detail {from, to, skipped}; actor: who). No letter.
  offline_to: "Moved on, done offline",
  // That move undone (subject the round it undoes; actor: who). The steps before read as they really stand again.
  offline_undo: "Offline move undone",
  // MOVED ON TO A LATER STEP (14 Dec 2026, shared/moveOn.ts): the conversations jumped over done offline, the shortlist
  // answered, and that step's letter sent (subject the round; detail {from, to, skipped, shortlisted, referencesAsked}).
  moved_on: "Moved on, letter sent",
};

/** The setting that puts our review before the conversations. Read at confirm and kept on the application. */
export const REVIEW_FIRST_VARIABLE = "org.review_before_conversations";

// ── How the conversations are booked (D30) ──────────────────────────────────

export const CONVERSATION_MODES = ["block", "split"] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];

/**
 * A role's setting, kept for the cards that carry it (expand-only, D30). Since
 * 12 Nov 2026 it no longer changes what the applicant reads: whatever it holds,
 * the applicant books each conversation at times they choose, in order.
 */
export function parseConversationMode(raw: unknown): ConversationMode {
  // Only a stored "block" stays one block. Empty, "split", the role card's "separate" or anything unknown
  // reads as booked one at a time, which is the story the applicant is told.
  return raw === "block" ? "block" : "split";
}

/**
 * The line about how the conversations are booked, in English, for the status
 * read and the reviewer's panel. ONE STORY (lead, 12 Nov 2026: "we invite you
 * to book conversation times"): after the invitation the applicant books each
 * conversation at times they choose, in the role's order, each opening once the
 * one before it is written up. The applicant's own page says the same in their language
 * (`status.booking.order` in shared/applicantWords.ts, held equal by a test).
 */
export function bookingWords(roleNamesInOrder: readonly string[]): string {
  const roles = roleNamesInOrder;
  return roles.length <= 1
    ? `After the invitation, you book the conversation${roles[0] ? ` with ${roles[0]}` : ""} at a time you choose.`
    : `After the invitation, you book each conversation at times you choose, in this order: ${roles[0]} first, then ${roles.slice(1).join(", then ")}. Each one opens once the one before it is written up.`;
}

// ── The interviewers a role names ───────────────────────────────────────────

export interface InterviewerRole {
  roleId: string;
  minutes: number;
  final: boolean;
}

export const INTERVIEW_MIN_MINUTES = 5;
export const INTERVIEW_MAX_MINUTES = 240;
export const INTERVIEW_MAX_COUNT = 6;

/**
 * The role's interviewer list, from the JSON the role stores. Entries without a
 * role id, repeats of a role, and lengths outside 5 to 180 minutes are dropped;
 * a length that is missing reads as 20. At most one entry is the final approval
 * (the first marked one). Never throws.
 */
export function parseInterviewerRoles(raw: unknown): InterviewerRole[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: InterviewerRole[] = [];
  let finalTaken = false;
  for (const e of v) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const roleId = typeof o.roleId === "string" ? o.roleId.trim().slice(0, 64) : "";
    if (!roleId || out.some((x) => x.roleId === roleId)) continue;
    const m = o.minutes === undefined || o.minutes === null ? 20 : Number(o.minutes);
    if (!Number.isFinite(m) || m < INTERVIEW_MIN_MINUTES || m > INTERVIEW_MAX_MINUTES) continue;
    const final = o.final === true && !finalTaken;
    if (final) finalTaken = true;
    out.push({ roleId, minutes: Math.round(m), final });
    if (out.length >= INTERVIEW_MAX_COUNT) break;
  }
  return out;
}

/** Total interview time in minutes. */
export function totalMinutes(list: readonly { minutes: number }[]): number {
  return list.reduce((n, i) => n + i.minutes, 0);
}

/** "120 minutes", "90 minutes", "45 minutes": conversation lengths are said in minutes everywhere. */
export function minutesWords(total: number): string {
  const m = Number.isFinite(total) && total > 0 ? Math.round(total) : 0;
  return `${m} ${m === 1 ? "minute" : "minutes"}`;
}

// ── Interviews in order ─────────────────────────────────────────────────────

export const INTERVIEW_STATES = ["waiting", "open", "scored", "skipped"] as const;
export type InterviewState = (typeof INTERVIEW_STATES)[number];

export interface InterviewFacts {
  position: number;
  state: InterviewState;
}

/** The interview that is asked now: the first one not finished, if every earlier one is. Null when all are done. */
export function currentInterview<T extends InterviewFacts>(list: readonly T[]): T | null {
  const sorted = [...list].sort((a, b) => a.position - b.position);
  for (const i of sorted) {
    if (i.state === "scored" || i.state === "skipped") continue;
    return i.state === "open" ? i : null;
  }
  return null;
}

/** The interview that opens after this one scores or is skipped, or null when none is left. */
export function nextAfter<T extends InterviewFacts>(list: readonly T[], position: number): T | null {
  return [...list].sort((a, b) => a.position - b.position).find((i) => i.position > position && i.state === "waiting") ?? null;
}

/** Every interview is scored or skipped. A role with no interviews is done at once. */
export function interviewsDone(list: readonly InterviewFacts[]): boolean {
  return list.every((i) => i.state === "scored" || i.state === "skipped");
}

// ── The scorecard ───────────────────────────────────────────────────────────

export const SCORE_LEVELS = ["strong", "solid", "borderline", "not_yet"] as const;
export type ScoreLevel = (typeof SCORE_LEVELS)[number];

export const LEVEL_WORDS: Record<ScoreLevel, string> = {
  strong: "Strong",
  solid: "Solid",
  borderline: "Borderline",
  not_yet: "Not yet",
};

export const EVIDENCE_MAX = 300;
export const CRITERIA_MAX = 5;

export interface Criterion {
  id: string;
  text: string;
}

/** The criteria a role names, from JSON: `[{ id, text }]` or plain strings. Three to five are good; one to five are read. */
export function parseCriteria(raw: unknown): Criterion[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: Criterion[] = [];
  for (const e of v) {
    const text = typeof e === "string" ? e : e && typeof e === "object" && typeof (e as any).text === "string" ? (e as any).text : "";
    const t = text.trim().slice(0, 200);
    if (!t) continue;
    const given = e && typeof e === "object" && typeof (e as any).id === "string" ? String((e as any).id).trim().slice(0, 40) : "";
    // An id that starts with "~" is the review's own (the gut check, GUT_CRITERION), never a role's criterion.
    const id = given && !given.startsWith("~") && !out.some((c) => c.id === given) ? given : `c${out.length + 1}`;
    out.push({ id, text: t });
    if (out.length >= CRITERIA_MAX) break;
  }
  return out;
}

/** Used when a role names none, so a scorecard is never empty. */
export const FALLBACK_CRITERIA: readonly Criterion[] = [{ id: "c1", text: "How well you would work with this role, as you heard it" }];

export interface ScoreEntry {
  criterionId: string;
  level: ScoreLevel;
  evidence: string;
}

export type ScoreParse = { ok: true; entries: ScoreEntry[] } | { ok: false; error: string; field?: string };

/** A submitted scorecard against the criteria: every criterion once, a level from the four, one line of evidence. */
export function parseScoreInput(body: unknown, criteria: readonly Criterion[]): ScoreParse {
  const raw = body && typeof body === "object" ? (body as any).entries : null;
  if (!Array.isArray(raw)) return { ok: false, error: "Send one entry for each criterion.", field: "entries" };
  const entries: ScoreEntry[] = [];
  for (const c of criteria) {
    const e = raw.find((x: any) => x && x.criterionId === c.id);
    if (!e) return { ok: false, error: "Every criterion needs a level and a line of evidence.", field: c.id };
    if (!(SCORE_LEVELS as readonly string[]).includes(e.level)) return { ok: false, error: "Pick one of the four levels.", field: c.id };
    const evidence = typeof e.evidence === "string" ? e.evidence.trim() : "";
    if (!evidence) return { ok: false, error: "Add one line of what you heard.", field: c.id };
    if (evidence.length > EVIDENCE_MAX) return { ok: false, error: `Keep the evidence to ${EVIDENCE_MAX} characters.`, field: c.id };
    entries.push({ criterionId: c.id, level: e.level as ScoreLevel, evidence });
  }
  if (raw.length !== criteria.length) return { ok: false, error: "That does not match the criteria.", field: "entries" };
  return { ok: true, entries };
}

// ── The gut check ───────────────────────────────────────────────────────────

/**
 * THE GUT CHECK (team call): at the end of a conversation the interviewer also
 * says yes, no or not sure, however they get there, with one optional line. It is
 * required for every scorecard (the line stays optional). It
 * rides with the scorecard: kept beside it, read by the same rule
 * (`mayReadScorecards`), never shown to the applicant. It informs and never
 * decides: nothing counts or totals it.
 *
 * Stored as one more row of the scorecard under GUT_CRITERION, the answer in
 * `level` and the line in `evidence`, so no migration. A role's criteria can
 * never take that id (`parseCriteria` refuses ids starting with "~").
 */
export const GUT_CRITERION = "~gut";
export const GUT_ANSWERS = ["yes", "no", "unsure"] as const;
export type GutAnswer = (typeof GUT_ANSWERS)[number];
export const GUT_NOTE_MAX = 200;

export const GUT_WORDS: Record<GutAnswer, string> = {
  yes: "Yes",
  no: "No",
  unsure: "Not sure",
};

export interface GutCheck {
  answer: GutAnswer;
  note: string;
}

export type GutParse = { ok: true; gut: GutCheck } | { ok: false; error: string; field: "gut" };

const GUT_PICK = "Pick yes, no or not sure for your gut.";

/**
 * The gut check in a submitted scorecard (`body.gut`). REQUIRED (the Operations
 * lead, 16 Nov 2026): no scorecard goes in without yes, no or not sure. The line
 * stays optional.
 */
export function parseGutInput(body: unknown): GutParse {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>).gut : undefined;
  if (!raw || typeof raw !== "object") return { ok: false, error: GUT_PICK, field: "gut" };
  const o = raw as Record<string, unknown>;
  const note = typeof o.note === "string" ? o.note.trim() : "";
  if (!(GUT_ANSWERS as readonly unknown[]).includes(o.answer)) return { ok: false, error: GUT_PICK, field: "gut" };
  if (note.length > GUT_NOTE_MAX) return { ok: false, error: `Keep it to ${GUT_NOTE_MAX} characters.`, field: "gut" };
  return { ok: true, gut: { answer: o.answer as GutAnswer, note } };
}

/** A stored row read back as a gut check, or null when it is not one or cannot be read. */
export function gutOfRow(row: { criterionId: string; level: string; evidence: string }): GutCheck | null {
  if (row.criterionId !== GUT_CRITERION) return null;
  return (GUT_ANSWERS as readonly string[]).includes(row.level) ? { answer: row.level as GutAnswer, note: row.evidence } : null;
}

// ── Who may read scorecards ─────────────────────────────────────────────────

export interface ReaderFacts {
  /** The reader is the applicant (by account). Never reads them. */
  isApplicant: boolean;
  /** The reader holds a live role this application names as an interviewer. */
  isInterviewer: boolean;
  /** The reader has submitted a scorecard on this application. */
  hasSubmitted: boolean;
  /** The reader recused. Never reads them. */
  recused: boolean;
  /** The reader holds the power to fill roles (`org.seat`). */
  holdsSeatPower: boolean;
  /**
   * The reader holds the role the village names for the final call
   * (`org.final_call_role`, shared/applicantOnboarding.ts): the scorecards are
   * gathered for them. Read on the same terms as the power to fill roles.
   */
  holdsFinalCall?: boolean;
}

/**
 * Scorecards are read by interviewers who have submitted their own, and by
 * holders of the power to fill roles. An interviewer who has not yet submitted
 * reads nothing, even holding that power: reading first would anchor them. The
 * applicant and anyone who stepped out read nothing.
 */
export function mayReadScorecards(f: ReaderFacts): boolean {
  if (f.isApplicant || f.recused) return false;
  if (f.hasSubmitted) return true;
  if (f.isInterviewer) return false;
  return f.holdsSeatPower || f.holdsFinalCall === true;
}

// ── The clocks ──────────────────────────────────────────────────────────────

export const FIRST_REPLY_BUSINESS_DAYS = 3;
export const FIRST_REPLY_REMINDER_DAYS = 2;
/** An application that has not moved in this many days surfaces to the role that onboards. */
export const STALE_DAYS = 10;
/** Interviews are due within this many days of opening, for the reminder. */
export const INTERVIEW_DUE_DAYS = 14;

export function firstReplyDueAt(confirmedAt: Date, timeZone: string): Date {
  return addBusinessDays(confirmedAt, FIRST_REPLY_BUSINESS_DAYS, timeZone || "UTC");
}

export function firstReplyReminderAt(confirmedAt: Date, timeZone: string): Date {
  return addBusinessDays(confirmedAt, FIRST_REPLY_REMINDER_DAYS, timeZone || "UTC");
}

export function interviewDueAt(openedAt: Date): Date {
  return new Date(openedAt.getTime() + INTERVIEW_DUE_DAYS * 24 * 60 * 60 * 1000);
}

export function isStale(lastMovedAt: Date, now: Date): boolean {
  return now.getTime() - lastMovedAt.getTime() >= STALE_DAYS * 24 * 60 * 60 * 1000;
}

// ── The applicant's status page ─────────────────────────────────────────────

export interface StatusInput {
  decided: "adopted" | "declined" | "withdrawn" | null;
  /** Our review comes before the conversations (kept on the confirmed step). Absent reads as the older path. */
  reviewFirst?: boolean;
  /** When a decider invited them to the conversations. */
  invitedAt?: Date | null;
  /** A decider sent the not-invited letter: the review ended the application. */
  notInvited?: boolean;
  firstReplyAt: Date | null;
  confirmedAt: Date;
  interviews: Array<{ position: number; state: InterviewState; roleName: string; minutes: number; final: boolean; dueAt: Date | null }>;
  consentOpen: boolean;
  consentClosesAt: Date | null;
  timeZone: string;
  /** References were asked of a shortlisted applicant (shared/applicantOnboarding.ts): a step of its own on the path, before the decision. */
  references?: { given: boolean } | null;
}

export interface Status {
  step: StepKind;
  stepWords: string;
  /** Who acts next, by role. Never a person, never a score. */
  actsNext: string;
  by: Date | null;
  /** The ordered path, for a progress list. */
  path: Array<{ label: string; state: "done" | "now" | "later" }>;
}

/** What the applicant reads: the step, who acts next and by when. Never a score, never a name. */
export function statusFor(i: StatusInput): Status {
  if (i.reviewFirst) return reviewedStatusFor(i);
  const path: Status["path"] = [{ label: STEP_WORDS.confirmed, state: "done" }];
  path.push({ label: STEP_WORDS.first_reply, state: i.firstReplyAt ? "done" : "later" });
  for (const iv of i.interviews) path.push({ label: `Conversation with ${iv.roleName} (${iv.minutes} minutes)`, state: iv.state === "scored" || iv.state === "skipped" ? "done" : iv.state === "open" ? "now" : "later" });
  const interviewing = i.interviews.some((v) => v.state === "open");
  const done = i.interviews.every((v) => v.state === "scored" || v.state === "skipped");
  if (i.references) path.push({ label: STEP_WORDS.refs_asked, state: i.references.given ? "done" : i.decided ? "later" : "now" });
  path.push({ label: STEP_WORDS.consent, state: i.decided ? "done" : done && i.firstReplyAt ? "now" : "later" });
  path.push({ label: STEP_WORDS.decided, state: i.decided ? "done" : "later" });

  if (i.decided) {
    // Guide v2 (Rye, 10 Nov 2026): whose move it is. Once decided, the steps that never happened leave the path.
    const walked = path.filter((p) => p.state !== "later");
    const move =
      i.decided === "adopted"
        ? "Yours: make your account. The link to make it is in your email."
        : i.decided === "withdrawn"
          ? "Nobody. You withdrew this proposal."
          : "Nobody. The village has answered.";
    return { step: "decided", stepWords: STEP_WORDS.decided, actsNext: move, by: null, path: walked };
  }
  if (!i.firstReplyAt) {
    path[1] = { label: STEP_WORDS.first_reply, state: "now" };
    return { step: "first_reply", stepWords: STEP_WORDS.first_reply, actsNext: "The role that welcomes people replies with a time to talk.", by: firstReplyDueAt(i.confirmedAt, i.timeZone), path };
  }
  if (interviewing) {
    const cur = i.interviews.find((v) => v.state === "open")!;
    return { step: "interview", stepWords: STEP_WORDS.interview, actsNext: `${cur.roleName} talks with you for ${cur.minutes} minutes, then adds a note.`, by: cur.dueAt, path };
  }
  if (!done) return { step: "interview", stepWords: STEP_WORDS.interview, actsNext: "The next conversation is arranged once the last one is written up.", by: null, path };
  return { step: "consent", stepWords: STEP_WORDS.consent, actsNext: "The circle weighs it and consents, or says what is missing.", by: i.consentOpen ? i.consentClosesAt : null, path };
}

/**
 * THE REVIEWED PATH (Phase A): Received, Our review, Invitation, each
 * conversation in order, Decision, First cycle. The circle's consent is how the
 * decision is made, so it is the Decision step here, never a step of its own.
 * Not invited: the walked steps only, Received and Our review.
 */
export function reviewedStatusFor(i: StatusInput): Status {
  const invited = !!i.invitedAt;
  const ivDone = (v: { state: InterviewState }) => v.state === "scored" || v.state === "skipped";
  const talksDone = i.interviews.every(ivDone);
  const path: Status["path"] = [{ label: STEP_WORDS.confirmed, state: "done" }];
  path.push({ label: STEP_WORDS.review, state: invited || i.notInvited || i.decided ? "done" : "now" });
  if (i.notInvited) return { step: "decided", stepWords: STEP_WORDS.decided, actsNext: "Nobody. The village has answered.", by: null, path };
  path.push({ label: STEP_WORDS.invited, state: invited ? "done" : "later" });
  for (const iv of i.interviews) path.push({ label: `Conversation with ${iv.roleName} (${iv.minutes} minutes)`, state: ivDone(iv) ? "done" : iv.state === "open" ? "now" : "later" });
  if (i.references) path.push({ label: STEP_WORDS.refs_asked, state: i.references.given ? "done" : i.decided ? "later" : "now" });
  path.push({ label: STEP_WORDS.decided, state: i.decided ? "done" : invited && talksDone ? "now" : "later" });
  path.push({ label: STEP_WORDS.first_cycle, state: i.decided === "adopted" ? "now" : "later" });

  if (i.decided) {
    const walked = path.filter((p) => p.state !== "later");
    const move =
      i.decided === "adopted"
        ? "Yours: make your account. The link to make it is in your email."
        : i.decided === "withdrawn"
          ? "Nobody. You withdrew this proposal."
          : "Nobody. The village has answered.";
    return { step: "decided", stepWords: STEP_WORDS.decided, actsNext: move, by: null, path };
  }
  if (!invited) return { step: "review", stepWords: STEP_WORDS.review, actsNext: "We read your application and invite you to the conversations, or write to thank you.", by: firstReplyDueAt(i.confirmedAt, i.timeZone), path };
  const cur = i.interviews.find((v) => v.state === "open");
  if (cur) return { step: "interview", stepWords: STEP_WORDS.interview, actsNext: `${cur.roleName} talks with you for ${cur.minutes} minutes, then adds a note.`, by: cur.dueAt, path };
  if (!talksDone) return { step: "interview", stepWords: STEP_WORDS.interview, actsNext: "The next conversation is arranged once the last one is written up.", by: null, path };
  return { step: "consent", stepWords: STEP_WORDS.decided, actsNext: "The circle weighs it and consents, or says what is missing.", by: i.consentOpen ? i.consentClosesAt : null, path };
}

/** Where a reviewed application stands for the people who decide it. Null for an application with no review step. */
export type ReviewStage = "review" | "invited" | "not_invited";

export function reviewStageOf(steps: ReadonlyArray<{ kind: string; detail?: unknown }>): ReviewStage | null {
  const confirmed = steps.find((s) => s.kind === "confirmed");
  const d = confirmed?.detail as { reviewFirst?: unknown } | null | undefined;
  if (!d || d.reviewFirst !== true) return null;
  const answer = (steps.find((s) => s.kind === "review")?.detail as { answer?: unknown } | null | undefined)?.answer;
  return answer === "not_invited" ? "not_invited" : answer === "invited" ? "invited" : "review";
}

// ── Words (no dashes, role not seat) ────────────────────────────────────────

export const REVIEW_WORDS = {
  turnTitle: (applicant: string | null, minutes: number) => `${applicant ?? "An applicant"} is waiting to talk with you for ${minutes} minutes`,
  turnBody: "There is nothing to do until a time is set, and their proposal's page says who sets it. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.",
  // The conversation has no booking link, so the applicant was told this role writes with times (shared/applicantOnboarding.ts
  // `talkTurnOf`). The bell said "book it from the applicant's ask" then, and each waited for the other.
  timesTitle: (applicant: string | null, minutes: number) => `${applicant ?? "An applicant"} is waiting for times from you, for a ${minutes} minute conversation`,
  timesBody: "There is no booking link for it, so they were told you will write with times. Add your booking link in your profile settings and they can pick one, or give your times to the role that welcomes people. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.",
  firstReplyDue: (roleNames: readonly string[]) => `A first reply is due for a proposal for ${roleNames.join(", ")}`,
  firstReplyReminder: (roleNames: readonly string[]) => `A first reply is due tomorrow for ${roleNames.join(", ")}`,
  stale: (roleNames: readonly string[]) => `A proposal for ${roleNames.join(", ")} has not moved in ${STALE_DAYS} days`,
  interviewsDone: (roleNames: readonly string[]) => `Every conversation is written up for ${roleNames.join(", ")}`,
  consentWaitsForInterviews: "The circle will be asked once the conversations are written up.",
  agentsSkipped: (names: readonly string[]) => `${names.join(", ")} ${names.length === 1 ? "is" : "are"} held by an AI agent and not asked: consent is a human act.`,
  splitAsked: "Recorded. You book each conversation at times you choose, in order.",
  splitTooLate: "The conversations have started, so they stay as booked.",
  arrived: (roleNames: readonly string[]) => `A proposal arrived for ${roleNames.join(", ")}`,
  // Lane C3 (the lead, 9 Dec 2026, Q81): in the app only, no email.
  rolesAdded: (applicant: string | null, roleNames: readonly string[]) => `${applicant ?? "An applicant"} now applies for ${roleNames.join(", ")}`,
  rolesAddedBody: "They changed the roles on their application. Its conversations and the circle's asks now follow the roles it names.",
  rolesRemoved: (applicant: string | null, roleNames: readonly string[]) => `${applicant ?? "An applicant"} no longer applies for ${roleNames.join(", ")}`,
  rolesRemovedBody: "They changed the roles on their application. A conversation already booked or held stays on the record; an open ask for your circle is closed.",
  notYourTurn: "That conversation has not opened yet. It opens when the one before it is written up.",
  alreadyScored: "That scorecard is already in.",
  notAnInterviewer: "Only a holder of the role this conversation is with can write this scorecard.",
  own: "Nobody scores their own proposal.",
  recused: "You stepped out of this one.",
  notFound: "That proposal is not here.",
  gone: "That proposal has been decided, so scores can no longer be added.",
  mayNotRead: "Scorecards open to you once you have added your own.",
  interviewsNotDone: "The conversations are not all written up yet.",
  recusalRecorded: "Recorded. You will not be asked again for this proposal.",
  alignWords: "Aligning is the village's way of signing.",
  reviewDue: (roleNames: readonly string[]) => `An application for ${roleNames.join(", ")} waits for our review: invite them to the conversations, or send the not-invited letter`,
  reviewReminder: (roleNames: readonly string[]) => `Our review is due tomorrow for an application for ${roleNames.join(", ")}`,
} as const;

/** Sera, the guide and every companion are refused these reads. Tested, not trusted. */
export const SELECTION_IS_HUMAN = ["application_scores", "application_interviews", "application_recusals", "application_steps", "application_references"] as const;

// ── The moon running now ────────────────────────────────────────────────────

/**
 * THE MOON RUNNING NOW, whatever is left of it. `moonTermFor` rolls to the next
 * moon when fewer than 7 days remain, which is right for a proposal being sent;
 * a holder adopting an application whose moon has ended means the moon that is
 * running, so this reads the clock's bounds at `now` and nothing else.
 */
export function currentMoonTerm(now: Date, clock: CycleClock, timeZone: string): OpenProposalTerm {
  const b = clock.boundsFor(now);
  return { kind: "moon", startsOn: civilDateKey(b.startsAt, timeZone), endsOn: civilDateKey(new Date(b.endsAt.getTime() - 1), timeZone) };
}

/** Whether a stored moon term ended before today, so the door must offer the moon running now. */
export function moonEnded(term: OpenProposalTerm | undefined | null, now: Date, timeZone: string): boolean {
  return !!term && civilDateKey(now, timeZone) > term.endsOn;
}

// ── The words the pages show ────────────────────────────────────────────────

export const PANEL_WORDS = {
  heading: "Conversations and scorecards",
  intro: "Each role the applicant talks with writes a scorecard alone, against the criteria, before reading anyone else's. Scorecards are never shown to the applicant and never reach a ballot.",
  yourTurn: (minutes: number) => `It is your turn: a ${minutes} minute conversation. Write your scorecard when you have talked.`,
  hidden: REVIEW_WORDS.mayNotRead,
  levelLabel: "Level",
  evidenceLabel: "One line of what you heard",
  submit: "Add my scorecard",
  submitted: "Your scorecard is in.",
  gutLabel: "Your gut: yes, no or not sure",
  gutNoteLabel: "One line (optional)",
  gutRead: "Gut",
  recuse: "Step out of this proposal",
  recuseAsk: "Stepping out is recorded. You will not be asked about this proposal again.",
  recuseYes: "Yes, step out",
  recuseNo: "Stay",
  reasonLabel: "Why (optional, one line)",
  waiting: "Waiting",
  open: "Open now",
  scored: "Written up",
  skipped: "Skipped",
  final: "Final approval",
  minutes: (n: number) => `${n} minutes`,
  adoptThisMoon: "Adopt for the moon running now",
  toTheVillage: "Take it to the village's vote",
  toTheVillageLine: "Nobody can adopt this at the door. It becomes a proposal the village can vote on.",
  statusHeading: "Where your proposal is",
  statusNext: "Whose move",
  statusBy: (day: string) => `By ${day}`,
  statusMissing: "That link does not match a proposal. Check the link in your email.",
  bookingLabel: "How the conversations are booked",
  statusPrivate: "This page shows steps only. What the people who talk with you write down stays with them.",
} as const;
