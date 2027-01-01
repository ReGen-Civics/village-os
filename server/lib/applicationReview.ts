/**
 * REVIEW, INTERVIEWS AND SELECTION (role journey L5): the work, with no request
 * in it. The rules are shared/applicationReview.ts, the SQL is
 * server/repos/applicationReview.ts and the doors are
 * server/routes/applicationReview.ts.
 *
 *   beginReview        at confirm: the "received" step, the role's interviewers
 *                      become the application's, the first one is opened
 *                      (or, when our review comes first, none until invited)
 *   inviteToConversations / answerNotInvited
 *                      our review's two answers, one per application
 *   announceReview     the notices that follow, after the transaction commits
 *   submitScore        one interviewer's scorecard; the next one opens
 *   scorecardsFor      who may read what (rule: mayReadScorecards)
 *   recuse             one click, recorded
 *   statusFor...       the applicant's page: step, who acts next, by when
 *   reviewClockTick    reminders only. NOTHING HERE ADOPTS, DECLINES OR SEATS.
 *
 * ── NO AI IN SELECTION ──────────────────────────────────────────────────────
 *
 * Nothing in this file calls a model, and no tool the guide or a companion
 * holds reads these tables (server/lib/applicationReview.refusal.test.ts).
 *
 * ── THE ORDER IS THE DATA ───────────────────────────────────────────────────
 *
 * An interview is `open` only when every earlier one is scored or skipped. A
 * score for a `waiting` interview is refused, and the update that closes an
 * interview is guarded on `open`, so two scorers at once cannot both win.
 */
import { applicantOffer } from "./counterOffer";
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { roleNamesForLetter } from "./roleWords";
import {
  currentInterview,
  FALLBACK_CRITERIA,
  firstReplyDueAt,
  firstReplyReminderAt,
  interviewDueAt,
  interviewsDone,
  isStale,
  kindOfRef,
  bookingWords,
  mayReadScorecards,
  minutesWords,
  parseConversationMode,
  nextAfter,
  parseCriteria,
  parseInterviewerRoles,
  parseScoreInput,
  parseGutInput,
  gutOfRow,
  GUT_CRITERION,
  type GutCheck,
  REVIEW_FIRST_VARIABLE,
  REVIEW_WORDS,
  reviewStageOf,
  STALE_DAYS,
  statusFor,
  type ConversationMode,
  type Criterion,
  type InterviewerRole,
  type Status,
} from "../../shared/applicationReview";
import { civilDateKey } from "../../shared/lunar";
import { DECIDE_WORDS, openProposalHref } from "../../shared/openProposalDecide";
import { applicationHref } from "../../shared/seatApplications";
import { consentClosesAt } from "../../shared/roleProposalConsent";
import { inTransaction } from "../repos/liveSessions";
import * as repo from "../repos/applicationReview";
import { readApplication as readSeatApplication } from "../repos/seatApplications";
import { referencesEditable, referencesOf as storedReferencesOf } from "../repos/applicantOnboarding";
import * as proposals from "../repos/openProposals";
import { asksFor, holdersInCircles, insertAsks } from "../repos/roleProposals";
import { listOrgRoles } from "./orgChart";
import { afterFounding, replyMoonsFor, replyMoonsNow } from "./foundingFirst";
import { trustedAccountFor } from "./applicantAccount";
import type { DecideDeps } from "./openProposalDecide";
import { boolVar, numberVar, stringVar } from "./variables";
import { applicationDeciders } from "./onboardingRole";
import { stayCloseFrom } from "../../shared/comms/comeAndPlay";
import { verifyLink } from "./comms/links";
import { languageOf } from "./applicantLanguage";
import { invitationDoorOf, type InvitationDoor } from "./applicantFollowups";
import type { ApplicantLanguage } from "../../shared/applicantWords";
import { ALL_HANDS_VARIABLES } from "../../shared/startDay";
import { sectionsForMany } from "./roleCardSections";
import { roleBookingFor, type BookingLink, type StepBooking } from "../../shared/interviewBooking";
import { withBookingPrefill } from "../../shared/calendarBooking";
import { ROLE_SHORT_LABELS_VARIABLE, roleShortLabel } from "../../shared/roleShortLabel";
import { FINAL_CALL_ROLE_VARIABLE, mayBookOf } from "../../shared/applicantOnboarding";
import { refusalWords } from "./refuse";
import type { NoticeWordsRef } from "../../shared/noticeKeys";
import { readConversationOrder } from "../../shared/conversationOrder";

/** The people holding the role the village names for the final call (`org.final_call_role`), or none when it names none. */
export async function finalCallHolders(db: Db): Promise<string[]> {
  const roleId = stringVar(FINAL_CALL_ROLE_VARIABLE).trim();
  return roleId ? repo.liveHoldersOfRole(db, roleId) : [];
}

/** How many references the applicant gave once shortlisted. A count only: the details never go back to the applicant. */
async function countReferences(db: Db, ref: string): Promise<number> {
  return (await storedReferencesOf(db, ref)).length;
}

type Db = Pool | PoolConnection;

export interface ReviewDeps extends Pick<DecideDeps, "getPool" | "notify" | "notifyAdmins" | "liveHoldersOf" | "calendar" | "now" | "members"> {
  /** The village setting `org.consent_after_interviews`. Absent reads as off. */
  consentAfterInterviews?: () => boolean;
  /** The village setting `org.review_before_conversations`. Absent reads the setting itself (`reviewFirstOn`). */
  reviewFirst?: () => boolean;
  /** The role that sends first replies (`org.onboarding_role`). Absent or empty reads as nobody. */
  onboardingRole?: () => string;
  /** Tells the person who proposed, by email and on their profile (server/lib/applicantUpdates.ts). Absent tells nobody. */
  tellApplicant?: import("./applicantUpdates").TellApplicant;
}

/** Whether our review comes before the conversations for an application confirming now. */
export function reviewFirstOn(deps: Pick<ReviewDeps, "reviewFirst">): boolean {
  return deps.reviewFirst ? deps.reviewFirst() : boolVar(REVIEW_FIRST_VARIABLE);
}

/**
 * THE VILLAGE'S WAY TO STAY CLOSE (`org.stay_close_name`, `org.stay_close_link`),
 * named in the not-invited letter and on the status page. Null when the village
 * names none, or names one with nowhere to go.
 */
export function stayCloseProgram(): { name: string; href: string } | null {
  return stayCloseFrom(stringVar("org.stay_close_name"), stringVar("org.stay_close_link"));
}

const ADOPTING_POWER = "org.seat";


/**
 * The page an interviewer opens. A member's application draws no scorecards (D2, the Gate's overseer, 28 Nov 2026), so
 * its notices land on its page's walkthrough (pages/SeatApplication.tsx), or the page's top when it draws none, never
 * on a `#scorecards` it has none of.
 */
export const scorecardHref = (ref: string): string => (kindOfRef(ref) === "open" ? `${openProposalHref(ref)}#scorecards` : `${applicationHref(ref)}#walkthrough`);

// ── The role's review setup ─────────────────────────────────────────────────

/** The criteria a conversation is scored against: the role's own, else FALLBACK_CRITERIA, so a scorecard is never empty. */
export function criteriaOf(stored: readonly Criterion[]): Criterion[] {
  return stored.length ? [...stored] : [...FALLBACK_CRITERIA];
}

export interface ReviewSetup {
  interviewers: InterviewerRole[];
  criteria: Criterion[];
  /** How the conversations are booked (D30): one block by default, or split over days. */
  mode: ConversationMode;
}

/** The first of the applicant's roles that names interviewers decides the path; the others are read in their own order later. */
export async function setupFor(db: Db, roleIds: readonly string[]): Promise<ReviewSetup> {
  for (const id of roleIds) {
    const s = await repo.roleSetup(db, id);
    const interviewers = parseInterviewerRoles(s.interviewerRoles);
    if (interviewers.length) {
      const criteria = parseCriteria(s.criteria);
      return { interviewers, criteria: criteria.length ? criteria : [...FALLBACK_CRITERIA], mode: parseConversationMode(s.mode) };
    }
  }
  return { interviewers: [], criteria: [], mode: "split" };
}

// ── Beginning ───────────────────────────────────────────────────────────────

export interface ReviewStart {
  ref: string;
  roleIds: string[];
  interviews: InterviewerRole[];
  /** Our review comes first: nothing opens, and nobody is asked to interview, until a decider invites. */
  reviewFirst?: boolean;
  /** Shown once on the confirmation page and sent by email; only its hash is kept. Null when the applicant has an account. */
  statusToken: string | null;
  /** True when the circle's ask waits for the interviews. */
  holdConsent: boolean;
  at: Date;
}

export const hashToken = (t: string): string => crypto.createHash("sha256").update(t).digest("hex");

/**
 * AT CONFIRM, inside the confirm transaction: stamp "received", make the role's
 * interviewers the application's, open the first. A role that names none has
 * its interviews "done" at once, so nothing waits on a list nobody wrote.
 */
