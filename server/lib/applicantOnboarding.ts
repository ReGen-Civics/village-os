/**
 * TAKING AN APPLICANT TO A DECISION: shortlist, references, follow-up owners,
 * the final conversation and the gathered view. The rules are
 * shared/applicantOnboarding.ts, the SQL server/repos/applicantOnboarding.ts
 * and the doors server/routes/applicantOnboarding.ts.
 *
 * Everything here builds on the review pipeline (server/lib/applicationReview.ts):
 * the steps are `application_steps`, the final conversation is an
 * `application_interviews` row, the scorecards are read through `scorecardsFor`
 * and its rule, the letter goes through `tellApplicant`, and the decision is
 * the existing adopt or decline. NOTHING HERE ADOPTS, DECLINES OR SEATS.
 *
 * ── NO AI IN SELECTION ──────────────────────────────────────────────────────
 *
 * Nothing in this file calls a model, and no tool the guide or a companion
 * holds reads these tables (server/lib/applicationReview.refusal.test.ts).
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  asksReferences,
  FINAL_CALL_ROLE_VARIABLE,
  FOLLOWUP_NOTE_MAX,
  FOLLOWUP_ROLE_VARIABLE,
  mayClaimReference,
  mayReadReference,
  mayBookOf,
  memberTrackOf,
  ONBOARDING_NOTICES,
  ONBOARDING_WORDS,
  parseReferenceList,
  parseShortlistAnswer,
  shortlistOf,
  shortlistRoundOf,
  talkTurnOf,
  trackOf,
  trackStates,
  sentToCircleOf,
  jumpedToOf,
  jumpedFromOf,
  mayGoToCircle,
  readyForFinalOf,
  TRACK,
  type ReferenceError,
  type ShortlistAnswer,
  type Track,
  type TrackFacts,
  type TrackStage,
  type TrackState,
} from "../../shared/applicantOnboarding";
import { stageAverages } from "../../shared/stageAverages";
import { REFERENCE_QUESTIONS_VARIABLE } from "../../shared/referenceQuestions";
import { finalFreezes, mayRefine, PROPOSAL_VERSIONS_MAX, readRefined, readVersions, REFINE_ERRORS, type ProposalVersion, type RefineView } from "../../shared/proposalRefine";
import { changedKeys, changedSince, editEntry, editLock, EDIT_REFUSALS, keysAcross, readEdits, withEdit, type EditKey, type EditRefusal, type ProposalEdit } from "../../shared/proposalEdits";
import { counterOfferOf } from "../../shared/counterOffer";
import { myStepsOf, waitingOf, type MyAct, type MyNextStepsRow, type MyStepFacts, type WaitingAct } from "../../shared/myNextStep";
import { consentState } from "../../shared/roleProposalConsent";
import { lastReadOf, markRead } from "../repos/applicationReads";
import { kindOfRef, parseCriteria, reviewStageOf } from "../../shared/applicationReview";
import * as review from "../repos/applicationReview";
import { rerouteRoles, tellRolesChanged, type RolesRerouted } from "./applicationRoles";
import { rolesCarryingCapability } from "./roleGrants";
import { ROLE_SHORT_LABELS_VARIABLE, roleShortLabel } from "../../shared/roleShortLabel";
import * as repo from "../repos/applicantOnboarding";
import * as notesRepo from "../repos/applicationConversationNotes";
import {
  CONVERSATION_NOTE_KINDS,
  mayHearReflection,
  mayReadConversationNotes,
  mayRemoveNote,
  NOTES_NOTICES,
  NOTES_WORDS,
  readNoteBody,
  type ConversationNoteKind,
  type ConversationNotesView,
  type ServedNote,
} from "../../shared/conversationNotes";
import * as guideRepo from "../repos/applicationGuide";
import { guideItems, mayUseGuide, readGuideNote, GUIDE_WORDS, type GuideItem, type GuideView } from "../../shared/conversationGuide";
import { sectionsForMany } from "./roleCardSections";
import * as proposals from "../repos/openProposals";
import type { OpenProposalBody } from "../../shared/openProposals";
import { asksFor } from "../repos/roleProposals";
import { inTransaction } from "../repos/liveSessions";
import { readApplication as readSeatApplication } from "../repos/seatApplications";
import { applicationHref } from "../../shared/seatApplications";
import { finalCallHolders, isApplicant, openAfterShortlist, stepBookingOf, tellBookingAfterShortlist, openConsentRound, scorecardHref, scorecardsFor, statusOf, tellInterviewers, type ReviewDeps, type ScorecardView } from "./applicationReview";
import { applicantOffer } from "./counterOffer";
import { BOOKED_WORDS, readBookedAt } from "../../shared/callBooked";
import { civilDateKey } from "../../shared/lunar";
import { wordsIn } from "../../shared/applicantWords";
import { parseRoleShortLabels } from "../../shared/roleShortLabel";
import { ALL_HANDS_VARIABLES, startOf, weekdayIndex, weekdayName, weekdayOfIso } from "../../shared/startDay";
import { oneOfEs, TRACK_SAYS, type TrackLang } from "../../shared/trackSays";
import { numberVar, stringVar } from "./variables";
import { isAgentAccount } from "../repos/agentAccounts";
import { applicationDeciders, isOnboardingPerson } from "./onboardingRole";
import { AGENT_TRANSCRIPT_NAME, agentNoteAuditText, agentNoteHeader, AGENT_NOTES_WORDS, readAgentNoteBody, type AgentConversations, type AgentNoteKind } from "../../shared/agentNotes";
import { writeNoteFile } from "./conversationNoteFiles";
import { servedText } from "../../shared/wholeCall";
import { recordEvent } from "./events";
import { askOnce, fewAtOnce, oneRead } from "./oneRead";

type Db = Pool | PoolConnection;

export type Refusal = { ok: false; status: number; error: string; code: string };

const refuse = (status: number, code: string, error: string): Refusal => ({ ok: false, status, error, code });

// ── Who the viewer is to this application ───────────────────────────────────

export interface Standing {
  isApplicant: boolean;
  recused: boolean;
  /** A live holder of the power to place people in roles, or a circle holder asked to consent. Never the applicant. */
  isReviewer: boolean;
  /** A live holder of the power to place people in roles: the one who answers the shortlist and asks for references. */
  holdsPower: boolean;
  /** Holds the role the village names for the final call. */
  isFinalCall: boolean;
  /** Holds a conversation role of this application (its list, or the final-call role): "Interviewers + placers". */
  isInterviewer: boolean;
  /** The circle asks them whether they consent, and they have not answered while its window is open. */
  owesConsent: boolean;
  /** The roles the viewer holds now, to tell which references they own. */
  roles: Set<string>;
  /**
   * The welcome guide's read (`applicants.read`, Rye, 29 Nov 2026; server/lib/applicantReaders.ts): reads everything a
   * reviewer reads, and no act. Set only by a READ door that asked the gate; `standingOf` never sets it, so every act
   * here, which asks `standingOf` itself, refuses a guide by construction.
   */
  guide: boolean;
}

export async function standingOf(deps: ReviewDeps, ref: string, viewerId: string): Promise<Standing> {
  const pool = deps.getPool();
  const own = await isApplicant(deps, ref, viewerId);
  const recused = (await review.recusedUsers(pool, ref)).includes(viewerId);
  // The placers: the live holders of `org.seat` and the people deciding beside them, the welcoming role and the
  // community role (server/lib/onboardingRole.ts).
  const holdsPower = !own && (await applicationDeciders(deps)).includes(viewerId);
  const ask = kindOfRef(ref) === "open" ? ((await asksFor(pool, [ref])).get(ref) ?? []).find((a) => a.userId === viewerId) : undefined;
  const isFinalCall = !own && (await finalCallHolders(pool)).includes(viewerId);
  const roles = new Set(await review.rolesHeldBy(pool, viewerId));
  const isInterviewer = !own && (isFinalCall || (await review.interviewsOf(pool, ref)).some((i) => roles.has(i.roleId)));
  const owesConsent = !own && !!ask && !ask.answer && ask.closesAt.getTime() > deps.now().getTime();
  return { isApplicant: own, recused, isReviewer: !own && (holdsPower || !!ask), holdsPower, isFinalCall, isInterviewer, owesConsent, roles, guide: false };
}

/** The reference rule's reader, from a standing ("Interviewers + placers"). */
const referenceReader = (s: Standing) => ({ isApplicant: s.isApplicant, recused: s.recused, isPlacer: s.holdsPower, isInterviewer: s.isInterviewer });

/** The member who claimed it ("I'll follow up") writes its notes; nobody is named an owner (ruling 22, QA round 5). */
const ownsReference = (_s: Standing, r: repo.StoredReference, viewerId: string): boolean => !!r.ownerUserId && r.ownerUserId === viewerId;

// ── A member's own application ──────────────────────────────────────────────

/** A member application as this stage reads it: who applied, whether it is still open, whether it is their first long-term role. */
export interface MemberApplicationFacts {
  candidateUserId: string;
  open: boolean;
  decided: "adopted" | "declined" | "withdrawn" | null;
  /** The candidate holds no live role seat now (shared/applicantOnboarding.ts `asksReferences`). */
  firstRole: boolean;
  roleIds: string[];
}

/** The facts of a member application (`sa-` ref), or null for an open proposal or an application that is not there. */
export async function memberApplicationFacts(db: Db, ref: string): Promise<MemberApplicationFacts | null> {
  if (kindOfRef(ref) !== "member") return null;
  const a = await readSeatApplication(db, ref);
  if (!a) return null;
  const open = a.status === "awaiting-holder" || a.status === "voting";
  const decided = open ? null : a.status === "adopted" ? "adopted" : a.status === "withdrawn" ? "withdrawn" : "declined";
  return { candidateUserId: a.candidateUserId, open, decided, firstRole: asksReferences("member", (await review.rolesHeldBy(db, a.candidateUserId)).length), roleIds: a.seatIds };
}

/** A member application outside the review: it has references here and nothing else (no shortlist, no final conversation). */
async function referencesOnly(db: Db, ref: string): Promise<boolean> {
  return kindOfRef(ref) === "member" && !(await review.stepsOf(db, ref)).some((s) => s.kind === "confirmed");
}

async function openAndConfirmed(db: Db, ref: string): Promise<Refusal | null> {
  const steps = await review.stepsOf(db, ref);
  if (kindOfRef(ref) === "member" && !steps.some((s) => s.kind === "confirmed")) {
    // A member application never enters the review: the application itself says whether it is there and still open.
    const m = await memberApplicationFacts(db, ref);
    if (!m) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
    return m.open ? null : refuse(409, "decided", ONBOARDING_WORDS.decided);
  }
  if (!steps.some((s) => s.kind === "confirmed")) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  if (steps.some((s) => s.kind === "decided")) return refuse(409, "decided", ONBOARDING_WORDS.decided);
  return null;
}

async function roleNamesOfApplication(db: Db, ref: string): Promise<string[]> {
  const confirmed = (await review.stepsOf(db, ref)).find((s) => s.kind === "confirmed");
  const ids: string[] = Array.isArray(confirmed?.detail?.roleIds) ? confirmed!.detail.roleIds.map(String) : ((await memberApplicationFacts(db, ref))?.roleIds ?? []);
  const names = await review.roleNamesById(db, ids);
  return ids.map((id) => names.get(id) ?? id);
}

// ── The shortlist ───────────────────────────────────────────────────────────

/**
 * SHORTLIST, OR NOT. One `shortlist` step answers it (the unique key admits one
 * answer). A "no" records the answer and nothing more: the decline and its
 * letter stay with the people who decide, through the existing door. While our
 * review still waits, the review comes first.
 */
export async function answerShortlist(deps: ReviewDeps, ref: string, viewerId: string, raw: unknown): Promise<{ ok: true; answer: ShortlistAnswer } | Refusal> {
  const pool = deps.getPool();
  const answer = parseShortlistAnswer(raw);
  if (!answer) return refuse(400, "answer", "Say yes or no.");
  if (await referencesOnly(pool, ref)) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused || !s.holdsPower) return refuse(403, "not_allowed", ONBOARDING_WORDS.notAllowed);
  const steps = await review.stepsOf(pool, ref);
  if (reviewStageOf(steps) === "review") return refuse(409, "review_first", ONBOARDING_WORDS.shortlistWaitsReview);
  if (reviewStageOf(steps) === "not_invited") return refuse(409, "decided", ONBOARDING_WORDS.decided);
  // One answer per round: a reopened shortlist takes its next answer in a round of its own (subject "again-<n>").
  if (shortlistOf(steps) !== null) return refuse(409, "done", ONBOARDING_WORDS.shortlistDone);
  // A role with no conversations goes to the circle at our review's yes: there is no shortlist left to answer, and a
  // "no" here would take the proposal back out of the circle's hands.
  if (sentToCircleOf(steps, await review.interviewsOf(pool, ref))) return refuse(409, "with_circle", "This proposal is with the circle now, so there is no shortlist to answer.");
  const round = shortlistRoundOf(steps);
  if (!(await review.stampStep(pool, { ref, kind: "shortlist", subject: round ? `again-${round}` : "", at: deps.now(), actorUserId: viewerId, detail: { answer } }))) return refuse(409, "done", ONBOARDING_WORDS.shortlistDone);
  // A yes begins References and proposal: the conversation held back for it opens (reviewed first, QA round 5), and
  // that stage's next-step letter goes, once.
  if (answer === "yes") {
    await openAfterShortlist(deps, ref);
    const staged = await deps.tellApplicant?.stage?.(ref);
    // The default track's first conversation has waited, open, for this yes; its link goes now (`mayBookOf`).
    if (!staged && reviewStageOf(steps) === null) await tellBookingAfterShortlist(deps, ref).catch((e) => console.warn("[onboarding] the booking letter did not go for %s", ref, e));
  }
  return { ok: true, answer };
}

