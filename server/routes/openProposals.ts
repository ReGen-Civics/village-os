/**
 * OPEN ROLE PROPOSALS, THE INTAKE: somebody with no account proposes to hold
 * roles next season (Rye, 2026-10-30; master coordinator's calls 1 to 3 of
 * 2026-10-31, sheet 19i). The words and the shape are shared/openProposals.ts,
 * the SQL is server/repos/openProposals.ts.
 *
 *   GET  /api/open-proposals/form?link=   next season's roles, when the page is open
 *   POST /api/open-proposals              the proposal; emails a confirmation link
 *   POST /api/open-proposals/confirm      the address answers; the proposal is confirmed, once, however often it is pressed
 *
 *   GET  /api/admin/open-proposals                    the switch, the links, the confirmed proposals
 *   PUT  /api/admin/open-proposals/settings           the public link on or off
 *   POST /api/admin/open-proposals/links              a link for one person, shown once
 *   POST /api/admin/open-proposals/links/:id/revoke   switch one off
 *
 * ── WHO CAN OPEN THE FORM ───────────────────────────────────────────────────
 *
 * The public link (`/propose-a-role`) is ON unless an admin switches it off
 * (sheet 19i). A link made for one person opens it whatever the switch says,
 * until it is switched off itself. Either way the governance module has to be
 * on, because the roles are its own.
 *
 * ── NOTHING UNCONFIRMED REACHES A PERSON ────────────────────────────────────
 *
 * A proposal is written UNCONFIRMED and the address is sent a link, as an
 * essential email through the one mail door. Until that link is opened the
 * proposal is visible to nobody, notifies nobody, and is deleted after 48
 * hours by the tidy job. A send that does not go KEEPS the application (Rye,
 * 14 Nov 2026: "we still get the application even if the email is broken"):
 * it is confirmed by us, marked "email address not confirmed", and the email
 * is tried again every hour (server/lib/openProposalKept.ts). Once kept it is
 * never deleted for being unconfirmed. The gates on the way in
 * are the honeypot field, a cap per connection and a cap per address; there is
 * no CAPTCHA (sheet 19i).
 *
 * The tidy job also takes the name and address off a declined or withdrawn
 * proposal 90 days after it was decided, and off an adopted one whose
 * invitation nobody used in those 90 days (part B, coordinator 2026-10-31).
 * A confirmed proposal nobody decided in those 90 days is closed, and gets one
 * kind letter first, keyed per application (server/lib/applicantFollowups.ts).
 *
 * Confirmed proposals wait on the admin's list here.
 *
 * ── CONFIRMING ASKS THE CIRCLE (part B) ─────────────────────────────────────
 *
 * The confirm step, and only the confirm step, asks every live holder of a
 * role in the proposed roles' circles to consent or object within 2 business
 * days, and tells the holders of the power that seats people it waits on them
 * (server/lib/openProposalDecide.ts). The members-only page where it is read,
 * answered, adopted or declined, and the account an adoption makes, are
 * server/routes/openProposalDecide.ts, registered from here.
 *
 * The desk side asks the gate on `intake.moderate`, as the other public queues do.
 */
import { keepCardUnshown, keepRoleNotes } from "../../shared/editKeepsUnshown";
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard, notTheTeam } from "../lib/applicantDoorGuard";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { refuse, refuseWith } from "../lib/refuse";
import { isSmokeSubmission, SMOKE_HEADER } from "../lib/smokeTest";
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import multer from "multer";
import { serverCapacity } from "../lib/serverCapacity";
import { VOICE_TRANSCRIBE_AT_ONCE } from "../../shared/voiceTranscribe";
import { CLIP_MAX_BYTES, CLIPS_CEILING, CLIPS_DEFAULT, FILE_MAX_BYTES, FILES_MAX, HOST_BODY_UPLOAD_MS, OPEN_UPLOAD_DISK_RESERVE_BYTES, TAKE_MAX_BYTES, TAKES_MAX, OPEN_UPLOADS_AT_ONCE as UPLOADS_AT_ONCE, PART_KEPT_MS, PART_UPLOADS_HOURLY, PROPOSAL_JSON_MAX_BYTES, uploadTotalMax, uploadWindowMs } from "../../shared/applyLimits";
import { liftRequestTimeout } from "../lib/uploadWindow";
import { incomingDir, removeTempsWhenDone, roomFor, streamToDisk, sweepIncoming, type DiskFile } from "../lib/uploadDisk";
import { isPartKind, partIdsOf, removeParts, resolveParts, stagePart } from "../lib/uploadParts";
import { watchApplyFailures } from "../lib/applyFailureLog";
import type { Pool } from "mysql2/promise";

import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { emailKeyOf } from "../../shared/comms/address";
import { EDIT_REFUSALS } from "../../shared/proposalEdits";
import { civilDateKey } from "../../shared/lunar";
import {
  APPLICATION_CLOSE_DAYS_VARIABLE,
  OPEN_ANONYMISE_DAYS,
  OPEN_CONFIRM_HOURS,
  OPEN_NAME_MAX,
  OPEN_WORDS,
  parseOpenProposal,
  membershipOf,
  OPEN_GLOBAL_HOURLY,
  ipBucket,
  limiterAddressKey,
  APPLY_EMAIL_WORDS,
  stepsAfterSubmit,
  safeGreeting,
  type OpenProposalBody,
} from "../../shared/openProposals";
import { againLetter, alreadyWaiting, forRolesOnly } from "../../shared/applicationAgain";
import type { AppDeps } from "../lib/appDeps";
import { post } from "../lib/comms/postOffice";
import { effectiveLifecycle } from "../lib/modules";
import { listOrgRoles } from "../lib/orgChart";
import { rolesFullByCommitment } from "../lib/seatApplicationCloser";
import { noSharedCache, readerLocale } from "../lib/contentTranslationRead";
import { applicationRoleNames, offeredInLanguage, roleNamesInLanguage } from "../lib/roleWords";
import { foundingSetupIn, inWords, journeyWordsFor, seasonGoalWordsFor } from "../lib/journeyWords";
import { noteApplicantOf, noteVersion, villageOnlyKey, writeApplicantNote, NOT_READ, type NoteRoleCard } from "../lib/applicantNote";
import { DEFAULT_ASSISTANT_MODEL, resolveKey } from "../lib/assistant";
import { guardedFetchJson } from "../lib/toolcheck";
import { anthropicProvider } from "../lib/assistantProviders";
import { NOTE_WORDS, inArrivalOrder, type KeptNote } from "../../shared/applicantNote";
import { sectionsForMany } from "../lib/roleCardSections";
import { cardPay, readsCeiling, villagePayFrom, type PayReader } from "../../shared/roleCardSections";
import { offeredSplit, readProposedSplit, splitTotal } from "../../shared/proposalSplit";
import { aboveCap, askAboveCap, askPeriod, askPeriodWrong, belowMinimum, capAt, RANGE_WORDS } from "../../shared/commitmentRange";
import { moneyWords } from "../../shared/roleRewardWords";
import { singlePublicAddress } from "../lib/publicAddress";
import { registerJob } from "../lib/scheduler";
import { registerApplicationDraftRoutes } from "./applicationDrafts";
import { clearAboutYouDecidedBefore } from "../repos/seatApplications";
import { arrivalFor, confirmAndAsk, describeFor, startPlanOf, tellTheCircle } from "../lib/openProposalDecide";
import { addressAccount, provedItsAddress, trustedAccountFor } from "../lib/applicantAccount";
import { whenAddressProved } from "../lib/addressProved";
import { whenInviteDescribed, whenInvitedArrives } from "../lib/inviteDoor";
import { alignAtApplication, carryToAccount, type SigningDoor } from "../lib/applicationMembership";
import { currentLetter } from "../lib/membershipLetter";
import { LETTER_WORDS, type LetterSource } from "../../shared/membershipLetter";
import { inApplicationTransaction, liveSeatingsOf } from "../repos/seatApplications";
import { OPEN_INVITE_PREFIX, openInviteId, openProposalHref, replyPromise } from "../../shared/openProposalDecide";
import { allEarly, confirmationEmail, keepsWhenUnsent, retryOwedConfirmations, WENT } from "../lib/openProposalKept";
import { plainLetterHtml } from "../lib/letterHtml";
import { inviteById, inviteTakenBy } from "../repos/memberInvites";
import { dbDocument } from "../repos/store-db";
import { registerOpenProposalDecide, type DecideRouteDeps } from "./openProposalDecide";
import { registerProposalCompare } from "./proposalCompare";
import { registerAgentProposals } from "./agentRoleProposals";
import { registerApplicationReview } from "./applicationReview";
import type { EditPlan, EditRefused } from "../lib/applicantOnboarding";
import { registerGateCards } from "./gateCards";
import { placeAnswersOf } from "../../shared/proposalPlace";
import { isApplicant } from "../lib/applicationReview";
import { registerApplicantFaces } from "./applicantFaces";
import { clearReviewOf, refsDueForClearing } from "../repos/applicationReview";
import { deleteReferencesOf, memberReferencesDecidedBefore } from "../repos/applicantOnboarding";
import { stagesOf } from "../lib/applicantOnboarding";
import { byStageThenDate, inFirstWeek, TRACK_WORDS } from "../../shared/applicantOnboarding";
import { boolVar, numberVar, rawValue, stringVar } from "../lib/variables";
import { LETTERS_TICK_VARIABLE, lettersTickWords, lettersYesFrom } from "../../shared/proposalLettersYes";
import { recordLettersYes } from "../lib/applicantLettersYes";
import { openBookingLinks, receivedNextLines } from "../lib/applicantStageLetters";
import { framedLetter, statusPathFor } from "../lib/applicantUpdates";
import * as reviewRepo from "../repos/applicationReview";
import { onboardingRoleId, welcomesPeople as welcomesPeopleNow, welcomesPeopleToRead } from "../lib/onboardingRole";
import { readsApplicants } from "../lib/applicantReaders";
import { recordEvent } from "../lib/events";
import { confirmLetterKey } from "../../shared/confirmationLetter";
import { whenEmailLost } from "../lib/comms/webhook";
import { tellConfirmationLost } from "../lib/confirmationLost";
import { sendClosedLetters, stampQuietClose, type ClosingDeps } from "../lib/applicantFollowups";
import { loadEmailVillage } from "../lib/comms/render";
import { comeAndPlayFor } from "../lib/comms/villageLetter";
import { foundingSetupFrom, type FoundingSetup } from "../../shared/foundingApplication";
import { knowUsLinksFrom, NO_KNOW_US_LINKS, type KnowUsLinks } from "../../shared/knowUsLinks";
import { listCalendarItems } from "../lib/calendar";
import { VARIABLES_BY_KEY } from "../../shared/gameVariables";
import { languageForNewProposal, languageOf } from "../lib/applicantLanguage";
import { isApplicantLanguage, wordsIn } from "../../shared/applicantWords";
import { makeApplicantTeller } from "../lib/applicantUpdates";
import * as store from "../repos/openProposals";
import { voiceViewerOf } from "../lib/voiceForViewer";
import { villageCircles } from "../repos/roleProposals";
import { activeClock } from "../lib/gratitude-cycles";
import { isTermMode, moonTermFor, type OpenProposalTerm, type OpenProposalTermMode } from "../../shared/openProposalTerm";
import { isComingSoon, isFutureVenture, isShown } from "../../shared/roleListing";
import { opensAfterFounding } from "../../shared/foundingTeam";
import { foundingIdsOf, replyMoonsFor } from "../lib/foundingFirst";
import { gateOf } from "../lib/roleCardProjection";
import { roleKindOf, trackOf } from "../../shared/roleTracks";
import { publicTermsOf } from "../../shared/seatTermsOffer";
import { writtenKeys } from "../../shared/termsWords";
import { ATTACHMENT_WORDS, PROPOSAL_FILES_MAX, PROPOSAL_FILE_MAX_BYTES } from "../../shared/proposalAttachments";
import { VOICE_CLIPS_CEILING, VOICE_CLIPS_DEFAULT, VOICE_NOTES_MAX, VOICE_NOTE_ID, VOICE_NOTE_MAX_BYTES, VOICE_NOTE_TYPES, VOICE_WORDS, applicationClipLimits, parseSentVoice, servedClips, voiceNoteHref } from "../../shared/voiceNotes";
import { registerVoiceDraft } from "./openProposalVoiceDraft";
import { registerVoiceTranscribe, type VoiceTranscribeDeps } from "./openProposalVoiceTranscribe";
import { englishStored, startWaitingRun, writeDownStored, type StoredTranscribeDeps } from "./openProposalVoiceWritten";
import { providersNow, readTranscriptionChoice, transcriptionSettings, writeSelfHosted, writeTranscriptionChoice } from "../lib/voiceTranscription";
import { SELF_HOSTED_WORDS, TRANSCRIPTION_CHOICES, transcriptionChoiceOf } from "../../shared/voiceTranscribe";
import { countInWindow, limitState } from "../repos/rateHits";
import { isAgentAccount } from "../repos/agentAccounts";
import { playableCopy, wantsMp4 } from "../lib/voicePlayback";
import { checkApplicantPhoto, checkProposalFiles, checkVoiceClips, checkVoiceNotes, readApplicantPhoto, readVoiceNote, removeKeptParts, removeProposalFiles, removeVoiceNotes, sweepProposalFiles, writeApplicantPhoto, writeProposalFiles, writeVoiceClips, writeVoiceNotes, type UploadedFile } from "../lib/proposalFiles";
import { APPLICANT_PHOTO_TYPES, PHOTO_WORDS, adminPhotoHref } from "../../shared/applicantPhoto";

type Deps = Pick<
  AppDeps,
  "getPool" | "overLimit" | "clientIp" | "guardCapability" | "authedUser" | "commsPostOffice" | "deploymentOrigin" | "projectName" | "escapeHtml" | "seasonState"
> &
  Omit<DecideRouteDeps, "postEmail" | "now"> & {
  /** The one mail door. A suite hands in a fake to watch what would go out. */
  postEmail?: (email: OutgoingEmail) => Promise<PostResult>;
  /** The neutral AI note's one model call (server/lib/applicantNote.ts). Absent: the village's own key. A suite hands in a fake. */
  noteAsk?: (system: string, message: string) => Promise<string | null>;
  /** Whether the village's own AI key is set, for the factual note (tests); absent, the village's key is read. */
  noteKeyReady?: () => boolean;
  /** The governance module's lifecycle; the roles are its own. */
  governanceLifecycle?: () => string;
  /** The read-side gate (server/index.ts), so Compare can open its quest part alone to a holder of `quest.approve`. */
  mayStillSee?: AppDeps["mayStillSee"];
  /**
   * The membership letter's inputs now (`letterSourceFrom`), so an applicant
   * aligns on the form with the words they read (Rye's answer 8). Absent: the
   * form's alignment is refused as unreadable and nothing is recorded.
   */
  letterSource?: () => LetterSource;
  /** The submissions collection's insert: an address that already has an account gets its signing request at confirm. */
  signings?: SigningDoor;
  now?: () => Date;
  /** A village variable read as a flag. Absent reads as off. */
  boolVar?: (key: string) => boolean;
  /**
   * Whether this request may read a role's pay ceiling while `org.show_pay_ranges` is off: an admin or a
   * holder of `terms.read`. Absent reads as no, so the form then carries no ceiling unless the setting is on.
   */
  mayReadPay?: (req: any) => Promise<boolean>;
  /** A text setting: the village's default track (`org.default_track`) for the card gate. */
  stringVar?: (key: string) => string;
  /** The application's village words. Absent: read from the village settings (shared/foundingApplication.ts). */
  founding?: () => FoundingSetup;
  /** "Write down my words": a suite hands in its own provider switch and call (openProposalVoiceTranscribe.ts). */
  voiceTranscribe?: Pick<VoiceTranscribeDeps, "enabled" | "transcribe" | "providers">;
  /** Bytes free on the volume uploads stream to; a suite hands in its own to fill the disk (server/lib/uploadDisk.ts). */
  freeBytes?: (dir: string) => Promise<number | null>;
  /**
   * The address this device has already proved at the entrance, as its key, or null (EntranceHandle.verifiedAddress).
   * An application from that same address is confirmed as it is sent, with no confirmation email (the lead's Q4, 7 Dec
   * 2026). Absent: every application waits for its link, as before.
   */
  verifiedAddress?: (req: Request) => Promise<string | null>;
};

/** The admin's switch for the public link (sheet 19i: on unless switched off). */
export interface OpenProposalSettings {
  publicLink: boolean;
  /** What public proposals are for: next season (the default) or the moon (shared/openProposalTerm.ts). */
  term: OpenProposalTermMode;
}

export const OPEN_SETTINGS_KEY = "open-proposals";
export const TIDY_JOB = "open-proposals-tidy";
const TIDY_EVERY_MS = 60 * 60_000;

const hashOf = (token: string): string => crypto.createHash("sha256").update(token).digest("hex");
const newToken = (): string => crypto.randomBytes(24).toString("base64url");