export async function beginReview(
  db: Db,
  deps: Pick<ReviewDeps, "consentAfterInterviews">,
  p: { ref: string; roleIds: string[]; applicantUserId: string | null; at: Date; reviewFirst?: boolean },
): Promise<ReviewStart> {
  const setup = await setupFor(db, p.roleIds);
  // Our review is for an open proposal: the doors that answer it are the open proposal's page.
  const reviewFirst = !!p.reviewFirst && kindOfRef(p.ref) === "open";
  // RULING 23 (QA round 5): consent is asked only at the send, whatever the village's variables say, for every open
  // application whose role names conversations (`sendToCircle`). Reviewed first, it always waits too.
  void deps;
  const holdConsent = reviewFirst || (setup.interviewers.length > 0 && kindOfRef(p.ref) === "open");
  // THE DAY APPLICATIONS CLOSE, STAMPED AT ARRIVAL (QA round 5): read from the role card (`sections.applyBy`, the one
  // source the card itself shows), the latest of the roles applied for. Changing or clearing it later re-times nothing.
  const cards = await sectionsForMany(db as any, p.roleIds).catch(() => new Map());
  const applyBy = p.roleIds.map((id) => cards.get(id)?.applyBy ?? null).filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop() ?? null;
  const statusToken = p.applicantUserId ? null : crypto.randomBytes(24).toString("base64url");
  await repo.stampStep(db, {
    ref: p.ref,
    kind: "confirmed",
    at: p.at,
    detail: { roleIds: p.roleIds, criteria: setup.criteria, mode: setup.mode, holdConsent, reviewFirst, applicantUserId: p.applicantUserId, statusHash: statusToken ? hashToken(statusToken) : null, ...(applyBy ? { applyBy } : {}) },
  });
  await repo.insertInterviews(db, p.ref, setup.interviewers, p.at, !reviewFirst);
  if (!setup.interviewers.length) await repo.stampStep(db, { ref: p.ref, kind: "scores_in", at: p.at });
  return { ref: p.ref, roleIds: p.roleIds, interviews: setup.interviewers, reviewFirst, statusToken, holdConsent, at: p.at };
}

/** When the review window of an application's role opens, while that is still to come; null once it has, or when no role sets a date (ruling 17). */
export async function reviewOpensAt(db: Db, ref: string, now: Date = new Date()): Promise<Date | null> {
  const opens = repo.reviewWindowOpensAt(await repo.applicationDeadline(db, ref).catch(() => null));
  return opens && opens.getTime() > now.getTime() ? opens : null;
}

/** After commit: the first interviewer's holders hear it waits on them. A retry writes nothing twice (stable keys). Reviewed first, nobody hears until the invitation. */
export async function announceReview(deps: Pick<ReviewDeps, "getPool" | "notify" | "tellApplicant"> & Partial<Pick<ReviewDeps, "liveHoldersOf" | "members">>, start: ReviewStart, applicantFirstName: string | null): Promise<void> {
  const first = start.interviews[0];
  if (!first || start.reviewFirst) return;
  await tellInterviewers(deps, start.ref, 1, first.roleId, first.minutes, applicantFirstName);
}

/** The language a letter to this application's applicant is written in; null for a member's own application (rehearsal finding 5). */
export async function applicantLangOfRef(db: Db, ref: string): Promise<string | null> {
  if (kindOfRef(ref) !== "open") return null;
  const p = await proposals.readOpenProposal(db as Pool, ref).catch(() => null);
  return p ? languageOf(p) : null;
}

/**
 * HOW THE APPLICANT BOOKS ONE STEP: the own links of the people holding its
 * role now, those who stepped out of this application left out; else the
 * role's link; else none. The order is `stepBookingLinks`. The step is named
 * "Role (First, First)" with everyone holding it now (`roleWithHolders`).
 */
export async function stepBookingOf(db: Db, ref: string, roleId: string, lang: string | null = null): Promise<StepBooking> {
  const recused = new Set(await repo.recusedUsers(db, ref));
  // The applicant never books with themselves, even when they hold the role (QA round 2).
  const applicant = (await confirmedDetail(db, ref))?.applicantUserId ?? null;
  const holders = (await repo.liveHoldersOfRole(db, roleId)).filter((u) => !recused.has(u) && u !== applicant);
  const people = await repo.bookingLinksOfMembers(db, holders);
  const roleUrl = (await repo.bookingUrlsById(db, [roleId])).get(roleId) ?? null;
  const roleName = (await repo.roleNamesById(db, [roleId])).get(roleId) ?? roleId;
  // In a letter to a Spanish applicant the role's accepted Spanish name, never the English short label (rehearsal finding 5).
  const translated = lang && lang !== "en" ? (await roleNamesForLetter(db as Pool, [roleId], lang)).get(roleId) : undefined;
  const label = translated && translated !== roleName ? translated : roleShortLabel(roleId, roleName, stringVar(ROLE_SHORT_LABELS_VARIABLE));
  const held = holders.length > 0;
  const unopened: StepBooking = { ...roleBookingFor(label, [], null), held };
  // RULING 17 (the lead, 27 Nov 2026): with a role's application deadline, nothing is booked before its review window
  // opens (QA pass 2: an Ops link stood open beside "we review 1 to 2 weeks after"). The step is named, with no link.
  if (await reviewOpensAt(db, ref)) return unopened;
  // A BOOKING LINK ONLY AFTER A SHORTLIST (the lead, 30 Nov 2026; `mayBookOf`): before a person's yes the step is named,
  // with no link, in every letter, reminder and page that asks here. A member's own application has no shortlist.
  if (kindOfRef(ref) === "open" && !mayBookOf(await repo.stepsOf(db, ref))) return unopened;
  // By the role only (the lead, 27 Nov 2026: "Just the Role - Ops, Community, Visionary"): its short label, and the
  // role's own link before any holder's (shared/interviewBooking.ts `roleBookingFor`).
  const step: StepBooking = { ...roleBookingFor(label, people, roleUrl), held };
  if (kindOfRef(ref) !== "open" || !step.links.length) return step;
  // FILLED IN FOR THEM (the lead, 30 Nov 2026): the calendar's form takes their name and address from the link, and
  // its delivery hands the proposal's ref back (shared/calendarBooking.ts, server/routes/calendarBookings.ts).
  const p = await proposals.readOpenProposal(db as Pool, ref).catch(() => null);
  if (!p) return step;
  return { ...step, links: step.links.map((l) => ({ ...l, url: withBookingPrefill(l.url, { name: p.name, email: p.email, ref }) })) };
}

/** `timesOnly`: said only while they write with times: as that begins, and `"again"` as its one reminder (applicantNudges.ts). */
export async function tellInterviewers(deps: Pick<ReviewDeps, "getPool" | "notify" | "tellApplicant"> & Partial<Pick<ReviewDeps, "liveHoldersOf" | "members">>, ref: string, position: number, roleId: string, minutes: number, applicant: string | null, opts: { final?: boolean; quietApplicant?: boolean; timesOnly?: boolean | "again" } = {}): Promise<void> {
  const pool = deps.getPool();
  // The person who proposed hears the next conversation is asked for, once each (stable part). The first opens as they
  // confirm, and their status email covers it. The FINAL conversation is never that one, even when it is the first on
  // the list (a role that names no conversations before it): a person's act opens it, and nothing else tells them.
  // `quietApplicant`: the applicant moved it themselves (a change of roles, lane C3), and their page shows it.
  if (kindOfRef(ref) === "open" && deps.tellApplicant && !opts.quietApplicant && (position > 1 || opts.final === true)) {
    // ONE LETTER FOR THE MOMENT (the lead, 27 Nov 2026): a conversation opening can begin a stage (the final one
    // begins Final conversation), and that stage's next-step letter carries this conversation's booking link. When
    // the stage's letter had already gone, the conversation's own letter says it opened.
    if (!(await deps.tellApplicant.stage?.(ref))) {
      // Booked by the role only: its short label, the role's link first (`stepBookingOf`).
      const step = await stepBookingOf(pool, ref, roleId, await applicantLangOfRef(pool, ref));
      await deps.tellApplicant(ref, "conversation", { part: String(position), withRole: step.label, minutes, bookingUrl: step.links[0]?.url ?? null, bookingLinks: step.links });
    }
  }
  const recused = new Set(await repo.recusedUsers(pool, ref));
  // Never the applicant's own account, even when they hold the role (QA round 5); nobody else holds it: the placers.
  const holders: string[] = [];
  for (const userId of await repo.liveHoldersOfRole(pool, roleId)) {
    if (recused.has(userId) || (await isTheApplicant(deps, ref, userId))) continue;
    holders.push(userId);
  }
  const told = holders.length ? holders : (await (deps as ReviewDeps).liveHoldersOf?.(ADOPTING_POWER).catch(() => [] as string[])) ?? [];
  // THE BELL SAYS WHAT THE APPLICANT WAS TOLD: with no link on their letter and page, this role writes with times. Asked
  // of the same links they were given, once a person's yes and the role's open review let them make a time at all.
  const writes = kindOfRef(ref) === "open" && mayBookOf(await repo.stepsOf(pool, ref)) && !(await reviewOpensAt(pool, ref)) && !(await stepBookingOf(pool, ref, roleId)).links.length;
  if (opts.timesOnly && !writes) return;
  const key = `app:${ref}:iv:${position}${opts.timesOnly ? ":times" : ""}${opts.timesOnly === "again" ? ":again" : ""}`;
  for (const userId of told) {
    if (recused.has(userId) || (await isTheApplicant(deps, ref, userId))) continue;
    // One key for each way the sentence reads: with the applicant's name, and without one.
    if (applicant !== null) {
      await deps.notify({
        userId,
        type: "application_interview_turn",
        title: writes ? REVIEW_WORDS.timesTitle(applicant, minutes) : REVIEW_WORDS.turnTitle(applicant, minutes),
        body: writes ? REVIEW_WORDS.timesBody : REVIEW_WORDS.turnBody,
        link: scorecardHref(ref),
        actorUserId: null,
        dedupeKey: `${key}:${userId}`,
        words: writes ? { key: "application.timesWaiting", params: { applicant, minutes } } : { key: "application.turnWaiting", params: { applicant, minutes } },
      });
    } else {
      await deps.notify({
        userId,
        type: "application_interview_turn",
        title: writes ? REVIEW_WORDS.timesTitle(applicant, minutes) : REVIEW_WORDS.turnTitle(applicant, minutes),
        body: writes ? REVIEW_WORDS.timesBody : REVIEW_WORDS.turnBody,
        link: scorecardHref(ref),
        actorUserId: null,
        dedupeKey: `${key}:${userId}`,
        words: writes ? { key: "application.timesWaitingAnon", params: { minutes } } : { key: "application.turnWaitingAnon", params: { minutes } },
      });
    }
  }
}