/**
 * REOPEN A SHORTLIST "NO" (the lead, 30 Nov 2026: a recorded "reopen after a shortlist no"). The track already said
 * "reopen by talking it through with the team"; now the reopening is a person's recorded act, by the same people who
 * may answer the shortlist, and only while the answer is no and nothing is decided. The `reopened` step (its subject
 * the round) clears the answer (`shortlistOf`), and the next answer stands. Nothing is sent to the applicant.
 */
export async function reopenShortlist(deps: ReviewDeps, ref: string, viewerId: string): Promise<{ ok: true } | Refusal> {
  const pool = deps.getPool();
  if (await referencesOnly(pool, ref)) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused || !s.holdsPower) return refuse(403, "not_allowed", ONBOARDING_WORDS.notAllowed);
  const steps = await review.stepsOf(pool, ref);
  if (steps.some((x) => x.kind === "decided")) return refuse(409, "decided", ONBOARDING_WORDS.decided);
  if (shortlistOf(steps) !== "no") return refuse(409, "not_no", ONBOARDING_WORDS.reopenNeedsNo);
  const round = shortlistRoundOf(steps) + 1;
  if (!(await review.stampStep(pool, { ref, kind: "reopened", subject: String(round), at: deps.now(), actorUserId: viewerId }))) return refuse(409, "done", ONBOARDING_WORDS.reopenNeedsNo);
  return { ok: true };
}

// ── Asking for references ───────────────────────────────────────────────────

/**
 * ASK THE APPLICANT FOR REFERENCES. Only on a shortlisted open proposal (the
 * applicant answers from the status page their emailed link opens). Stamped
 * once; the letter goes once, in the applicant's language, through the
 * existing update door (`tellApplicant`, kind `references`), under a stable key.
 */
export async function askForReferences(deps: ReviewDeps, ref: string, viewerId: string): Promise<{ ok: true } | Refusal> {
  const pool = deps.getPool();
  // A member's own application asks only for a first long-term role (the lead, 19 Nov 2026), with no shortlist before.
  const member = kindOfRef(ref) === "member" ? await memberApplicationFacts(pool, ref) : null;
  if (kindOfRef(ref) === "member" && !member) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused || !s.holdsPower) return refuse(403, "not_allowed", ONBOARDING_WORDS.notAllowed);
  if (member && !member.firstRole) return refuse(409, "first_role_only", ONBOARDING_WORDS.referencesFirstRoleOnly);
  if (!member && shortlistOf(await review.stepsOf(pool, ref)) !== "yes") return refuse(409, "shortlist_first", ONBOARDING_WORDS.referencesNeedShortlist);
  if (!(await review.stampStep(pool, { ref, kind: "refs_asked", at: deps.now(), actorUserId: viewerId }))) return refuse(409, "done", ONBOARDING_WORDS.referencesAskedAlready);
  if (member) {
    // The member hears it on their bell, linked to the form on their own application's page. No name or contact rides on it.
    const names = await roleNamesOfApplication(pool, ref);
    await deps.notify({ userId: member.candidateUserId, type: "application_references_asked", title: ONBOARDING_NOTICES.memberAskedTitle(names), body: ONBOARDING_NOTICES.memberAskedBody, link: `${applicationHref(ref)}#your-references`, actorUserId: null, dedupeKey: `app:${ref}:refs-asked:${member.candidateUserId}`, words: names.length ? { key: "application.referencesAsked", params: { roles: names } } : { key: "application.referencesAskedNoRole", params: {} } });
  } else {
    // ONE EMAIL FOR THE MOMENT (QA passes 1 and 3): References and proposal's own letter carries the ask, so it is the
    // one that goes. Only when that stage's letter already went (before the ask) does the references letter go alone.
    // QA round 5: never the references letter once References' own letter is in hand; it carries the ask, and goes
    // when the first conversation is written up too (server/lib/applicantStageLetters.ts `tellStageLetter`).
    if (deps.tellApplicant?.stage) await deps.tellApplicant.stage(ref);
    else await deps.tellApplicant?.(ref, "references");
  }
  return { ok: true };
}

// ── The applicant gives them ────────────────────────────────────────────────

export type GiveOutcome = { ok: true; given: number } | { ok: false; status: number; error: ReferenceError | "not_asked" | "given" | "decided"; row: number | null; field?: string };

/**
 * THE APPLICANT'S LIST, from their status page. Only once references were asked
 * for, only once, and only while the application is open. Each reference is
 * given first to the village's follow-up role (`org.reference_followup_role`).
 * The reviewers and the follow-up role's holders hear the list arrived; no
 * name, contact or note rides on the notice.
 */
export async function giveReferences(deps: ReviewDeps, ref: string, raw: unknown): Promise<GiveOutcome> {
  const pool = deps.getPool();
  const steps = await review.stepsOf(pool, ref);
  if (!steps.some((s) => s.kind === "refs_asked")) return { ok: false, status: 409, error: "not_asked", row: null };
  if (steps.some((s) => s.kind === "decided")) return { ok: false, status: 409, error: "decided", row: null };
  // Given before: the applicant may replace the list while nobody has reached out yet (the lead, 27 Nov 2026).
  const again = steps.some((s) => s.kind === "refs_given");
  if (again && (kindOfRef(ref) !== "open" || !(await repo.referencesEditable(pool, ref)))) return { ok: false, status: 409, error: "given", row: null };
  // A member application is decided on its own row, never by a step here.
  const member = kindOfRef(ref) === "member" ? await memberApplicationFacts(pool, ref) : null;
  if (member && !member.open) return { ok: false, status: 409, error: "decided", row: null };
  const parsed = parseReferenceList(raw);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error, row: parsed.row, ...(parsed.field ? { field: parsed.field } : {}) };
  const at = deps.now();
  // No role owner (ruling 22, QA round 5): a reference waits for somebody who may read it to claim it.
  const ownerRole = "";
  const won = await inTransaction(pool, async (conn) => {
    if (again) {
      // Checked again inside the write: a follow-up begun since closes the edit.
      if (!(await repo.referencesEditable(conn, ref))) return false;
      await repo.replaceReferences(conn, ref, parsed.value, ownerRole, at);
      return true;
    }
    // The step is the lock: of two sends at once exactly one stamps it, and only that one writes rows.
    if (!(await review.stampStep(conn, { ref, kind: "refs_given", at, detail: { count: parsed.value.length } }))) return false;
    await repo.insertReferences(conn, ref, parsed.value, ownerRole, at);
    return true;
  });
  if (!won) return { ok: false, status: 409, error: "given", row: null };
  if (!again) await tellTeamReferencesIn(deps, ref, ownerRole);
  return { ok: true, given: parsed.value.length };
}

async function tellTeamReferencesIn(deps: ReviewDeps, ref: string, ownerRole: string): Promise<void> {
  const pool = deps.getPool();
  const names = await roleNamesOfApplication(pool, ref);
  const recused = new Set(await review.recusedUsers(pool, ref));
  const told = new Set<string>();
  // "Interviewers + placers" (ruling 22): the placers, the final-call role, and the holders of the application's own
  // conversation roles, the people who may read and claim them.
  void ownerRole;
  const talkRoles = Array.from(new Set((await review.interviewsOf(pool, ref)).map((i) => i.roleId)));
  const talkers: string[] = [];
  for (const roleId of talkRoles) talkers.push(...(await review.liveHoldersOfRole(pool, roleId)));
  const people = [...(await applicationDeciders(deps)), ...(await finalCallHolders(pool)), ...talkers];
  for (const userId of people) {
    if (told.has(userId) || recused.has(userId) || (await isApplicant(deps, ref, userId))) continue;
    told.add(userId);
    await deps.notify({ userId, type: "application_references_in", title: ONBOARDING_NOTICES.referencesIn(names), link: walkthroughHref(ref), actorUserId: null, dedupeKey: `app:${ref}:refs-in:${userId}`, words: names.length ? { key: "application.referencesIn", params: { roles: names } } : { key: "application.referencesInNoRole", params: {} } });
  }
  if (!told.size) await deps.notifyAdmins("governance", ONBOARDING_NOTICES.referencesIn(names), `app:${ref}:refs-in`, walkthroughHref(ref), undefined, { words: names.length ? { key: "alert.referencesIn", params: { roles: names } } : { key: "alert.referencesInNoRole", params: {} } });
}

/** The page the team walks an application through: the application's own page, at the walkthrough. */
export const walkthroughHref = (ref: string): string => scorecardHref(ref).replace(/#scorecards$/, "#walkthrough");

/**
 * WHAT A MEMBER READS OF THEIR OWN REFERENCES, on their application's page: whether they were asked, how many they
 * gave (a count, never the details back), and whether the form is open. Null for anybody but the applicant, and for an
 * application whose references were never asked for.
 */
export async function ownReferencesFor(deps: ReviewDeps, ref: string, viewerId: string): Promise<{ asked: true; given: number | null; mayAdd: boolean } | null> {
  const pool = deps.getPool();
  if (kindOfRef(ref) !== "member" || !(await isApplicant(deps, ref, viewerId))) return null;
  const steps = await review.stepsOf(pool, ref);
  if (!steps.some((x) => x.kind === "refs_asked")) return null;
  const given = steps.some((x) => x.kind === "refs_given");
  const m = await memberApplicationFacts(pool, ref);
  return { asked: true, given: given ? (await repo.referencesOf(pool, ref)).length : null, mayAdd: !given && !!m?.open };
}


/**
 * "I'LL FOLLOW UP" (the lead, 27 Nov 2026: "let different team members follow up with them and mark them done"). A
 * team member who may read the application takes one reference for themselves: they become its owner, keeping its
 * role. Refused when somebody else has already taken it.
 */
export async function claimReference(deps: ReviewDeps, ref: string, viewerId: string, referenceId: number): Promise<{ ok: true } | Refusal> {
  const pool = deps.getPool();
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  if (!mayClaimReference(referenceReader(s))) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const r = await repo.referenceById(pool, ref, referenceId);
  if (!r) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  if (r.ownerUserId && r.ownerUserId !== viewerId) return refuse(409, "taken", ONBOARDING_WORDS.claimTaken);
  // One statement decides it, so two people claiming at once never both win: the second finds it taken.
  if (!(await repo.claimOwner(pool, ref, referenceId, viewerId))) return refuse(409, "taken", ONBOARDING_WORDS.claimTaken);
  // When it was claimed, and by whom, for the applicant's story (the lead, 30 Nov 2026): once per reference. Never fails the claim.
  try {
    await review.stampStep(pool, { ref, kind: "ref_claimed", subject: String(referenceId), at: deps.now(), actorUserId: viewerId });
  } catch (e) {
    console.warn(`[applicant-onboarding] the ref_claimed step for ${ref} was not stamped: ${String((e as Error)?.message ?? e)}`);
  }
  return { ok: true };
}

/** THE OWNER'S NOTES, and whether the follow-up is done. Only the reference's own owner writes them. */
export async function saveFollowUp(deps: ReviewDeps, ref: string, viewerId: string, referenceId: number, body: unknown): Promise<{ ok: true } | Refusal> {
  const pool = deps.getPool();
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  const r = await repo.referenceById(pool, ref, referenceId);
  if (!r) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  if (s.isApplicant || s.recused || !ownsReference(s, r, viewerId)) return refuse(403, "not_owner", ONBOARDING_WORDS.notYours);
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const notes = typeof o.notes === "string" ? o.notes.trim() : "";
  if (notes.length > FOLLOWUP_NOTE_MAX) return refuse(400, "notes", `Keep the notes to ${FOLLOWUP_NOTE_MAX} characters.`);
  await repo.saveNotes(pool, ref, referenceId, { notes, by: viewerId, followedUp: o.followedUp === true, at: deps.now() });
  return { ok: true };
}

// ── The final conversation ──────────────────────────────────────────────────

/**
 * MOVE TO THE FINAL CONVERSATION (the lead, 27 Nov 2026: "once they have their proposal solid and they passed this
 * step they move to their final conversation"). A person's act, and the only way a final conversation opens: nothing
 * opens it by itself (server/lib/applicationReview.ts never opens a final). It opens the application's final
 * conversation, adding one for the role the village names for the final call when the role's own list named none,
 * and its holders hear it waits on them. Opening it is what fixes the applicant's proposal (shared/proposalRefine.ts).
 * Refused when the final conversation is already open or done, or when no role is named.
 */
export async function addFinalConversation(deps: ReviewDeps, ref: string, viewerId: string): Promise<{ ok: true; opened: boolean } | Refusal> {
  const pool = deps.getPool();
  if (await referencesOnly(pool, ref)) return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused || !(s.holdsPower || s.isFinalCall)) return refuse(403, "not_allowed", ONBOARDING_WORDS.notAllowed);
  const steps = await review.stepsOf(pool, ref);
  // THE SAME READINESS THE PAGE USES (QA round 4): shortlisted, every conversation before the final written up, every
  // reference given and followed up. The page offers the move only then (`readyForFinalOf`, which sets the
  // "add_final" act), and the door now refuses anything earlier, on every path. Checked after an open final and
  // unfinished conversations, so those keep their own words.
  const facts = await trackFactsOf(deps, ref);
  const roleId = stringVar(FINAL_CALL_ROLE_VARIABLE).trim();
  const at = deps.now();
  let opened: { position: number; roleId: string; minutes: number } | null = null;
  const out = await inTransaction(pool, async (conn): Promise<Refusal | null> => {
    const list = await review.interviewsOf(conn, ref, true);
    const final = list.find((i) => i.final);
    if (final && final.state !== "waiting") return refuse(409, "exists", ONBOARDING_WORDS.finalExists);
    // Our review still waiting means nothing opens before the invitation.
    if (reviewStageOf(steps) === "review") return refuse(409, "review_first", ONBOARDING_WORDS.shortlistWaitsReview);
    // One conversation open at a time: the ones before the final are written up first (the lead: "they passed this step").
    if (list.some((i) => !i.final && i.state !== "scored" && i.state !== "skipped")) return refuse(409, "talks_first", ONBOARDING_WORDS.finalTalksFirst);
    if (!facts || !readyForFinalOf(facts.facts)) return refuse(409, "not_references", ONBOARDING_WORDS.finalAtReferences);
    if (final) {
      if (await review.openInterview(conn, final.id, at)) opened = { position: final.position, roleId: final.roleId, minutes: final.minutes };
      return null;
    }
    if (!roleId) return refuse(409, "no_role", ONBOARDING_WORDS.finalNoRole);
    const position = list.reduce((m, i) => Math.max(m, i.position), 0) + 1;
    await review.insertInterviewAt(conn, ref, { position, roleId, minutes: 30, final: true }, at);
    opened = { position, roleId, minutes: 30 };
    return null;
  });
  if (out) return out;
  const o = opened as { position: number; roleId: string; minutes: number } | null;
  if (o) {
    const name = kindOfRef(ref) === "open" ? ((await proposals.readOpenProposal(pool, ref))?.name ?? null) : null;
    await tellInterviewers(deps, ref, o.position, o.roleId, o.minutes, name ? (name.trim().split(/\s+/)[0] ?? null) : null, { final: true });
  }
  return { ok: true, opened: !!o };
}