/** Every try from one connection, refused or accepted, per hour. A flood stopper, far above what an honest session needs. */
const OPEN_TRIES_HOURLY = 60;
/** Posts that carry files, per connection per hour, refused or accepted. */
const OPEN_UPLOAD_TRIES_HOURLY = 30;
/**
 * THE WHOLE POST, AND HOW MUCH AT ONCE (security sweep, 14 Nov 2026; sizes raised by the ops request of 19 Nov
 * 2026, counts doubled by the lead the same day). Each part is capped by multer, and their sum is capped too. The
 * sum is worked from the parts themselves (shared/applyLimits.ts `uploadTotalMax`): every file, take and clip at its
 * own cap for the village's own clip count, plus the envelope, so a post that keeps every per-part cap always fits
 * it. A post with no length, or a longer one, is refused before a byte is read.
 *
 * Every part streams to a private folder on the data volume as it arrives (server/lib/uploadDisk.ts), so a post
 * costs disk, never its size in memory. What the server reads at once is capped in posts (OPEN_UPLOADS_AT_ONCE)
 * and by room on the volume: each post's Content-Length, every upload already arriving, and
 * OPEN_UPLOAD_DISK_RESERVE_BYTES left free. Short of either, the post is refused as busy before a byte is read.
 *
 * The form sends each part ahead in a request of its own (POST /api/open-proposals/parts, the host's five-minute
 * body limit) and the application after, naming them; one post carrying everything still works.
 */
export { OPEN_UPLOADS_AT_ONCE } from "../../shared/applyLimits";
/** The whole post at the platform's default clip count: what a village that never changed it accepts. */
export const OPEN_UPLOAD_MAX_BYTES = uploadTotalMax(VOICE_CLIPS_DEFAULT);