// ── Scoring ─────────────────────────────────────────────────────────────────

export type ScoreOutcome = { ok: true; scoresIn: boolean } | { ok: false; status: number; error: string; field?: string };

async function confirmedDetail(db: Db, ref: string): Promise<{ roleIds: string[]; criteria: Criterion[]; mode: ConversationMode; holdConsent: boolean; reviewFirst: boolean; applicantUserId: string | null; statusHash: string | null; at: Date } | null> {
  const step = (await repo.stepsOf(db, ref)).find((s) => s.kind === "confirmed");
  if (!step) return null;
  const d = step.detail ?? {};
  return {
    roleIds: Array.isArray(d.roleIds) ? d.roleIds.map(String) : [],
    criteria: parseCriteria(d.criteria),
    mode: parseConversationMode(d.mode),
    holdConsent: d.holdConsent === true,
    reviewFirst: d.reviewFirst === true,
    applicantUserId: typeof d.applicantUserId === "string" ? d.applicantUserId : null,
    statusHash: typeof d.statusHash === "string" ? d.statusHash : null,
    at: step.at,
  };
}

/** Whether this account is the applicant. By stored account, or for an open proposal by its address's account. */
/**
 * Whether a team notice would reach the applicant's own account (QA round 5): the account stamped at confirm, or the
 * account the application is trusted to be. A notice is never sent there, whatever role they hold.
 */
async function isTheApplicant(deps: Pick<ReviewDeps, "getPool"> & Partial<Pick<ReviewDeps, "members">>, ref: string, userId: string): Promise<boolean> {
  if ((await confirmedDetail(deps.getPool(), ref))?.applicantUserId === userId) return true;
  if (!deps.members) return false;
  return isApplicant(deps as ReviewDeps, ref, userId).catch(() => false);
}

export async function isApplicant(deps: ReviewDeps, ref: string, userId: string): Promise<boolean> {
  const pool = deps.getPool();
  if (kindOfRef(ref) !== "open") {
    const d = await confirmedDetail(pool, ref);
    if (d) return d.applicantUserId === userId;
    // A member's own application that never entered the review (the usual case): its candidate is the applicant, so
    // the references a first long-term role asks for are given by them alone (shared/applicantOnboarding.ts).
    return (await readSeatApplication(pool, ref))?.candidateUserId === userId;
  }
  // An open proposal is asked now, never by the account stored at confirm: a row confirmed before the
  // audit of 15 Nov 2026 may have stored an account that never proved the address (server/lib/applicantAccount.ts).
  const p = await proposals.readOpenProposal(pool, ref);
  return !!p && (await trustedAccountFor(deps.members, p, pool)) === userId;
}

async function decided(db: Db, ref: string): Promise<boolean> {
  return (await repo.stepsOf(db, ref)).some((s) => s.kind === "decided");
}

/**
 * ONE INTERVIEWER'S SCORECARD. Refused unless the interview is the open one
 * (the order), the scorer holds the interviewing role now, did not step out,
 * and is not the applicant. Every criterion needs a level and a line of
 * evidence. When it was the last, "interviews done" is stamped and, where the
 * village asked for it, the circle's consent round opens.
 */
/**
 * `interviewer`: the route asked `writesAsInterviewer` (server/lib/applicantReaders.ts): a person holding the
 * "Welcome guide / interviewer" badge's key, never through the connector, never an agent account (Rye, 29 Nov 2026,
 * asked whether interviewer-badge holders also write their interview notes and scores: "Yes"). It counts them an
 * interviewer of the conversation that is open, so they write their OWN scorecard there, by the same rules as anybody:
 * never on their own application, never once they stepped out, once per conversation.
 * A card accepted only for the badge (the scorer does not hold the conversation's own role) RECORDS ONLY: it closes,
 * opens, stamps and sends nothing, and never takes the conversation from its role holder.
 */
export async function submitScore(deps: ReviewDeps, p: { ref: string; interviewId: number; scorerId: string; body: unknown; interviewer?: boolean }): Promise<ScoreOutcome> {
  const pool = deps.getPool();
  const at = deps.now();
  const d = await confirmedDetail(pool, p.ref);
  if (!d) return { ok: false, status: 404, ...refusalWords("common.proposalNotHere", REVIEW_WORDS.notFound) };
  if (await decided(pool, p.ref)) return { ok: false, status: 409, ...refusalWords("application.proposalBeenDecidedScoresNo", REVIEW_WORDS.gone) };
  if (await isApplicant(deps, p.ref, p.scorerId)) return { ok: false, status: 403, ...refusalWords("application.nobodyScoresTheirOwnProposal", REVIEW_WORDS.own) };
  if ((await repo.recusedUsers(pool, p.ref)).includes(p.scorerId)) return { ok: false, status: 403, ...refusalWords("application.steppedOutOne", REVIEW_WORDS.recused) };
  const parsed = parseScoreInput(p.body, criteriaOf(d.criteria));
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error, ...(parsed.field ? { field: parsed.field } : {}) };
  const gut = parseGutInput(p.body);
  if (!gut.ok) return { ok: false, status: 400, error: gut.error, field: gut.field };

  let opened: { position: number; roleId: string; minutes: number } | null = null;
  let scoresIn = false;
  let recordedOnly = false;
  const out = await inTransaction(pool, async (conn): Promise<ScoreOutcome | null> => {
    const list = await repo.interviewsOf(conn, p.ref, true);
    const iv = list.find((i) => i.id === p.interviewId);
    if (!iv) return { ok: false, status: 404, ...refusalWords("common.proposalNotHere", REVIEW_WORDS.notFound) };
    if (iv.state === "scored") return { ok: false, status: 409, ...refusalWords("application.scorecardAlready", REVIEW_WORDS.alreadyScored) };
    if (iv.state === "skipped") return { ok: false, status: 409, ...refusalWords("application.proposalBeenDecidedScoresNo", REVIEW_WORDS.gone) };
    const open = currentInterview(list);
    if (iv.state !== "open" || !open || open.id !== iv.id) return { ok: false, status: 409, ...refusalWords("application.conversationNotOpenedYetOpens", REVIEW_WORDS.notYourTurn) };
    const holdsRole = (await repo.liveHoldersOfRole(conn, iv.roleId)).includes(p.scorerId);
    if (!holdsRole && !p.interviewer) return { ok: false, status: 403, ...refusalWords("application.onlyHolderRoleConversationWrite", REVIEW_WORDS.notAnInterviewer) };
    if (!holdsRole) {
      // THE BADGE RECORDS ONLY: Rye granted the badge its holder's own notes and scores, not stage moves or letters
      // (whether a badge score should move the application on is still being asked). Stored as this person's card,
      // it closes nothing, opens nothing, stamps nothing and tells nobody; the role holder's own card still moves it.
      if (await repo.hasScoredInterview(conn, iv.id, p.scorerId)) return { ok: false, status: 409, ...refusalWords("application.scorecardAlready", REVIEW_WORDS.alreadyScored) };
      await repo.insertScores(conn, p.ref, iv.id, p.scorerId, parsed.entries, at);
      await repo.insertGut(conn, p.ref, iv.id, p.scorerId, gut.gut, at);
      recordedOnly = true;
      return null;
    }
    if (!(await repo.closeInterviewScored(conn, iv.id, p.scorerId, at))) return { ok: false, status: 409, ...refusalWords("application.scorecardAlready", REVIEW_WORDS.alreadyScored) };
    await repo.insertScores(conn, p.ref, iv.id, p.scorerId, parsed.entries, at);
    await repo.insertGut(conn, p.ref, iv.id, p.scorerId, gut.gut, at);
    await repo.stampStep(conn, { ref: p.ref, kind: "interview", subject: String(iv.position), at, actorUserId: null });
    const after = list.map((i) => (i.id === iv.id ? { ...i, state: "scored" as const } : i));
    const next = nextAfter(after, iv.position);
    // The final conversation never opens by itself (the lead, 27 Nov 2026: "once they have their proposal solid and
    // they passed this step they move to their final conversation"): a person moves the application there.
    // REVIEWED FIRST (QA round 5): the conversation after the first belongs to References and proposal, which a
    // shortlist yes begins. Until that yes it stays waiting (its link once went out during Our review);
    // `openAfterShortlist` opens it then.
    const waitsForYes = d.reviewFirst && !(await repo.stepsOf(conn, p.ref)).some((s) => s.kind === "shortlist" && s.detail?.answer === "yes");
    if (next && !next.final && !waitsForYes && (await repo.openInterview(conn, next.id, at))) opened = { position: next.position, roleId: next.roleId, minutes: next.minutes };
    else if (interviewsDone(after)) {
      scoresIn = await repo.stampStep(conn, { ref: p.ref, kind: "scores_in", at });
    }
    return null;
  });
  if (out) return out;
  if (recordedOnly) return { ok: true, scoresIn: false };
  await afterMove(deps, p.ref, opened, scoresIn, d.holdConsent);
  return { ok: true, scoresIn };
}