// ── The conversation guide ──────────────────────────────────────────────────

/** The guide's lines for one application: its snapshotted selection criteria, then its roles' qualities. Null when it has no review. */
async function guideItemsOf(deps: Pick<ReviewDeps, "getPool">, ref: string): Promise<GuideItem[] | null> {
  const pool = deps.getPool();
  const confirmed = (await review.stepsOf(pool, ref)).find((x) => x.kind === "confirmed");
  if (!confirmed) return null;
  const d = confirmed.detail ?? {};
  const roleIds: string[] = Array.isArray(d.roleIds) ? d.roleIds.map(String) : [];
  const sections = await sectionsForMany(pool, roleIds);
  const qualities: string[] = roleIds.flatMap((id: string) => sections.get(id)?.qualities ?? []);
  return guideItems(parseCriteria(d.criteria), qualities);
}

/** The guide and the notes the viewer may read, or null when they may not use it. Notes only: nothing is scored or ranked. */
async function guideFor(deps: ReviewDeps, ref: string, s: Standing, viewerId: string): Promise<GuideView | null> {
  // The welcome guide reads it; writing a note on it asks `standingOf` again (`saveGuideNote`), which never sets `guide`.
  if (kindOfRef(ref) !== "open" || !(mayUseGuide(referenceReader(s)) || s.guide)) return null;
  const items = await guideItemsOf(deps, ref);
  if (!items) return null;
  const stored = (await guideRepo.guideNotesOf(deps.getPool(), ref)).filter((n) => items.some((i) => i.key === n.key));
  const first = new Map<string, string>();
  for (const u of Array.from(new Set(stored.map((n) => n.authorUserId)))) {
    const m: any = await deps.members.byId(u);
    first.set(u, String(m?.name ?? "").trim().split(/\s+/)[0] || "A member");
  }
  return { items, notes: stored.map((n) => ({ key: n.key, by: first.get(n.authorUserId) ?? "A member", note: n.note, mine: n.authorUserId === viewerId })) };
}

/** One reviewer's note on one line of the guide. An empty note clears it. */
export async function saveGuideNote(deps: ReviewDeps, ref: string, viewerId: string, body: unknown): Promise<{ ok: true } | Refusal> {
  const pool = deps.getPool();
  if (kindOfRef(ref) !== "open") return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const closed = await openAndConfirmed(pool, ref);
  if (closed) return closed;
  const s = await standingOf(deps, ref, viewerId);
  if (!mayUseGuide(referenceReader(s))) return refuse(403, "not_allowed", GUIDE_WORDS.notAllowed);
  const items = (await guideItemsOf(deps, ref)) ?? [];
  const read = readGuideNote(body, items);
  if (!read.ok) return refuse(400, "note", read.error);
  await guideRepo.saveGuideNote(pool, { ref, key: read.key, userId: viewerId, note: read.note, at: deps.now() });
  return { ok: true };
}

// ── The walkthrough ─────────────────────────────────────────────────────────

export interface ServedReference {
  id: number;
  position: number;
  name: string;
  contact: string;
  how: string;
  ally: string;
  owner: { roleId: string; roleName: string | null; userId: string | null; userName: string | null; isDefault: boolean };
  notes: string | null;
  notesOn: string | null;
  followedUp: boolean;
  /** The viewer is this reference's owner and may write its notes. */
  mine: boolean;
}

export interface Walkthrough {
  track: Track;
  shortlist: ShortlistAnswer | null;
  references: {
    asked: boolean;
    given: boolean;
    /** Only the references the viewer may read: all of them for a reviewer or the final-call role, their own for an owner. */
    list: ServedReference[];
    /** How many there are in all, so an owner reading their own sees the rest exist. */
    total: number;
    mayAssign: boolean;
    /** The village's standard follow-up questions (`org.reference_questions`), the same for everyone. */
    questions: string;
    /** This reader may claim a reference to follow up ("I'll follow up"). */
    mayClaim: boolean;
  };
  /** The roles a reference can be given to, by name. Shown only to those who may assign. */
  roles: Array<{ id: string; name: string }>;
  /** Members holding a live role, by name, to give a reference to. Shown only to those who may assign. */
  members: Array<{ id: string; name: string }>;
  /** The scorecards, read through the review's own rule (`scorecardsFor`). */
  scorecards: ScorecardView | null;
  roleNames: { followup: string | null; finalCall: string | null; anchorCircle?: string | null };
  /** The conversation guide: the role's criteria and qualities as prompts, with reviewers' notes. Null for anybody who may not use it. */
  guide: GuideView | null;
  /** Each conversation's private notes and files, only the conversations this viewer may read (shared/conversationNotes.ts). */
  conversations: ConversationNotesView[];
  /** Before your call: the earlier conversations' voice reflections this reader may hear (the lead, 27 Nov 2026). */
  reflections?: Array<{ interviewId: number; role: string; notes: ServedNote[] }>;
  /** The proposal's earlier versions, oldest first, when the applicant refined it (shared/proposalRefine.ts). */
  proposalVersions: ProposalVersion[];
  /** The proposal's words now, beside the earlier versions; null when there are none. */
  proposalNow: { why: string; aim: string } | null;
  /** Every edit the applicant made, oldest first (shared/proposalEdits.ts). For the reviewers and the final call only. */
  proposalEdits: ProposalEdit[];
  /** The answers changed since this reader last read the application; empty the first time they read it. */
  changedSinceRead: EditKey[];
  /** What this reader does next here, in order (shared/myNextStep.ts `myStepsOf`): the top of the application's page. */
  yourSteps: MyAct[];
  /** The part that is due from them now (`waitingOf`): the Gate's "your move", and nothing else is. */
  waiting: WaitingAct[];
  /** The conversation the reader writes up, by role, when `score` is one of `yourSteps`. */
  scoreRole: string | null;
  you: { mayFirstReply: boolean; /** A letter to the applicant from this reader, at any step (the write route's rule). */ mayWrite: boolean; mayShortlist: boolean; mayAskReferences: boolean; mayAddFinal: boolean; maySendToCircle: boolean; mayStartNow: boolean; startNow: boolean; isFinalCall: boolean; holdsPower: boolean; /** A shortlist "no" this reader may reopen (`reopenShortlist`). */ mayReopenShortlist: boolean };
}

/**
 * WHAT ONE VIEWER READS OF THE WALKTHROUGH. Null for anybody who neither
 * reviews this application, holds the final call, owns a reference nor
 * interviews on it: they get the same 404 as a stranger. The applicant always
 * gets null.
 */