export function register(app: Express, deps: Deps): void {
  // Applicants' data and decisions: no agent account, and no write through the connector (server/lib/applicantDoorGuard.ts).
  app.use([...APPLICANT_DOOR_PREFIXES.openProposals], applicantDoorGuard(deps));
  const { getPool, overLimit, clientIp, guardCapability, authedUser, deploymentOrigin, projectName, escapeHtml } = deps;
  const postEmail = deps.postEmail ?? ((email: OutgoingEmail) => post(deps.commsPostOffice, email));
  const governance = deps.governanceLifecycle ?? (() => effectiveLifecycle("governance"));
  const now = () => (deps.now ? deps.now() : new Date());
  const site = () => deploymentOrigin().replace(/\/+$/, "");
  /** What the decision's work reads (server/lib/openProposalDecide.ts). */
  const decide = {
    getPool,
    notify: deps.notify,
    notifyAdmins: deps.notifyAdmins,
    members: deps.members,
    stageOf: deps.stageOf,
    recordStageEvent: deps.recordStageEvent,
    liveHoldersOf: deps.liveHoldersOf,
    calendar: deps.seatCalendar,
    lapse: deps.lapse,
    now,
    projectName,
    /** The village setting `org.consent_after_interviews` (role journey L5), off unless the village turned it on. */
    consentAfterInterviews: () => boolVar("org.consent_after_interviews"),
  };

  const tellApplicant = makeApplicantTeller({ getPool, members: deps.members, notify: deps.notify, postEmail, projectName, siteUrl: site });
  /** What a confirmation email is written with (server/lib/openProposalKept.ts). */
  const letters = { siteUrl: site, projectName, escapeHtml };
  // One that went and then came back, or was marked as spam: the people who hold applications hear it (server/lib/confirmationLost.ts).
  whenEmailLost("open_proposal.confirm", (letter) => tellConfirmationLost(decide, letter));

  /**
   * THE CONFIRMATION EMAIL DID NOT GO, AND THE APPLICATION IS KEPT (Rye, 14 Nov
   * 2026). Confirmed by us with the note "address not confirmed", in the
   * transaction that asks the circle; the admins told in the bell, never by
   * email; the applicant answered 200 in honest words, with their status page.
   * The membership letter and the account bell wait for the address to answer
   * (server/lib/openProposalKept.ts says why).
   */
  async function keepUnsent(res: Response, k: { id: string; email: string; token: string; status: PostResult["status"] }) {
    const at = now();
    // No address in the log: the id and the mail door's answer are enough to find it.
    console.error(`[open-proposals] the confirmation email for ${k.id} did not go (${k.status}); the application is kept, marked not confirmed`);
    const kept = await confirmAndAsk(decide, hashOf(k.token), new Date(0), at, { addressUnconfirmed: true });
    if (!kept) {
      // The row it names is gone: there is nothing to keep, so say so as before.
      if (deps.proposalFileDir) await removeProposalFiles(deps.proposalFileDir, k.id);
      return refuse(res, 503, "apply.notSent", OPEN_WORDS.notSent);
    }
    try {
      await tellTheCircle(decide, kept);
    } catch (e) {
      console.error("[open-proposals] the circle could not all be told about a kept application", e);
    }
    try {
      await deps.notifyAdmins("governance", OPEN_WORDS.keptAlertTitle, `op:${k.id}:email-failed:admins`, openProposalHref(k.id), undefined, { words: { key: "alert.keptEmailFailed", params: {} } });
    } catch (e) {
      console.error("[open-proposals] the admins could not be told about a kept application", e);
    }
    const statusPath = kept.review?.statusToken ? `/application-status/${encodeURIComponent(k.id)}?token=${encodeURIComponent(kept.review.statusToken)}` : null;
    const replyMoons = await replyMoonsFor(getPool(), kept.proposal.body.roles.map((r) => r.roleId));
    return res.json({ sent: true, kept: true, email: k.email, message: OPEN_WORDS.keptNotSent(k.email), statusPath, replyMoons, afterFounding: replyMoons === null });
  }

  /**
   * A KEPT APPLICATION'S ADDRESS ANSWERS the link the tidy job sent later. The
   * note goes, once; the link works for the same 48 hours from when it went.
   * Only then is the membership letter carried and the account told, and the
   * letter with the link to their page goes: until now none could reach them.
   */
  async function keptAddressAnswers(confirmHash: string, at: Date): Promise<void> {
    const pool = getPool();
    const kept = await store.keptByConfirmHash(pool, confirmHash);
    const sentAt = kept?.addressUnconfirmed?.sentAt;
    if (!kept || !sentAt || at.getTime() - sentAt.getTime() > OPEN_CONFIRM_HOURS * 60 * 60_000) return;
    if (!(await store.confirmKeptAddress(pool, kept.id, confirmHash))) return;
    const p = { ...kept, addressUnconfirmed: null };
    await alignedAtApplication(p, at);
    await lettersYesAtConfirm(p, at);
    await mailTheirPage(p, await statusPathFor({ getPool }, p.id), await replyMoonsFor(pool, p.body.roles.map((r) => r.roleId)), !!(await trustedAccountFor(deps.members, p, pool)));
    await tellApplicant(p.id, "confirmed");
  }

  /** The switch, read fresh: one small row, and an admin who just flipped it sees it at once. */
  async function settings(): Promise<OpenProposalSettings> {
    const doc = dbDocument(getPool(), OPEN_SETTINGS_KEY, { publicLink: true } as any);
    await doc.load();
    const term = (doc.get() as any).term;
    return { publicLink: doc.get().publicLink !== false, term: isTermMode(term) ? term : "season" };
  }

  /**
   * What a proposal sent now is for. "season": next season, as before. "moon":
   * the moon (from its new moon to the next) inside the season running now,
   * whose id the proposal carries so adoption finds the calendar it was made on.
   */
  type Target = { season: { id: string; name: string | null; startsOn: string; endsOn: string | null }; term: OpenProposalTerm | null; goals: Array<{ id: string; text: string }> };
  /** A season's goals for the village, as the Season tab writes them; done ones drop off. */
  const goalsOf = (s: any): Array<{ id: string; text: string }> =>
    (Array.isArray(s?.goals) ? s.goals : [])
      .filter((g: any) => g && g.id && typeof g.text === "string" && g.text.trim() && !g.done)
      .map((g: any) => ({ id: String(g.id), text: String(g.text).trim() }));
  function target(mode: OpenProposalTermMode): Target | null {
    if (mode !== "moon") {
      const s = nextSeason();
      const full = s ? (deps.seasonState().seasons ?? []).find((x: any) => x && String(x.id) === s.id) : null;
      return s ? { season: s, term: null, goals: goalsOf(full) } : null;
    }
    const state = deps.seasonState();
    const cur = state.current;
    if (!cur || !cur.id || !cur.startsOn) return null;
    return {
      season: { id: String(cur.id), name: String(cur.name ?? "").trim() || null, startsOn: String(cur.startsOn), endsOn: cur.endsOn ? String(cur.endsOn) : null },
      term: moonTermFor(now(), activeClock(), state.timezone || "UTC"),
      goals: goalsOf(cur),
    };
  }

  /**
   * The application's village words (shared/foundingApplication.ts): the ways
   * to get to know us, the pay shape the role cards show, the first cycle.
   * Read fresh on every request, so a change in Admin shows at once. A setting
   * the registry does not know yet (the pay shape is lane A3's) reads as empty.
   */
  const founding = (): FoundingSetup => (deps.founding ? deps.founding() : foundingSetupFrom((key) => (VARIABLES_BY_KEY[key] ? rawValue(key) : "")));

  /**
   * Step 1's acts (Rye, 15 Nov 2026, shared/knowUsLinks.ts): the next public call, land tour and
   * potluck on the calendar for the next 60 days, else the village's own links. A calendar that
   * cannot be read leaves the village's links standing.
   */
  async function knowUsLinks(): Promise<KnowUsLinks> {
    const at = now();
    let events: Awaited<ReturnType<typeof listCalendarItems>> = [];
    try {
      events = await listCalendarItems(getPool(), {
        from: at,
        to: new Date(at.getTime() + 60 * 86_400_000),
        viewer: { userId: null, isAdmin: false },
        timezone: deps.seasonState()?.timezone || "UTC",
        includeDrafts: false,
        limit: 300,
        now: at,
      });
    } catch (e) {
      console.error("[open-proposals] the calendar could not be read for step 1's links", e);
    }
    try {
      return knowUsLinksFrom((key) => (VARIABLES_BY_KEY[key] ? rawValue(key) : ""), events, at);
    } catch {
      return NO_KNOW_US_LINKS;
    }
  }

  /** Next season by the village's calendar: the first that starts after today, or null. */
  function nextSeason() {
    const state = deps.seasonState();
    const today = civilDateKey(now(), state.timezone || "UTC");
    const next = (state.seasons ?? [])
      .filter((s: any) => s && s.id && s.startsOn)
      .sort((a: any, b: any) => String(a.startsOn).localeCompare(String(b.startsOn)))
      .find((s: any) => String(s.startsOn) > today);
    return next ? { id: String(next.id), name: String(next.name ?? "").trim() || null, startsOn: String(next.startsOn), endsOn: next.endsOn ? String(next.endsOn) : null } : null;
  }

  /** The roles a stranger may propose for: live, listed, not an example, in a live circle. */
  async function offered() {
    const pool = getPool();
    const [roles, circles] = await Promise.all([listOrgRoles(pool), villageCircles(pool)]);
    const live = new Map(circles.filter((c) => c.live).map((c) => [c.id, c.name]));
    // Role journey PR-C: with the village setting on, a card that is not complete offers nothing to apply for.
    const needsCard = deps.boolVar?.("org.apply_needs_complete_card") === true;
    const nameOf = new Map(roles.map((r) => [r.id, r.name]));
    // Each role's pay ceiling for the full role, as its public card already shows it (Rye, 14 Nov 2026).
    const ceilings = await sectionsForMany(pool, roles.map((r) => r.id));
    // Hiring the founding team first (Rye, 14 Nov 2026): every other listed role opens after it.
    const foundingIds = foundingIdsOf(roles);
    // Held (Rye, 16 Nov 2026): a role whose places are all taken is marked, so the form's chooser offers no Apply for it.
    // A link straight to it still takes an application, adopted only for when a place opens (audit B3).
    const taken = new Map<string, number>();
    for (const s of await liveSeatingsOf(pool, roles.map((r) => r.id))) taken.set(s.orgRoleId, (taken.get(s.orgRoleId) ?? 0) + 1);
    // Full by its commitment (rehearsal finding 19): its holders already give the role's whole limit.
    const fullByCommitment = await rolesFullByCommitment(pool, roles.map((r) => r.id)).catch(() => new Set<string>());
    return roles
      // A coming-soon role is offered, even while unlisted and before its card is complete, so the form can send its
      // link to the waitlist (the lead, 19 Nov 2026); an application naming it is kept as an early one (`notYetOpen`, 20 Nov 2026).
      .filter((r) => r.active && !r.isExample && isShown(r) && r.circleId && live.has(r.circleId))
      .filter((r) => !needsCard || isComingSoon(r) || isFutureVenture(r) || gateOf(r, deps.stringVar?.("org.default_track") ?? null).gate.complete)
      .map((r) => ({
        id: r.id,
        name: r.name,
        circle: live.get(r.circleId as string) as string,
        // The circle's id, for the Gate board's Circle filter and its "How roles are going" panel (the lead, 2 Dec 2026).
        // Read by the desk, never sent on the public form (`offeredTo`).
        circleId: r.circleId as string,
        aim: r.aim ?? null,
        // The open card's own sections, for the applicant to answer (shared/openProposalCard.ts).
        accountabilities: Array.isArray(r.accountabilities) ? r.accountabilities.map((a: unknown) => String(a ?? "").trim()).filter(Boolean) : [],
        whyItMatters: r.whyItMatters ?? null,
        timeCommitment: (r as any).timeCommitment ?? null,
        // The role's suggested wording for the eight settings and the commitment it asks (joining lane PR 3). Words only: no other term leaves here.
        terms: publicTermsOf(r.termsOffer),
        // A role always background-checked (0370): the form says a check happens whatever the references say.
        alwaysChecked: r.alwaysChecked === true,
        // The commitment range (Rye, 14 Nov 2026): the least one person may propose, and the full role's ceiling,
        // so the form offers only that range and says the most at each commitment. Display only.
        commitmentMin: r.commitmentMin ?? null,
        // Applied for now, answered once the founding team is in place (shared/foundingTeam.ts).
        opensLater: opensAfterFounding(foundingIds, [r.id]),
        // Coming soon (Rye, 16 Nov 2026): the form and its confirmation say interviews may take a while to start.
        ...(isComingSoon(r) ? { comingSoon: true } : {}),
        // A future venture: the form asks for a pitch, by its five prompts.
        ...(isFutureVenture(r) ? { futureVenture: true } : {}),
        // A full role still recruiting is not marked: more players welcome, so the chooser offers it (the lead, 17 Nov 2026).
        ...((taken.get(r.id) ?? 0) >= r.seats && r.recruiting !== true ? { held: true } : {}),
        // Every place taken and still recruiting: offered, marked "More players welcome" (production check of 1.3.24).
        ...((taken.get(r.id) ?? 0) >= r.seats && r.recruiting === true ? { stillRecruiting: true } : {}),
        // Its holders already give its whole commitment (rehearsal finding 19): offered, and marked so the applicant
        // knows. Adoption keeps its own limit check and its question to the person who adopts.
        ...(fullByCommitment.has(r.id) && r.recruiting !== true && !((taken.get(r.id) ?? 0) >= r.seats) ? { full: true } : {}),
        payCeiling: ceilings.get(r.id)?.payCeiling ?? null,
        // The split in force (the card's own shares, else the village's), so the form offers it to adjust (the lead, 17 Nov 2026).
        // Shares only, never an amount: every card shows them already.
        payShape: cardPay(ceilings.get(r.id) ?? null, villagePayFrom({ shape: stringVar("org.pay_shape"), atRisk: "", note: "" }))?.shape ?? [],
        // The card's own choice of who reads that ceiling (absent: the village decides). Read by `offeredTo`, never sent.
        payVisibility: ceilings.get(r.id)?.payVisibility,
        // Paid by the card front's own rule (shared/roleTracks.ts `roleKindOf`), for the Gate's "No pay ceiling set
        // yet", which only an admin is sent. Read by the desk, never sent on the public form (`offeredTo`).
        paid: roleKindOf({ futureVenture: r.futureVenture, track: trackOf(r.track, deps.stringVar?.("org.default_track") ?? null), publicPay: gateOf(r, deps.stringVar?.("org.default_track") ?? null).pay }, ceilings.get(r.id) ?? null) === "paid",
        // The conversations in the role's order, as its public card shows them (role journey L5), so the
        // form and the board can say what happens next (role audit, 10 Nov 2026). The booking link is
        // not here: it is offered once the address is confirmed (L6).
        conversations: (Array.isArray(r.conversations) ? r.conversations : []).map((s) => ({
          role: nameOf.get(s.roleId) ?? s.roleId,
          minutes: s.minutes,
          ...(s.final ? { finalApproval: true } : {}),
        })),
      }));
  }

  /**
   * Whether the form opens for this request, and through which link (the lead, 7 Dec 2026, item 57).
   *
   * A plain visit follows the module rule: the form is a door for visitors, so it opens only while governance
   * is public (and the village has not switched its public link off). A link an admin made for one person is a
   * deliberate opening, so it still opens the form at any lifecycle but off.
   */
  async function door(rawLink: unknown): Promise<{ open: false } | { open: true; linkId: string | null }> {
    const lifecycle = governance();
    if (lifecycle === "off") return { open: false };
    const token = typeof rawLink === "string" ? rawLink.trim() : "";
    if (token) {
      const link = token.length <= 100 ? await store.openLinkByHash(getPool(), hashOf(token)) : null;
      return link ? { open: true, linkId: link.id } : { open: false };
    }
    if (lifecycle !== "public") return { open: false };
    return (await settings()).publicLink ? { open: true, linkId: null } : { open: false };
  }

  /** The admin door for one recording (below). */
  const adminVoiceHref = (proposalId: string, noteId: string) => `/api/admin/open-proposals/${encodeURIComponent(proposalId)}/voice/${encodeURIComponent(noteId)}`;
  /**
   * How many clips beside answers (the village's org.voice_clips_max, held to the ceiling), and how long each: 5
   * minutes on the application, whatever org.voice_clip_seconds says (the lead, 28 Nov 2026; shared/voiceNotes.ts).
   */
  const clipLimits = () => applicationClipLimits({ max: numberVar("org.voice_clips_max") });

  // ── The public side ───────────────────────────────────────────────────────

  /**
   * The offered roles as one reader may see them, each through the one ceiling gate (`readsCeiling`,
   * shared/roleCardSections.ts). A card that follows the village: while `org.show_pay_ranges` is off the
   * ceiling key is ABSENT for everyone but an admin or a holder of `terms.read`, the people the setting
   * says read the full terms either way. A card set to show: everyone. A card set to hide: nobody on this
   * form, which is an applicant's surface; its editors read the figure on the card and in the editor.
   * Without a ceiling the form offers no price ask, only negotiate.
   */
  async function payReaderOf(req: any): Promise<PayReader> {
    const readsTerms = !!deps.mayReadPay && (await deps.mayReadPay(req));
    return { villageShows: boolVar("org.show_pay_ranges"), readsTerms, edits: false };
  }
  async function offeredTo(req: any, res: { set: (k: string, v: string) => unknown }) {
    // In the reader's language (Nikita's review, 9 Dec 2026): role names, aims and circles, never the ids an application names.
    const locale = readerLocale(req);
    if (locale) noSharedCache(res);
    const [english, reader] = await Promise.all([offered(), payReaderOf(req)]);
    const roles = await offeredInLanguage(getPool(), english, locale);
    return roles.map((r) => {
      const out: Partial<typeof r> = { ...r };
      if (!readsCeiling(r, reader)) delete out.payCeiling;
      delete out.payVisibility;
      delete out.paid;
      delete out.circleId;
      return out;
    });
  }

  // Every failed application post or voice upload, one line with nothing personal in it (server/lib/applyFailureLog.ts).
  app.use(watchApplyFailures());
  // "Draft my answers from what I said" (Rye, 14 Nov 2026): the same door, roles and season goals as the form.
  registerVoiceDraft(app, { door, offered, seasonGoals: async () => target((await settings()).term)?.goals.map((g) => g.text) ?? [], limitState: (key, max, windowMs) => limitState(getPool(), key, max, windowMs), authedUser, clientIp, ipBucket, villageName: projectName });
  // "Write down my words" (the lead, 17 Nov 2026): one take to the village's transcription service, behind the same door and caps of its own.
  registerVoiceTranscribe(app, { door, limitState: (key, max, windowMs) => limitState(getPool(), key, max, windowMs), countHits: (key, windowMs) => countInWindow(getPool(), key, windowMs), authedUser, clientIp, ipBucket, providers: () => providersNow(getPool()), incoming: incomingDir(deps.proposalFileDir), isAgent: (id) => isAgentAccount(getPool(), id), dictateCaps: () => ({ perHour: numberVar("org.voice_dictation_per_hour"), perPersonDay: numberVar("org.voice_dictation_per_person_day"), perDay: numberVar("org.voice_dictation_per_day") }), ...(deps.voiceTranscribe ?? {}) });

  app.get("/api/open-proposals/form", async (req, res) => {
    const d = await door(req.query.link);
    if (!d.open) return res.json({ open: false, message: OPEN_WORDS.closed });
    const mode = (await settings()).term;
    const t = target(mode);
    // The village's words in the reader's language where a person translated them (server/lib/journeyWords.ts): the
    // application's words, and the season goals. Only what is shown: the goals a card names are kept in English below.
    const locale = readerLocale(req);
    if (locale) noSharedCache(res);
    const said = await journeyWordsFor(getPool(), (key) => (VARIABLES_BY_KEY[key] ? rawValue(key) : ""), locale);
    const goalWords = await seasonGoalWordsFor(getPool(), locale);
    res.json({
      open: true,
      village: projectName(),
      season: t?.season ?? null,
      term: t?.term ?? null,
      goals: (t?.goals ?? []).map((g) => ({ ...g, text: inWords(goalWords, g.text) })),
      // The clips beside answers this village takes (Rye, 14 Nov 2026).
      voice: clipLimits(),
      ...(t ? {} : { message: mode === "moon" ? OPEN_WORDS.noCurrentSeason : OPEN_WORDS.noSeason }),
      roles: t ? await offeredTo(req, res) : [],
      founding: { ...foundingSetupIn(founding(), said), knowUsLinks: await knowUsLinks() },
      // The letters tick's words (shared/proposalLettersYes.ts): the village's own, or the platform's.
      lettersTick: lettersTickWords(stringVar(LETTERS_TICK_VARIABLE)),
    });
  });

  /*
   * FILES COME AS multipart/form-data: the proposal as JSON in one field,
   * `proposal`, files in `files`, recordings in `voice` and clips in `clips`
   * (shared/voiceNotes.ts), or as parts sent ahead and named in `parts`.
   * Streamed to a private folder as they arrive, capped by size and count,
   * and checked by their own first bytes (shared/proposalAttachments.ts).
   * A plain JSON post still works.
   */
  const incoming = incomingDir(deps.proposalFileDir);
  // Whatever a crash left half-written, or a part no application took, goes after its time.
  void sweepIncoming(incoming, PART_KEPT_MS).catch(() => 0);
  // Save and finish later (the lead, 24 Nov 2026): the unsent application kept with its files, through this door and mail door.
  registerApplicationDraftRoutes(app, { getPool, overLimit, connectionKey: (req) => ipBucket(clientIp(req)), door, offered, incoming, fileDir: deps.proposalFileDir, postEmail, siteUrl: site, projectName, escapeHtml, now });
  // Clips are capped at the village's own count (org.voice_clips_max), read for each post, never at the platform ceiling.
  const uploadFor = (clipsMax: number, clipCap = Math.max(1, Math.min(VOICE_CLIPS_CEILING, clipsMax))) =>
    multer({
      storage: streamToDisk(incoming),
      defParamCharset: "utf8",
      limits: { fileSize: Math.max(PROPOSAL_FILE_MAX_BYTES, VOICE_NOTE_MAX_BYTES), files: PROPOSAL_FILES_MAX + VOICE_NOTES_MAX + clipCap, fields: 1, fieldSize: PROPOSAL_JSON_MAX_BYTES },
    }).fields([
      { name: "files", maxCount: PROPOSAL_FILES_MAX },
      { name: "voice", maxCount: VOICE_NOTES_MAX },
      // multer refuses a maxCount of 0, and a village with clips off is refused by parseSentVoice below.
      { name: "clips", maxCount: clipCap },
    ]);
  let uploadsReading = 0;
  let bytesReading = 0;
  /**
   * Take a place for an upload of `length` bytes: a free place among OPEN_UPLOADS_AT_ONCE, and room for it on the
   * volume. Returns false (the caller answers busy) or true, holding the place until the answer goes or the
   * connection closes, and removing every file the upload wrote at the same moment.
   */
  const takePlace = async (req: Request, res: Response, length: number): Promise<boolean> => {
    if (uploadsReading >= UPLOADS_AT_ONCE) return false;
    // Counted before the disk is asked, so two posts arriving together never both take the last room.
    uploadsReading += 1;
    bytesReading += length;
    let released = false;
    const release = () => {
      if (!released) {
        uploadsReading -= 1;
        bytesReading -= length;
      }
      released = true;
    };
    res.on("finish", release);
    res.on("close", release);
    removeTempsWhenDone(req, res);
    if (!(await roomFor(incoming, length, bytesReading - length, OPEN_UPLOAD_DISK_RESERVE_BYTES, deps.freeBytes))) {
      release();
      return false;
    }
    return true;
  };

  /*
   * WHAT THIS SERVER CAN HOLD (the lead, 19 Nov 2026), for the people who keep the village and for their agent through
   * the connector's admin_request: memory (the container's cgroup limit, the machine's total, this process's RSS),
   * room on the volume uploads stream to, and the upload caps in force. Read only; behind the one gate, never public.
   */
  app.get("/api/admin/server-capacity", async (req, res) => {
    if (!(await guardCapability(req, res, "operator.recover"))) return;
    res.setHeader("Cache-Control", "no-store");
    const clipsVillage = clipLimits().max;
    const now = await serverCapacity(incoming);
    res.json({
      ...now,
      uploads: {
        filesMax: FILES_MAX,
        fileMaxBytes: FILE_MAX_BYTES,
        takesMax: TAKES_MAX,
        takeMaxBytes: TAKE_MAX_BYTES,
        clipsDefault: CLIPS_DEFAULT,
        clipsCeiling: CLIPS_CEILING,
        clipsVillage,
        clipMaxBytes: CLIP_MAX_BYTES,
        applicationMaxBytes: uploadTotalMax(clipsVillage),
        applicationCeilingBytes: uploadTotalMax(CLIPS_CEILING),
        partMaxBytes: Math.max(FILE_MAX_BYTES, VOICE_NOTE_MAX_BYTES),
        uploadsAtOnce: UPLOADS_AT_ONCE,
        uploadsReadingNow: uploadsReading,
        bytesArrivingNow: bytesReading,
        diskReserveBytes: OPEN_UPLOAD_DISK_RESERVE_BYTES,
        hostBodyUploadMs: HOST_BODY_UPLOAD_MS,
        transcriptionsAtOnce: VOICE_TRANSCRIBE_AT_ONCE,
        storage: "disk",
      },
    });
  });

  /*
   * ONE PART, SENT AHEAD (the host's five-minute limit on a request body, shared/applyLimits.ts HOST_BODY_UPLOAD_MS).
   * multipart: `kind` (files, voice or clips) and `link` first, then the file in `part`. The part is checked by its
   * own bytes as the application would check it, kept under a random id, and the id goes back to the page.
   */
  app.post("/api/open-proposals/parts", async (req, res) => {
    if (!req.is("multipart/form-data")) return refuse(res, 400, "common.couldntReadOneThoseFiles", ATTACHMENT_WORDS.fileUnreadable, undefined, { field: "files" });
    if (await overLimit(`open-proposal:part:ip:${ipBucket(clientIp(req))}`, PART_UPLOADS_HOURLY, 60 * 60_000)) return refuse(res, 429, "apply.tooManyTries", OPEN_WORDS.tooManyTries);
    const length = Number(req.headers["content-length"] ?? NaN);
    const largest = Math.max(FILE_MAX_BYTES, VOICE_NOTE_MAX_BYTES) + 64 * 1024;
    if (!Number.isFinite(length) || length > largest) {
      res.setHeader("Connection", "close");
      return res.status(Number.isFinite(length) ? 413 : 411).json({ error: ATTACHMENT_WORDS.fileTooBig, field: "files" });
    }
    if (!deps.proposalFileDir) return refuse(res, 400, "common.couldntReadOneThoseFiles", ATTACHMENT_WORDS.fileUnreadable, undefined, { field: "files" });
    if (!(await takePlace(req, res, length))) return refuse(res, 503, "open.receivingLotUploadsRightNow", ATTACHMENT_WORDS.uploadBusy);
    liftRequestTimeout(req, uploadWindowMs(length));
    multer({
      storage: streamToDisk(incoming),
      defParamCharset: "utf8",
      limits: { fileSize: Math.max(PROPOSAL_FILE_MAX_BYTES, VOICE_NOTE_MAX_BYTES), files: 1, fields: 2, fieldSize: 4096, parts: 3 },
    }).single("part")(req, res, async (err: any) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const kind = body.kind;
      const field = kind === "voice" || kind === "clips" ? "voice" : kind === "photo" ? "photo" : "files";
      if (err) {
        const code = String(err?.code ?? "");
        const big = code === "LIMIT_FILE_SIZE";
        const error = field === "voice" ? (big ? VOICE_WORDS.tooBig : VOICE_WORDS.wrongType) : field === "photo" ? (big ? PHOTO_WORDS.photoTooBig : PHOTO_WORDS.photoUnreadable) : big ? ATTACHMENT_WORDS.fileTooBig : ATTACHMENT_WORDS.fileUnreadable;
        return void res.status(big ? 413 : 400).json({ error, field });
      }
      try {
        if (!(await door(body.link)).open) return void refuse(res, 403, "apply.closed", OPEN_WORDS.closed);
        const file = (req as Request & { file?: DiskFile }).file;
        if (!isPartKind(kind) || !file) return void (field === "voice" ? refuse(res, 400, "common.couldntReadOneRecordingsRecord", VOICE_WORDS.wrongType, undefined, { field }) : refuse(res, 400, "common.couldntReadOneThoseFiles", ATTACHMENT_WORDS.fileUnreadable, undefined, { field }));
        const one = [{ originalname: file.originalname, path: file.path, size: file.size }];
        const checked = kind === "files" ? await checkProposalFiles(one) : kind === "voice" ? await checkVoiceNotes(one) : kind === "photo" ? await checkApplicantPhoto(one) : await checkVoiceClips(one);
        if (!checked.ok) return void refuseWith(res, checked.error === ATTACHMENT_WORDS.fileTooBig || checked.error === VOICE_WORDS.tooBig || checked.error === PHOTO_WORDS.photoTooBig ? 413 : 400, checked, { field });
        const id = await stagePart(incoming, file, kind);
        res.json({ id, size: file.size });
      } catch (e) {
        console.error("[open-proposals] a part was not kept", e);
        if (!res.headersSent) refuse(res, 500, "apply.notSent", OPEN_WORDS.notSent);
      }
    });
  });

  app.post("/api/open-proposals", async (req, res) => {
    if (!req.is("multipart/form-data")) return intake(req, res, req.body ?? {}, []);
    // Before any file is read: the per-connection cap on posts that carry files.
    // Generous on purpose: this counts every post that carries files, refused or not. The strict five an hour is counted in `intake`, on accepted proposals only.
    if (await overLimit(`open-proposal:upload:ip:${ipBucket(clientIp(req))}`, OPEN_UPLOAD_TRIES_HOURLY, 60 * 60_000)) return refuse(res, 429, "apply.tooManyTries", OPEN_WORDS.tooManyTries);
    // Node reads exactly Content-Length bytes of a body that names one, so the header is the total. No length (chunked) is refused.
    const clipsMax = clipLimits().max;
    const length = Number(req.headers["content-length"] ?? NaN);
    if (!Number.isFinite(length) || length > uploadTotalMax(clipsMax)) {
      res.setHeader("Connection", "close");
      return res.status(Number.isFinite(length) ? 413 : 411).json({ error: ATTACHMENT_WORDS.uploadTooBig, field: "files" });
    }
    // Held until the answer is sent (or the connection drops); the files it wrote go at the same moment.
    if (!(await takePlace(req, res, length))) return refuse(res, 503, "open.receivingLotUploadsRightNow", ATTACHMENT_WORDS.uploadBusy);
    // Its own time to arrive on a slow line, past Node's five minutes, for this post only (server/lib/uploadWindow.ts).
    liftRequestTimeout(req, uploadWindowMs(length));
    uploadFor(clipsMax)(req, res, (err: any) => {
      if (err) {
        const code = String(err?.code ?? "");
        if (err?.field === "clips" && code === "LIMIT_UNEXPECTED_FILE") return void res.status(400).json({ error: VOICE_WORDS.tooManyClips(clipsMax), field: "voice" });
        // A recording refused by the upload's own caps is named as the voice note's.
        if (err?.field === "voice" || err?.field === "clips") return void (code === "LIMIT_FILE_SIZE" ? refuse(res, code === "LIMIT_FILE_SIZE" ? 413 : 400, "common.oneRecordingTooLargeRecord", VOICE_WORDS.tooBig, undefined, { field: "voice" }) : refuse(res, code === "LIMIT_FILE_SIZE" ? 413 : 400, "common.sendUpRecordings", VOICE_WORDS.tooMany, undefined, { field: "voice" }));
        const error = code === "LIMIT_FILE_SIZE" ? ATTACHMENT_WORDS.fileTooBig : code === "LIMIT_FILE_COUNT" || code === "LIMIT_UNEXPECTED_FILE" ? ATTACHMENT_WORDS.tooManyFiles : ATTACHMENT_WORDS.fileUnreadable;
        return void res.status(code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error, field: "files" });
      }
      let body: unknown;
      try {
        body = JSON.parse(String((req.body as Record<string, unknown> | undefined)?.proposal ?? ""));
      } catch {
        return void refuse(res, 400, "apply.notSent", OPEN_WORDS.notSent);
      }
      // On disk, never in memory: each part is read from its file by the checks and copied into the proposal's folder.
      const sent = (req as Request & { files?: Record<string, DiskFile[] | undefined> }).files ?? {};
      const onDisk = (list: DiskFile[] | undefined): UploadedFile[] => (list ?? []).map((f) => ({ originalname: f.originalname, path: f.path, size: f.size }));
      const files = onDisk(sent.files);
      const voiceNotes = onDisk(sent.voice);
      const clips = onDisk(sent.clips);
      void intake(req, res, body && typeof body === "object" ? (body as Record<string, any>) : {}, files, voiceNotes, clips).catch((e) => {
        console.error("[open-proposals] a proposal with files was not taken", e);
        if (!res.headersSent) refuse(res, 500, "apply.notSent", OPEN_WORDS.notSent);
      });
    });
  });

  async function intake(req: Request, res: Response, body: Record<string, any>, sentFiles: UploadedFile[], sentVoice: UploadedFile[] = [], sentClips: UploadedFile[] = []) {
    // Honeypot: a hidden field only a bot fills. Pretend it went, keep nothing.
    if (body.hp) return res.json({ sent: true });
    // Parts sent ahead (POST /api/open-proposals/parts), named by id, join whatever came in this post.
    const partIds = partIdsOf(body.parts);
    const named = partIds.files.length + partIds.voice.length + partIds.clips.length + partIds.photo.length;
    const staged = named ? await resolveParts(incoming, partIds) : { files: [], voice: [], clips: [], photo: [] };
    if (!staged) return refuse(res, 400, "open.somethingAttachedDidNotReach", ATTACHMENT_WORDS.uploadGone, undefined, { field: partIds.files.length ? "files" : "voice" });
    const files = [...sentFiles, ...staged.files];
    const voiceNotes = [...sentVoice, ...staged.voice];
    const clips = [...sentClips, ...staged.clips];
    // Their photo (the lead, 8 Dec 2026), only ever sent ahead as a part.
    const photos = staged.photo;
    // Two buckets per connection. This one counts every try, refused or not, and is generous: it only stops a flood.
    // The strict five an hour is counted below, once the proposal has been judged and would be accepted, so a person
    // who meets three honest mistakes is never locked out for them (audit B1).
    if (await overLimit(`open-proposal:tries:ip:${ipBucket(clientIp(req))}`, OPEN_TRIES_HOURLY, 60 * 60_000)) return refuse(res, 429, "apply.tooManyTries", OPEN_WORDS.tooManyTries);
    const d = await door(body.link);
    if (!d.open) return refuse(res, 403, "apply.closed", OPEN_WORDS.closed);
    const mode = (await settings()).term;
    const t = target(mode);
    if (!t) return mode === "moon" ? refuse(res, 409, "apply.noCurrentSeason", OPEN_WORDS.noCurrentSeason) : refuse(res, 409, "apply.noSeason", OPEN_WORDS.noSeason);
    const season = t.season;
    const roles = await offered();
    const outcomes = new Map(roles.map((r) => [r.id, r.accountabilities]));
    const alwaysChecked = new Set(roles.filter((r) => r.alwaysChecked).map((r) => r.id));
    const termsOf = new Map(roles.map((r) => [r.id, r.terms]));
    const parsed = parseOpenProposal(body, {
      writtenTerms: (ids) => writtenKeys(ids.map((id) => termsOf.get(id))),
      roleIds: new Set(roles.map((r) => r.id)),
      address: singlePublicAddress,
      accountabilitiesOf: (id) => outcomes.get(id) ?? [],
      goalIds: new Set(t.goals.map((g) => g.id)),
      // A goal's date must fall in this moon (shared/proposalGoals.ts).
      today: new Date().toISOString().slice(0, 10),
      alwaysChecked: (id) => alwaysChecked.has(id),
      now: now(),
      // A tick is kept only for a way the village lists now, in its words as they read today.
      knowUs: founding().knowUs,
      // A coming-soon role: its waitlist first, and an application naming it is kept marked early (the lead, 20 Nov 2026).
      notYetOpen: (id) => roles.some((r) => r.id === id && r.comingSoon === true),
    });
    if (!parsed.ok) return res.status(400).json({ error: parsed.error, field: parsed.field });
    // EACH ROLE ON ITS OWN TERMS: judged by the one rule a sent application and an edited one share (`judgeTerms`).
    const terms = await judgeTerms(req, parsed.value.body, body, roles);
    if (!terms.ok) return terms.answer(res);
    const { rolesKept, paySplit } = terms.value;
    // The files, every one checked before any is kept (Rye, 10 Nov 2026).
    if (files.length && !deps.proposalFileDir) return refuse(res, 400, "common.couldntReadOneThoseFiles", ATTACHMENT_WORDS.fileUnreadable, undefined, { field: "files" });
    const checked = await checkProposalFiles(files);
    // A part over its own size is 413, as multer answers one over the post's own cap (the parts' caps differ, so multer's is the largest).
    if (!checked.ok) return refuseWith(res, checked.error === ATTACHMENT_WORDS.fileTooBig ? 413 : 400, checked, { field: "files" });
    // The voice note, only with the applicant's tick, every recording checked by its own bytes (Rye, 14 Nov 2026).
    const voice = parseSentVoice(body.voice, voiceNotes.length, clips.length, clipLimits());
    if (!voice.ok) return res.status(400).json({ error: voice.error, field: "voice" });
    if ((voiceNotes.length || clips.length) && !deps.proposalFileDir) return refuse(res, 400, "common.couldntReadOneThoseFiles", ATTACHMENT_WORDS.fileUnreadable, undefined, { field: "voice" });
    const heardOk = await checkVoiceNotes(voiceNotes);
    if (!heardOk.ok) return refuseWith(res, heardOk.error === VOICE_WORDS.tooBig ? 413 : 400, heardOk, { field: "voice" });
    const clipsOk = await checkVoiceClips(clips);
    if (!clipsOk.ok) return refuseWith(res, clipsOk.error === VOICE_WORDS.tooBig ? 413 : 400, clipsOk, { field: "voice" });
    if (photos.length && !deps.proposalFileDir) return res.status(400).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" });
    const photoOk = await checkApplicantPhoto(photos);
    if (!photoOk.ok) return res.status(photoOk.error === PHOTO_WORDS.photoTooBig ? 413 : 400).json({ error: photoOk.error, field: "photo" });
    const { name, email } = parsed.value;
    // The term is the village's, set here and never taken from the form.
    // The goals' words are kept with the card as they read when it was sent, never taken from the form.
    const goalText = new Map(t.goals.map((g) => [g.id, g.text]));
    const card = parsed.value.body.card ? { ...parsed.value.body.card, serves: parsed.value.body.card.serves.map((x) => ({ ...x, goal: goalText.get(x.goalId) ?? "" })) } : undefined;
    /*
     * MEMBERSHIP AT APPLICATION (Rye's answer 8). The form names the letter
     * version it drew; it must be the letter as the village renders it now,
     * or nothing is sent and the form shows the letter again. Recorded only
     * once the address confirms. No payment is asked here or anywhere after.
     */
    let membership: { letterVersion: string } | null = null;
    if (body.membership !== undefined && body.membership !== null) {
      const asked = membershipOf(body.membership);
      const letter = deps.letterSource ? currentLetter(deps.letterSource()) : null;
      if (!letter) return refuse(res, 409, "open.letterCouldNotReadJust", LETTER_WORDS.unreadable, undefined, { field: "membership" });
      if (!asked || asked.letterVersion !== letter.version) return refuse(res, 409, "open.letterChangedWhileReadingRead", LETTER_WORDS.changed, undefined, { field: "membership", letter });
      membership = asked;
    }
    // The language their emails come in: chosen once, here, by the rule in shared/applicantLanguage.ts.
    const locale = await languageForNewProposal({ getPool, members: deps.members }, { clientLocale: body.locale, email, acceptLanguage: req.headers["accept-language"] });
    // The letters tick (the lead, 1 Dec 2026): only an exact `true` is a yes, with the setting's words, the language the form was
    // read in, and now. Unticked, nothing. It is recorded against the address once the address is confirmed.
    const lettersYes = lettersYesFrom(body.lettersYes, stringVar(LETTERS_TICK_VARIABLE), isApplicantLanguage(body.locale) ? body.locale : locale, now());
    const asSent = { ...parsed.value.body, roles: rolesKept, ...paySplit, ...(card ? { card } : {}), ...(t.term ? { term: t.term } : {}), ...(membership ? { membership } : {}), locale, ...(lettersYes ? { lettersYes } : {}) };
    const emailKey = emailKeyOf(email);
    // A release smoke test (server/lib/smokeTest.ts): judged above like any other, then written and removed at once,
    // so the table takes it. No cap is spent, no email goes, and no reviewer can ever list it.
    if (isSmokeSubmission(req.headers[SMOKE_HEADER], email)) {
      const smokeId = `op-${crypto.randomBytes(10).toString("hex")}`;
      try {
        await store.insertOpenProposal(getPool(), { id: smokeId, name: name.slice(0, OPEN_NAME_MAX), email, emailKey, targetSeasonId: season.id, body: asSent, confirmHash: hashOf(newToken()), linkId: d.linkId, now: now() });
      } finally {
        await store.deleteOpenProposal(getPool(), smokeId);
      }
      return res.json({ sent: true, test: true, email, message: OPEN_WORDS.sent(email), replyMoons: null, afterFounding: false });
    }
    // Every refusal above has been given. Only now, with the proposal acceptable, does this connection spend one of its five an hour.
    if (await overLimit(`open-proposal:ip:${ipBucket(clientIp(req))}`, 5, 60 * 60_000)) return refuse(res, 429, "apply.tooMany", OPEN_WORDS.tooMany);
    if (await overLimit(`open-proposal:email:${limiterAddressKey(emailKey)}`, 3, 24 * 60 * 60_000)) return refuse(res, 429, "apply.tooManyForAddress", OPEN_WORDS.tooManyForAddress);
    // The last gate before an email goes: the village's overall hourly cap on confirmations.
    if (await overLimit("open-proposal:global", OPEN_GLOBAL_HOURLY, 60 * 60_000)) return refuse(res, 429, "apply.tooBusy", OPEN_WORDS.tooBusy);

    const pool = getPool();
    // The same application again while one for the same role waits (shared/applicationAgain.ts): that role is not kept
    // again, the address alone is told, and the sender reads what any send reads. After the caps, so it spends what a send spends.
    // The other roles it names are kept, and so is a full proposal beside the conversation it follows, which stays as it is.
    const waiting = await store.waitingAllFromAddress(pool, emailKey);
    const again = alreadyWaiting(waiting.map((w) => w.body), asSent);
    const first = waiting.find((w) => w.body.roles.some((r) => again.includes(r.roleId)));
    const tellAgain = first ? () => mailAgain({ waiting: first, roleIds: again, email, name, locale, roles }) : null;
    if (tellAgain && again.length === asSent.roles.length) return answerAgain(res, { went: await tellAgain(), email, roleIds: again });
    const proposal = forRolesOnly(asSent, again);
    const id = `op-${crypto.randomBytes(10).toString("hex")}`;
    const token = newToken();
    // The files go on disk BEFORE the row, so a row never names a file that is not there.
    const fileDir = deps.proposalFileDir;
    try {
      const kept = files.length && fileDir ? await writeProposalFiles(fileDir, id, files) : [];
      const heard = voice.value && voiceNotes.length && fileDir ? await writeVoiceNotes(fileDir, id, voiceNotes, voice.value.seconds) : [];
      const clipped = voice.value?.clips && clips.length && fileDir ? await writeVoiceClips(fileDir, id, clips, voice.value.clips) : [];
      const pictured = photos.length && fileDir ? await writeApplicantPhoto(fileDir, id, photos) : null;
      const spoken = voice.value ? { voice: { consent: true as const, notes: heard, transcript: voice.value.transcript, ...(clipped.length ? { clips: clipped } : {}) } } : {};
      await store.insertOpenProposal(pool, { id, name: name.slice(0, OPEN_NAME_MAX), email, emailKey, targetSeasonId: season.id, body: { ...proposal, ...(kept.length ? { files: kept } : {}), ...(pictured ? { photo: pictured } : {}), ...spoken }, confirmHash: hashOf(token), linkId: d.linkId, now: now() });
      // Kept in the proposal's own folder now: the parts sent ahead have done their work.
      if (named) await removeParts(incoming, partIds).catch(() => undefined);
    } catch (e) {
      if (fileDir) await removeProposalFiles(fileDir, id);
      throw e;
    }
    if (tellAgain) await tellAgain();

    // THE ADDRESS IS ALREADY PROVED (the lead's Q4, 7 Dec 2026): this device confirmed a code sent to this same address at
    // the entrance, so the application is confirmed now, with the same transaction and the same follow-on as the link,
    // and no confirmation email goes. Any other address, or a device with no proved entry, waits for its link as before.
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    if (proved && proved === emailKey) {
      const at = now();
      const confirmed = await confirmAndAsk(decide, hashOf(token), new Date(at.getTime() - OPEN_CONFIRM_HOURS * 60 * 60_000), at);
      if (confirmed) return res.json({ sent: true, confirmed: true, email, message: OPEN_WORDS.confirmed, ...(await afterConfirmed(req, confirmed, at)) });
    }

    // In the applicant's language (rehearsal finding 5).
    const roleNames = await applicationRoleNames(pool, proposal.roles.map((r) => r.roleId), locale);
    // A mail door that throws is a send that did not go: the application is kept all the same.
    // The moon cycles the village gives itself to first reply (replyMoonsFor, server/lib/foundingFirst.ts): the letter and the "sent" page both say them.
    const replyMoons = await replyMoonsFor(pool, proposal.roles.map((r) => r.roleId));
    const sent = await postEmail(confirmationEmail(letters, { id, name, email, roleNames, lang: locale, term: t.term, replyMoons, early: allEarly(proposal.roles) }, token, confirmLetterKey(id))).catch((): PostResult => ({ status: "failed", messageId: null }));
    if (!WENT.has(sent.status)) {
      if (keepsWhenUnsent(sent)) return keepUnsent(res, { id, email, token, status: sent.status });
      // The address itself is refused (suppressed, malformed, expired): nobody can confirm it, so nothing is kept.
      console.error(`[open-proposals] the confirmation email for ${id} was refused (${sent.status}${sent.reason ? `: ${sent.reason}` : ""}); the application is not kept`);
      await store.deleteOpenProposal(pool, id);
      if (fileDir) await removeProposalFiles(fileDir, id);
      return refuse(res, 503, "apply.notSent", OPEN_WORDS.notSent);
    }
    // The same days dated the "sent" page's next steps (the firefly path), read for every role that was sent, so the page says the same whatever was already in.
    const pageMoons = again.length ? await replyMoonsFor(pool, asSent.roles.map((r) => r.roleId)) : replyMoons;
    res.json({ sent: true, email, message: OPEN_WORDS.sent(email), replyMoons: pageMoons, afterFounding: pageMoons === null });
  }

  /**
   * EACH ROLE ON ITS OWN TERMS, judged once for a sent application and for an edited one (the lead, 8 Dec 2026: "they
   * can edit EVERYTHING"), so an edit meets exactly the minimum, the cap and the split a new application meets. Answers
   * the roles as they are kept, each with its split, and the first role's split where a one-role proposal keeps it.
   */
  type Kept = { commitmentPct: number | null; offered: ReturnType<typeof offeredSplit>; proposed: ReturnType<typeof offeredSplit> };
  type TermsJudged = { ok: true; value: { rolesKept: OpenProposalBody["roles"]; paySplit: { paySplit?: Kept } } } | { ok: false; answer: (res: Response) => unknown };
  async function judgeTerms(req: Request, judged: OpenProposalBody, body: Record<string, any>, roles: Awaited<ReturnType<typeof offered>>): Promise<TermsJudged> {
    const no = (answer: (res: Response) => unknown): TermsJudged => ({ ok: false, answer });
    // EACH ROLE ON ITS OWN TERMS (the lead, 17 Nov 2026): one proposal may name several roles, each with its own
    // commitment, price ask and split, so the minimum, the cap and the split are each read against that role.
    // A commitment below what the role takes from one person is refused, in words (Rye, 14 Nov 2026, ruling 2).
    // A post with no commitment at all (no card, as only an edited request sends) is below it too (hostile-edges QA, 15 Nov 2026).
    // A poster who may not read the ceiling meets the role as one with no listed price, so no refusal names the figure.
    const priceReader = await payReaderOf(req);
    const picked = judged.roles;
    const several = picked.length > 1;
    const sentRoles: any[] = Array.isArray(body.roles) ? body.roles : [];
    const splits: Array<Kept | null> = [];
    // "Start a conversation" carries no terms (the lead, 20 Nov 2026): the commitment, price and split come with the full proposal.
    const talk = judged.kind === "conversation";
    for (let i = 0; i < picked.length && !talk; i++) {
      const one = picked[i];
      // The first role's terms are where a one-role proposal sends them; each role after it carries its own.
      const pct = i === 0 ? judged.card?.commitmentPct : one.commitmentPct;
      const ask = i === 0 ? judged.payAsk : one.payAsk;
      const field = i === 0 ? null : `roles.${i}`;
      const offeredRole = roles.find((r) => r.id === one.roleId);
      const min = offeredRole?.commitmentMin;
      if (typeof min === "number" && (typeof pct !== "number" || pct < min)) return no((res) => res.status(400).json({ error: belowMinimum(min), field: field ?? "terms" }));
      // A price ask goes up to 120% of the listed price at their commitment, and no higher (Rye, 15 Nov 2026).
      const ceiling = offeredRole && readsCeiling(offeredRole, priceReader) ? (offeredRole.payCeiling ?? null) : null;
      // A role with no listed price has no cap to read a figure against: an amount is refused, never kept unchecked.
      if (!ceiling && ask?.kind === "amount") return no((res) => refuse(res, 400, "open.roleListsNoPriceYet", RANGE_WORDS.askNoPrice, undefined, { field: field ?? "payAsk" }));
      if (ceiling && ask?.kind === "amount") {
        if (askPeriod(ask) !== ceiling.per) return no((res) => res.status(400).json({ error: askPeriodWrong(ceiling.per), field: field ?? "payAsk" }));
        const at = typeof pct === "number" && pct > 0 ? pct : 100;
        if (askAboveCap(ask, ceiling.amount, at)) return no((res) => res.status(400).json({ error: aboveCap(moneyWords(capAt(ceiling.amount, at), ceiling.currency), at), field: field ?? "payAsk" }));
      }
      // The cash, equity and credits split they propose (the lead, 17 Nov 2026, shared/proposalSplit.ts), read against
      // this role's split in force and the price it describes. What the village offered at their commitment is worked
      // here, never taken from the form, and kept beside it so the difference is known.
      const sentSplit = i === 0 ? body.paySplit : sentRoles[i]?.paySplit;
      let kept: Kept | null = null;
      if (sentSplit !== undefined && sentSplit !== null) {
        const shape = offeredRole?.payShape ?? [];
        const at = typeof pct === "number" ? pct : null;
        const read = readProposedSplit(sentSplit, shape, splitTotal(ceiling?.amount, at, ask?.kind === "amount" ? ask.monthly : null));
        if (!read.ok) return no((res) => res.status(400).json({ error: read.problem, field: field ?? "paySplit" }));
        if (read.value) kept = { commitmentPct: at, offered: offeredSplit(shape, splitTotal(ceiling?.amount, at, null)), proposed: read.value };
      }
      splits.push(kept);
    }
    // The first role's split where a one-role proposal keeps it; with several roles, each role keeps its own as well.
    const paySplit = splits[0] ? { paySplit: splits[0] } : {};
    const rolesKept = several ? picked.map((r, i) => (splits[i] ? { ...r, paySplit: splits[i] as Kept } : r)) : picked;
    return { ok: true, value: { rolesKept: rolesKept as OpenProposalBody["roles"], paySplit } };
  }

  /**
   * AN EDIT, JUDGED AS A NEW APPLICATION IS (the lead, 8 Dec 2026: "they can edit EVERYTHING"; shared/proposalEdits.ts).
   * The same parse, the same terms (`judgeTerms`), the same file and recording checks. What differs, each because the
   * application is already in:
   *  - the address is the one kept: the form's own is compared, never taken (`editLock`).
   *  - a key the request does not carry keeps its kept answer, so a partial edit never empties the rest.
   *  - the roles it was sent for, the goals its card named and the ways to know us it ticked are still known, and its
   *    card's dates are read against the day it was sent, so an answer nobody touched is never refused for time passing.
   *  - a role keeps the early mark it was sent with. A role added now (lane C3) is checked as on a first send: offered
   *    now, marked early if it is coming soon, and refused when another application from the same address waits for it.
   *    A card the edit does not send loses the parts that named a role no longer applied for.
   *  - files are kept by id (`keepFiles`; absent, all are kept) and new ones come as parts sent ahead. The voice note is
   *    kept (`keepVoice`, or nothing about it sent), replaced by new recordings, or taken off.
   *  - the public form's door, its term and its caps are not asked again.
   * Nothing is written to the row here: `editProposal` (server/lib/applicantOnboarding.ts) does that under its lock.
   */
  async function prepareEdit(req: Request, raw: Record<string, unknown>, stored: store.StoredOpenProposal): Promise<{ ok: true; plan: EditPlan } | EditRefused> {
    const fail = (answer: (res: Response) => unknown): EditRefused => ({ ok: false, status: 400, error: "invalid", answer });
    const was = stored.body;
    const sent = (key: string) => Object.prototype.hasOwnProperty.call(raw, key);
    const keptForm: Record<string, unknown> = {
      ...(was.kind === "conversation" ? { kind: "conversation" } : {}),
      roles: was.roles.map((r) => ({ roleId: r.roleId, note: r.note, ...(r.commitmentPct !== undefined ? { commitmentPct: r.commitmentPct } : {}), ...(r.payAsk ? { payAsk: r.payAsk } : {}) })),
      why: was.why,
      aim: was.aim,
      links: was.links ?? [],
    };
    const input: Record<string, any> = { ...keptForm, ...raw, name: typeof raw.name === "string" ? raw.name : (stored.name ?? ""), email: stored.email ?? "" };
    const roles = await offered();
    const keptIds = new Set(was.roles.map((r) => r.roleId));
    const outcomes = new Map(roles.map((r) => [r.id, r.accountabilities]));
    const alwaysChecked = new Set(roles.filter((r) => r.alwaysChecked).map((r) => r.id));
    const termsById = new Map(roles.map((r) => [r.id, r.terms]));
    const t = target((await settings()).term);
    const goals = new Map((t?.goals ?? []).map((g) => [g.id, g.text]));
    for (const sv of was.card?.serves ?? []) if (!goals.has(sv.goalId)) goals.set(sv.goalId, sv.goal ?? "");
    const parsed = parseOpenProposal(input, {
      writtenTerms: (ids) => writtenKeys(ids.map((id) => termsById.get(id))),
      roleIds: new Set(roles.map((r) => r.id).concat(Array.from(keptIds))),
      address: singlePublicAddress,
      accountabilitiesOf: (id) => outcomes.get(id) ?? [],
      goalIds: new Set(Array.from(goals.keys())),
      today: stored.createdAt.toISOString().slice(0, 10),
      alwaysChecked: (id) => alwaysChecked.has(id),
      now: now(),
      knowUs: [...founding().knowUs, ...(was.knowUs ?? [])],
      notYetOpen: (id) => roles.some((r) => r.id === id && r.comingSoon === true),
    });
    if (!parsed.ok) return fail((res) => res.status(400).json({ error: parsed.error, field: parsed.field }));
    const next = { ...parsed.value.body } as OpenProposalBody & Record<string, unknown>;
    const keepIfNotSent = (rawKeys: string[], keys: Array<keyof OpenProposalBody>) => {
      if (rawKeys.some(sent)) return;
      for (const k of keys) {
        if (was[k] !== undefined) (next as Record<string, unknown>)[k] = was[k];
        else delete (next as Record<string, unknown>)[k];
      }
    };
    keepIfNotSent(["card"], ["card"]);
    keepIfNotSent(["references", "about", "checkConsent"], ["references", "about", "backgroundCheck"]);
    keepIfNotSent(["knowUs"], ["knowUs"]);
    keepIfNotSent(["selfKnowledge"], ["selfKnowledge"]);
    keepIfNotSent(["pieceSuggestions"], ["pieceSuggestions"]);
    keepIfNotSent(["payAsk"], ["payAsk"]);
    keepIfNotSent(["rampUp"], ["rampUp"]);
    // Their social links stay unless the edit sends new ones. What they declined is not an answer, and an edit writes
    // only the answers that changed; the photo is settled with the parts below.
    keepIfNotSent(["socials"], ["socials"]);
    // The goals' words as the village wrote them, as a sent card keeps them.
    if (sent("card") && next.card) next.card = { ...next.card, serves: next.card.serves.map((x) => ({ ...x, goal: goals.get(x.goalId) ?? "" })) };
    // What today's form never asks stays as it was: a card none of whose shown answers changed is the card it was, and
    // a changed one carries the parts the form does not show (shared/editKeepsUnshown.ts).
    if (sent("card") && next.card) next.card = keepCardUnshown(was.card, next.card, new Set(next.roles.map((r) => r.roleId)));
    // The same consent is the same consent: its date stays the day it was given.
    const consentWas = was.backgroundCheck?.consent;
    if (next.backgroundCheck?.consent && consentWas && next.backgroundCheck.consent.version === consentWas.version) next.backgroundCheck = { ...next.backgroundCheck, consent: consentWas };
    // The terms, judged as a new application's are; a split the request does not carry keeps the one kept.
    const terms = await judgeTerms(req, next, input, roles);
    if (!terms.ok) return { ok: false, status: 400, error: "invalid", answer: terms.answer };
    const keptRoles = new Map(was.roles.map((r) => [r.roleId, r]));
    const several = terms.value.rolesKept.length > 1;
    const sentRoles: any[] = Array.isArray(raw.roles) ? (raw.roles as any[]) : [];
    next.roles = terms.value.rolesKept.map((r, i) => {
      const old = keptRoles.get(r.roleId);
      const { early: _early, paySplit: judgedSplit, ...rest } = r;
      const split = several ? (sentRoles[i] && typeof sentRoles[i] === "object" && "paySplit" in sentRoles[i] ? judgedSplit : old?.paySplit) : undefined;
      const early = old ? old.early : _early;
      return { ...rest, ...(split ? { paySplit: split } : {}), ...(early ? { early: true as const } : {}) };
    });
    // ROLES ADDED (lane C3): never one another application from this address already waits for.
    const added = next.roles.map((r) => r.roleId).filter((id) => !keptIds.has(id));
    if (added.length) {
      const other = await store.waitingFromAddress(getPool(), emailKeyOf(stored.email ?? ""), added);
      if (other && other.id !== stored.id) return { ok: false, status: 409, error: "role_waiting", message: EDIT_REFUSALS.role_waiting };
    }
    // A card names only the roles applied for now: what it said for a role taken off goes with the role. This holds for
    // a kept card and for a sent one stored as it was because nothing the form shows changed (shared/editKeepsUnshown.ts).
    const nowIds = new Set(next.roles.map((r) => r.roleId));
    if (next.card && next.card.roles.some((r) => !nowIds.has(r.roleId))) {
      next.card = { ...next.card, roles: next.card.roles.filter((r) => nowIds.has(r.roleId)), serves: next.card.serves.filter((x) => !x.roleId || nowIds.has(x.roleId)) };
    }
    // Each role's note, which today's form sends empty: kept as it was for each role still applied for. A role added
    // has no note to keep, and a role taken off goes with its note (shared/editKeepsUnshown.ts).
    next.roles = keepRoleNotes(was.roles, next.roles);
    const split = sent("paySplit") ? terms.value.paySplit.paySplit : was.paySplit;
    if (split) next.paySplit = split as OpenProposalBody["paySplit"];
    else delete next.paySplit;
    // Files: the kept ones by id, the new ones from parts sent ahead, every new one checked before any is written.
    const partIds = partIdsOf(raw.parts);
    const named = partIds.files.length + partIds.voice.length + partIds.clips.length + partIds.photo.length;
    // Their photo and social links (the lead, 8 Dec 2026: "they can edit EVERYTHING") change only by the applicant
    // themselves, never through an agent, as on their status page (routes/applicantFaces.ts).
    if ((partIds.photo.length || raw.removePhoto === true || sent("socials")) && cameThroughAnAgent(req)) return { ok: false, status: 403, error: "faces_by_you", message: EDIT_REFUSALS.faces_by_you };
    const staged = named ? await resolveParts(incoming, partIds) : { files: [], voice: [], clips: [], photo: [] };
    if (!staged) return fail((res) => refuse(res, 400, "open.somethingAttachedDidNotReach", ATTACHMENT_WORDS.uploadGone, undefined, { field: partIds.files.length ? "files" : partIds.photo.length ? "photo" : "voice" }));
    const keepIds = new Set(Array.isArray(raw.keepFiles) ? raw.keepFiles.map((x) => String(x)) : (was.files ?? []).map((f) => f.id));
    const keptFiles = (was.files ?? []).filter((f) => keepIds.has(f.id));
    if (keptFiles.length + staged.files.length > PROPOSAL_FILES_MAX) return fail((res) => refuse(res, 400, "proposal.attachUpFiles", ATTACHMENT_WORDS.tooManyFiles, undefined, { field: "files" }));
    const dir = deps.proposalFileDir;
    if (staged.photo.length && !dir) return fail((res) => res.status(400).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" }));
    const photoOk = await checkApplicantPhoto(staged.photo);
    if (!photoOk.ok) return fail((res) => res.status(photoOk.error === PHOTO_WORDS.photoTooBig ? 413 : 400).json({ error: photoOk.error, field: "photo" }));
    if ((staged.files.length || staged.voice.length || staged.clips.length) && !dir) return fail((res) => refuse(res, 400, "common.couldntReadOneThoseFiles", ATTACHMENT_WORDS.fileUnreadable, undefined, { field: "files" }));
    const checked = await checkProposalFiles(staged.files);
    if (!checked.ok) return fail((res) => refuseWith(res, checked.error === ATTACHMENT_WORDS.fileTooBig ? 413 : 400, checked, { field: "files" }));
    // The voice note: kept, replaced, or taken off.
    const keepVoice = raw.keepVoice === true || (!sent("voice") && !staged.voice.length && !staged.clips.length);
    let sentVoice: Extract<ReturnType<typeof parseSentVoice>, { ok: true }>["value"] = null;
    if (!keepVoice) {
      const voice = parseSentVoice(raw.voice, staged.voice.length, staged.clips.length, clipLimits());
      if (!voice.ok) return fail((res) => res.status(400).json({ error: voice.error, field: "voice" }));
      const heardOk = await checkVoiceNotes(staged.voice);
      if (!heardOk.ok) return fail((res) => refuseWith(res, heardOk.error === VOICE_WORDS.tooBig ? 413 : 400, heardOk, { field: "voice" }));
      const clipsOk = await checkVoiceClips(staged.clips);
      if (!clipsOk.ok) return fail((res) => refuseWith(res, clipsOk.error === VOICE_WORDS.tooBig ? 413 : 400, clipsOk, { field: "voice" }));
      sentVoice = voice.value;
    }
    // Written into the application's own folder now; `editProposal` removes them again if the edit is not saved.
    const written: Array<{ id: string; kind: string }> = [];
    let newFiles: Awaited<ReturnType<typeof writeProposalFiles>> = [];
    let voiceNow = keepVoice ? was.voice : undefined;
    let pictured: Awaited<ReturnType<typeof writeApplicantPhoto>> = null;
    try {
      // A photo sent with the edit takes the place of the one before, kept in the same private folder.
      pictured = staged.photo.length && dir ? await writeApplicantPhoto(dir, stored.id, staged.photo) : null;
      if (pictured) written.push(pictured);
      newFiles = staged.files.length && dir ? await writeProposalFiles(dir, stored.id, staged.files) : [];
      written.push(...newFiles);
      if (!keepVoice && sentVoice) {
        const heard = staged.voice.length && dir ? await writeVoiceNotes(dir, stored.id, staged.voice, sentVoice.seconds) : [];
        written.push(...heard);
        const clipped = sentVoice.clips && staged.clips.length && dir ? await writeVoiceClips(dir, stored.id, staged.clips, sentVoice.clips) : [];
        written.push(...clipped);
        voiceNow = { consent: true as const, notes: heard, transcript: sentVoice.transcript, ...(clipped.length ? { clips: clipped } : {}) };
      }
    } catch (e) {
      if (dir) await removeKeptParts(dir, stored.id, written);
      throw e;
    }
    if (named) await removeParts(incoming, partIds).catch(() => undefined);
    const files = [...keptFiles, ...newFiles];
    if (files.length) next.files = files;
    else delete next.files;
    if (voiceNow) next.voice = voiceNow;
    else delete next.voice;
    // The photo: the one sent now, none when they took it off, else the one they had.
    const photoNow = pictured ?? (raw.removePhoto === true ? undefined : was.photo);
    if (photoNow) next.photo = photoNow;
    else delete next.photo;
    const photoGone = was.photo && was.photo.id !== photoNow?.id ? [was.photo] : [];
    const dropped = [...(was.files ?? []).filter((f) => !keepIds.has(f.id)), ...(keepVoice ? [] : [...(was.voice?.notes ?? []), ...(was.voice?.clips ?? [])]), ...photoGone];
    const sentEmail = typeof raw.email === "string" && raw.email.trim() ? raw.email : (stored.email ?? "");
    // The roles by name, for the record of edits: the ones offered now, and any kept role no longer offered.
    const roleNames: Record<string, string> = {};
    for (const r of roles) roleNames[r.id] = r.name;
    if (was.roles.some((r) => !roleNames[r.roleId])) for (const r of await listOrgRoles(getPool())) roleNames[r.id] ??= r.name;
    return { ok: true, plan: { name: parsed.value.name, body: next, sentEmail, written, dropped, roleNames } };
  }

  /**
   * THE SAME APPLICATION SENT AGAIN (hostile-edges QA, 15 Nov 2026). The waiting one stands; one short email goes to
   * the address, at most once a day for that application; the answer has the shape and words of an ordinary send, so
   * the public form tells nobody whether an address has applied. `mailAgain` writes the email, naming the roles that
   * were already in; it goes the same way when the application is kept for the other roles it named.
   */
  async function mailAgain(a: { waiting: store.StoredOpenProposal; roleIds: string[]; email: string; name: string; locale: Parameters<typeof againLetter>[0]["lang"]; roles: Array<{ id: string; name: string }> }): Promise<boolean> {
    const named = new Map(a.roles.map((r) => [r.id, r.name]));
    (await roleNamesInLanguage(getPool(), a.roles, a.locale ?? null)).forEach((name, id) => named.set(id, name));
    const words = againLetter({ firstName: safeGreeting(a.name), roleNames: a.roleIds.map((id) => named.get(id) ?? "").filter(Boolean), lang: a.locale });
    const sent = await postEmail({
      idempotencyKey: `open-proposal:${a.waiting.id}:again:${now().toISOString().slice(0, 10)}`,
      kind: "essential",
      origin: "open_proposal.again",
      to: { email: a.email },
      subject: words.subject,
      html: plainLetterHtml(words.text), // every address a link (server/lib/letterHtml.ts)
      text: words.text,
    }).catch((): PostResult => ({ status: "failed", messageId: null }));
    console.log(`[open-proposals] ${a.waiting.id} was sent again while it waits; not kept a second time (${sent.status})`);
    return WENT.has(sent.status);
  }

  async function answerAgain(res: Response, a: { went: boolean; email: string; roleIds: string[] }) {
    const replyMoons = await replyMoonsFor(getPool(), a.roleIds);
    if (a.went) return res.json({ sent: true, email: a.email, message: OPEN_WORDS.sent(a.email), replyMoons, afterFounding: replyMoons === null });
    return res.json({ sent: true, kept: true, email: a.email, message: OPEN_WORDS.keptNotSent(a.email), statusPath: null, replyMoons, afterFounding: replyMoons === null });
  }

  /**
   * The applicant's alignment with the letter, against the address that just
   * confirmed, when the form carried one and the letter still reads as it did.
   * Changed words since: nothing is recorded, and the role start gate asks
   * them to align from their account. A failure is logged, never the person's.
   */
  async function alignedAtApplication(p: { id: string; email: string | null; body: { membership?: { letterVersion: string } } }, at: Date): Promise<void> {
    const asked = p.body.membership;
    if (!asked || !p.email || !deps.letterSource) return;
    try {
      const letter = currentLetter(deps.letterSource());
      if (letter.version !== asked.letterVersion) return;
      await inApplicationTransaction(getPool(), (conn) => alignAtApplication(conn, { letter, email: p.email as string, proposalId: p.id, now: at }));
      // An account already here with this address: carried now, with the signing request a steward accepts.
      const account = await addressAccount(deps.members, p.email, getPool());
      if (account && deps.signings) {
        const m: any = await deps.members.byId(account);
        await carryToAccount(getPool(), deps.signings, { userId: account, name: String(m?.name ?? ""), email: p.email, now: at });
      }
    } catch (e) {
      console.error("[open-proposals] the membership alignment at application was not recorded", e);
    }
  }

  /** A ticked yes to letters, recorded now the address is confirmed (server/lib/applicantLettersYes.ts). Never fails the confirm. */
  async function lettersYesAtConfirm(p: store.StoredOpenProposal, at: Date): Promise<void> {
    try {
      await recordLettersYes(getPool(), p, at);
    } catch (e) {
      console.error("[open-proposals] the yes to letters was not recorded", e);
    }
  }

  /**
   * WHETHER THE PROFILE THIS DEVICE OPENS SHOWS THIS PROPOSAL: the visitor who proved its address here, or the member it
   * belongs to, signed in. The page offers "Open your profile" only then. To anybody else the profile asks for a code
   * first, or shows nothing of the proposal, and the proposal's own page is one press away.
   */
  async function inThisProfile(req: Request, p: store.StoredOpenProposal): Promise<{ inProfile?: true }> {
    const proved = deps.verifiedAddress ? await deps.verifiedAddress(req).catch(() => null) : null;
    if (proved && p.email && emailKeyOf(p.email) === proved) return { inProfile: true };
    const viewer = await authedUser(req).catch(() => null);
    // A member's profile shows it while it waits (GET /api/me/application-next).
    if (viewer?.id == null || p.status !== "confirmed") return {};
    return (await trustedAccountFor(deps.members, p, getPool())) === String(viewer.id) ? { inProfile: true } : {};
  }

  /**
   * "WHERE YOUR PROPOSAL IS": the letter with the link to the applicant's own page, once, when their address is confirmed.
   * True when it went, so the page says "we emailed you this link too" only then.
   */
  async function mailTheirPage(p: store.StoredOpenProposal, statusPath: string, replyMoons: number | null, account: boolean): Promise<boolean> {
    if (!p.email) return false;
    const link = `${site()}${statusPath}`;
    const lang = languageOf(p);
    const apply = APPLY_EMAIL_WORDS[lang];
    // The next step and who acts by role, in the shape of every applicant letter (the lead, 27 Nov 2026: "each step
    // should come with an email for next steps"), with a booking link only when a conversation is open now. Sent
    // as before: at confirm, once, under the same key.
    const next = await receivedNextLines(getPool(), p.id, lang);
    // With a role's application deadline (0445), when review happens; else the one-moon promise, unchanged.
    const deadline = await reviewRepo.applicationDeadline(getPool(), p.id).catch(() => null);
    // Arrived after the deadline (QA round 5): said plainly, never "we review 1 to 2 weeks after" a day long past.
    const arrived = p.confirmedAt ?? new Date();
    const late = !!deadline && arrived.toISOString().slice(0, 10) > deadline;
    const promise = deadline ? (late ? wordsIn(lang).lateApplication(wordsIn(lang).day(deadline)) : wordsIn(lang).reviewWindow(wordsIn(lang).day(deadline))) : wordsIn(lang).replyPromise(replyMoons);
    const text = [apply.statusText(link, promise), ...(account ? ["", apply.profileLine(`${site()}/profile`)] : []), "", next.join("\n")].join("\n");
    try {
      // In the invitation's frame, with the status link as its button (QA: letters overflowed 375 px).
      const framed = await framedLetter({ getPool, projectName: () => projectName(), siteUrl: site }, lang, { subject: apply.statusSubject, text }, link, await openBookingLinks(getPool(), p.id, lang));
      const sent = await postEmail({
        idempotencyKey: `open-proposal:${p.id}:status`,
        kind: "essential",
        origin: "open_proposal.status",
        to: { email: p.email },
        subject: apply.statusSubject,
        ...framed,
        // `html` by name: the economics reader tells an email from a ledger posting by it.
        html: framed.html,
      });
      return WENT.has(sent.status);
    } catch (e) {
      console.error("[open-proposals] the status link could not be mailed", e);
      return false;
    }
  }

  /**
   * WHAT FOLLOWS A CONFIRMED ADDRESS, wherever it was confirmed: by the emailed link (POST /api/open-proposals/confirm)
   * or as it was sent, from an address this device had already proved at the entrance (intake). The alignment and
   * the letters yes are recorded, the circle told, the status link made and mailed, and an account holder told. Returns
   * what the confirmed page reads.
   */
  async function afterConfirmed(req: Request, confirmed: NonNullable<Awaited<ReturnType<typeof confirmAndAsk>>>, at: Date) {
    await alignedAtApplication(confirmed.proposal, at);
    await lettersYesAtConfirm(confirmed.proposal, at);
    try {
      await tellTheCircle(decide, confirmed);
    } catch (e) {
      // The asks are written and wait under Tasks; a notice that did not go is not the person's problem.
      console.error("[open-proposals] the circle could not all be told", e);
    }
    // The village's days, or null while every role applied for opens after the founding team.
    const replyMoons = await replyMoonsFor(getPool(), confirmed.proposal.body.roles.map((r) => r.roleId));
    // The applicant's own page: the step, who acts next, by when. Its first link is shown here and mailed, and only its hash
    // is kept. An account holder has none minted, so theirs is signed (QA pass 1: they got no letter), beside their profile.
    const first = confirmed.review?.statusToken;
    const statusPath = first ? `/application-status/${encodeURIComponent(confirmed.proposal.id)}?token=${encodeURIComponent(first)}` : await statusPathFor({ getPool }, confirmed.proposal.id);
    const emailed = await mailTheirPage(confirmed.proposal, statusPath, replyMoons, !first);
    // Somebody who already has an account reads it on their profile too; the email above is theirs either way.
    await tellApplicant(confirmed.proposal.id, "confirmed");
    // The language the applicant proposed in, so the confirmed page can speak it, and the first-reply window to date the next step.
    const steps = stepsAfterSubmit(languageOf(confirmed.proposal), replyMoons);
    return { statusPath, locale: languageOf(confirmed.proposal), replyMoons, afterFounding: replyMoons === null, ...(steps.length ? { steps } : {}), ...(emailed ? {} : { emailed: false }), ...(await inThisProfile(req, confirmed.proposal)) };
  }

  /**
   * A LINK THAT HAS NOTHING LEFT TO CONFIRM. On a weak connection our answer can be lost after the proposal is already
   * confirmed, and the page then asks again; people also go back to the email to find their way. Nothing is confirmed,
   * written, mailed or told a second time: this reads what is true now. A proposal still here is led to as its letter leads
   * to it, and nothing more is given. One that was withdrawn, or whose details were removed, is said to be over, and nothing
   * of it is shown. A link nobody used in its time, or that no proposal knows, is gone; for a proposal we kept without its
   * address confirmed, the words never ask for it to be sent again, because it is here.
   */
  async function nothingLeftToConfirm(req: Request, res: Response, hash: string | null) {
    const known = hash ? await store.proposalOfLink(getPool(), hash) : null;
    if (!known || known.proposal.status === "unconfirmed") return refuse(res, 410, "apply.confirmGone", OPEN_WORDS.confirmGone);
    if (known.cleared) return refuse(res, 410, "apply.confirmCleared", OPEN_WORDS.confirmCleared);
    const p = known.proposal;
    if (p.status === "withdrawn") return refuse(res, 410, "apply.confirmWithdrawn", OPEN_WORDS.confirmWithdrawn);
    if (p.addressUnconfirmed) return refuse(res, 410, "apply.confirmLate", OPEN_WORDS.confirmLate);
    return res.json({ confirmed: true, already: true, message: OPEN_WORDS.confirmed, statusPath: await statusPathFor({ getPool }, p.id), locale: languageOf(p), ...(await inThisProfile(req, p)) });
  }

  app.post("/api/open-proposals/confirm", async (req, res) => {
    if (await overLimit(`open-proposal:confirm:${clientIp(req)}`, 30, 60 * 60_000)) return refuse(res, 429, "apply.tooManyOpens", OPEN_WORDS.tooManyOpens);
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const hash = token && token.length <= 100 ? hashOf(token) : null;
    const at = now();
    // Confirmed, and the circle asked, in one transaction (part B). A used, old or unknown token asks nobody.
    const confirmed = hash ? await confirmAndAsk(decide, hash, new Date(at.getTime() - OPEN_CONFIRM_HOURS * 60 * 60_000), at) : null;
    if (confirmed) return res.json({ confirmed: true, message: OPEN_WORDS.confirmed, ...(await afterConfirmed(req, confirmed, at)) });
    // A kept application's later link (server/lib/openProposalKept.ts): its address is confirmed now, and it was already in.
    if (hash) await keptAddressAnswers(hash, at);
    return nothingLeftToConfirm(req, res, hash);
  });

  // ── The desk ──────────────────────────────────────────────────────────────

  /*
   * THE ROLE THAT WELCOMES PEOPLE KEEPS THE DESK (Rye, 29 Nov 2026: "Yes, let them", then "this role would need to be
   * able to see these applicants ... full ability to move roles through the process"). A person who holds the
   * village's onboarding role now (`org.onboarding_role`) reads the list of people applying from outside, and keeps
   * its settings and its links, beside everyone `intake.moderate` lets in, and hears the applicants' recordings
   * (Rye, 29 Nov 2026, asked whether the admin desk's voice opens to the same deciders: "Yes"). Starting a transcription
   * stays an admin's. Never an agent: an agent account, or anything through the connector, is refused here
   * even when it holds the role (server/lib/onboardingRole.ts, and `voiceViewerOf`, the voice door's own test).
   * The holder's own agent through the connector READS the list (the lead, 30 Nov 2026), never its settings, links or
   * recordings (`welcomesPeopleReading` below, for the list alone).
   */
  const welcomesPeople = async (req: Request): Promise<boolean> => {
    if (!onboardingRoleId()) return false;
    const me = await authedUser(req);
    if (me?.id == null) return false;
    const pool = getPool();
    // The one predicate (server/lib/onboardingRole.ts), with the voice door's own agent test beside it.
    if ((await voiceViewerOf(req, pool, me)).agent) return false;
    return welcomesPeopleNow(req, pool, me);
  };

  /** The holder of the onboarding role, for the desk's list alone: a read, so the holder's own agent counts too. */
  const welcomesPeopleReading = async (req: Request): Promise<boolean> => {
    if (!onboardingRoleId()) return false;
    const me = await authedUser(req);
    return me?.id != null && welcomesPeopleToRead(getPool(), me);
  };

  app.get("/api/admin/open-proposals", async (req, res) => {
    // A person's own agent through the connector reads the list as far as that person may (the lead, 30 Nov 2026:
    // "yes" to "every person's own agent reads what that person may read"). An agent ACCOUNT is refused before this
    // by the applicant door (applicantDoorGuard), and so is every write through the connector.
    const welcomer = cameThroughAnAgent(req) ? await welcomesPeopleReading(req) : await welcomesPeople(req);
    // The welcome guide reads the desk too, read only (Rye, 29 Nov 2026; `applicants.read`, server/lib/applicantReaders.ts):
    // the list and its recordings, never the settings, the links' acts or a transcription.
    const guide = !welcomer && (await readsApplicants(req, deps, { connector: true }));
    if (!welcomer && !guide && !(await guardCapability(req, res, "intake.moderate", notTheTeam(!!(await authedUser(req).catch(() => null)))))) return;
    const pool = getPool();
    // Their voice plays here for the village's admins, the welcoming role's people and the welcome guide, never an
    // agent account (server/lib/voiceForViewer.ts; `welcomesPeople` and `readsApplicants` refuse agent accounts).
    const hearer = await voiceViewerOf(req, pool, await authedUser(req));
    // The recordings reach the person's own agent through the connector as far as the person hears them (the lead, 30 Nov
    // 2026: "Recordings CAN go through the connector"); an agent ACCOUNT is refused before this by the applicant door.
    const hears = hearer.admin || welcomer || guide;
    // Their photo and social links (the lead, 8 Dec 2026) are for people's eyes alone: never to an agent account and
    // never through the connector, whoever's agent it is (shared/applicantPhoto.ts).
    const seesFaces = hears && !hearer.agent && !cameThroughAnAgent(req);
    const [s, links, open, adopted, roles] = await Promise.all([settings(), store.listOpenLinks(pool), store.listOpenProposals(pool, ["confirmed"]), store.listRecentlyAdopted(pool), offered()]);
    // ADOPTED PEOPLE STAY IN START UNTIL THEIR FIRST WEEK IS DONE (the lead, 30 Nov 2026; `inFirstWeek`): counted from
    // the start day their letter gave, or the adoption when that cannot be read.
    const at = now();
    const starting: typeof adopted = [];
    for (const p of adopted) {
      if (!p.decidedAt) continue;
      const plan = await startPlanOf(decide, p, p.decidedAt, p.decidedAt).catch(() => null);
      if (inFirstWeek(plan?.startsAt ?? null, p.decidedAt, at)) starting.push(p);
    }
    const waiting = [...open, ...starting];
    const roleName = new Map(roles.map((r) => [r.id, `${r.name} (${r.circle})`]));
    const roleCircle = new Map(roles.map((r) => [r.id, r.circle]));
    const roleCircleId = new Map(roles.map((r) => [r.id, r.circleId]));
    // The Gate board's Ventures tab (the lead, 30 Nov 2026): a role offered as a future venture is marked on the row.
    const ventures = new Set(roles.filter((r) => r.futureVenture === true).map((r) => r.id));
    const linkLabel = new Map(links.map((l) => [l.id, l.label]));
    // Where each one stands and who acts next, by role (shared/applicantOnboarding.ts): the list is grouped by stage, then by the day it arrived. Never ranked.
    const stages = await stagesOf({ getPool, now }, waiting.map((p) => p.id));
    // `primary`, `waits` and `turn` (the lead, 11 Dec 2026): the board's status line names the next act and who does it from
    // the track's own answers, never by reading its words.
    const stageOut = (id: string) => {
      const st = stages.get(id);
      return st ? { key: st.now, label: TRACK_WORDS[st.now], who: st.who, next: st.next, primary: st.primary, waits: st.waits, turn: st.turn, talk: st.talk, callAt: st.callAt, opens: st.opens, talks: st.talks, ...(st.jumped ? { jumped: true, jumpedFrom: st.jumpedFrom } : {}) } : null;
    };
    // What the board's filters read (the lead, 30 Nov 2026): facts already kept, never a note, a score or a name.
    const deskFacts = await reviewRepo.deskFactsOf(pool, waiting.map((p) => p.id));
    const ordered = byStageThenDate(waiting.map((p) => ({ p, stage: stages.get(p.id)?.now ?? "received", confirmedAt: p.confirmedAt ? new Date(p.confirmedAt).toISOString() : null }))).map((x) => x.p);
    res.json({
      publicLink: s.publicLink,
      term: s.term,
      publicPath: "/propose-a-role",
      links: links.map((l) => ({ id: l.id, label: l.label, createdAt: l.createdAt, on: !l.revokedAt })),
      proposals: ordered.map((p) => ({
        id: p.id,
        // In its first week after adoption (`inFirstWeek` above): shown under Start, never counted as waiting for a decision.
        ...(p.status === "adopted" ? { adopted: true } : {}),
        stage: stageOut(p.id),
        name: p.name,
        email: p.email,
        seasonId: p.targetSeasonId,
        via: p.linkId ? (linkLabel.get(p.linkId) ?? null) : null,
        roles: p.body.roles.map((r) => ({ roleId: r.roleId, name: roleName.get(r.roleId) ?? null, circle: roleCircle.get(r.roleId) ?? null, circleId: roleCircleId.get(r.roleId) ?? null, note: r.note, ...(r.early ? { early: true } : {}), ...(ventures.has(r.roleId) ? { futureVenture: true } : {}) })),
        // For the board's filters, a reviewer's choice and never a default (shared/gateFilters.ts).
        language: languageOf(p),
        // Whether they gave a photo or social links: a fact for the card's "not given", never a filter or an order.
        ...(seesFaces ? { photo: p.body.photo ? adminPhotoHref(p.id) : null, socials: p.body.socials ?? [] } : {}),
        hasVoice: !!p.body.voice && ((p.body.voice.notes?.length ?? 0) > 0 || (p.body.voice.clips?.length ?? 0) > 0),
        referencesGiven: deskFacts.get(p.id)?.referencesGiven ?? false,
        booked: deskFacts.get(p.id)?.booked ?? false,
        // The way in (the lead, 20 Nov 2026): "Start a conversation" is marked so the list tells it from a full application.
        kind: p.body.kind ?? null,
        why: p.body.why,
        aim: p.body.aim,
        term: p.body.term ?? null,
        createdAt: p.createdAt,
confirmedAt: p.confirmedAt,
        // The three questions (shared/proposalPlace.ts), for the people reviewing only: null is "not asked". Nothing
        // orders, filters or hides a proposal on them (the lead, 30 Nov 2026).
        ...placeAnswersOf(p.body.about),
        // Kept although our confirmation email failed (Rye, 14 Nov 2026): flagged, never hidden.
        addressUnconfirmed: p.addressUnconfirmed ? OPEN_WORDS.addressUnconfirmed : null,
        // Their voice (Rye, 14 Nov 2026: "I want to be able to hear the applicants voice"), played here through the admin door below.
        voice: hears && p.body.voice
          ? {
              notes: p.body.voice.notes.map((n) => ({ id: n.id, seconds: n.seconds, href: adminVoiceHref(p.id, n.id) })),
              // Every clip, several beside one answer numbered in its label (the lead, 28 Nov 2026), so each one is heard.
              clips: servedClips(p.body.voice.clips ?? [], (id) => adminVoiceHref(p.id, id)),
              // AI transcripts an admin or a decider asked for (the lead, 17 Nov 2026), by recording id, shown marked as such.
              written: p.body.voice.written ?? {},
            }
          : null,
      })),
      // NO PAY CEILING SET YET (the lead, 1 Dec 2026): the open paid roles whose card sets no ceiling, named as the
      // desk names them, for an ADMIN only, who can set it. The welcoming role's people are never sent the list.
      ...(hearer.admin ? { noCeiling: roles.filter((r) => r.paid && !r.payCeiling && !r.futureVenture).map((r) => ({ roleId: r.id, name: roleName.get(r.id) as string })) } : {}),
      // The neutral AI note (shared/applicantNote.ts): on only where the village turned it on, and only for a person
      // reviewing, never through an agent or the connector, so the board draws its box.
      ...(deps.boolVar?.("gate.ai_note") === true && hears && !hearer.agent && !cameThroughAnAgent(req) ? { aiNote: true } : {}),
      // Whether a recording can be written down now, so the panel draws its buttons (shared/voiceTranscribe.ts).
      transcribeOn: hearer.admin ? (await (deps.storedTranscribe?.providers ?? (() => providersNow(pool)))()).length > 0 : false,
    });
  });

  /*
   * WRITE DOWN A KEPT RECORDING, and every one still waiting (the lead, 17 Nov
   * 2026: "Transcribe them! They've personally consented with me."). The same
   * people as the Listen door above: intake.moderate, an admin or a founder,
   * a person, a confirmed application. routes/openProposalVoiceWritten.ts
   * holds the caps, the run and its log line.
   */
  const storedDeps = (): StoredTranscribeDeps => ({ getPool, proposalFileDir: deps.proposalFileDir, providers: () => providersNow(getPool()), ...(deps.storedTranscribe ?? {}) });
  /** After the capability gate: the admin, a person, who may hear it (as the Listen door asks), or null with the 404 sent. */
  const adminHearer = async (req: any, res: any): Promise<string | null> => {
    const me = await authedUser(req);
    if (!(await voiceViewerOf(req, getPool(), me)).admin) {
      res.status(404).json({ error: "not_found" });
      return null;
    }
    return String(me?.id ?? "admin");
  };
  app.post("/api/admin/open-proposals/voice/transcribe-waiting", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!(await guardCapability(req, res, "intake.moderate"))) return;
    const who = await adminHearer(req, res);
    if (!who) return;
    const waiting = await store.listOpenProposals(getPool(), ["confirmed"]);
    const out = startWaitingRun(storedDeps(), waiting, who);
    res.status(out.status).json(out.body);
  });
  app.post("/api/admin/open-proposals/:id/voice/:noteId/transcribe", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!(await guardCapability(req, res, "intake.moderate"))) return;
    const who = await adminHearer(req, res);
    if (!who) return;
    const id = String(req.params.id ?? "");
    const noteId = String(req.params.noteId ?? "");
    const p = /^op-[0-9a-f]{20}$/.test(id) ? await store.readOpenProposal(getPool(), id) : null;
    const voice = p && p.status === "confirmed" ? p.body.voice : undefined;
    const note = VOICE_NOTE_ID.test(noteId) ? [...(voice?.notes ?? []), ...(voice?.clips ?? [])].find((n) => n.id === noteId) : undefined;
    if (!p || !note) return res.status(404).json({ error: "not_found" });
    const out = await writeDownStored(storedDeps(), p, note, who, "admin");
    res.status(out.status).json(out.body);
  });
  /*
   * AN ENGLISH VERSION OF A WRITTEN-DOWN RECORDING (the lead, 11 Dec 2026: "need to be able to translate the spanish
   * voice notes for me to be able to read them"). Exactly the people and the applications the door above serves, in
   * the same order of checks: only who may write a recording down may ask for its English.
   */
  app.post("/api/admin/open-proposals/:id/voice/:noteId/english", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!(await guardCapability(req, res, "intake.moderate"))) return;
    const who = await adminHearer(req, res);
    if (!who) return;
    const id = String(req.params.id ?? "");
    const noteId = String(req.params.noteId ?? "");
    const p = /^op-[0-9a-f]{20}$/.test(id) ? await store.readOpenProposal(getPool(), id) : null;
    const voice = p && p.status === "confirmed" ? p.body.voice : undefined;
    const note = VOICE_NOTE_ID.test(noteId) ? [...(voice?.notes ?? []), ...(voice?.clips ?? [])].find((n) => n.id === noteId) : undefined;
    if (!p || !note) return res.status(404).json({ error: "not_found" });
    const out = await englishStored(storedDeps(), p, note, who, "admin");
    res.status(out.status).json(out.body);
  });

  /*
   * WHICH SERVICE WRITES RECORDINGS DOWN (the lead, 17 Nov 2026), Admin,
   * Integrations. Whoever may write the village's provider keys may choose
   * between them. The keys themselves stay in the secrets plane.
   */
  app.get("/api/admin/voice-transcription", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!(await guardCapability(req, res, "operator.secrets"))) return;
    res.json(await transcriptionSettings(getPool()));
  });
  app.put("/api/admin/voice-transcription", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!(await guardCapability(req, res, "operator.secrets"))) return;
    // The village's own speech server (the lead, 30 Nov 2026): its address and model, with or without a new choice.
    const sh = req.body?.selfHosted;
    const raw = req.body?.choice;
    if (sh === undefined && raw === undefined) return refuse(res, 400, "open.chooseOneServicesListed", "Choose one of the services listed.");
    if (raw !== undefined && !(TRANSCRIPTION_CHOICES as readonly string[]).includes(String(raw))) return refuse(res, 400, "open.chooseOneServicesListed", "Choose one of the services listed.");
    if (sh !== undefined) {
      if (!sh || typeof sh !== "object") return refuse(res, 400, "open.notWebAddressTypeServers", SELF_HOSTED_WORDS.notAddress);
      const wrote = await writeSelfHosted(getPool(), { url: sh.url, model: sh.model });
      if (!wrote.ok) return refuseWith(res, 400, wrote);
      // Never the address itself in the log: it can name the village's own hosting.
      console.info(`[voice-transcription] self-hosted address ${typeof sh.url === "string" && sh.url.trim() ? "set" : "cleared"}`);
    }
    if (raw !== undefined) {
      const before = await readTranscriptionChoice(getPool());
      await writeTranscriptionChoice(getPool(), transcriptionChoiceOf(raw));
      console.info(`[voice-transcription] choice ${before} -> ${String(raw)}`);
    }
    res.json(await transcriptionSettings(getPool()));
  });

  /*
   * THE APPLICANT'S PHOTO, for the Gate board (the lead, 8 Dec 2026; shared/applicantPhoto.ts). The same people as the
   * Listen door below, but never an agent and never through the connector: a photo is for people's eyes alone. A
   * confirmed application, or one in its first week after adoption, as the board lists. Inline, never cached or
   * indexed, sandboxed, checked against its fingerprint.
   */
  app.get("/api/admin/open-proposals/:id/photo", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (cameThroughAnAgent(req)) return res.status(404).json({ error: "not_found" });
    const me = await authedUser(req);
    const viewer = await voiceViewerOf(req, getPool(), me);
    if (viewer.agent) return res.status(404).json({ error: "not_found" });
    const sees = (await welcomesPeople(req)) || (await readsApplicants(req, deps));
    if (!sees && !(await guardCapability(req, res, "intake.moderate"))) return;
    if (!sees && !viewer.admin) return res.status(404).json({ error: "not_found" });
    if (await overLimit(`open-proposal-photo:${String(me?.id ?? "")}`, 600, 60 * 60_000)) return res.status(429).json({ error: "too_many_asks" });
    const id = String(req.params.id ?? "");
    const p = /^op-[0-9a-f]{20}$/.test(id) ? await store.readOpenProposal(getPool(), id) : null;
    const photo = p && (p.status === "confirmed" || p.status === "adopted") ? p.body.photo : undefined;
    const bytes = photo && deps.proposalFileDir ? await readApplicantPhoto(deps.proposalFileDir, id, photo) : null;
    if (!photo || !bytes) return res.status(404).json({ error: "not_found" });
    res.setHeader("Content-Type", APPLICANT_PHOTO_TYPES[photo.kind]);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Content-Disposition", "inline");
    res.send(bytes);
  });

  /*
   * THE NEUTRAL AI NOTE ON ONE APPLICATION, FOR ONE ROLE (the lead, 8 Dec 2026; shared/applicantNote.ts). Off unless the
   * village turns `gate.ai_note` on. The people reviewing alone, as the desk's list reads (the welcoming role's people,
   * the welcome guide's readers, an admin holding intake.moderate), never an agent and never through the connector:
   * a note is for people to read. It reads only what server/lib/applicantNote.ts lets it read; never a vote.
   *
   * It answers this application's note and the same facts for everyone proposing for that role, in the order they
   * arrived. A note is written ONLY for the application a person opened (the lead, 14 Dec 2026, Technical Operations'
   * note 107): opening one card never sends another applicant's words anywhere. Every other row reads the note already
   * kept for it, at the version its words have now, and stands as "not written yet" until someone opens that applicant.
   *
   * THE VILLAGE'S OWN KEY ONLY (the lead, 14 Dec 2026, note 106): never the platform's key (`PLATFORM_ASSISTANT_KEY`)
   * and never a member's. With no village key set, no note is written and the answer says the note is not available.
   */
  const villageNoteKey = (): string | null => villageOnlyKey(resolveKey(process.env));
  const noteKeyReady = (): boolean => (deps.noteKeyReady ? deps.noteKeyReady() : !!villageNoteKey());
  const noteAsk = deps.noteAsk ?? (async (system: string, message: string): Promise<string | null> => {
    const key = villageNoteKey();
    if (!key) return null;
    const req = anthropicProvider.request({ key, model: DEFAULT_ASSISTANT_MODEL, maxTokens: 1200, system, messages: [{ role: "user", content: message }] });
    // Through the pinned, range-checked dialer like every outbound call, so it carries a correlation id and lands in the
    // call record. It throws on a refusal or any answer outside 2xx, which is no note.
    try {
      const data = await guardedFetchJson(req.url, 60_000, { method: "POST", body: req.body, headers: req.headers as Record<string, string> });
      return anthropicProvider.parse(data).text;
    } catch {
      return null;
    }
  });
  app.get("/api/admin/open-proposals/:id/ai-note", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    // Off stays a 404 for every reader, so the permission matrix holds; the page draws a 404 as "off" (FactualNote).
    if (deps.boolVar?.("gate.ai_note") !== true) return res.status(404).json({ error: "off" });
    if (cameThroughAnAgent(req)) return res.status(404).json({ error: "not_found" });
    const me = await authedUser(req);
    const viewer = await voiceViewerOf(req, getPool(), me);
    if (viewer.agent) return res.status(404).json({ error: "not_found" });
    const sees = (await welcomesPeople(req)) || (await readsApplicants(req, deps));
    if (!sees && !(await guardCapability(req, res, "intake.moderate"))) return;
    if (!sees && !viewer.admin) return res.status(404).json({ error: "not_found" });
    if (await overLimit(`open-proposal-ai-note:${String(me?.id ?? "")}`, 60, 60 * 60_000)) return res.status(429).json({ error: "too_many_asks" });
    const id = String(req.params.id ?? "");
    const roleId = String(req.query.role ?? "");
    const pool = getPool();
    const p = /^op-[0-9a-f]{20}$/.test(id) ? await store.readOpenProposal(pool, id) : null;
    if (!p || (p.status !== "confirmed" && p.status !== "adopted") || !p.body.roles.some((r) => r.roleId === roleId)) return res.status(404).json({ error: "not_found" });
    const role = (await listOrgRoles(pool)).find((r) => r.id === roleId);
    if (!role) return res.status(404).json({ error: "not_found" });
    const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : []);
    const card: NoteRoleCard = {
      name: role.name,
      aim: role.aim ?? null,
      criteria: list((role as { selectionCriteria?: unknown }).selectionCriteria),
      whereWorked: ((role as { whereWorked?: unknown }).whereWorked as string | null | undefined) ?? null,
      languages: list((role as { languages?: unknown }).languages),
      commitment: ((role as { timeCommitment?: unknown }).timeCommitment as string | null | undefined) ?? (typeof role.commitmentMin === "number" ? `${role.commitmentMin}% or more of the role` : null),
      startsOn: p.body.term?.startsOn ?? null,
    };
    // Everyone proposing for this role now, this application among them.
    const all = [...(await store.listOpenProposals(pool, ["confirmed"])), ...(p.status === "adopted" ? [p] : [])].filter((x) => x.body.roles.some((r) => r.roleId === roleId));
    if (!all.some((x) => x.id === p.id)) all.push(p);
    const available = noteKeyReady();
    const rows: Array<{ ref: string; name: string; arrivedAt: string | null; kept: KeptNote | null }> = [];
    for (const x of [p, ...all.filter((y) => y.id !== p.id)]) {
      const applicant = noteApplicantOf({ name: x.name, why: x.body.why, aim: x.body.aim, roles: x.body.roles, confirmedAt: x.confirmedAt ? new Date(x.confirmedAt).toISOString() : null }, roleId);
      const version = noteVersion(applicant, card);
      let kept = x.body.aiNotes?.[roleId] ?? null;
      // Written for the opened application alone, and only through the village's own key.
      if (x.id === p.id && available && (!kept || kept.version !== version)) {
        const out = await writeApplicantNote(applicant, card, noteAsk);
        if (out.ok) {
          kept = { note: out.note, version: out.version, at: now().toISOString() };
          await store.setOpenProposalAiNote(pool, x.id, roleId, kept);
        } else {
          kept = null;
        }
      }
      rows.push({ ref: x.id, name: applicant.firstName, arrivedAt: applicant.arrivedAt, kept: kept && kept.version === version ? kept : null });
    }
    const mine = rows.find((r) => r.ref === p.id)!;
    res.json({
      disclaimer: NOTE_WORDS.disclaimer,
      notRead: NOT_READ,
      role: { id: roleId, name: role.name },
      note: mine.kept,
      // False when the village has no AI key of its own: nothing was written, and the card says the note is not available.
      available,
      table: inArrivalOrder(rows).map((r) => ({ ref: r.ref, name: r.name, arrivedAt: r.arrivedAt, facts: r.kept?.note.facts ?? null })),
    });
  });

  /*
   * ONE RECORDING OF AN APPLICANT'S VOICE, for Admin's applications panel (Rye,
   * 14 Nov 2026). The village's admins may hear it (holding intake.moderate, and
   * admin or founder, and a person: the consent tick names them; security sweep,
   * 14 Nov 2026), a confirmed application only, as the panel lists. Inline audio the
   * panel fetches, never cached or indexed, sandboxed, checked against its fingerprint.
   */
  app.get("/api/admin/open-proposals/:id/voice/:noteId", async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    // The person's own agent through the connector hears what the person hears (the lead, 30 Nov 2026).
    const welcomer = cameThroughAnAgent(req) ? await welcomesPeopleReading(req) : await welcomesPeople(req);
    // The welcome guide hears them too, a read (server/lib/applicantReaders.ts refuses agent accounts).
    const listens = welcomer || (await readsApplicants(req, deps));
    if (!listens && !(await guardCapability(req, res, "intake.moderate"))) return;
    if (!listens && !(await voiceViewerOf(req, getPool(), await authedUser(req))).admin) return res.status(404).json({ error: "not_found" });
    const id = String(req.params.id ?? "");
    const noteId = String(req.params.noteId ?? "");
    const p = /^op-[0-9a-f]{20}$/.test(id) ? await store.readOpenProposal(getPool(), id) : null;
    const voice = p && p.status === "confirmed" ? p.body.voice : undefined;
    const note = VOICE_NOTE_ID.test(noteId) ? [...(voice?.notes ?? []), ...(voice?.clips ?? [])].find((n) => n.id === noteId) : undefined;
    const bytes = note && deps.proposalFileDir ? await readVoiceNote(deps.proposalFileDir, id, note) : null;
    if (!note || !bytes) return res.status(404).json({ error: "not_found" });
    // `?as=mp4`: an MP4/AAC copy, for Safari and every iPhone browser (server/lib/voicePlayback.ts). 415 where none can be made.
    const mp4 = wantsMp4(req.query.as);
    const served = mp4 ? await playableCopy(deps.proposalFileDir!, id, note, bytes) : bytes;
    if (!served) return res.status(415).json({ error: "no_playable_copy" });
    res.setHeader("Content-Type", mp4 ? "audio/mp4" : VOICE_NOTE_TYPES[note.kind]);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Content-Disposition", "inline");
    res.send(served);
  });

  app.put("/api/admin/open-proposals/settings", async (req, res) => {
    if (!(await welcomesPeople(req)) && !(await guardCapability(req, res, "intake.moderate"))) return;
    const hasLink = req.body?.publicLink !== undefined;
    const hasTerm = req.body?.term !== undefined;
    if (!hasLink && !hasTerm) return refuse(res, 400, "open.sayWhetherPublicLink", "Say whether the public link is on.");
    if (hasLink && typeof req.body.publicLink !== "boolean") return refuse(res, 400, "open.sayWhetherPublicLink", "Say whether the public link is on.");
    if (hasTerm && !isTermMode(req.body.term)) return refuse(res, 400, "open.proposalsNextSeasonMoon", "Proposals are for next season or this moon.", undefined, { field: "term" });
    const standing = await settings();
    const next = { publicLink: hasLink ? req.body.publicLink : standing.publicLink, term: hasTerm ? req.body.term : standing.term };
    const doc = dbDocument(getPool(), OPEN_SETTINGS_KEY, { publicLink: true } as any);
    await doc.put(next as any);
    const message = hasTerm
      ? next.term === "moon" ? "Public proposals are now for this moon, from its new moon to the next." : "Public proposals are now for next season."
      : next.publicLink ? OPEN_WORDS.publicOn : OPEN_WORDS.publicOff;
    res.json({ ...next, message });
  });

  app.post("/api/admin/open-proposals/links", async (req, res) => {
    if (!(await welcomesPeople(req)) && !(await guardCapability(req, res, "intake.moderate"))) return;
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const label = typeof req.body?.label === "string" ? req.body.label.trim().slice(0, OPEN_NAME_MAX) : "";
    if (!label) return refuse(res, 400, "open.sayWhoLinkTellLinks", "Say who the link is for, so you can tell your links apart.");
    const id = `opl-${crypto.randomBytes(8).toString("hex")}`;
    const token = newToken();
    await store.insertOpenLink(getPool(), { id, tokenHash: hashOf(token), label, createdBy: String(user.id), now: now() });
    // The only answer that ever carries the token: only its hash is kept.
    res.json({ id, label, url: `${site()}/propose-a-role/${encodeURIComponent(token)}`, message: OPEN_WORDS.linkMade });
  });

  app.post("/api/admin/open-proposals/links/:id/revoke", async (req, res) => {
    if (!(await welcomesPeople(req)) && !(await guardCapability(req, res, "intake.moderate"))) return;
    const off = await store.revokeOpenLink(getPool(), String(req.params.id ?? ""), now());
    if (!off) return refuse(res, 404, "open.thereNoLinkIdStill", "There is no link by that id that is still on.");
    res.json({ success: true, message: OPEN_WORDS.linkOff });
  });

  // ── The tidy job (sheet 19i) ──────────────────────────────────────────────

  registerJob(TIDY_JOB, TIDY_EVERY_MS, async () => {
    // The closed letter carries the come-and-play block (server/lib/comms/villageLetter.ts): the open ways in for somebody with no account.
    const footer: ClosingDeps["footer"] = async ({ village, lang }) => {
      const look = await loadEmailVillage(getPool(), site());
      return comeAndPlayFor(getPool(), { ...look, name: village || look.name }, { audience: "public", lang, skip: ["quests"] });
    };
    const tidied = await tidyOpenProposals(getPool(), now(), deps.proposalFileDir, { postEmail, projectName, siteUrl: site, onboardingRole: () => stringVar("org.onboarding_role"), footer });
    // Parts no application took, and anything an upload left behind, after their time (server/lib/uploadDisk.ts).
    await sweepIncoming(incoming, PART_KEPT_MS).catch(() => 0);
    // The kept applications' confirmation emails, tried again (server/lib/openProposalKept.ts).
    const again = await retryOwedConfirmations({ ...letters, getPool, postEmail }, now());
    return again.tried ? `${tidied}, ${again.went} of ${again.tried} owed confirmation emails sent` : tidied;
  });

  // ── The decision (part B) ─────────────────────────────────────────────────

  // Whether this village can send email at all (a provider key and a sender), served on the walkthrough so the Gate says it
  // before a press (QA P4-3). A post office that cannot say (a suite's fake) leaves it unknown.
  const office = deps.commsPostOffice as Partial<typeof deps.commsPostOffice> | undefined;
  const mailReady = typeof office?.hasApiKey === "function" && typeof office?.sender === "function" ? () => !!office.hasApiKey!() && !!office.sender!() : undefined;
  registerOpenProposalDecide(app, { ...deps, postEmail, now, mailReady, mailSender: typeof office?.sender === "function" ? () => office.sender!() : undefined });
  // Compare proposals side by side (the lead, 20 Nov 2026): the admin desk's readers, read only.
  registerProposalCompare(app, deps);
  // People's votes and comments on the Gate's cards (Rye, 29 Nov 2026): the desk's readers, and nobody on their own application.
  // The applicant adds their social links, then a headshot, later, or declines (the lead, 8 Dec 2026; routes/applicantFaces.ts).
  registerApplicantFaces(app, { decide, authedUser: deps.authedUser, overLimit: deps.overLimit, clientIp: deps.clientIp, proposalFileDir: deps.proposalFileDir, now });
  registerGateCards(app, { getPool, authedUser: deps.authedUser, guardCapability: deps.guardCapability, liveHoldersOf: deps.liveHoldersOf, overLimit: deps.overLimit, now, isApplicant: (ref, userId) => isApplicant(decide, ref, userId), nameOf: async (id) => ((await deps.members.byId(id)) as { name?: string } | null)?.name ?? null, roleFacts: async () => (await offered()).map((r) => ({ id: r.id, name: r.name, circle: r.circle, ...(r.futureVenture === true ? { futureVenture: true } : {}) })) });
  // An agent proposed by its keeper (0374): the member door's agent side, the same proposal and the same decision.
  registerAgentProposals(app, deps, { target: async () => target((await settings()).term), offered, decide, now });
  /*
   * FIRST, THE MEMBERSHIP MADE AT APPLICATION (Rye's answer 8). An account made
   * through the invitation carries it, and queues the signing a steward accepts.
   * Registered before the placement below, because the hooks run in order and
   * the role start gate then reads the letter on the account.
   *
   * The alignment was made against an address, so it moves only to an account that PROVED that address
   * (`provedItsAddress`). An account made by a link it was handed has not yet: its carry waits, and runs
   * the moment the address is confirmed, by whichever door. Nothing at the address changes meanwhile.
   */
  if (deps.signings) {
    const signings = deps.signings;
    const carryTheirs = async (userId: string): Promise<void> => {
      const m: any = await deps.members.byId(userId);
      if (!m?.email || !provedItsAddress(m)) return;
      await carryToAccount(getPool(), signings, { userId, name: String(m.name ?? ""), email: String(m.email), now: now() });
    };
    whenInvitedArrives(OPEN_INVITE_PREFIX, ({ userId }) => carryTheirs(userId));
    whenAddressProved(async (userId) => {
      if ((await inviteTakenBy(getPool(), userId))?.startsWith(OPEN_INVITE_PREFIX)) await carryTheirs(userId);
    });
  }
  // Review, interviews and selection (role journey L5): scorecards, recusal, the applicant's page and the ballot fallback.
  registerApplicationReview(app, {
    ...deps,
    postEmail,
    now,
    mailReady,
    // The applicant edits their whole application through the form's own checks (shared/proposalEdits.ts).
    prepareEdit,
    discardEditParts: async (ref, parts) => {
      if (deps.proposalFileDir) await removeKeptParts(deps.proposalFileDir, ref, parts);
    },
  });
  // A sign-up through an adopted proposal's invitation finishes the adoption, whichever door it came by.
  whenInvitedArrives(OPEN_INVITE_PREFIX, arrivalFor(decide));
  // The sign-up page names the roles and gives back the name and address sent (role audit, 10 Nov 2026).
  whenInviteDescribed(OPEN_INVITE_PREFIX, describeFor(decide));
}