/** The notices and the consent round that follow a score or a skipped interview. Keys are stable, so a retry repeats nothing. */
async function afterMove(deps: ReviewDeps, ref: string, opened: { position: number; roleId: string; minutes: number } | null, scoresIn: boolean, holdConsent: boolean): Promise<void> {
  if (opened) {
    const name = kindOfRef(ref) === "open" ? ((await proposals.readOpenProposal(deps.getPool(), ref))?.name ?? null) : null;
    await tellInterviewers(deps, ref, opened.position, opened.roleId, opened.minutes, firstName(name));
  }
  // A written-up conversation can begin References and proposal (the first) or Agreement (the final one): that
  // stage's next-step letter, once (server/lib/applicantStageLetters.ts).
  const staged = kindOfRef(ref) === "open" ? !!(await deps.tellApplicant?.stage?.(ref)) : false;
  // Ruling 7 (QA round 5, item 8): the final written up, its own letter, once: refine, then send it on.
  if (kindOfRef(ref) === "open") await deps.tellApplicant?.ready?.(ref);
  if (scoresIn) {
    await deps.notifyAdmins("governance", REVIEW_WORDS.interviewsDone(await roleNamesOf(deps, ref)), `app:${ref}:scores-in`, scorecardHref(ref));
    // RULING 7 (the lead, 27 Nov 2026): the circle's consent round waits for the proposal to be SENT to the anchor
    // circle (server/lib/applicantOnboarding.ts `sendToCircle`). Writing up the last conversation opens nothing: QA
    // pass 1 saw "Your proposal is with the circle" after the Community write-up, before the final call.
    void staged;
    void holdConsent;
  }
}

/**
 * A SHORTLIST YES OPENS THE NEXT CONVERSATION (QA round 5), when the one before it is done and it was held back for
 * the yes (reviewed first). Its holders hear it; the applicant's letter is References and proposal's own.
 */
export async function openAfterShortlist(deps: ReviewDeps, ref: string): Promise<void> {
  const pool = deps.getPool();
  const at = deps.now();
  const opened = await inTransaction(pool, async (conn) => {
    const list = [...(await repo.interviewsOf(conn, ref, true))].sort((a, b) => a.position - b.position);
    const talks = list.filter((i) => !i.final);
    if (talks.some((i) => i.state === "open")) return null;
    const next = talks.find((i) => i.state === "waiting");
    if (!next || !talks.some((i) => i.state === "scored" || i.state === "skipped")) return null;
    return (await repo.openInterview(conn, next.id, at)) ? { position: next.position, roleId: next.roleId, minutes: next.minutes } : null;
  });
  if (!opened) return;
  const name = kindOfRef(ref) === "open" ? ((await proposals.readOpenProposal(pool, ref))?.name ?? null) : null;
  await tellInterviewers(deps, ref, opened.position, opened.roleId, opened.minutes, firstName(name));
}

/**
 * THE BOOKING LETTER A SHORTLIST YES SENDS (the lead, 30 Nov 2026: "applicants should only be exposed a booking link
 * when they are shortlisted"). On the default track the first conversation opens as the address confirms, and its link
 * is held back until the yes (`mayBookOf`); no stage letter goes at that moment, because the shortlist keeps the
 * application in Our review. So the yes sends the open conversation's own letter with its link, once (a stable part).
 * The review-first track does not need it: `openAfterShortlist` opens the next conversation and its letter carries the
 * link. Nothing goes to them when there is no link to give: their page says we write with times, so the role holding
 * the conversation hears now that the applicant waits for theirs. Its first bell rang as the address confirmed, before
 * anybody had said yes.
 */
export async function tellBookingAfterShortlist(deps: ReviewDeps, ref: string): Promise<boolean> {
  if (kindOfRef(ref) !== "open" || !deps.tellApplicant) return false;
  const pool = deps.getPool();
  const open = (await repo.interviewsOf(pool, ref)).filter((i) => !i.final).find((i) => i.state === "open");
  if (!open) return false;
  const step = await stepBookingOf(pool, ref, open.roleId, await applicantLangOfRef(pool, ref));
  if (!step.links.length) {
    await tellInterviewers(deps, ref, open.position, open.roleId, open.minutes, firstName((await proposals.readOpenProposal(pool, ref))?.name ?? null), { quietApplicant: true, timesOnly: true });
    return false;
  }
  await deps.tellApplicant(ref, "conversation", { part: `shortlisted-${open.position}`, withRole: step.label, minutes: open.minutes, bookingUrl: step.links[0]?.url ?? null, bookingLinks: step.links });
  return true;
}

const firstName = (full: string | null): string | null => (full ? (full.trim().split(/\s+/)[0] ?? null) : null);

async function roleNamesOf(deps: ReviewDeps, ref: string): Promise<string[]> {
  const d = await confirmedDetail(deps.getPool(), ref);
  const names = await repo.roleNamesById(deps.getPool(), d?.roleIds ?? []);
  return (d?.roleIds ?? []).map((id) => names.get(id) ?? id);
}

// ── The circle's consent round, after the interviews ────────────────────────

/**
 * Open the consent round for an open proposal whose ask was held back. The same
 * holders `confirmAndAsk` would have asked, the same 2 business days from now.
 * Does nothing twice: a proposal that already has asks, or is no longer waiting,
 * is left alone.
 */
export async function openConsentRound(deps: ReviewDeps, ref: string, opts: { tellApplicant?: boolean } = {}): Promise<boolean> {
  if (kindOfRef(ref) !== "open") return false;
  const pool = deps.getPool();
  const p = await proposals.readOpenProposal(pool, ref);
  if (!p || p.status !== "confirmed") return false;
  if ((await asksFor(pool, [ref])).get(ref)?.length) return false;
  const at = deps.now();
  const closesAt = consentClosesAt(at, deps.calendar().timezone || "UTC");
  const own = await trustedAccountFor(deps.members, p, pool);
  // THE ANCHOR CIRCLE IS ASKED (QA round 5: every word says Anchor Circle), its holders; the applied roles' own
  // circles only in a village that marks no anchor circle.
  const anchor = await repo.anchorCircleIdOf(pool);
  const circleOf = new Map((await listOrgRoles(pool)).map((r) => [r.id, r.circleId]));
  const circles: string[] = anchor ? [anchor] : [];
  if (!anchor) {
    for (const r of p.body.roles) {
      const c = circleOf.get(r.roleId);
      if (c && !circles.includes(c)) circles.push(c);
    }
  }
  const recused = new Set(await repo.recusedUsers(pool, ref));
  const holders = await holdersInCircles(pool, circles);
  const asked: Array<{ userId: string; circleId: string }> = [];
  for (const circleId of circles) {
    for (const h of holders) {
      if (h.circleId !== circleId || h.userId === own || recused.has(h.userId) || asked.some((a) => a.userId === h.userId)) continue;
      asked.push({ userId: h.userId, circleId });
    }
  }
  await insertAsks(pool, asked.map((a) => ({ proposalId: ref, userId: a.userId, circleId: a.circleId, askedAt: at, closesAt })));
  // An AI agent holding a role is never asked (D31); the round says so.
  const agents = await repo.agentRoleNamesInCircles(pool, circles);
  await repo.stampStep(pool, { ref, kind: "consent", at, detail: agents.length ? { skippedAgents: agents } : undefined });
  if (deps.tellApplicant && opts.tellApplicant !== false) await deps.tellApplicant(ref, "consent");
  const names = await roleNamesOf(deps, ref);
  const closesOn = civilDateKey(new Date(closesAt.getTime() - 1), deps.calendar().timezone || "UTC");
  const roleList = names.join(", ");
  const talked = (await repo.interviewsOf(pool, ref)).length > 0;
  for (const a of asked) {
    await deps.notify({
      userId: a.userId,
      type: "open_role_proposal_consent_ask",
      title: `Consent is asked for ${roleList}`,
      body: `${talked ? "The conversations are written up. " : ""}Consent or object by ${closesOn}.${agents.length ? ` ${REVIEW_WORDS.agentsSkipped(agents)}` : ""}`,
      link: openProposalHref(ref),
      actorUserId: null,
      dedupeKey: `op:${ref}:ask:${a.userId}`,
    });
  }
  return true;
}