export async function walkthroughFor(deps: ReviewDeps, ref: string, viewerId: string, opts: { guide?: boolean; interviewer?: boolean; peek?: boolean; /** The reader's language, for who acts next and what happens next (shared/trackSays.ts). */ lang?: TrackLang; /** Every word of a long note, for a reader that is not a page (server/lib/guideComments.ts). */ wholeNotes?: boolean } = {}): Promise<Walkthrough | null> {
  // `peek` ("My next steps", `nextStepsFor`): the stage and the reader's acts alone. It never marks the application read,
  // so the page's "changed since you last read" stays true, and it skips the notes, guide and versions nobody shows there.
  const peek = !!opts.peek;
  const lang = opts.lang ?? "en";
  const says = TRACK_SAYS[lang];
  const pool = deps.getPool();
  const steps = await review.stepsOf(pool, ref);
  // A member's own application walks only its references here, and only when it asks for them: a first long-term
  // role, or one whose references were already asked for (the lead, 19 Nov 2026). The rest stays on its own page.
  const member = !steps.some((x) => x.kind === "confirmed") ? await memberApplicationFacts(pool, ref) : null;
  if (!steps.some((x) => x.kind === "confirmed") && !(member && (member.firstRole || steps.some((x) => x.kind === "refs_asked")))) return null;
  const standing = await standingOf(deps, ref, viewerId);
  // The welcome guide (`applicants.read`, asked by the route): read only, never their own, never once they stepped out.
  const s: Standing = { ...standing, guide: !!opts.guide && !standing.isApplicant && !standing.recused };
  if (s.isApplicant) return null;
  const stored = await repo.referencesOf(pool, ref);
  const owned = stored.filter((r) => ownsReference(s, r, viewerId));
  const interviews = await review.interviewsOf(pool, ref);
  const interviewer = interviews.some((i) => s.roles.has(i.roleId));
  if (!s.isReviewer && !s.isFinalCall && !interviewer && !s.guide) return null;
  void owned;

  const decidedStep = steps.find((x) => x.kind === "decided");
  const how = decidedStep?.detail?.how;
  const followRole = stringVar(FOLLOWUP_ROLE_VARIABLE).trim();
  const finalRole = stringVar(FINAL_CALL_ROLE_VARIABLE).trim();
  const welcomeRole = stringVar("org.onboarding_role").trim();
  const names = await review.roleNamesById(pool, [followRole, finalRole, welcomeRole, ...stored.map((r) => r.ownerRoleId), ...interviews.map((i) => i.roleId)].filter(Boolean));
  const facts = member ? null : await factsFrom(pool, ref, steps, interviews, stored.map((r) => ({ followedUp: !!r.followedUpAt })), { now: deps.now(), names, opens: await windowOf(pool, ref) });
  const shortlist = member ? null : shortlistOf(steps);
  const welcomeName = welcomeRole ? (names.get(welcomeRole) ?? null) : null;
  const placing = await placingRolesWords(pool, welcomeName, lang);
  const track = member
    ? memberTrackOf({ decided: member.decided, refsAsked: steps.some((x) => x.kind === "refs_asked"), refsGiven: steps.some((x) => x.kind === "refs_given"), references: stored.map((r) => ({ followedUp: !!r.followedUpAt })) }, placing, lang)
    : trackOf(
    facts!,
    { welcome: welcomeName, followup: followRole ? (names.get(followRole) ?? null) : null, finalCall: finalRole ? (names.get(finalRole) ?? null) : null, anchorCircle: await review.anchorCircleName(pool), placing },
    lang,
  );
  // Start (ruling 8): the day they start, and which rule chose it, for the team.
  if (!member && how === "adopted" && decidedStep && track.now === "start" && interviews.length > 0) {
    const weekday = weekdayIndex(stringVar(ALL_HANDS_VARIABLES.day));
    const accepted = civilDateKey(decidedStep.at, deps.calendar().timezone || "UTC");
    // The same rule the seat and the letter read (shared/startDay.ts): this track is the conversation flow's.
    const start = startOf({ acceptedIso: accepted, weekday, seasonStarts: deps.calendar().seasons.map((x) => String(x.startsOn ?? "")), startNow: await proposals.startNowOf(pool, ref) });
    const day = weekdayName(weekday, lang);
    // The date in words and the buddy by first name (QA round 5).
    const chosen = await proposals.buddyOf(pool, ref);
    const buddyId = chosen ?? (welcomeRole ? (await review.liveHoldersOfRole(pool, welcomeRole))[0] ?? null : null);
    const buddy: any = buddyId ? await deps.members.byId(buddyId) : null;
    const buddyName = String(buddy?.name ?? "").trim().split(/\s+/)[0] || null;
    // The weekday is the date's own, never the all-hands setting's (round 3: "Monday 28 November", a Saturday).
    track.next = `${track.next} ${says.theyStart(weekdayName(weekdayOfIso(start.iso), lang), wordsIn(lang).day(start.iso), says.startRule[start.rule](day), buddyName)}`;
  }

  const readsAll = s.guide || mayReadReference({ ...referenceReader(s), isApplicant: false });
  const visible = s.recused || !readsAll ? [] : stored;
  const ownerIds = visible.map((r) => r.ownerUserId).filter((u): u is string => !!u);
  const ownerNames = new Map<string, string>();
  for (const u of ownerIds) {
    const m: any = await deps.members.byId(u);
    ownerNames.set(u, String(m?.name ?? "").trim().split(/\s+/)[0] || "A member");
  }
  const open = member ? member.open : !decidedStep;
  // Nobody names owners any more (ruling 22); the placers' member list serves the adopt act's buddy picker.
  const mayAssign = false;
  const list: ServedReference[] = visible.map((r) => ({
    id: r.id,
    position: r.position,
    name: r.name,
    contact: r.contact,
    how: r.how,
    ally: r.ally,
    owner: { roleId: r.ownerRoleId, roleName: r.ownerRoleId ? (names.get(r.ownerRoleId) ?? null) : null, userId: r.ownerUserId, userName: r.ownerUserId ? (ownerNames.get(r.ownerUserId) ?? null) : null, isDefault: !r.ownerUserId && !!followRole && r.ownerRoleId === followRole },
    notes: r.notes,
    notesOn: r.notesAt ? r.notesAt.toISOString().slice(0, 10) : null,
    followedUp: !!r.followedUpAt,
    mine: !s.recused && ownsReference(s, r, viewerId),
  }));
  const scorecards = await scorecardsFor(deps, ref, viewerId, { guide: s.guide, interviewer: s.guide && !!opts.interviewer });
  const you = {
    // D1: the first reply's own gate, mirrored (server/routes/applicationReview.ts `first-reply`): the role named in
    // `org.onboarding_role`, or the power to fill roles, and never the applicant. Offered only while it is the act.
    // Never the community role for deciding beside them (Rye, 29 Nov 2026): the first reply stays the welcoming role's.
    mayFirstReply: !member && track.primary === "first_reply" && !s.isApplicant && ((await deps.liveHoldersOf("org.seat")).includes(viewerId) || (await isOnboardingPerson(pool, viewerId))),
    // A person's own letter to the applicant, at any step: the write route's own rule, mirrored (server/routes/
    // applicationReview.ts `write`): the welcoming role or the power to fill roles, never the applicant, an open
    // proposal only. Read by the guide, so a letter she drafts is offered only to a person who may send it (Rye, 11 Dec 2026).
    mayWrite: !member && kindOfRef(ref) === "open" && !s.isApplicant && ((await deps.liveHoldersOf("org.seat")).includes(viewerId) || (await isOnboardingPerson(pool, viewerId))),
    mayShortlist: !member && open && s.holdsPower && !s.recused && shortlist === null && reviewStageOf(steps) !== "review" && reviewStageOf(steps) !== "not_invited" && !facts?.sentToCircle,
    // The same people, the same rule as `reopenShortlist`: a "no", nothing decided.
    mayReopenShortlist: !member && open && s.holdsPower && !s.recused && !s.isApplicant && shortlist === "no" && !steps.some((x) => x.kind === "decided"),
    mayAskReferences: open && s.holdsPower && !s.recused && (member ? member.firstRole : shortlist === "yes" && kindOfRef(ref) === "open") && !steps.some((x) => x.kind === "refs_asked"),
    // The older path (QA round 2): a final the role's own list named, waiting, needs no final-call role or shortlist to move to.
    mayAddFinal:
      !member &&
      open &&
      (s.holdsPower || s.isFinalCall) &&
      !s.recused &&
      !interviews.some((i) => i.final && i.state !== "waiting") &&
      // Only when the page offers the move: the same readiness the door requires (QA round 4).
      track.primary === "add_final" &&
      (interviews.some((i) => i.final && i.state === "waiting") || (shortlist === "yes" && !!finalRole)),
    // Ruling 8: Ops directs "start now", once, until they start.
    mayStartNow: !member && how !== "declined" && how !== "withdrawn" && !steps.some((x) => x.kind === "start_now") && !s.isApplicant && !s.recused && (await holdsOps(deps, viewerId)),
    startNow: steps.some((x) => x.kind === "start_now"),
    // Ruling 7: Ops or the Visionary (or a placer) may send the written-up proposal on to the anchor circle.
    maySendToCircle: !member && open && !s.recused && track.primary === "send_to_circle" && (await mayTeamSend(deps, s, viewerId)),
    isFinalCall: s.isFinalCall,
    holdsPower: s.holdsPower,
  };
  const mine: MyStepFacts = { primary: track.primary, turn: track.turn, mayScore: !!scorecards?.mayScore, ownsOpenReference: list.some((r) => r.mine && !r.followedUp), you };
  const yourSteps = s.recused || s.guide ? [] : myStepsOf(mine);
  const waiting = s.recused || s.guide || !open ? [] : waitingOf({ ...mine, turn: track.turn, waits: track.waits, asked: s.owesConsent, claims: await claimsWaitOn(pool, s, stored, followRole) });
  const scoreRole = scorecards?.mayScore ? (names.get(interviews.find((i) => i.id === scorecards.mayScore!.interviewId)?.roleId ?? "") ?? null) : null;
  return {
    track,
    shortlist,
    references: {
      asked: steps.some((x) => x.kind === "refs_asked"),
      given: steps.some((x) => x.kind === "refs_given"),
      list,
      total: stored.length,
      mayAssign,
      questions: stringVar(REFERENCE_QUESTIONS_VARIABLE).trim(),
      mayClaim: open && mayClaimReference(referenceReader(s)),
    },
    roles: mayAssign ? await review.activeRoles(pool) : [],
    members: !peek && s.holdsPower && !s.recused && open ? await review.membersHoldingRoles(pool) : [],
    scorecards,
    guide: peek ? null : await guideFor(deps, ref, s, viewerId),
    conversations: peek ? [] : await conversationNotesFor(deps, ref, s, viewerId, interviews, !!opts.wholeNotes),
    reflections: peek ? [] : await reflectionsFor(deps, ref, s, interviews),
    ...(peek ? { proposalVersions: [], proposalNow: null } : await versionsView(deps, ref, s.isReviewer || s.isFinalCall || s.guide)),
    ...(await editsView(deps, ref, viewerId, !peek && (s.isReviewer || s.isFinalCall || s.guide))),
    roleNames: { followup: followRole ? (names.get(followRole) ?? null) : null, finalCall: finalRole ? (names.get(finalRole) ?? null) : null, anchorCircle: await review.anchorCircleName(pool) },
    you,
    // What waits on this reader (shared/myNextStep.ts): the same flags as the buttons above, so the top of the card
    // and "My next steps" never offer what a button would refuse.
    yourSteps,
    waiting,
    scoreRole,
  };
}

/**
 * WHO A REFERENCE NOBODY HAS TAKEN ON WAITS FOR: the people holding the village's follow-up role, as the reminder does
 * (server/lib/applicantNudges.ts), and where nobody holds it, the people who place others in roles. Nobody is named an
 * owner any more (ruling 22), so without this a list of references could sit with every reader told it was not theirs.
 */
async function claimsWaitOn(pool: Pool, s: Standing, stored: readonly repo.StoredReference[], followRole: string): Promise<boolean> {
  if (!stored.some((r) => !r.ownerUserId && !r.followedUpAt)) return false;
  const holders = followRole ? await review.liveHoldersOfRole(pool, followRole) : [];
  return holders.length ? s.roles.has(followRole) : s.holdsPower;
}

// ── The stage of every open application, for the admin list ─────────────────

/** Each application's stage and who acts next, by role. No name, contact, note or score: the desk already shows the applicant. */
/**
 * WHO ACTS FOR THE POWER TO PLACE PEOPLE, by role name (the lead, 30 Nov 2026: the waits line names the role): every
 * permission group carrying `org.seat`, then the welcoming role, which takes an application through its steps beside
 * them (`applicationDeciders`). "Operations or Stewards". Null when no role can be named.
 */
export async function placingRolesWords(pool: Pool, welcome: string | null, lang?: TrackLang): Promise<string | null> {
  return placingWords(rolesCarryingCapability(await review.permissionGroups(pool), "org.seat").map((r) => r.name), welcome, lang);
}

/**
 * The "who acts next" line for the roles that place people: the role that welcomes people FIRST, then the groups that
 * carry the power (rehearsal village, finding 12, 10 Dec 2026). It read "Founders Circle, Steward Circle or Human
 * Operations & Onboarding Lead Steward", generic circles before the one role that acts.
 */