/**
 * Delete what was never confirmed after 48 hours; take the name and address
 * off what was declined or withdrawn after 90 days, and off what was adopted 90
 * days ago when nobody arrived through its invitation. An adoption onto an
 * account already here made no invitation: that person is a member, and keeps
 * theirs.
 */
export async function tidyOpenProposals(pool: Pool, at: Date, fileDir?: string, closing?: ClosingDeps): Promise<string> {
  const deleted = await store.deleteUnconfirmedBefore(pool, new Date(at.getTime() - OPEN_CONFIRM_HOURS * 60 * 60_000));
  const cutoff = new Date(at.getTime() - OPEN_ANONYMISE_DAYS * 24 * 60 * 60_000);
  // THE ONE STEP OF AN APPLICATION THAT HAPPENS WITHOUT A PERSON. Everything else in an application moves only by a
  // person's act; this is the lead's explicit exception (27 Nov 2026: "yes close in 90 days"). A confirmed application
  // nobody decided `org.application_close_days` (default 90) after it arrived is closed as withdrawn, and the name and
  // address go now (red team, 9 Nov). With a post office handed in, each one first gets its one closed letter (keyed
  // per application) while the address is still here, then the close is recorded as an event. An adopted, declined
  // or withdrawn application is never touched: only `status = 'confirmed'` rows are read.
  // The clock starts at arrival, or when the role's review window opens (the lead, 27 Nov 2026: "Yes";
  // `closeClockStart`): a candidate by arrival is closed only once its own clock has run the days.
  const closeDays = Math.max(1, Math.trunc(numberVar(APPLICATION_CLOSE_DAYS_VARIABLE)) || OPEN_ANONYMISE_DAYS);
  const closeCutoff = new Date(at.getTime() - closeDays * 24 * 60 * 60_000);
  const candidates = await store.undecidedBefore(pool, closeCutoff);
  const due: typeof candidates = [];
  for (const p of candidates) {
    if ((await reviewRepo.closeClockStart(pool, p.id, p.confirmedAt ?? p.createdAt)).getTime() < closeCutoff.getTime()) due.push(p);
  }
  let expired: number;
  let letters = 0;
  if (closing) {
    letters = await sendClosedLetters(pool, closing, due);
    const closed = await store.expireUndecided(pool, due.map((p) => p.id), closeCutoff, at);
    await stampQuietClose(pool, closed, at);
    for (const id of closed) {
      await recordEvent(pool, { kind: "application_closed", text: `an application nobody decided in ${closeDays} days was closed, and its applicant told`, actorKind: "system", entityType: "open_proposal", entityRef: id, audience: "admin" });
    }
    expired = closed.length;
  } else {
    expired = (await store.expireUndecided(pool, due.map((p) => p.id), closeCutoff, at)).length;
  }
  let anonymised = await store.anonymiseDecidedBefore(pool, cutoff, at);
  for (const p of await store.adoptedDecidedBefore(pool, cutoff)) {
    const invite = await inviteById(pool, openInviteId(p.id));
    if (!invite || invite.usedByUserId) continue;
    if (await store.anonymiseOpenProposal(pool, p.id, at)) anonymised += 1;
  }
  // The member door's applications lose the same three sections, and Beyond the role, at the same age (withdrawn or not adopted).
  const doorCleared = await clearAboutYouDecidedBefore(pool, cutoff);
  // Scores and conversation notes follow the application's retention (role journey L5): cleared with the name and address.
  const cleared = await clearReviewOf(pool, await refsDueForClearing(pool, cutoff), at);
  if (cleared > 0) console.log(`[open-proposals] ${cleared} reviews cleared with their anonymised applications`);
  // A member's references, given for a first long-term role, go 90 days after their application is decided (the lead, 19 Nov 2026).
  const memberRefs = await memberReferencesDecidedBefore(pool, cutoff);
  const memberRefsGone = memberRefs.length ? await deleteReferencesOf(pool, memberRefs) : 0;
  // Files follow the row (Rye, 10 Nov 2026): a deleted or anonymised proposal keeps none.
  const files = fileDir ? await sweepProposalFiles(fileDir, (ids) => store.proposalsKeepingFiles(pool, ids)) : 0;
  // A voice note goes 90 days after the decision in every case (shared/voiceNotes.ts): the recordings first, then the record of them.
  const voiced = await store.voiceDecidedBefore(pool, cutoff);
  if (fileDir) for (const id of voiced) await removeVoiceNotes(fileDir, id);
  const voices = await store.clearVoiceOf(pool, voiced);
  return `${deleted} unconfirmed deleted, ${expired} undecided closed${letters ? ` (${letters} closed letters sent)` : ""}, ${anonymised} anonymised${doorCleared ? `, ${doorCleared} member-door applications cleared of references` : ""}${memberRefsGone ? `, ${memberRefsGone} member application references deleted` : ""}${files ? `, ${files} file folders removed` : ""}${voices ? `, ${voices} voice notes removed` : ""}`;
}