// ── Reading scorecards ──────────────────────────────────────────────────────

export interface ScorecardView {
  criteria: Criterion[];
  /** How the conversations are booked, in words, and which mode (D30). */
  booking: { mode: ConversationMode; words: string };
  interviews: Array<{
    position: number;
    roleName: string;
    minutes: number;
    final: boolean;
    state: string;
    /** Only the viewer's own, or all of them when the rule lets the viewer read. */
    entries: Array<{ criterionId: string; level: string; evidence: string }> | null;
    /** The interviewer's gut check (yes, no, not sure, and a line), read by the same rule as `entries`. It informs and never decides. */
    gut: GutCheck | null;
  }>;
  /** The interview this viewer may write now, if any. */
  mayScore: { interviewId: number; position: number; minutes: number } | null;
  mayRead: boolean;
}

/**
 * What a viewer reads of the scorecards. The rule is `mayReadScorecards`; the
 * viewer's own card is always theirs. A card is named by the interviewing
 * ROLE, never the person. The applicant gets `null`: nothing at all.
 */
export async function scorecardsFor(deps: ReviewDeps, ref: string, viewerId: string, opts: { guide?: boolean; interviewer?: boolean } = {}): Promise<ScorecardView | null> {
  const pool = deps.getPool();
  const d = await confirmedDetail(pool, ref);
  if (!d) return null;
  if (await isApplicant(deps, ref, viewerId)) return null;
  const interviews = await repo.interviewsOf(pool, ref);
  const scores = await repo.scoresOf(pool, ref);
  const heldRoles = new Set(await repo.rolesHeldBy(pool, viewerId));
  const recused = (await repo.recusedUsers(pool, ref)).includes(viewerId);
  const submitted = scores.some((s) => s.scorerUserId === viewerId);
  // The placers, the welcoming role and the community role beside the holders of `org.seat` (server/lib/onboardingRole.ts).
  const seatHolders = await applicationDeciders(deps);
  // The welcome guide (`applicants.read`, asked by the read door) reads every scorecard and scores none: `mayScore`
  // below reads the conversation roles they hold, and `submitScore` asks again.
  const mayRead = (!!opts.guide && !recused) || mayReadScorecards({
    isApplicant: false,
    isInterviewer: interviews.some((i) => heldRoles.has(i.roleId)),
    hasSubmitted: submitted,
    recused,
    holdsSeatPower: seatHolders.includes(viewerId),
    // The scorecards are gathered for the role that makes the final call (shared/applicantOnboarding.ts).
    holdsFinalCall: (await finalCallHolders(pool)).includes(viewerId),
  });
  const names = await repo.roleNamesById(pool, interviews.map((i) => i.roleId));
  const cur = currentInterview(interviews);
  // The interviewer badge scores the conversation that is open (Rye, 29 Nov 2026: "Yes"), as `submitScore` lets it.
  const mine = cur && (heldRoles.has(cur.roleId) || !!opts.interviewer) && !recused ? cur : null;
  return {
    // The criteria the score is checked against (`scoreInterview` below), so the form asks exactly what the save
    // needs. A role that named no interviewers stored none, and the save holds it to FALLBACK_CRITERIA: serving the
    // empty list drew a scorecard with no rows that could never be saved, and the application could not leave its
    // final conversation.
    criteria: criteriaOf(d.criteria),
    booking: { mode: d.mode, words: bookingWords(interviews.map((i) => names.get(i.roleId) ?? i.roleId)) },
    mayRead,
    mayScore: mine ? { interviewId: mine.id, position: mine.position, minutes: mine.minutes } : null,
    interviews: interviews.map((i) => {
      const rows = scores.filter((s) => s.interviewId === i.id);
      const own = rows.filter((s) => s.scorerUserId === viewerId);
      // EACH INTERVIEWER SCORES ALONE (Rye, 30 Nov 2026, asked whether interviewers see each other's scorecards: "yes and
      // we see each others"): on the conversation this person may score now and has not, they see only their own card,
      // whatever else lets them read (the welcome guide's key included). Once theirs is in, they see the others'.
      const scoringAlone = !!mine && mine.id === i.id && own.length === 0;
      // The gut check is read by the same rule as the scorecard it rides with.
      const shown = mayRead && !scoringAlone ? rows : own;
      const cards = shown.filter((s) => s.criterionId !== GUT_CRITERION);
      const gut = shown.map(gutOfRow).find((g): g is GutCheck => !!g) ?? null;
      return {
        position: i.position,
        roleName: names.get(i.roleId) ?? i.roleId,
        minutes: i.minutes,
        final: i.final,
        state: i.state,
        entries: cards.length ? cards.map((s) => ({ criterionId: s.criterionId, level: s.level, evidence: s.evidence })) : null,
        gut,
      };
    }),
  };
}

// ── Recusal ─────────────────────────────────────────────────────────────────

/**
 * ONE CLICK, RECORDED. The person steps out of this application: they are not
 * asked again, may not score it or adopt it. An interview whose every holder
 * has stepped out is skipped, so the chain is never stuck on it; the admins are
 * told once.
 */
export async function recuse(deps: ReviewDeps, p: { ref: string; userId: string; reason: string | null }): Promise<{ ok: true; recorded: boolean } | { ok: false; status: number; error: string }> {
  const pool = deps.getPool();
  const at = deps.now();
  const d = await confirmedDetail(pool, p.ref);
  if (!d) return { ok: false, status: 404, ...refusalWords("common.proposalNotHere", REVIEW_WORDS.notFound) };
  if (await decided(pool, p.ref)) return { ok: false, status: 409, ...refusalWords("application.proposalBeenDecidedScoresNo", REVIEW_WORDS.gone) };
  const reason = p.reason ? p.reason.trim().slice(0, 300) || null : null;
  const recorded = await repo.insertRecusal(pool, { ref: p.ref, userId: p.userId, interviewId: null, reason, at });
  let opened: { position: number; roleId: string; minutes: number } | null = null;
  let scoresIn = false;
  let skippedRole: string | null = null;
  await inTransaction(pool, async (conn) => {
    let list = await repo.interviewsOf(conn, p.ref, true);
    const recused = new Set(await repo.recusedUsers(conn, p.ref));
    for (const iv of list) {
      if (iv.state === "scored" || iv.state === "skipped") continue;
      const holders = await repo.liveHoldersOfRole(conn, iv.roleId);
      if (holders.length > 0 && holders.every((h) => recused.has(h))) {
        await repo.skipInterview(conn, iv.id);
        skippedRole = iv.roleId;
        await repo.stampStep(conn, { ref: p.ref, kind: "interview", subject: String(iv.position), at, detail: { skipped: true } });
      }
    }
    list = await repo.interviewsOf(conn, p.ref, true);
    if (!list.some((i) => i.state === "open") && !interviewsDone(list)) {
      // Never the final conversation: a person moves the application there.
      const next = [...list].sort((a, b) => a.position - b.position).find((i) => i.state === "waiting" && !i.final);
      if (next && (await repo.openInterview(conn, next.id, at))) opened = { position: next.position, roleId: next.roleId, minutes: next.minutes };
    } else if (interviewsDone(list) && list.length) {
      scoresIn = await repo.stampStep(conn, { ref: p.ref, kind: "scores_in", at });
    }
  });
  if (skippedRole) await deps.notifyAdmins("governance", `Nobody is left to interview for ${skippedRole}, so that conversation was skipped`, `app:${p.ref}:skipped:${skippedRole}`, scorecardHref(p.ref), undefined, { words: { key: "alert.interviewSkipped", params: { skippedRole } } });
  await afterMove(deps, p.ref, opened, scoresIn, d.holdConsent);
  return { ok: true, recorded };
}

export async function hasRecused(deps: Pick<ReviewDeps, "getPool">, ref: string, userId: string): Promise<boolean> {
  return (await repo.recusedUsers(deps.getPool(), ref)).includes(userId);
}

// ── Our review: invite, or not (Phase A) ────────────────────────────────────

/** `label` is the role, as its booking button says it ("Ops"). */
export type ConversationListed = { roleId: string; role: string; label: string; minutes: number; bookingUrl: string | null; bookingLinks: BookingLink[]; final?: boolean };

export type ReviewAnswer =
  /** `toCircle`: the yes sent the proposal to the circle, because its role names no conversations. The caller's letter says so. */
  | { ok: true; conversations: ConversationListed[]; toCircle?: true }
  | { ok: false; status: number; error: string; code: "none" | "done" | "gone" | "order" };