export function placingWords(carrying: readonly string[], welcome: string | null, lang: TrackLang = "en"): string | null {
  const names = Array.from(new Set([welcome?.trim() ?? "", ...carrying.map((n) => n.trim())].filter(Boolean)));
  if (!names.length) return null;
  if (names.length === 1) return names[0];
  return lang === "es" ? oneOfEs(names) : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

export interface BoardStage extends Omit<Track, "stages"> {
  /** The time said for the call of the conversation in play (ISO), or null. */
  callAt: string | null;
  /** When its role's review window opens, or opened (ISO); null when no role of it sets a deadline. */
  opens: string | null;
  /** How many conversations it has: with none, our review's yes sends it to the circle. */
  talks: number;
  /** Moved to Agreement offline and not moved back (the board offers the way back; shared/gateBoard.ts), and from where. */
  jumped: boolean;
  jumpedFrom: TrackStage | null;
}

export async function stagesOf(deps: Pick<ReviewDeps, "getPool" | "now">, refs: readonly string[]): Promise<Map<string, BoardStage>> {
  const pool = deps.getPool();
  const out = new Map<string, BoardStage>();
  const follow = await repo.followUpsOf(pool, refs);
  const followRole = stringVar(FOLLOWUP_ROLE_VARIABLE).trim();
  const finalRole = stringVar(FINAL_CALL_ROLE_VARIABLE).trim();
  const welcomeRole = stringVar("org.onboarding_role").trim();
  const read: Array<{ ref: string; steps: review.StoredStep[]; interviews: review.StoredInterview[] }> = [];
  for (const ref of refs) {
    const steps = await review.stepsOf(pool, ref);
    if (steps.some((s) => s.kind === "confirmed")) read.push({ ref, steps, interviews: await review.interviewsOf(pool, ref) });
  }
  // The role holding each conversation too: the board names who acts on it, as the application's own page does.
  const names = await review.roleNamesById(pool, Array.from(new Set([followRole, finalRole, welcomeRole, ...read.flatMap((r) => r.interviews.map((i) => i.roleId))].filter(Boolean))));
  const welcomeName = welcomeRole ? (names.get(welcomeRole) ?? null) : null;
  const roles = { welcome: welcomeName, followup: followRole ? (names.get(followRole) ?? null) : null, finalCall: finalRole ? (names.get(finalRole) ?? null) : null, anchorCircle: await review.anchorCircleName(pool), placing: await placingRolesWords(pool, welcomeName) };
  for (const { ref, steps, interviews } of read) {
    const opens = await windowOf(pool, ref);
    const { stages: _stages, ...t } = trackOf(await factsFrom(pool, ref, steps, interviews, follow.get(ref) ?? [], { now: deps.now(), names, opens }), roles);
    const jumped = jumpedToOf(steps) !== null && !steps.some((x) => x.kind === "decided");
    const call = t.turn ? interviews.find((i) => i.state === "open")?.bookedAt : null;
    out.set(ref, { ...t, callAt: call ? call.toISOString() : null, opens: opens ? opens.toISOString() : null, talks: interviews.length, jumped, jumpedFrom: jumped ? jumpedFromOf(steps) : null });
  }
  return out;
}

/** The day the review window of an application's role opens, or opened (ruling 17); null when no role of it sets a deadline. */
const windowOf = async (pool: Pool, ref: string): Promise<Date | null> => review.reviewWindowOpensAt(await review.applicationDeadline(pool, ref).catch(() => null));

/**
 * THE TRACK'S FACTS FROM WHAT IS STORED, read in one place for the team's walkthrough, the Gate's board and the
 * applicant's own page. `team` adds what only the team's lines say: whose turn the open conversation is, from the very
 * links the applicant's letter and page carry (`stepBookingOf`), and at Agreement, where the circle's round stands and
 * whether the applicant still has our counter-offer to answer.
 */
async function factsFrom(
  pool: Pool,
  ref: string,
  steps: readonly review.StoredStep[],
  interviews: readonly review.StoredInterview[],
  references: TrackFacts["references"],
  team?: { now: Date; names: ReadonlyMap<string, string>; opens: Date | null },
): Promise<TrackFacts> {
  const has = (kind: string) => steps.some((x) => x.kind === kind);
  const decidedStep = steps.find((x) => x.kind === "decided");
  const how = decidedStep?.detail?.how;
  const facts: TrackFacts = {
    decided: how === "adopted" || how === "declined" || how === "withdrawn" ? how : decidedStep ? "declined" : null,
    reviewStage: reviewStageOf(steps),
    firstReplied: has("first_reply"),
    shortlist: shortlistOf(steps),
    refsAsked: has("refs_asked"),
    refsGiven: has("refs_given"),
    references,
    interviews: interviews.map((i) => ({ state: i.state, final: i.final, role: team?.names.get(i.roleId) ?? null })),
    sentToCircle: sentToCircleOf(steps, interviews),
    finalExpected: !!stringVar(FINAL_CALL_ROLE_VARIABLE).trim(),
    jumpedTo: jumpedToOf(steps),
  };
  if (!team || facts.decided) return facts;
  facts.opensAt = team.opens && team.opens.getTime() > team.now.getTime() ? team.opens.getTime() : null;
  // Nothing is booked before a person's yes (`mayBookOf`), so until then an open conversation is nobody's turn.
  const open = interviews.findIndex((i) => i.state === "open");
  if (open >= 0 && mayBookOf(steps)) {
    const step = await stepBookingOf(pool, ref, interviews[open].roleId);
    const turn = talkTurnOf({ callAt: interviews[open].bookedAt?.getTime() ?? null, opensAt: facts.opensAt, bookable: step.links.length > 0, held: step.held !== false }, team.now.getTime());
    facts.interviews = facts.interviews.map((i, n) => (n === open ? { ...i, turn } : i));
  }
  if (!facts.jumpedTo && trackStates(facts).now === "agreement") {
    const offer = await applicantOffer(pool, ref);
    facts.offerWaits = !!offer?.mayAnswer && offer.open > 0;
    facts.round = consentState((await asksFor(pool, [ref])).get(ref) ?? [], team.now);
  }
  return facts;
}

/** Half the pool's connections, so the rest of the site keeps the other half while this list is worked out. */
const PROPOSALS_AT_ONCE = 4;

/**
 * MY NEXT STEPS (14 Dec 2026): every open application this reader does something next on, the acts, and which of them are
 * due now, read through the walkthrough's own rules (`walkthroughFor`, peeking: nothing is marked read). The Gate's
 * board counts "your move" from the same rows, so the two never disagree. Open proposals still in review only;
 * a member's own first-role application keeps its own page. Ordered by stage, then by the day it came in. A first name,
 * the roles and the stage: never a note, a score, a contact or a reference.
 *
 * The Gate draws nothing before this answer, so it is one answer for the whole list: what is the same for every
 * proposal is asked once (server/lib/oneRead.ts), and a few proposals are worked through at a time.
 */
export async function nextStepsFor(deps: ReviewDeps, viewerId: string): Promise<MyNextStepsRow[]> {
  const pool = oneRead(deps.getPool());
  const once: ReviewDeps = {
    ...deps,
    getPool: () => pool,
    liveHoldersOf: askOnce((power) => deps.liveHoldersOf(power)),
    members: Object.create(deps.members, { byId: { value: askOnce((id) => deps.members.byId(id)) } }),
  };
  const open = await proposals.listOpenProposals(pool, ["confirmed"]);
  const read = await fewAtOnce(open, PROPOSALS_AT_ONCE, async (p): Promise<(MyNextStepsRow & { at: number }) | null> => {
    const w = await walkthroughFor(once, p.id, viewerId, { peek: true }).catch(() => null);
    if (!w || !(w.yourSteps.length || w.waiting.length)) return null;
    return { ref: p.id, firstName: String(p.name ?? "").trim().split(/\s+/)[0] ?? "", roles: await roleNamesOfApplication(pool, p.id), stage: w.track.now, acts: w.yourSteps, waiting: w.waiting, waits: w.track.waits, turn: w.track.turn, scoreRole: w.scoreRole, at: p.confirmedAt ? new Date(p.confirmedAt).getTime() : 0 };
  });
  const rows = read.filter((r): r is NonNullable<typeof r> => r !== null);
  rows.sort((a, b) => TRACK.indexOf(a.stage as TrackStage) - TRACK.indexOf(b.stage as TrackStage) || a.at - b.at);
  return rows.map(({ at: _at, ...r }) => r);
}

// ── The conversations' notes (0444) ─────────────────────────────────────────

/** Whether this viewer may read, and add to, one conversation's notes. */
function readsConversation(s: Standing, roleId: string): boolean {
  return mayReadConversationNotes({ isApplicant: s.isApplicant, recused: s.recused, holdsPower: s.holdsPower, isFinalCall: s.isFinalCall, holdsConversationRole: s.roles.has(roleId) });
}

/** Where the notes bell lands: the notes section itself (QA round 1). */
export const notesHref = (ref: string): string => walkthroughHref(ref).replace(/#walkthrough$/, "#conversation-notes");

/** The file door for one note: it asks who the reader is again on every read. */
export const noteFileHref = (ref: string, id: number): string => `/api/governance/applications/${encodeURIComponent(ref)}/conversation-notes/${id}/file`;

/** The words door for one long note (shared/wholeCall.ts): the whole of it, asked who the reader is again as a file is. */
export const noteTextHref = (ref: string, id: number): string => `/api/governance/applications/${encodeURIComponent(ref)}/conversation-notes/${id}/text`;

/** Whether this viewer holds the role of a conversation that comes after this one (the reflections' rule). */
function holdsLaterRole(s: Standing, interview: review.StoredInterview, interviews: readonly review.StoredInterview[]): boolean {
  return interviews.some((j) => j.position > interview.position && s.roles.has(j.roleId));
}

/**
 * BEFORE YOUR CALL (the lead, 27 Nov 2026): the voice reflections of every conversation before this reader's own, by
 * role ("listen to Ops's and Community's reflections"). Recordings only; never for the applicant or anyone who stepped
 * out. The file opens through the same door as every note (`conversationFileFor`), which asks again.
 */
async function reflectionsFor(deps: ReviewDeps, ref: string, s: Standing, interviews: review.StoredInterview[]): Promise<Array<{ interviewId: number; role: string; notes: ServedNote[] }>> {
  if (s.isApplicant || s.recused) return [];
  const earlier = interviews.filter((i) => !s.roles.has(i.roleId) && holdsLaterRole(s, i, interviews));
  if (!earlier.length) return [];
  const pool = deps.getPool();
  const stored = (await notesRepo.conversationNotesOf(pool, ref)).filter((n) => n.kind === "recording" && n.fileName);
  const names = await review.roleNamesById(pool, earlier.map((i) => i.roleId));
  const out: Array<{ interviewId: number; role: string; notes: ServedNote[] }> = [];
  for (const i of earlier) {
    const notes = stored.filter((n) => n.interviewId === i.id && mayHearReflection({ isApplicant: s.isApplicant, recused: s.recused, holdsLaterConversationRole: true }, n.kind));
    if (!notes.length) continue;
    const name = names.get(i.roleId) ?? i.roleId;
    out.push({
      interviewId: i.id,
      role: roleShortLabel(i.roleId, name, stringVar(ROLE_SHORT_LABELS_VARIABLE)),
      notes: notes.map((n) => ({ id: n.id, kind: n.kind, body: null, fileName: n.originalName, fileHref: noteFileHref(ref, n.id), author: "", on: n.createdAt.toISOString().slice(0, 10), mine: false })),
    });
  }
  return out;
}

/**
 * Each conversation this viewer may read, with its notes, oldest first. Never for the applicant or anyone who stepped
 * out. A long note goes as its opening and its length, so three whole calls keep the page small; `whole` sends it all.
 */
async function conversationNotesFor(deps: ReviewDeps, ref: string, s: Standing, viewerId: string, interviews: review.StoredInterview[], whole: boolean): Promise<ConversationNotesView[]> {
  if (s.isApplicant || s.recused) return [];
  // The welcome guide reads every conversation's notes, and books, writes and removes nothing.
  const readable = interviews.filter((i) => readsConversation(s, i.roleId) || s.guide);
  if (!readable.length) return [];
  const pool = deps.getPool();
  const stored = await notesRepo.conversationNotesOf(pool, ref, whole);
  const names = await review.roleNamesById(pool, readable.map((i) => i.roleId));
  const authors = new Map<string, string>();
  for (const u of Array.from(new Set(stored.map((n) => n.authorUserId)))) {
    const m: any = await deps.members.byId(u);
    authors.set(u, String(m?.name ?? "").trim().split(/\s+/)[0] || "A member");
  }
  return readable.map((i) => ({
    interviewId: i.id,
    label: NOTES_WORDS.conversation(names.get(i.roleId) ?? i.roleId, i.final),
    roleId: i.roleId,
    final: i.final,
    state: i.state,
    // The call's date and time when somebody said it ("I've booked it"), and whether it may still be set or corrected.
    bookedAt: i.bookedAt ? i.bookedAt.toISOString() : null,
    mayBook: i.state === "open" && readsConversation(s, i.roleId),
    zone: stringVar(ALL_HANDS_VARIABLES.zone).trim(),
    notes: stored
      .filter((n) => n.interviewId === i.id)
      .map(
        (n): ServedNote => ({
          id: n.id,
          kind: n.kind,
          ...(n.kind !== "text" || n.body === null ? { body: null } : whole ? { body: n.body } : servedText(n.body, n.chars, noteTextHref(ref, n.id))),
          fileName: n.kind === "text" ? null : n.originalName,
          fileHref: n.kind === "text" || !n.fileName ? null : noteFileHref(ref, n.id),
          author: authors.get(n.authorUserId) ?? "A member",
          on: n.createdAt.toISOString().slice(0, 10),
          mine: mayRemoveNote(n.authorUserId, viewerId),
        }),
      ),
  }));
}

/**
 * The interviewer's own notes (Rye, 29 Nov 2026, asked whether interviewer-badge holders also write their interview
 * notes and scores: "Yes"). `interviewer`: the route asked `writesAsInterviewer` (server/lib/applicantReaders.ts), a
 * person holding `applicants.read`, never through the connector, never an agent account. It writes the holder's OWN
 * note on any conversation of an application that is not their own; `standingOf` never sets it.
 */
export type InterviewerWrite = { interviewer?: boolean };

/** The conversation a note is added to, when the viewer may write there. */
async function writableConversation(deps: ReviewDeps, ref: string, viewerId: string, interviewId: number, opts: InterviewerWrite = {}): Promise<{ ok: true; interview: review.StoredInterview } | Refusal> {
  const pool = deps.getPool();
  const interview = await review.interviewById(pool, interviewId);
  if (!interview || interview.ref !== ref) return refuse(404, "not_found", NOTES_WORDS.notFound);
  const s = await standingOf(deps, ref, viewerId);
  const interviewer = !!opts.interviewer && !s.isApplicant && !s.recused;
  // Anybody who may not read this conversation gets the same 404 as a stranger (QA round 1).
  if (!readsConversation(s, interview.roleId) && !interviewer) return refuse(404, "not_found", NOTES_WORDS.notFound);
  // A decided application takes no new note or booked date, and a conversation not yet opened has none (QA round 5).
  if ((await review.stepsOf(pool, ref)).some((x) => x.kind === "decided")) return refuse(409, "decided", NOTES_WORDS.decided);
  if (interview.state === "waiting") return refuse(409, "not_open", NOTES_WORDS.notOpen);
  return { ok: true, interview };
}

/** A written note on one conversation. The other readers get a bell notice; the applicant never does. */
export async function addConversationText(deps: ReviewDeps, ref: string, viewerId: string, interviewId: number, raw: unknown, opts: InterviewerWrite = {}): Promise<{ ok: true; id: number } | Refusal> {
  const at = await writableConversation(deps, ref, viewerId, interviewId, opts);
  if (!at.ok) return at;
  const read = readNoteBody(raw);
  if (!read.ok) return refuse(400, read.error, read.error === "empty" ? NOTES_WORDS.empty : NOTES_WORDS.tooLong(read.over));
  const id = await notesRepo.addConversationNote(deps.getPool(), { ref, interviewId, authorUserId: viewerId, kind: "text", body: read.body, fileName: null, originalName: null, at: deps.now() });
  await tellNotesAdded(deps, ref, at.interview, viewerId, id);
  return { ok: true, id };
}

/** Whether the viewer may add a file to one conversation, checked before its bytes are stored. */
export async function mayAddConversationFile(deps: ReviewDeps, ref: string, viewerId: string, interviewId: number, opts: InterviewerWrite = {}): Promise<{ ok: true } | Refusal> {
  const at = await writableConversation(deps, ref, viewerId, interviewId, opts);
  return at.ok ? { ok: true } : at;
}

/** A file's row, once its bytes are stored in the private folder. The other readers get a bell notice. */
export async function addConversationFile(
  deps: ReviewDeps,
  ref: string,
  viewerId: string,
  interviewId: number,
  f: { kind: ConversationNoteKind; fileName: string; originalName: string },
  opts: InterviewerWrite = {},
): Promise<{ ok: true; id: number } | Refusal> {
  const at = await writableConversation(deps, ref, viewerId, interviewId, opts);
  if (!at.ok) return at;
  if (f.kind === "text" || !CONVERSATION_NOTE_KINDS.includes(f.kind)) return refuse(400, "kind", NOTES_WORDS.wrongType);
  const id = await notesRepo.addConversationNote(deps.getPool(), { ref, interviewId, authorUserId: viewerId, kind: f.kind, body: null, fileName: f.fileName, originalName: f.originalName.slice(0, 255), at: deps.now() });
  await tellNotesAdded(deps, ref, at.interview, viewerId, id);
  return { ok: true, id };
}

/**
 * NOTES OR A TRANSCRIPT FROM THE PERSON'S OWN AGENT, on their word quoted from the chat (shared/agentNotes.ts; the
 * opening is server/lib/applicantDoorGuard.ts). The same people as any note: whoever may write on this conversation
 * themselves, the interviewer badge excepted, since that is never the connector's. The note is the person's, opening
 * with the line that says it came through their agent; the audit keeps the quoted approval. One item a call.
 */
export async function addConversationNoteFromAgent(
  deps: ReviewDeps,
  ref: string,
  viewerId: string,
  interviewId: number,
  input: { kind: AgentNoteKind; body: unknown; approvedBy: string; approvalNote: string },
): Promise<{ ok: true; id: number } | Refusal> {
  const at = await writableConversation(deps, ref, viewerId, interviewId);
  if (!at.ok) return at;
  const read = readAgentNoteBody(input.kind, input.body);
  if (!read.ok) return refuse(400, read.error, read.error === "empty" ? AGENT_NOTES_WORDS.empty : AGENT_NOTES_WORDS.tooLong(input.kind));
  const text = `${agentNoteHeader(input.kind, input.approvedBy, input.approvalNote)}\n\n${read.body}`;
  const pool = deps.getPool();
  const id =
    input.kind === "transcript"
      ? await notesRepo.addConversationNote(pool, { ref, interviewId, authorUserId: viewerId, kind: "transcript", body: null, fileName: writeNoteFile(Buffer.from(text, "utf8"), ".txt"), originalName: AGENT_TRANSCRIPT_NAME, at: deps.now() })
      : await notesRepo.addConversationNote(pool, { ref, interviewId, authorUserId: viewerId, kind: "text", body: text, fileName: null, originalName: null, at: deps.now() });
  await recordEvent(pool, { kind: "application.note_by_agent", text: agentNoteAuditText(ref, at.interview.position, input.kind, input.approvedBy, input.approvalNote), actorUserId: viewerId, actorKind: "agent", entityType: "open_proposal", entityRef: ref, audience: "admin" });
  await tellNotesAdded(deps, ref, at.interview, viewerId, id);
  return { ok: true, id };
}

/**
 * AN APPLICATION'S CONVERSATIONS, AS A PERSON'S OWN AGENT READS THEM (shared/agentNotes.ts): only those the person may
 * read, each one's role, state, dates and how many notes it holds, and whether notes can be added now. Never a note's
 * words, an answer, a score or an address. Null for anybody who may read none of them, the applicant and a person who
 * stepped out included: the same 404 as a stranger.
 */
export async function conversationsForAgent(deps: ReviewDeps, ref: string, viewerId: string): Promise<AgentConversations | null> {
  if (kindOfRef(ref) !== "open") return null;
  const pool = deps.getPool();
  if (!(await proposals.readOpenProposal(pool, ref))) return null;
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused) return null;
  const readable = (await review.interviewsOf(pool, ref)).filter((i) => readsConversation(s, i.roleId));
  if (!readable.length) return null;
  const decided = (await review.stepsOf(pool, ref)).some((x) => x.kind === "decided");
  const counts = new Map<number, number>();
  for (const n of await notesRepo.conversationNotesOf(pool, ref)) counts.set(n.interviewId, (counts.get(n.interviewId) ?? 0) + 1);
  const names = await review.roleNamesById(pool, Array.from(new Set(readable.map((i) => i.roleId))));
  const name = (await proposals.readOpenProposal(pool, ref))?.name ?? null;
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return {
    ref,
    first: name ? (name.trim().split(/\s+/)[0] || null) : null,
    conversations: readable
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ id: i.id, position: i.position, role: names.get(i.roleId) ?? null, final: i.final, state: i.state, bookedAt: iso(i.bookedAt), heldAt: iso(i.heldAt), notes: counts.get(i.id) ?? 0, mayAddNotes: !decided && i.state !== "waiting" })),
  };
}

/** The author takes their note or file off. */
export async function removeConversationNote(deps: ReviewDeps, ref: string, viewerId: string, id: number, opts: InterviewerWrite = {}): Promise<{ ok: true } | Refusal> {
  const pool = deps.getPool();
  const note = await notesRepo.conversationNoteById(pool, ref, id);
  if (!note) return refuse(404, "not_found", NOTES_WORDS.notFound);
  // A non-reader learns nothing, not even that the note exists; a reader who did not write it is told why.
  const interview = await review.interviewById(pool, note.interviewId);
  const s = await standingOf(deps, ref, viewerId);
  const interviewer = !!opts.interviewer && !s.isApplicant && !s.recused;
  if (!interview || (!readsConversation(s, interview.roleId) && !interviewer)) return refuse(404, "not_found", NOTES_WORDS.notFound);
  if (!mayRemoveNote(note.authorUserId, viewerId)) return refuse(403, "not_yours", NOTES_WORDS.notYours);
  return (await notesRepo.removeConversationNote(pool, ref, id, viewerId)) ? { ok: true } : refuse(404, "not_found", NOTES_WORDS.notFound);
}

/**
 * One stored note for a reader who may read its conversation, or null for anybody else (the same 404 as a stranger). The
 * file's door and the words' door below both ask here, so the two can never answer different people.
 */
async function noteForReader(deps: ReviewDeps, ref: string, viewerId: string, id: number, opts: { guide?: boolean }): Promise<notesRepo.StoredConversationNote | null> {
  const pool = deps.getPool();
  const note = await notesRepo.conversationNoteById(pool, ref, id);
  if (!note) return null;
  const interview = await review.interviewById(pool, note.interviewId);
  if (!interview || interview.ref !== ref) return null;
  const s = await standingOf(deps, ref, viewerId);
  // Its own readers; or, for a voice reflection, a later conversation's holder (the lead, 27 Nov 2026).
  const later = holdsLaterRole(s, interview, await review.interviewsOf(pool, ref));
  // The welcome guide (`applicants.read`, asked by the route) reads every file, never on their own application.
  const guide = !!opts.guide && !s.isApplicant && !s.recused;
  if (!guide && !readsConversation(s, interview.roleId) && !mayHearReflection({ isApplicant: s.isApplicant, recused: s.recused, holdsLaterConversationRole: later }, note.kind)) return null;
  return note;
}

/** One note's file, for a reader who may read it (`noteForReader`), or null. */
export async function conversationFileFor(deps: ReviewDeps, ref: string, viewerId: string, id: number, opts: { guide?: boolean } = {}): Promise<{ fileName: string; originalName: string; kind: string } | null> {
  const note = await noteForReader(deps, ref, viewerId, id, opts);
  return note?.fileName ? { fileName: note.fileName, originalName: note.originalName ?? "file", kind: String(note.kind) } : null;
}

/** Every word of one written note, for a reader who may read it (`noteForReader`), or null. */
export async function conversationTextFor(deps: ReviewDeps, ref: string, viewerId: string, id: number, opts: { guide?: boolean } = {}): Promise<string | null> {
  const note = await noteForReader(deps, ref, viewerId, id, opts);
  return note?.kind === "text" ? note.body : null;
}

/**
 * THE INTERVIEWERS ARE TOLD, NEVER THE APPLICANT: every other person who may read this conversation's notes (its
 * role's holders, the final-call role, the holders of the power to place people in roles) gets a bell notice with a
 * link to the notes. No applicant name, contact or note words ride on it. One notice per note per person.
 */
async function tellNotesAdded(deps: ReviewDeps, ref: string, interview: review.StoredInterview, authorId: string, noteId: number): Promise<void> {
  const pool = deps.getPool();
  const names = await roleNamesOfApplication(pool, ref);
  const recused = new Set(await review.recusedUsers(pool, ref));
  const people = [...(await review.liveHoldersOfRole(pool, interview.roleId)), ...(await finalCallHolders(pool)), ...(await applicationDeciders(deps))];
  const told = new Set<string>([authorId]);
  for (const userId of people) {
    if (told.has(userId) || recused.has(userId) || (await isApplicant(deps, ref, userId))) continue;
    told.add(userId);
    await deps.notify({ userId, type: "application_conversation_notes", title: NOTES_NOTICES.title(names), body: NOTES_NOTICES.body, link: notesHref(ref), actorUserId: authorId, dedupeKey: `app:${ref}:conv-note:${noteId}:${userId}`, words: names.length ? { key: "application.conversationNotes", params: { roles: names } } : { key: "application.conversationNotesNoRole", params: {} } });
  }
}

// ── The applicant's own view of the six stages, and refining their proposal ─

/** The facts the track reads, for one application, from what is stored. Null for a ref with no confirmed step. */
/** The track's facts for an application, for the applicant's next-step letters (server/lib/applicantStageLetters.ts). */
export const applicantTrackFactsOf = (deps: Pick<ReviewDeps, "getPool">, ref: string) => trackFactsOf(deps, ref);

async function trackFactsOf(deps: Pick<ReviewDeps, "getPool">, ref: string): Promise<{ facts: TrackFacts; finals: Array<{ state: string; booked: boolean }> } | null> {
  const pool = deps.getPool();
  const steps = await review.stepsOf(pool, ref);
  if (!steps.some((s) => s.kind === "confirmed")) return null;
  const interviews = await review.interviewsOf(pool, ref);
  const follow = await repo.followUpsOf(pool, [ref]);
  return {
    facts: await factsFrom(pool, ref, steps, interviews, follow.get(ref) ?? []),
    finals: interviews.filter((i) => i.final).map((i) => ({ state: i.state, booked: !!i.bookedAt })),
  };
}

/**
 * WHAT THE APPLICANT'S OWN PAGE READS OF THE SIX STAGES: each stage's key and state, the stage they stand at,
 * whether they may refine their proposal, whether it was shortlisted, and, once their references are in, the role
 * that acts next. Never a note, a score, a reference or a person's name: a role's name at most.
 * Open proposals only; a member's own application keeps its own page. Null otherwise.
 */
export async function applicantStagesOf(deps: ReviewDeps, ref: string): Promise<{
  stages: Array<{ key: TrackStage; state: TrackState }>;
  now: TrackStage;
  refine: RefineView;
  shortlisted: boolean;
  next: { act: "follow_up" | "move"; role: string | null } | null;
  anchorCircle: string | null;
  /** The village's real average for the stage they stand at, in days; absent until enough have passed it. */
  average?: number;
  /** The final is written up: the applicant may send the proposal to the anchor circle (ruling 7). */
  toCircle: boolean;
  /** How long the Agreement step usually takes, in days (`org.agreement_step_days`, the lead, 30 Nov 2026). */
  agreementDays: number;
} | null> {
  if (kindOfRef(ref) !== "open") return null;
  const read = await trackFactsOf(deps, ref);
  if (!read) return null;
  const { state, now } = trackStates(read.facts);
  const own = await proposals.readOpenProposal(deps.getPool(), ref);
  const finalFrozen = finalFreezes({ sentToCircle: read.facts.sentToCircle ?? false });
  const decided = read.facts.decided !== null;
  const open = mayRefine({ stage: now, decided, finalFrozen });
  // Once the references are in at References and proposal, the ROLE that acts next (QA round 2): the follow-up role
  // while a reference waits on its follow-up, then the role named for the final call. Role names only, never a person.
  let next: { act: "follow_up" | "move"; role: string | null } | null = null;
  if (now === "references" && !decided && read.facts.refsGiven) {
    const act = read.facts.references.every((r) => r.followedUp) ? "move" : "follow_up";
    const roleId = stringVar(act === "follow_up" ? FOLLOWUP_ROLE_VARIABLE : FINAL_CALL_ROLE_VARIABLE).trim();
    // The role's short label ("Visionary"), as its booking button says it (QA round 5).
    const full = roleId ? ((await review.roleNamesById(deps.getPool(), [roleId])).get(roleId) ?? null) : null;
    const role = roleId && full ? roleShortLabel(roleId, full, stringVar(ROLE_SHORT_LABELS_VARIABLE)) : full;
    next = { act, role };
  }
  return {
    stages: TRACK.map((key) => ({ key, state: state[key] })),
    now,
    shortlisted: read.facts.shortlist === "yes",
    next,
    // The circle that reviews the proposal at Agreement, by its own name (the lead, 27 Nov 2026).
    anchorCircle: await review.anchorCircleName(deps.getPool()),
    // The village's real average for this stage, only once enough have passed it (shared/stageAverages.ts).
    ...(await averageFor(deps, now)),
    // Ruling 7: the final is written up and the proposal waits for the applicant to send it to the anchor circle.
    toCircle: !decided && mayGoToCircle(read.facts),
    agreementDays: numberVar("org.agreement_step_days"),
    refine: {
      open,
      // Fixed once the proposal is sent to the anchor circle (Agreement), never at the final's write-up (ruling 7).
      frozen: !decided && finalFrozen,
      why: open ? (own?.body.why ?? "") : "",
      aim: open ? (own?.body.aim ?? "") : "",
      versions: readVersions(await proposals.proposalVersionsOf(deps.getPool(), ref)).length,
    },
  };
}