/** The first season that begins after now, by name and first day: when a declined applicant may apply again. */
function nextSeasonOf(deps: Pick<ReviewDeps, "calendar">, now: Date): { name: string | null; startsOn: string } | null {
  const cal = deps.calendar();
  const today = civilDateKey(now, cal.timezone || "UTC");
  const next = cal.seasons
    .map((x: any) => ({ name: typeof x?.name === "string" && x.name.trim() ? x.name.trim() : null, startsOn: String(x?.startsOn ?? "").slice(0, 10) }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.startsOn) && x.startsOn > today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  return next ?? null;
}

/**
 * WHETHER AN INVITATION NOW WOULD CARRY A WAY TO BOOK WITH THIS ROLE (shared/conversationOrder.ts): the decide panel's
 * warning when the inviter puts first a role nobody can book with. The same sources as `stepBookingOf` (the role's own
 * link, else a holder's who has not stepped out and is not the applicant) and its review-window rule, read as if the
 * invitation had gone: before it, `mayBookOf` keeps every link back, so `stepBookingOf` itself always answers none.
 */
export async function bookableOnInvite(db: Db, ref: string, roleIds: readonly string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!roleIds.length) return out;
  if (!repo.reviewWindowOpen(await repo.applicationDeadline(db, ref).catch(() => null), new Date())) return out;
  const recused = new Set(await repo.recusedUsers(db, ref));
  const applicant = (await confirmedDetail(db, ref))?.applicantUserId ?? null;
  const urls = await repo.bookingUrlsById(db, [...roleIds]);
  for (const roleId of roleIds) {
    const holders = (await repo.liveHoldersOfRole(db, roleId)).filter((u) => !recused.has(u) && u !== applicant);
    if (roleBookingFor(roleId, await repo.bookingLinksOfMembers(db, holders), urls.get(roleId) ?? null).links.length) out.add(roleId);
  }
  return out;
}

/**
 * WHO WOULD HOLD EACH CONVERSATION, by first name, for the people deciding (the house rule for a signed-in member: the role,
 * then its holder's first name; shared/roleHolderLabel.ts). Never the applicant, nor anybody who stepped out of this one.
 */
export async function holdersToTalkWith(db: Db, ref: string, roleIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  // Nothing listed: a role with no conversations, or a member who may read the page and not decide.
  if (!roleIds.length) return out;
  const recused = new Set(await repo.recusedUsers(db, ref));
  const applicant = (await confirmedDetail(db, ref))?.applicantUserId ?? null;
  for (const h of await repo.holdersByRole(db, roleIds)) {
    if (recused.has(h.userId) || h.userId === applicant) continue;
    out.set(h.roleId, [...(out.get(h.roleId) ?? []), h.name]);
  }
  return out;
}

/** The application's conversations in order, by role name and minutes, each with how it is booked (`stepBookingOf`): what the invitation lists. */
export async function conversationsOf(db: Db, ref: string): Promise<ConversationListed[]> {
  const list = await repo.interviewsOf(db, ref);
  const names = await repo.roleNamesById(db, list.map((i) => i.roleId));
  const out: ConversationListed[] = [];
  for (const i of list) {
    const step = await stepBookingOf(db, ref, i.roleId);
    out.push({ roleId: i.roleId, role: names.get(i.roleId) ?? i.roleId, label: step.label, minutes: i.minutes, bookingUrl: step.links[0]?.url ?? null, bookingLinks: step.links, ...(i.final ? { final: true } : {}) });
  }
  return out;
}

/** How long a final conversation is said to run when no role card names it. */
const FINAL_MINUTES = 30;

/**
 * THE CONVERSATIONS THE INVITATION NAMES (the lead, 27 Nov 2026: "mention all 3 calls"): the application's own, and the
 * final one with the role that makes the final call when the role's list names none (it opens later, by a person's
 * move). No booking link rides on it: a later step's link is never given early.
 */
export async function conversationsToName(db: Db, ref: string): Promise<ConversationListed[]> {
  const list = await conversationsOf(db, ref);
  if (list.some((c) => c.final)) return list;
  const roleId = stringVar(FINAL_CALL_ROLE_VARIABLE).trim();
  if (!roleId) return list;
  const name = (await repo.roleNamesById(db, [roleId])).get(roleId);
  if (!name) return list;
  const label = roleShortLabel(roleId, name, stringVar(ROLE_SHORT_LABELS_VARIABLE));
  return [...list, { roleId, role: name, label, minutes: FINAL_MINUTES, bookingUrl: null, bookingLinks: [], final: true }];
}

/** Whether our review still waits on this application: it has a review step and nobody has answered it. */
export async function reviewWaits(deps: Pick<ReviewDeps, "getPool">, ref: string): Promise<boolean> {
  return reviewStageOf(await repo.stepsOf(deps.getPool(), ref)) === "review";
}

/** The answer's own checks, shared by both: a review step, still unanswered, the application still open. */
async function answerable(db: Db, ref: string): Promise<Exclude<ReviewAnswer, { ok: true }> | null> {
  const steps = await repo.stepsOf(db, ref);
  const stage = reviewStageOf(steps);
  if (!stage) return { ok: false, status: 409, error: DECIDE_WORDS.review.none, code: "none" };
  if (steps.some((s) => s.kind === "decided")) return { ok: false, status: 409, error: REVIEW_WORDS.gone, code: "gone" };
  if (stage !== "review") return { ok: false, status: 409, error: DECIDE_WORDS.review.done, code: "done" };
  return null;
}

/**
 * INVITE TO THE CONVERSATIONS. One `review` step answers it (the unique key
 * admits one answer, so a not-invited letter pressed at the same moment loses),
 * the first reply is stamped with it so the reply clock stops, and the first
 * conversation opens. Its holders hear it waits on them. The caller has already
 * checked who may answer; the one letter is the caller's to send.
 *
 * A ROLE THAT NAMES NO CONVERSATIONS goes straight to the circle's consent, so
 * this yes IS the send (`sendToCircle`, server/lib/applicantOnboarding.ts): it
 * stamps `to_circle`, which begins Agreement and fixes the proposal the circle
 * reads. Two letters used to go here, "your conversations are written up" and
 * "an invitation to talk", and the page asked to shortlist what the circle
 * already had. Somebody who only asked to talk ("Start a conversation") has no
 * proposal for a circle to read yet, so theirs stays an invitation to talk.
 */
export async function inviteToConversations(deps: ReviewDeps, ref: string, actorId: string, opts: { order?: unknown } = {}): Promise<ReviewAnswer> {
  const pool = deps.getPool();
  const at = deps.now();
  const refused = await answerable(pool, ref);
  if (refused) return refused;
  // THE INVITER'S ORDER (shared/conversationOrder.ts): read before anything is written, so a wrong list answers 400 and
  // leaves the review unanswered. Read again on the locked rows below.
  const asked = readConversationOrder(opts.order, await repo.interviewsOf(pool, ref));
  if (!asked.ok) return { ok: false, status: 400, error: asked.problem, code: "order" };
  let opened: { position: number; roleId: string; minutes: number } | null = null;
  let toCircle = false;
  const won = await inTransaction(pool, async (conn) => {
    // The proposal's own row first, as an edit and a send take it, so the circle reads the words as they stand now.
    const held = await proposals.readOpenProposal(conn, ref, true);
    if (!held || held.status !== "confirmed") return false;
    const rows = [...(await repo.interviewsOf(conn, ref, true))].sort((a, b) => a.position - b.position);
    const order = readConversationOrder(opts.order, rows);
    if (!order.ok) return false;
    if (!(await repo.stampStep(conn, { ref, kind: "review", at, actorUserId: actorId, detail: { answer: "invited", ...(order.order ? { order: order.order } : {}) } }))) return false;
    await repo.stampStep(conn, { ref, kind: "first_reply", at, actorUserId: actorId });
    if (order.order) {
      const movable = rows.filter((i) => !i.final);
      const byRole = new Map(movable.map((i) => [i.roleId, i]));
      await repo.reorderInterviews(conn, ref, order.order.map((r) => byRole.get(r)!.id), movable.map((i) => i.position));
    }
    const first = [...(await repo.interviewsOf(conn, ref, true))].sort((a, b) => a.position - b.position).find((i) => i.state === "waiting" && !i.final);
    if (first && (await repo.openInterview(conn, first.id, at))) opened = { position: first.position, roleId: first.roleId, minutes: first.minutes };
    if (!rows.length && held.body.kind !== "conversation") toCircle = await repo.stampStep(conn, { ref, kind: "to_circle", at, actorUserId: actorId, detail: { by: "team" } });
    return true;
  });
  if (!won) return { ok: false, status: 409, error: DECIDE_WORDS.review.done, code: "done" };
  const conversations = await conversationsOf(pool, ref);
  const o = opened as { position: number; roleId: string; minutes: number } | null;
  if (o) {
    const name = (await proposals.readOpenProposal(pool, ref))?.name ?? null;
    await tellInterviewers(deps, ref, o.position, o.roleId, o.minutes, firstName(name));
  } else if (toCircle) {
    // The circle is asked; the applicant's one letter is the caller's (one letter a moment).
    await openConsentRound(deps, ref, { tellApplicant: false });
  }
  return { ok: true, conversations, ...(toCircle ? { toCircle: true as const } : {}) };
}