/**
 * THE APPLICANT WITHDRAWS (the lead, 27 Nov 2026: a quiet "withdraw my application" button with a confirm step). Their
 * own act, by their own link or account: the application closes as withdrawn and its decided step says so, so the page
 * shows the withdrawn card. No letter goes: withdrawing sent none before, and sends none now. Its name and address go
 * with the usual tidy (server/routes/openProposals.ts `tidyOpenProposals`).
 */
export async function withdrawApplication(deps: ReviewDeps, ref: string): Promise<{ ok: true } | { ok: false; status: number; error: "not_found" | "closed" }> {
  if (kindOfRef(ref) !== "open") return { ok: false, status: 404, error: "not_found" };
  const pool = deps.getPool();
  const p = await proposals.readOpenProposal(pool, ref);
  if (!p) return { ok: false, status: 404, error: "not_found" };
  if (p.status !== "confirmed") return { ok: false, status: 409, error: "closed" };
  const at = deps.now();
  if (!(await proposals.withdrawForErasure(pool, ref, at))) return { ok: false, status: 409, error: "closed" };
  if ((await review.stepsOf(pool, ref)).some((s) => s.kind === "confirmed")) await review.stampStep(pool, { ref, kind: "decided", at, detail: { how: "withdrawn", byApplicant: true } });
  // The one-line receipt (the lead, 30 Nov 2026), under a stable key, so a retried press sends nothing twice. Never
  // fails the withdrawal: the teller logs its own faults.
  await deps.tellApplicant?.(ref, "withdrawn");
  return { ok: true };
}

/**
 * "I'VE BOOKED IT" BY THE APPLICANT (the lead, 27 Nov 2026; shared/callBooked.ts): the date and time of the call they
 * booked, for the conversation open now on their own application, the one their page offers to book. The caller has
 * already proved they are the applicant (status token or account). A time past or too far ahead is refused here,
 * whatever the page sent.
 */
/**
 * EACH TIME A CONVERSATION'S TIME IS SAID, KEPT (the lead, 30 Nov 2026: "track every point of interaction"). The
 * interviews row keeps only the latest time; this step keeps who said it (the applicant: no actor) and when, under
 * subject "<position>:<n>", so a correction is a second step and never overwrites the first. Never fails the booking.
 */
async function stampBooked(deps: ReviewDeps, ref: string, position: number, callAt: Date, viewerId: string | null): Promise<void> {
  try {
    const pool = deps.getPool();
    const before = (await review.stepsOf(pool, ref)).filter((x) => x.kind === "booked" && x.subject.startsWith(`${position}:`)).length;
    await review.stampStep(pool, { ref, kind: "booked", subject: `${position}:${before + 1}`, at: deps.now(), actorUserId: viewerId, detail: { position, at: callAt.toISOString(), by: viewerId ? "team" : "applicant" } });
  } catch (e) {
    console.warn(`[applicant-onboarding] the booked step for ${ref} was not stamped: ${String((e as Error)?.message ?? e)}`);
  }
}

export async function bookedByApplicant(deps: ReviewDeps, ref: string, raw: unknown): Promise<{ ok: true; at: string } | { ok: false; status: number; error: string }> {
  const pool = deps.getPool();
  // A decided application takes no booked date (QA round 5).
  if ((await review.stepsOf(pool, ref)).some((x) => x.kind === "decided")) return { ok: false, status: 409, error: "closed" };
  const s = await statusOf(deps, ref);
  // Only while the page offers this conversation's booking: open, undecided, invited.
  const open = s?.bookNow ? (await review.interviewsOf(pool, ref)).find((i) => i.state === "open") : undefined;
  if (!open) return { ok: false, status: 409, error: "closed" };
  // Nothing to book yet (a role's review window not open, QA round 5): there is no call to say was booked.
  if (!s?.bookNow?.links.length) return { ok: false, status: 409, error: "no_booking" };
  const read = readBookedAt(raw, deps.now());
  if (!read.ok) return { ok: false, status: 400, error: read.error };
  if (!(await review.markBooked(pool, open.id, read.at))) return { ok: false, status: 409, error: "closed" };
  await stampBooked(deps, ref, open.position, read.at, null);
  return { ok: true, at: read.at.toISOString() };
}

/** The same, set or corrected by the team from the walkthrough: anyone who may read that conversation, never the applicant. */
export async function bookedByTeam(deps: ReviewDeps, ref: string, viewerId: string, interviewId: number, raw: unknown): Promise<{ ok: true; at: string } | Refusal> {
  const at = await writableConversation(deps, ref, viewerId, interviewId);
  if (!at.ok) return at;
  const w = BOOKED_WORDS.en.errors;
  if (at.interview.state !== "open") return refuse(409, "closed", w.closed);
  const read = readBookedAt(raw, deps.now());
  if (!read.ok) return refuse(400, read.error, w[read.error]);
  if (!(await review.markBooked(deps.getPool(), interviewId, read.at))) return refuse(409, "closed", w.closed);
  await stampBooked(deps, ref, at.interview.position, read.at, viewerId);
  return { ok: true, at: read.at.toISOString() };
}

/** The Ops role's ids: the welcoming role, and any role the village's short labels call "Ops". */
function opsRoleIds(): string[] {
  const ids = new Set<string>();
  const welcome = stringVar("org.onboarding_role").trim();
  if (welcome) ids.add(welcome);
  for (const [id, label] of Array.from(parseRoleShortLabels(stringVar(ROLE_SHORT_LABELS_VARIABLE)))) if (label.trim().toLowerCase() === "ops") ids.add(id);
  return Array.from(ids);
}

/** Whether this viewer holds the Ops role, and may direct "start now" (ruling 8). */
export async function holdsOps(deps: Pick<ReviewDeps, "getPool">, viewerId: string): Promise<boolean> {
  const pool = deps.getPool();
  // A person, never an agent's account seated in the role (Rye, 29 Nov 2026; server/lib/onboardingRole.ts).
  if (await isOnboardingPerson(pool, viewerId)) return true;
  if (await isAgentAccount(pool, viewerId)) return false;
  const held = new Set(await review.rolesHeldBy(pool, viewerId));
  return opsRoleIds().some((id) => held.has(id));
}

/**
 * "START NOW" IS OPS'S OWN ACT (ruling 8: "following the start of the next season or immediately if directed by Ops";
 * QA round 5): a holder of the Ops role directs it from the walkthrough, a recorded step. A placer cannot set it; the
 * adoption honours it, and the letters then drop "if Ops asks you to start sooner". Once.
 */
export async function directStartNow(deps: ReviewDeps, ref: string, viewerId: string): Promise<{ ok: true } | Refusal> {
  if (kindOfRef(ref) !== "open") return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const pool = deps.getPool();
  const p = await proposals.readOpenProposal(pool, ref);
  if (!p || p.status === "declined" || p.status === "withdrawn") return refuse(404, "not_found", ONBOARDING_WORDS.notFound);
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused || !(await holdsOps(deps, viewerId))) return refuse(403, "not_allowed", ONBOARDING_WORDS.notAllowed);
  if (!(await review.stampStep(pool, { ref, kind: "start_now", at: deps.now(), actorUserId: viewerId }))) return refuse(409, "done", ONBOARDING_WORDS.startNowDone);
  return { ok: true };
}

/**
 * ADOPT AND TERMS NEED THE SEND (QA round 5, ruling 23): an open application whose role names conversations is
 * decided only once its proposal went to the anchor circle (`to_circle`, or a round in flight that counts as sent).
 */
export async function waitsForSend(deps: Pick<ReviewDeps, "getPool">, ref: string): Promise<boolean> {
  if (kindOfRef(ref) !== "open") return false;
  const pool = deps.getPool();
  const steps = await review.stepsOf(pool, ref);
  if (!steps.some((s) => s.kind === "confirmed")) return false;
  const interviews = await review.interviewsOf(pool, ref);
  return interviews.length > 0 && !sentToCircleOf(steps, interviews);
}

/** Who on the team may send the proposal on: Ops (the welcoming or follow-up role), the Visionary (the final call), or a placer. */
async function mayTeamSend(deps: ReviewDeps, s: Standing, viewerId: string): Promise<boolean> {
  if (s.isApplicant || s.recused) return false;
  if (s.holdsPower || s.isFinalCall) return true;
  const pool = deps.getPool();
  // The people holding the welcoming role: never an agent's account seated in it (server/lib/onboardingRole.ts).
  if (await isOnboardingPerson(pool, viewerId)) return true;
  const followUp = stringVar(FOLLOWUP_ROLE_VARIABLE).trim();
  return !!followUp && s.roles.has(followUp) && !(await isAgentAccount(pool, viewerId));
}

/**
 * SEND IT TO THE ANCHOR CIRCLE (ruling 7, the lead, 27 Nov 2026). Once the final conversation is written up the
 * applicant refines their proposal, then sends it on; Ops or the Visionary may send it from the walkthrough. That act
 * fixes the proposal, begins Agreement, opens the circle's consent round and sends the Agreement letter. Once.
 */
export async function sendToCircle(deps: ReviewDeps, ref: string, by: { applicant: true } | { viewerId: string }): Promise<{ ok: true } | { ok: false; status: number; error: "not_found" | "closed" | "not_ready" }> {
  if (kindOfRef(ref) !== "open") return { ok: false, status: 404, error: "not_found" };
  const pool = deps.getPool();
  const p = await proposals.readOpenProposal(pool, ref);
  if (!p) return { ok: false, status: 404, error: "not_found" };
  if (p.status !== "confirmed") return { ok: false, status: 409, error: "closed" };
  if ("viewerId" in by && !(await mayTeamSend(deps, await standingOf(deps, ref, by.viewerId), by.viewerId))) return { ok: false, status: 404, error: "not_found" };
  const read = await trackFactsOf(deps, ref);
  if (!read) return { ok: false, status: 404, error: "not_found" };
  if (!mayGoToCircle(read.facts)) return { ok: false, status: read.facts.sentToCircle ? 409 : 409, error: read.facts.sentToCircle ? "closed" : "not_ready" };
  // Under the proposal's row lock, the one `refineProposal` holds: the proposal is fixed at this instant.
  const stamped = await inTransaction(pool, async (conn) => {
    const held = await proposals.readOpenProposal(conn, ref, true);
    if (!held || held.status !== "confirmed") return false;
    return review.stampStep(conn, { ref, kind: "to_circle", at: deps.now(), actorUserId: "viewerId" in by ? by.viewerId : null, detail: { by: "viewerId" in by ? "team" : "applicant" } });
  });
  if (!stamped) return { ok: false, status: 409, error: "closed" };
  // The Agreement letter goes now; the consent round's own letter stays quiet (one email per moment).
  await openConsentRound(deps, ref, { tellApplicant: false });
  await deps.tellApplicant?.stage?.(ref);
  return { ok: true };
}

/** The average for one stage, from the last year, as `{ average }` or nothing. */
async function averageFor(deps: Pick<ReviewDeps, "getPool" | "now">, stage: TrackStage): Promise<{ average?: number }> {
  // Received is the instant Our review begins: the applicant there reads Our review's average (one calculation,
  // shared/applicationStageTiming.ts, the admin's role progress page's too).
  const timed = stage === "received" ? "review" : stage;
  if (timed === "start") return {};
  const since = new Date(deps.now().getTime() - 365 * 24 * 60 * 60 * 1000);
  const days = stageAverages(await review.stageTimes(deps.getPool(), since))[timed];
  return typeof days === "number" ? { average: days } : {};
}

export type RefineOutcome = { ok: true; versions: number } | { ok: false; status: number; error: keyof typeof REFINE_ERRORS };

/**
 * THE APPLICANT REFINES THEIR PROPOSAL, while at References and proposal and before the final conversation opens.
 * The words they replace are kept as an earlier version. The team reads what changed on the walkthrough.
 */