/**
 * NOT INVITED. One `review` step answers it, the same way, so it can never
 * stand beside an invitation. The caller marks the proposal declined and sends
 * the letter; this only records our review's answer.
 */
export async function answerNotInvited(deps: Pick<ReviewDeps, "getPool" | "now">, ref: string, actorId: string): Promise<ReviewAnswer> {
  const pool = deps.getPool();
  const refused = await answerable(pool, ref);
  if (refused) return refused;
  if (!(await repo.stampStep(pool, { ref, kind: "review", at: deps.now(), actorUserId: actorId, detail: { answer: "not_invited" } }))) {
    return { ok: false, status: 409, error: DECIDE_WORDS.review.done, code: "done" };
  }
  return { ok: true, conversations: [] };
}

// ── Steps the doors stamp ───────────────────────────────────────────────────

/** A person sent the first reply. Stamped once. */
export async function stampFirstReply(deps: Pick<ReviewDeps, "getPool" | "now">, ref: string, actorId: string): Promise<boolean> {
  const pool = deps.getPool();
  if (!(await confirmedDetail(pool, ref))) return false;
  return repo.stampStep(pool, { ref, kind: "first_reply", at: deps.now(), actorUserId: actorId });
}

/** The decision landed (adopted, declined or withdrawn). Stamped once; a ref with no review is left alone. */
export async function stampDecided(deps: Pick<ReviewDeps, "getPool" | "now">, ref: string, how: "adopted" | "declined" | "withdrawn", extra: { by?: string | null; byApplicant?: true; skipped?: readonly string[] } = {}): Promise<void> {
  try {
    const pool = deps.getPool();
    if (!(await repo.stepsOf(pool, ref)).some((s) => s.kind === "confirmed")) return;
    // WHO DECIDED (the lead, 30 Nov 2026: "track every point of interaction"): the person who pressed, as the step's
    // actor only, never in its detail, so `clearReviewOf` takes it off with every other step's actor.
    await repo.stampStep(pool, { ref, kind: "decided", at: deps.now(), actorUserId: extra.by ?? null, detail: { how, ...(extra.byApplicant ? { byApplicant: true } : {}), ...(extra.skipped?.length ? { skipped: [...extra.skipped] } : {}) } });
  } catch (e) {
    // The decision stands; a step that did not stamp is not the decider's problem.
    console.warn(`[application-review] the decided step for ${ref} was not stamped: ${String((e as Error)?.message ?? e)}`);
  }
}

/** Whether the interviews are all in. A ref with no review reads as done, so an old application is never held. */
export async function interviewsAreIn(deps: Pick<ReviewDeps, "getPool">, ref: string): Promise<boolean> {
  const pool = deps.getPool();
  if (!(await repo.stepsOf(pool, ref)).some((s) => s.kind === "confirmed")) return true;
  return interviewsDone(await repo.interviewsOf(pool, ref));
}

// ── Splitting the conversations over days (D30) ─────────────────────────────

/**
 * The applicant or a holder asks for the conversations to be booked over days
 * rather than as one block. Recorded on the "confirmed" step's detail, and only
 * while no conversation has been held, so a block already under way stays as
 * booked. Asking twice changes nothing.
 */
export async function requestSplit(deps: ReviewDeps, ref: string): Promise<{ ok: true; changed: boolean } | { ok: false; status: number; error: string }> {
  const pool = deps.getPool();
  const d = await confirmedDetail(pool, ref);
  if (!d) return { ok: false, status: 404, ...refusalWords("common.proposalNotHere", REVIEW_WORDS.notFound) };
  if (await decided(pool, ref)) return { ok: false, status: 409, ...refusalWords("application.proposalBeenDecidedScoresNo", REVIEW_WORDS.gone) };
  const list = await repo.interviewsOf(pool, ref);
  if (list.some((i) => i.state === "scored")) return { ok: false, status: 409, ...refusalWords("application.conversationsStartedTheyStayBooked", REVIEW_WORDS.splitTooLate) };
  return { ok: true, changed: await repo.setMode(pool, ref, "split") };
}

// ── The applicant's status ──────────────────────────────────────────────────

/** The status page's data. Steps, roles and times only: never a score, a note or a gut check. A person appears only as a first name beside their own booking link. */
export async function statusOf(deps: ReviewDeps, ref: string): Promise<(Status & { hasAccount: boolean; nextSeason: { name: string | null; startsOn: string } | null; roles: string[]; roleIds: string[]; booking: string | null; bookNow: { role: string; label: string; url: string | null; links: BookingLink[]; booked: string | null; zone: string } | null; mode: ConversationMode; outcome: "adopted" | "declined" | "withdrawn" | null; replyMoons: number | null; afterFounding: boolean; referencesGiven: number | null; referencesAsked: { given: number | null; mayAdd: boolean; mayEdit: boolean; reached?: boolean[] } | null; reviewAfter: string | null; locale: ApplicantLanguage; note: string | null; offer: Awaited<ReturnType<typeof applicantOffer>>; objections: string[]; reviewFirst: boolean; notInvited: boolean; stayClose: { name: string; href: string } | null; closed: boolean; invitation: InvitationDoor }) | null> {
  const pool = deps.getPool();
  const steps = await repo.stepsOf(pool, ref);
  const confirmed = steps.find((s) => s.kind === "confirmed");
  if (!confirmed) return null;
  const decidedStep = steps.find((s) => s.kind === "decided");
  const interviews = await repo.interviewsOf(pool, ref);
  const names = await repo.roleNamesById(pool, interviews.map((i) => i.roleId));
  const tz = deps.calendar().timezone || "UTC";
  const asks = kindOfRef(ref) === "open" ? ((await asksFor(pool, [ref])).get(ref) ?? []) : [];
  const how = decidedStep?.detail?.how;
  const stage = reviewStageOf(steps);
  const s = statusFor({
    reviewFirst: stage !== null,
    invitedAt: stage === "invited" ? (steps.find((x) => x.kind === "review")?.at ?? null) : null,
    notInvited: stage === "not_invited",
    decided: how === "adopted" || how === "declined" || how === "withdrawn" ? how : decidedStep ? "declined" : null,
    firstReplyAt: steps.find((x) => x.kind === "first_reply")?.at ?? null,
    confirmedAt: confirmed.at,
    interviews: interviews.map((i) => ({ position: i.position, state: i.state, roleName: names.get(i.roleId) ?? i.roleId, minutes: i.minutes, final: i.final, dueAt: i.openedAt ? interviewDueAt(i.openedAt) : null })),
    consentOpen: asks.length > 0,
    consentClosesAt: asks.length ? asks.reduce((m, a) => (a.closesAt > m ? a.closesAt : m), asks[0].closesAt) : null,
    timeZone: tz,
    // References asked of a shortlisted applicant (shared/applicantOnboarding.ts): a step on the path until they are given.
    references: steps.some((x) => x.kind === "refs_asked") ? { given: steps.some((x) => x.kind === "refs_given") } : null,
  });
  const d = await confirmedDetail(pool, ref);
  const firstReplied = steps.some((x) => x.kind === "first_reply");
  const roleNames = await repo.roleNamesById(pool, d?.roleIds ?? []);
  const mode = d?.mode ?? "split";
  const booking = interviews.length ? bookingWords(interviews.map((i) => names.get(i.roleId) ?? i.roleId)) : null;
  const outcome = how === "adopted" || how === "declined" || how === "withdrawn" ? how : decidedStep ? "declined" : null;
  // About you (joining lane PR 2): the applicant sees HOW MANY references they gave, never who, and nobody else reads this page.
  // The language and the decider's note belong to the applicant: they ride on the applicant's own page only (token or their account), never on a decider's read.
  const own = kindOfRef(ref) === "open" ? await proposals.readOpenProposal(pool, ref) : null;
  const referencesGiven = own && own.body.backgroundCheck ? (own.body.references ?? []).length : null;
  // The references a shortlisted applicant is asked for: a count once given, never the details back, and the form while it waits.
  const refsAsked = steps.some((x) => x.kind === "refs_asked");
  const refsGiven = steps.some((x) => x.kind === "refs_given");
  // Once given, the applicant may replace them until somebody reaches out (the lead, 27 Nov 2026).
  const mayEdit = refsGiven && !decidedStep && kindOfRef(ref) === "open" ? await referencesEditable(pool, ref) : false;
  // Each reference reached or not, by its place in the list: never a name, a contact or a note (the lead, 27 Nov 2026).
  const reached = refsGiven ? (await storedReferencesOf(pool, ref)).map((r) => !!r.followedUpAt) : [];
  // The roles' application deadline, when one is set (0445): the page says when review happens.
  const reviewAfter = await repo.applicationDeadline(pool, ref).catch(() => null);
  const referencesAsked = refsAsked ? { given: refsGiven ? reached.length : null, mayAdd: !refsGiven && !decidedStep, mayEdit, ...(refsGiven ? { reached } : {}) } : null;
  // Reviewed first, the booking line waits for the invitation: before it, nothing is booked.
  const bookingShown = stage === "review" || stage === "not_invited" ? null : booking;
  // The conversation open now, and how to book it (`stepBookingOf`): the later ones are offered only as they open, in order.
  // When several people hold the role and each keeps a link, each is listed by first name so the applicant can pick.
  const openNow = bookingShown && !outcome ? interviews.find((i) => i.state === "open") ?? null : null;
  const now = openNow ? await stepBookingOf(pool, ref, openNow.roleId) : null;
  // With the time the applicant said they booked ("I've booked it", shared/callBooked.ts), and the village's zone to
  // say it beside theirs. Never who it is with: the role only.
  const bookNow = openNow && now
    ? { role: names.get(openNow.roleId) ?? openNow.roleId, label: now.label, url: now.links[0]?.url ?? null, links: now.links, ...(openNow.final ? { final: true } : {}), booked: openNow.bookedAt ? openNow.bookedAt.toISOString() : null, zone: stringVar(ALL_HANDS_VARIABLES.zone).trim() }
    : null;
  return {
    ...s,
    roles: (d?.roleIds ?? []).map((id) => roleNames.get(id) ?? id),
    // The roles' ids, so the page can hang each role's own painting beside its name (QA round 3). Public on /roles.
    roleIds: d?.roleIds ?? [],
    booking: bookingShown,
    bookNow,
    mode,
    outcome,
    // Until the first reply, an application for a role that opens after the founding team is told the reply waits (Rye, 14 Nov 2026).
    replyMoons: firstReplied ? replyMoonsNow() : await replyMoonsFor(pool, d?.roleIds ?? []),
    afterFounding: !firstReplied && (await afterFounding(pool, d?.roleIds ?? [])),
    referencesGiven,
    referencesAsked,
    reviewAfter,
    locale: own ? languageOf(own) : "en",
    note: own?.body.note ?? null,
    offer: outcome ? null : await applicantOffer(pool, ref),
    // Ruling 12: a decline at our review shows when the roles open again, the next season's first day.
    nextSeason: outcome === "declined" ? nextSeasonOf(deps, deps.now()) : null,
    // What the circle raised in its consent round, naming nobody: the applicant may read it (the lead, 27 Nov 2026:
    // "the anchor circle members and the applicant can see this but not anyone else").
    objections: kindOfRef(ref) === "open" ? ((await asksFor(pool, [ref])).get(ref) ?? []).filter((a) => a.answer === "object" && a.reason).map((a) => a.reason as string) : [],
    reviewFirst: stage !== null,
    // An application made from an account here: adopted, it signs in to its roles, never waits for an invitation.
    hasAccount: !!d?.applicantUserId,
    notInvited: stage === "not_invited",
    stayClose: stage === "not_invited" ? stayCloseProgram() : null,
    // Closed by the tidy job because nobody answered in time (server/lib/applicantFollowups.ts): the page says closed, never "you withdrew".
    closed: how === "withdrawn" && decidedStep?.detail?.quiet === true,
    // An adopted applicant whose invitation expired unused: the door to ask for a new one, or the thanks once asked.
    invitation: own && outcome === "adopted" ? await invitationDoorOf(pool, own) : "none",
  };
}