export async function refineProposal(deps: ReviewDeps, ref: string, raw: unknown): Promise<RefineOutcome> {
  if (kindOfRef(ref) !== "open") return { ok: false, status: 404, error: "not_found" };
  const read = await trackFactsOf(deps, ref);
  if (!read) return { ok: false, status: 404, error: "not_found" };
  const { now } = trackStates(read.facts);
  if (!mayRefine({ stage: now, decided: read.facts.decided !== null, finalFrozen: finalFreezes({ sentToCircle: read.facts.sentToCircle ?? false }) })) return { ok: false, status: 409, error: "closed" };
  const words = readRefined(raw);
  if (!words.ok) return { ok: false, status: 400, error: words.error };
  const pool = deps.getPool();
  const at = deps.now();
  const out = await inTransaction(pool, async (conn) => {
    const p = await proposals.readOpenProposal(conn, ref, true);
    if (!p || p.status !== "confirmed") return { ok: false, status: 409, error: "closed" } as RefineOutcome;
    // THE FREEZE, CHECKED AGAIN UNDER THE ROW'S LOCK (QA round 5): a send that landed since the read above closes it.
    // `sendToCircle` stamps under the same lock, so a refinement and a send never both win.
    if (sentToCircleOf(await review.stepsOf(conn, ref), await review.interviewsOf(conn, ref, true))) return { ok: false, status: 409, error: "closed" } as RefineOutcome;
    if (p.body.why === words.why && p.body.aim === words.aim) return { ok: false, status: 400, error: "unchanged" } as RefineOutcome;
    const versions = [...readVersions(await proposals.proposalVersionsOf(conn, ref)), { at: at.toISOString(), why: p.body.why, aim: p.body.aim }].slice(-PROPOSAL_VERSIONS_MAX);
    // Noted as every edit is (shared/proposalEdits.ts): the same record the whole-application edit keeps.
    const entry = editEntry({ why: p.body.why, aim: p.body.aim }, { why: words.why, aim: words.aim }, at);
    const edits = entry ? withEdit(readEdits(await proposals.proposalEditsOf(conn, ref)), entry) : readEdits(await proposals.proposalEditsOf(conn, ref));
    if (!(await proposals.editOpenProposal(conn, ref, { set: { why: words.why, aim: words.aim }, remove: [], edits, versions }))) return { ok: false, status: 409, error: "closed" } as RefineOutcome;
    return { ok: true, versions: versions.length } as RefineOutcome;
  });
  // The one letter after a refinement: keyed once per application, so a second save sends nothing.
  if (out.ok) await deps.tellApplicant?.refined?.(ref);
  return out;
}

/**
 * WHAT AN EDIT WILL MAKE OF THE APPLICATION (shared/proposalEdits.ts), prepared by the form's own checks
 * (server/routes/openProposals.ts `prepareEdit`): the whole application as the applicant now has it, the address they
 * sent, the new files and recordings already written to its folder, and the old ones the edit takes off.
 */
export interface EditPlan {
  name: string;
  body: OpenProposalBody;
  sentEmail: string;
  /** Written for this edit: removed again if it is not saved. */
  written: Array<{ id: string; kind: string }>;
  /** Taken off by this edit: removed once it is saved. */
  dropped: Array<{ id: string; kind: string }>;
  /** The roles by name, for the record's "roles applied for" (lane C3). */
  roleNames?: Record<string, string>;
}
/** A refusal answered in the form's own words; `answer` writes it when the form's check wrote its own. */
export type EditRefused = { ok: false; status: number; error: string; field?: string; message?: string; answer?: (res: any) => unknown };
export type EditOutcome = { ok: true; changed: EditKey[]; edits: number } | EditRefused;

const editRefused = (status: number, error: EditRefusal): EditRefused => ({ ok: false, status, error, message: EDIT_REFUSALS[error] });

/**
 * THE APPLICANT EDITS THEIR WHOLE APPLICATION (the lead, 8 Dec 2026: "they can edit EVERYTHING ... and that any edits
 * are noted"). Open in the same window as refining (`mayRefine`, ruling 7): until it is sent to the anchor circle,
 * checked again under the row's lock so an edit and a send never both win. The locks (roles, terms in a counter-offer,
 * the address) are `editLock`. Only the answers that changed are written, each set or removed in place, with one entry
 * in the record; the why and aim versions the walkthrough already shows grow too. Files and recordings the edit took
 * off are deleted once it is saved; new ones written for an edit that is not saved are deleted at once.
 */
export async function editProposal(
  deps: ReviewDeps,
  ref: string,
  prepare: (stored: proposals.StoredOpenProposal) => Promise<{ ok: true; plan: EditPlan } | EditRefused>,
  discard: (parts: ReadonlyArray<{ id: string; kind: string }>) => Promise<void>,
): Promise<EditOutcome> {
  if (kindOfRef(ref) !== "open") return { ok: false, status: 404, error: "not_found" };
  const read = await trackFactsOf(deps, ref);
  if (!read) return { ok: false, status: 404, error: "not_found" };
  const { now } = trackStates(read.facts);
  if (!mayRefine({ stage: now, decided: read.facts.decided !== null, finalFrozen: finalFreezes({ sentToCircle: read.facts.sentToCircle ?? false }) })) return editRefused(409, "closed");
  const pool = deps.getPool();
  const stored = await proposals.readOpenProposal(pool, ref);
  if (!stored || stored.status !== "confirmed") return editRefused(409, "closed");
  const prepared = await prepare(stored);
  if (!prepared.ok) return prepared;
  const { plan } = prepared;
  const lock = editLock(stored.body, plan.body, plan.sentEmail, stored.email ?? "");
  if (lock) {
    await discard(plan.written);
    return editRefused(409, lock);
  }
  const at = deps.now();
  let out: EditOutcome;
  let rerouted: RolesRerouted | null = null;
  try {
    out = await inTransaction(pool, async (conn) => {
      const p = await proposals.readOpenProposal(conn, ref, true);
      if (!p || p.status !== "confirmed") return editRefused(409, "closed");
      // THE FREEZE, CHECKED AGAIN UNDER THE ROW'S LOCK: a send to the anchor circle since the read above closes it.
      if (sentToCircleOf(await review.stepsOf(conn, ref), await review.interviewsOf(conn, ref, true))) return editRefused(409, "closed");
      // Saved from another window since this edit was prepared: nothing is overwritten unseen.
      if (changedKeys({ ...stored.body, name: stored.name ?? "" } as any, { ...p.body, name: p.name ?? "" } as any).length) return editRefused(409, "changed");
      const entry = editEntry({ ...p.body, name: p.name ?? "" } as any, { ...plan.body, name: plan.name } as any, at, (id) => plan.roleNames?.[id]);
      if (!entry) return editRefused(400, "unchanged");
      const edits = withEdit(readEdits(await proposals.proposalEditsOf(conn, ref)), entry);
      const whyOrAim = entry.keys.includes("why") || entry.keys.includes("aim");
      const versions = whyOrAim ? [...readVersions(await proposals.proposalVersionsOf(conn, ref)), { at: at.toISOString(), why: p.body.why, aim: p.body.aim }].slice(-PROPOSAL_VERSIONS_MAX) : null;
      const set: Record<string, unknown> = {};
      const remove: string[] = [];
      for (const k of entry.keys) {
        // Not a field of the body: the roles themselves are written with "roles", which a role change always names too.
        if (k === "name" || k === "appliedFor") continue;
        const v = (plan.body as unknown as Record<string, unknown>)[k];
        if (v === undefined || v === null) remove.push(k);
        else set[k] = v;
      }
      const named = entry.keys.includes("name") ? { name: plan.name } : {};
      if (!(await proposals.editOpenProposal(conn, ref, { set, remove, edits, versions, ...named }))) return editRefused(409, "closed");
      // The roles changed (lane C3): the review follows them, in the same transaction (server/lib/applicationRoles.ts).
      if (entry.keys.includes("appliedFor")) rerouted = await rerouteRoles(conn, deps, ref, p.body.roles.map((r) => r.roleId), plan.body.roles.map((r) => r.roleId), at);
      return { ok: true as const, changed: entry.keys, edits: edits.length };
    });
  } catch (e) {
    await discard(plan.written);
    throw e;
  }
  if (!out.ok) {
    await discard(plan.written);
    return out;
  }
  await discard(plan.dropped);
  if (rerouted) await tellRolesChanged(deps, rerouted, plan.name).catch((e) => console.error("[application-roles] the notices of a change of roles did not all go", e));
  return out;
}

/** The earlier versions and the words now, for the team's walkthrough: only for the reviewers and the final call. */
async function versionsView(deps: ReviewDeps, ref: string, reads: boolean): Promise<{ proposalVersions: ProposalVersion[]; proposalNow: { why: string; aim: string } | null }> {
  const proposalVersions = reads ? await proposalVersionsFor(deps, ref) : [];
  if (!proposalVersions.length) return { proposalVersions, proposalNow: null };
  const own = await proposals.readOpenProposal(deps.getPool(), ref);
  return { proposalVersions, proposalNow: own ? { why: own.body.why, aim: own.body.aim } : null };
}

/**
 * THE APPLICANT'S EDITS, AND WHAT CHANGED SINCE THIS READER LAST READ (the lead, 8 Dec 2026: "any edits are noted").
 * Only for those who read the application anyway; reading it here is what marks it read, so the next visit marks only
 * what changed after this one. No AI reads either.
 */
async function editsView(deps: ReviewDeps, ref: string, viewerId: string, reads: boolean): Promise<{ proposalEdits: ProposalEdit[]; changedSinceRead: EditKey[] }> {
  if (!reads || kindOfRef(ref) !== "open") return { proposalEdits: [], changedSinceRead: [] };
  const pool = deps.getPool();
  const proposalEdits = readEdits(await proposals.proposalEditsOf(pool, ref));
  const lastRead = await lastReadOf(pool, ref, viewerId);
  await markRead(pool, ref, viewerId, deps.now());
  return { proposalEdits, changedSinceRead: keysAcross(changedSince(proposalEdits, lastRead)) };
}

/**
 * WHAT THE APPLICANT'S OWN FORM OPENS ON WHEN THEY CHANGE THEIR APPLICATION (the lead, 8 Dec 2026: "they can edit
 * EVERYTHING and this is accessible in their profile"). Their own answers as the form sent them, never what the village
 * keeps on the application (the decider's note, the counter-offer, the membership record, the versions), and their own
 * record of edits. Files and the voice note come as names and a count: the form keeps or takes them off by id.
 * `open` is the same window the edit itself asks (`mayRefine`, ruling 7).
 */
export interface OwnAnswers {
  open: boolean;
  name: string;
  email: string;
  answers: Record<string, unknown>;
  files: Array<{ id: string; name: string; size: number }>;
  voice: { transcript: string; recordings: number } | null;
  /** A counter-offer is on the table: the pay and terms change only through it. */
  termsFixed: boolean;
  edits: ProposalEdit[];
  /**
   * Their social links and whether they sent a photo, for the form to open on. Null when the request came through an
   * agent: both are for people's eyes alone (shared/applicantPhoto.ts), and only the applicant changes them.
   */
  faces: { socials: string[]; photo: boolean } | null;
}

/** The answers the form sends, by key: everything else on the body is the village's. */
const OWN_ANSWER_KEYS = ["kind", "why", "aim", "card", "knowUs", "about", "references", "selfKnowledge", "pieceSuggestions", "links", "payAsk", "paySplit", "rampUp"] as const;

export async function ownAnswersOf(deps: ReviewDeps, ref: string, opts: { faces: boolean }): Promise<OwnAnswers | null> {
  if (kindOfRef(ref) !== "open") return null;
  const read = await trackFactsOf(deps, ref);
  if (!read) return null;
  const pool = deps.getPool();
  const stored = await proposals.readOpenProposal(pool, ref);
  if (!stored || stored.status !== "confirmed") return null;
  const { now } = trackStates(read.facts);
  const open = mayRefine({ stage: now, decided: read.facts.decided !== null, finalFrozen: finalFreezes({ sentToCircle: read.facts.sentToCircle ?? false }) });
  const body = stored.body as unknown as Record<string, unknown>;
  const answers: Record<string, unknown> = {};
  for (const k of OWN_ANSWER_KEYS) if (body[k] !== undefined) answers[k] = body[k];
  // The roles as the form names them: the early flag is the server's, kept so the form opens on the same footing.
  answers.roles = stored.body.roles.map((r) => ({ roleId: r.roleId, ...(r.commitmentPct !== undefined ? { commitmentPct: r.commitmentPct } : {}), ...(r.payAsk ? { payAsk: r.payAsk } : {}), ...(r.paySplit ? { paySplit: r.paySplit } : {}), ...(r.early ? { early: true } : {}) }));
  // The consent as the form's tick: given or not. Its day and wording version stay with the village.
  answers.checkConsent = !!stored.body.backgroundCheck?.consent;
  const voice = stored.body.voice;
  return {
    open,
    name: stored.name ?? "",
    email: stored.email ?? "",
    answers,
    files: (stored.body.files ?? []).map((f) => ({ id: f.id, name: f.name, size: f.size })),
    voice: voice ? { transcript: voice.transcript ?? "", recordings: (voice.notes?.length ?? 0) + (voice.clips?.length ?? 0) } : null,
    termsFixed: counterOfferOf(stored.body.counterOffer) !== null,
    edits: readEdits(await proposals.proposalEditsOf(pool, ref)),
    faces: opts.faces ? { socials: stored.body.socials ?? [], photo: !!stored.body.photo } : null,
  };
}

/** The earlier versions of a proposal, for the team's walkthrough. Never the applicant's read of anybody else's. */
export async function proposalVersionsFor(deps: Pick<ReviewDeps, "getPool">, ref: string): Promise<ProposalVersion[]> {
  if (kindOfRef(ref) !== "open") return [];
  return readVersions(await proposals.proposalVersionsOf(deps.getPool(), ref));
}