/**
 * The status page for an emailed link: the ref and the token it was given.
 * Two kinds of token read it. The first email's own token is random and only its
 * hash is kept (constant-time compare). The links the later updates carry
 * (the "conversation asked" and "terms changed" letters) are signed for this one
 * proposal, with an expiry, so the first link is never repeated or rotated;
 * `verifyLink` answers for the purpose `application_status` alone and the
 * payload must name this ref.
 */
export async function statusByToken(deps: ReviewDeps, ref: string, token: string) {
  if (!token) return null;
  const d = await confirmedDetail(deps.getPool(), ref);
  if (!d) return null;
  // Closed and its details removed: the link stops working, whatever it says (the lead, 27 Nov 2026).
  if (kindOfRef(ref) === "open" && (await proposals.isAnonymised(deps.getPool(), ref))) return null;
  if (d.statusHash) {
    const a = Buffer.from(hashToken(token));
    const b = Buffer.from(d.statusHash);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return statusOf(deps, ref);
  }
  const link = verifyLink("application_status", token);
  if (link && link.ref === ref) return statusOf(deps, ref);
  return null;
}

/**
 * A LINK TO AN APPLICATION SINCE CLOSED AND CLEARED (QA round 5): the page says it closed, instead of "that link does
 * not match a proposal". Only for a link that proves itself (the signed link every letter carries, or the first
 * email's token while its hash is still kept), so a ref cannot be probed: a wrong token still answers the plain 404.
 */
export async function closedByToken(deps: Pick<ReviewDeps, "getPool">, ref: string, token: string): Promise<boolean> {
  if (!token || kindOfRef(ref) !== "open") return false;
  if (!(await proposals.isAnonymised(deps.getPool(), ref))) return false;
  const link = verifyLink("application_status", token);
  if (link && link.ref === ref) return true;
  const d = await confirmedDetail(deps.getPool(), ref);
  if (!d?.statusHash) return false;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(d.statusHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Clocks: reminders only ──────────────────────────────────────────────────

export interface TickSummary {
  reminded: number;
  due: number;
  stale: number;
}

/**
 * THE HOURLY CLOCK. It reminds. It never adopts, declines, seats, renews or
 * starts anything, and it writes no step: a person does each of those.
 *  - the first reply is due 3 business days after confirm; a reminder at 2;
 *  - an interview open 14 days nudges its interviewing role;
 *  - an application that has not moved in ten days surfaces to the onboarding role.
 * Every notice has one stable key per event and recipient.
 */
export async function reviewClockTick(deps: ReviewDeps): Promise<TickSummary> {
  const pool = deps.getPool();
  const now = deps.now();
  const tz = deps.calendar().timezone || "UTC";
  const out: TickSummary = { reminded: 0, due: 0, stale: 0 };
  const roleId = (deps.onboardingRole?.() ?? "").trim();
  const onboarding = roleId ? await repo.liveHoldersOfRole(pool, roleId) : [];
  const tell = async (kind: "application_first_reply_due" | "application_stale", title: string, key: string, ref: string, words?: NoticeWordsRef | null) => {
    // Never the applicant's own account, even when they hold the welcoming role (QA round 5).
    const team: string[] = [];
    for (const userId of onboarding) if (!(await isTheApplicant(deps, ref, userId))) team.push(userId);
    if (team.length) {
      // The type is spelled out in the call, so the notification catalogue's producer scan sees both kinds.
      for (const userId of team) await deps.notify({ userId, type: kind === "application_stale" ? "application_stale" : "application_first_reply_due", title, link: scorecardHref(ref), actorUserId: null, dedupeKey: `${key}:${userId}`, words });
    } else {
      await deps.notifyAdmins("governance", title, key, scorecardHref(ref));
    }
  };
  for (const r of await repo.openReviews(pool)) {
    // Waiting for its role's review window (1 to 2 weeks after the deadline, the lead): not stalled, so no reminder.
    if (!repo.reviewWindowOpen(await repo.applicationDeadline(pool, r.ref).catch(() => null), now)) continue;
    const names = await roleNamesOf(deps, r.ref);
    if (!r.firstReplyAt) {
      // Reviewed first, the first reply IS our review's answer, and the reminder says what to do.
      const reviewed = (await confirmedDetail(pool, r.ref))?.reviewFirst === true;
      if (now >= firstReplyDueAt(r.confirmedAt, tz)) {
        await tell("application_first_reply_due", reviewed ? REVIEW_WORDS.reviewDue(names) : REVIEW_WORDS.firstReplyDue(names), `app:${r.ref}:reply-due`, r.ref, reviewed ? { key: "application.reviewDue", params: { roles: names } } : { key: "application.firstReplyDue", params: { roles: names } });
        out.due++;
      } else if (now >= firstReplyReminderAt(r.confirmedAt, tz)) {
        await tell("application_first_reply_due", reviewed ? REVIEW_WORDS.reviewReminder(names) : REVIEW_WORDS.firstReplyReminder(names), `app:${r.ref}:reply-reminder`, r.ref, reviewed ? { key: "application.reviewReminder", params: { roles: names } } : { key: "application.firstReplyReminder", params: { roles: names } });
        out.reminded++;
      }
    }
    if (isStale(r.lastAt, now)) {
      const bucket = Math.floor((now.getTime() - r.lastAt.getTime()) / (STALE_DAYS * 24 * 60 * 60 * 1000));
      await tell("application_stale", REVIEW_WORDS.stale(names), `app:${r.ref}:stale:${r.lastAt.getTime()}:${bucket}`, r.ref, { key: "application.proposalStale", params: { roles: names } });
      out.stale++;
    }
  }
  // The gentle nudges (the lead, 27 Nov 2026): reminders only, each once (server/lib/applicantNudges.ts).
  try {
    const { nudgeTick } = await import("./applicantNudges");
    await nudgeTick(deps);
  } catch (e) {
    console.error("[application-review] the nudges did not run", e);
  }
  // A stage letter a provider fault stopped goes again, still once (QA pass 3).
  try {
    const open = (await repo.openReviews(pool)).map((r) => r.ref).filter((ref) => kindOfRef(ref) === "open");
    if (open.length) await deps.tellApplicant?.retry?.(open);
  } catch (e) {
    console.error("[application-review] the stage letters could not be tried again", e);
  }
  return out;
}
