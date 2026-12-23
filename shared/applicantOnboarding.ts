/**
 * TAKING AN APPLICANT FROM "PROPOSAL RECEIVED" TO A DECISION: the pure half of
 * the stages the review pipeline did not have yet (shortlist, references,
 * follow-up owners, the gathered view for the final call), and the one stage
 * track the admin walkthrough draws.
 *
 * It builds on shared/applicationReview.ts and adds no parallel pipeline:
 *
 *   - the SHORTLIST is one more `application_steps` row, kind `shortlist`, its
 *     answer in the detail ("yes" or "no"). The table's unique key admits one
 *     answer per application, so two answers pressed at once cannot both win.
 *   - the REQUEST for references and their ARRIVAL are steps too
 *     (`refs_asked`, `refs_given`).
 *   - the references themselves live in `application_references` (0412):
 *     third-party personal data, read only through `mayReadReference`.
 *   - REFERENCES ARE ASKED of an open proposal once shortlisted, and of a
 *     member's own application (`sa-` refs) when the member holds no live role
 *     seat, so it is their first long-term role (the lead, 19 Nov 2026:
 *     "someone could be a member for a minor contribution in another way and
 *     would still want references for holding a long-term role"). A member who
 *     already holds a role is not asked (`asksReferences`). A member application
 *     has no shortlist or conversations here, so its track is shorter
 *     (`memberTrackOf`), and the member gives the references on their own
 *     application's page.
 *   - the FINAL INTERVIEW is a conversation in the existing model
 *     (`application_interviews`, `is_final` = 1) held by the role that makes
 *     the final call. The DECISION is the existing adopt or decline.
 *
 * ── NO AI SELECTS, RANKS, SCORES OR JUDGES ──────────────────────────────────
 *
 * Nothing here orders applicants by anything but the stage they are on and the
 * day they arrived. Nothing counts a gut check or a follow-up note. No model
 * reads these tables: `SELECTION_IS_HUMAN` names them and the refusal test
 * (server/lib/applicationReview.refusal.test.ts) holds every model-facing
 * source to it.
 *
 * ── ROLES, NEVER PEOPLE ─────────────────────────────────────────────────────
 *
 * Who follows up with a reference defaults to a ROLE the village names
 * (`org.reference_followup_role`), resolved through the people holding it
 * now. The role that makes the final call is a setting too
 * (`org.final_call_role`). Neither names a person in code.
 */
import { APPLY_COUNTS, APPLY_TEXT } from "./applyLimits";
import type { ConsentState } from "./roleProposalConsent";

// ── The settings ────────────────────────────────────────────────────────────

/** The role every reference is first given to for follow-up: the village's human relations and operations role. */
export const FOLLOWUP_ROLE_VARIABLE = "org.reference_followup_role";
/** The role that holds the final conversation and makes the final call. */
export const FINAL_CALL_ROLE_VARIABLE = "org.final_call_role";

// ── The shortlist ───────────────────────────────────────────────────────────

export const SHORTLIST_ANSWERS = ["yes", "no"] as const;
export type ShortlistAnswer = (typeof SHORTLIST_ANSWERS)[number];

export function parseShortlistAnswer(raw: unknown): ShortlistAnswer | null {
  return raw === "yes" || raw === "no" ? raw : null;
}

/**
 * The shortlist's answer from the stored steps, in their order, or null when nobody has answered. A shortlist "no"
 * may be REOPENED (the lead, 30 Nov 2026: a recorded "reopen after a shortlist no"): the `reopened` step after it
 * clears the answer, and the next answer stands. So the LATEST of the two kinds decides.
 */
export function shortlistOf(steps: ReadonlyArray<{ kind: string; detail?: unknown }>): ShortlistAnswer | null {
  let answer: ShortlistAnswer | null = null;
  for (const s of steps) {
    if (s.kind === "shortlist") answer = parseShortlistAnswer((s.detail as { answer?: unknown } | null | undefined)?.answer);
    else if (s.kind === "reopened") answer = null;
  }
  return answer;
}

/** How many times the shortlist was reopened: the round the next answer belongs to. PURE. */
export function shortlistRoundOf(steps: ReadonlyArray<{ kind: string }>): number {
  return steps.filter((s) => s.kind === "reopened").length;
}

/**
 * A BOOKING LINK ONLY AFTER A SHORTLIST (the lead, 30 Nov 2026: "applicants should only be exposed a booking link when
 * they are shortlisted"). An applicant who was not shortlisted had booked a call through a link a letter carried, because
 * the first conversation opens as they confirm and its link rode on the first letters and the status page.
 *
 * Every link that reaches an open proposal's applicant is read through `stepBookingOf` (server/lib/applicationReview.ts),
 * and this is the one rule it asks. True only when a person has said yes:
 *   - the default track: the shortlist's answer is yes;
 *   - the review-first track, where the invitation opens the first conversation as part of our review and the shortlist
 *     answers after it: the invitation stands in the shortlist's place (`review` answered `invited`).
 * Never after a no (not shortlisted, not invited) and never once the proposal is decided. PURE.
 */
export function mayBookOf(steps: ReadonlyArray<{ kind: string; detail?: unknown }>): boolean {
  if (steps.some((s) => s.kind === "decided")) return false;
  const shortlist = shortlistOf(steps);
  if (shortlist === "no") return false;
  if (shortlist === "yes") return true;
  const confirmed = steps.find((s) => s.kind === "confirmed")?.detail as { reviewFirst?: unknown } | null | undefined;
  if (confirmed?.reviewFirst !== true) return false;
  const review = (steps.find((s) => s.kind === "review")?.detail as { answer?: unknown } | null | undefined)?.answer;
  return review === "invited";
}

/** How long an adopted person's first week runs, in days, from the day they start. */
export const FIRST_WEEK_DAYS = 7;

/**
 * STILL STARTING (the lead, 30 Nov 2026: "adopted people stay in Start until their first week is done"). An adopted
 * proposal stays on the Gate's board, in Start, until the first week after its start day is over. The start day is the
 * one its letter gave (`startPlanOf`); when that cannot be read, the adoption itself. PURE.
 */
export function inFirstWeek(startsAt: Date | null, adoptedAt: Date, now: Date): boolean {
  const from = startsAt ?? adoptedAt;
  return now.getTime() < from.getTime() + FIRST_WEEK_DAYS * 86_400_000;
}

// ── The references ──────────────────────────────────────────────────────────

export const ONBOARDING_REFERENCES_MAX = APPLY_COUNTS.statusReferences;
/** The fewest references the applicant gives here (the lead, 19 Nov 2026: "at least 2, we prefer 3"). */
export const ONBOARDING_REFERENCES_MIN = APPLY_COUNTS.referencesMin;
export const REF_NAME_MAX = APPLY_TEXT.statusRefName;
export const REF_CONTACT_MAX = APPLY_TEXT.statusRefContact;
export const REF_HOW_MAX = APPLY_TEXT.statusRefHow;
export const REF_ALLY_MAX = APPLY_TEXT.statusRefAlly;
export const FOLLOWUP_NOTE_MAX = 2000;

/** One reference as the applicant gives it. */
export interface GivenReference {
  name: string;
  /**
   * How to reach them, as the team reads it: their email, then each number given, one per line ("Email: ...",
   * "WhatsApp: ...", "US phone: ...", "Signal: ..."), built by `contactLines`. Stored in the one contact column.
   */
  contact: string;
  /** How they know the applicant. */
  how: string;
  /** Why they might be an ally or partner of the village. Optional. */
  ally: string;
}

const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/;
const PHONE = /^\+?[0-9][0-9 ().-]{4,28}[0-9]$/;

/** Whether a contact is an email address or a phone number. */
export function reachable(contact: string): boolean {
  const c = contact.trim();
  if (EMAIL.test(c)) return true;
  return PHONE.test(c) && c.replace(/\D/g, "").length >= 6;
}

/**
 * HOW WE REACH A REFERENCE (the lead, 27 Nov 2026: "we need 1 of either whatsapp, US phones, or signal numbers to
 * reach out to references as well as email"). Every reference needs an email AND at least one of these three.
 */
export const REFERENCE_CHANNELS = ["whatsapp", "usPhone", "signal"] as const;
export type ReferenceChannel = (typeof REFERENCE_CHANNELS)[number];

/** A valid email address. */
export const isReferenceEmail = (v: string): boolean => EMAIL.test(v.trim());
/** An international phone number, as WhatsApp takes it: 8 to 15 digits, an optional leading +. */
export const isWhatsApp = (v: string): boolean => PHONE.test(v.trim()) && ((d) => d.length >= 8 && d.length <= 15)(v.replace(/\D/g, ""));
/** A US phone number: ten digits, with or without a leading +1 or 1. */
export const isUsPhone = (v: string): boolean => /^[0-9 ().+-]+$/.test(v.trim()) && /^1?[2-9][0-9]{2}[2-9][0-9]{6}$/.test(v.replace(/\D/g, ""));
/** A Signal number (a phone number) or a Signal username (name.01). */
export const isSignal = (v: string): boolean => isWhatsApp(v) || /^@?[a-z][a-z0-9_]{2,31}\.[0-9]{2,10}$/i.test(v.trim());

const CHANNEL_OK: Record<ReferenceChannel, (v: string) => boolean> = { whatsapp: isWhatsApp, usPhone: isUsPhone, signal: isSignal };
/** The label each way of reaching them carries in the stored contact, in the team's language. */
export const CHANNEL_LABELS: Record<"email" | ReferenceChannel, string> = { email: "Email", whatsapp: "WhatsApp", usPhone: "US phone", signal: "Signal" };

/** The stored contact: one labelled line each, the email first. */
export function contactLines(c: { email: string } & Partial<Record<ReferenceChannel, string>>): string {
  return [`${CHANNEL_LABELS.email}: ${c.email}`, ...REFERENCE_CHANNELS.filter((k) => c[k]).map((k) => `${CHANNEL_LABELS[k]}: ${c[k]}`)].join("\n");
}

const clean = (v: unknown): string => String(typeof v === "string" ? v : "").replace(/\s+/g, " ").trim();

/** The reasons a list is refused, in the applicant's language (shared/applicantWords.ts `status.referenceForm.errors`). */
export type ReferenceError = "none" | "too_few" | "too_many" | "needs_all" | "email" | "channel" | "contact" | "twice" | "too_long";

/** The field a refusal is about, so the form names it (QA pass 1: a refusal named neither the reference nor the field). */
export type ReferenceField = "name" | "how" | "email" | "whatsapp" | "usPhone" | "signal" | "ally";
export type ReferenceParse = { ok: true; value: GivenReference[] } | { ok: false; error: ReferenceError; row: number | null; field?: ReferenceField };

/**
 * The list as the form sent it. A wholly blank row is dropped; a row with some of it needs a name, how they know the
 * applicant, their email AND at least one of a WhatsApp number, a US phone number or a Signal number (the lead,
 * 27 Nov 2026). The first problem is answered, with the row it is on. An older form that sends one `contact` reads it
 * as the email when it is one, so it still meets the same rule.
 */
export function parseReferenceList(raw: unknown): ReferenceParse {
  const rows = Array.isArray(raw) ? raw : [];
  const out: GivenReference[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] as Record<string, unknown> | null;
    const name = clean(r?.name);
    const legacy = clean(r?.contact);
    const email = clean(r?.email) || (isReferenceEmail(legacy) ? legacy : "");
    const channels = { whatsapp: clean(r?.whatsapp), usPhone: clean(r?.usPhone), signal: clean(r?.signal) };
    const how = clean(r?.how);
    const ally = clean(r?.ally);
    if (!name && !email && !legacy && !channels.whatsapp && !channels.usPhone && !channels.signal && !how && !ally) continue;
    const contact = contactLines({ email, ...channels });
    const long: ReferenceField | null = name.length > REF_NAME_MAX ? "name" : how.length > REF_HOW_MAX ? "how" : ally.length > REF_ALLY_MAX ? "ally" : contact.length > REF_CONTACT_MAX ? "email" : null;
    if (long) return { ok: false, error: "too_long", row: i, field: long };
    if (!name || !how) return { ok: false, error: "needs_all", row: i, field: !name ? "name" : "how" };
    if (!email || !isReferenceEmail(email)) return { ok: false, error: "email", row: i, field: "email" };
    const given = REFERENCE_CHANNELS.filter((k) => channels[k]);
    if (!given.length) return { ok: false, error: "channel", row: i, field: "whatsapp" };
    const bad = given.find((k) => !CHANNEL_OK[k](channels[k]));
    if (bad) return { ok: false, error: "contact", row: i, field: bad };
    const key = email.toLowerCase();
    if (seen.has(key)) return { ok: false, error: "twice", row: i };
    seen.add(key);
    out.push({ name, contact, how, ally });
    if (out.length > ONBOARDING_REFERENCES_MAX) return { ok: false, error: "too_many", row: i };
  }
  if (out.length === 0) return { ok: false, error: "none", row: null };
  if (out.length < ONBOARDING_REFERENCES_MIN) return { ok: false, error: "too_few", row: null };
  return { ok: true, value: out };
}

// ── Whose application asks for references ───────────────────────────────────

/**
 * WHETHER AN APPLICATION ASKS FOR REFERENCES (the lead, 19 Nov 2026). An open proposal always may (once shortlisted).
 * A member's own application only for a first long-term role: the member holds no live role seat now.
 */
export function asksReferences(kind: "open" | "member", liveRoleSeats: number): boolean {
  return kind === "open" || liveRoleSeats <= 0;
}

// ── Who reads a reference ───────────────────────────────────────────────────

export interface ReferenceReader {
  /** The reader is the applicant. Never reads the details back. */
  isApplicant: boolean;
  /** The reader stepped out of this application. */
  recused: boolean;
  /** The reader holds the power to place people in roles. */
  isPlacer: boolean;
  /** The reader holds a conversation role of this application: one in its conversations list, or the final-call role. */
  isInterviewer: boolean;
}

/**
 * A REFERENCE'S CONTACT DETAILS are personal data of somebody who never signed
 * up. "Interviewers + placers" (the lead, 27 Nov 2026; ruling 22 has no
 * exception, QA round 5): read, with their notes and claims, only by the
 * holders of this application's conversation roles (its conversations list and
 * the final-call role: Ops, Community, Visionary) and the holders of the power
 * to place people in roles. Nobody is named an owner. A member of the consent
 * circle reads none of it unless they hold one of those. Never the applicant,
 * never anyone who stepped out, never another member, never an AI.
 */
export function mayReadReference(f: ReferenceReader): boolean {
  if (f.isApplicant || f.recused) return false;
  return f.isPlacer || f.isInterviewer;
}

/** Who may claim a reference ("I'll follow up"): the same people. */
export function mayClaimReference(f: ReferenceReader): boolean {
  return mayReadReference(f);
}

// ── The stage track ─────────────────────────────────────────────────────────

/**
 * THE SIX STAGES, IN THE LEAD'S ORDER (27 Nov 2026): "Received: Our review (where I can review and then move to
 * shortlist, when I do they can book a meeting with me ... if it passes me we move to references and them refining
 * their proposal while they're doing their next conversation with community role ... they move to their final
 * conversation ... we'll either counter their proposal or accept it outright we'll counter until we find agreement
 * then they start."
 *
 * Folded from the seven stages before it: "Shortlist" is now part of Our review (shortlisting opens the first
 * conversation), and "Follow-ups and intuition conversations" is part of References and proposal. The stage is
 * DERIVED on every read from the steps and conversations the application already has, so an application in flight
 * keeps its place with no data change: shortlisted and in its first conversation reads Our review; references asked,
 * given or followed up, or a later conversation, reads References and proposal; the final conversation reads Final
 * conversation; a final conversation written up and no decision yet reads Agreement; adopted reads Start.
 */
export const TRACK = ["received", "review", "references", "final_interview", "agreement", "start"] as const;
export type TrackStage = (typeof TRACK)[number];
export type TrackState = "done" | "now" | "later" | "skipped";

export const TRACK_WORDS: Record<TrackStage, string> = {
  received: "Received",
  review: "Our review",
  references: "References and proposal",
  final_interview: "Final conversation",
  agreement: "Agreement",
  start: "Start",
};

/** The one obvious act at a stage. `none` when the stage waits on somebody outside the team, or nothing is left. */
export const PRIMARY_ACTIONS = ["review", "first_reply", "shortlist", "conversation", "ask_references", "wait_applicant", "follow_up", "add_final", "final_conversation", "send_to_circle", "decide", "welcome", "none"] as const;
export type PrimaryAction = (typeof PRIMARY_ACTIONS)[number];

/** Who the next act waits on: the village's team, the applicant, the anchor circle, or nobody until a day that is set (a booked call, the role's review opening). */
export const WAITS_ON = ["team", "applicant", "circle", "day"] as const;
export type WaitsOn = (typeof WAITS_ON)[number];

/**
 * WHOSE TURN AN OPEN CONVERSATION IS (23 Dec 2026). With no booking link the applicant's letter says "they write to you
 * with times", while the interviewer read "the applicant books it": each waited for the other. One rule decides it now,
 * from the very links the applicant's letter and page carry (server/lib/applicationReview.ts `stepBookingOf`), and the
 * team's page, the board and the interviewer's bell all read it.
 *
 *   unheld   nobody holds its role, so nobody can hold it: the people who place somebody there act
 *   opens    its role's review window has not opened, and nothing is booked before that day: nobody acts until then
 *   books    the applicant has a way to book and no time is said: they book
 *   writes   they have none: the role holding it writes with times, as they were told
 *   ahead    a call is booked and still to come: nobody acts until then
 *   held     its time has passed: the role holding it writes it up
 */
export const TALK_TURNS = ["unheld", "opens", "books", "writes", "ahead", "held"] as const;
export type TalkTurn = (typeof TALK_TURNS)[number];

/** Whose turn it is, from the time said for the call, the review window still to open (epoch ms, or null), whether it can be booked and whether anybody holds it. PURE. */
export function talkTurnOf(i: { callAt: number | null; opensAt?: number | null; bookable: boolean; held: boolean }, now: number): TalkTurn {
  if (!i.held) return "unheld";
  if (i.callAt !== null) return i.callAt > now ? "ahead" : "held";
  if (i.opensAt && i.opensAt > now) return "opens";
  return i.bookable ? "books" : "writes";
}

export interface TrackFacts {
  decided: "adopted" | "declined" | "withdrawn" | null;
  /** Our review, when the village reviews first (shared/applicationReview.ts `reviewStageOf`). Null on the older path. */
  reviewStage: "review" | "invited" | "not_invited" | null;
  firstReplied: boolean;
  shortlist: ShortlistAnswer | null;
  refsAsked: boolean;
  refsGiven: boolean;
  /** Each reference's follow-up: written up or still open. */
  references: ReadonlyArray<{ followedUp: boolean }>;
  /** The application's conversations, in order, with the final one marked, the role holding each when known, and whose turn an open one is (`talkTurnOf`). */
  interviews: ReadonlyArray<{ state: string; final: boolean; role?: string | null; turn?: TalkTurn | null }>;
  /**
   * The proposal was sent to the anchor circle (ruling 7, the lead, 27 Nov 2026): Agreement begins and the proposal is
   * fixed. Writing up the final conversation alone does neither. Left out, a written-up final counts as sent: the rule
   * before ruling 7, kept for a caller that does not say (`sentToCircleOf` is what the server passes).
   */
  sentToCircle?: boolean;
  /**
   * The village names a role for the final call, so a final conversation is still to come when the application has
   * none yet: nothing goes to the anchor circle before it is held (QA round 5: "written up" was said, and the send
   * offered, after the Community write-up).
   */
  finalExpected?: boolean;
  /**
   * MOVED ON, DONE OFFLINE (the lead, 11 Dec 2026: "Sam I have already done everything offline ... I want to be able to
   * move him to the final step"): the stage a decider moved the application to (`jumpedToOf`), or null. Every stage
   * before it reads done; the decision itself is still its own press.
   */
  jumpedTo?: TrackStage | null;
  /** Where the circle's round stands (shared/roleProposalConsent.ts `consentState`), for the team. Left out, the circle is still reading. */
  round?: ConsentState | null;
  /** Our counter-offer has something the applicant has not answered. */
  offerWaits?: boolean;
  /** When its role's review window opens (epoch ms), while that is still to come, for the team. */
  opensAt?: number | null;
}

/**
 * Whether the proposal went to the anchor circle: the step `to_circle`, or, for an application already in flight when
 * ruling 7 landed, a consent round that the last write-up opened (stamped with or after `scores_in`). A village that
 * asks the circle at confirm has its round open from the start, and ruling 7 still holds there: its proposal goes
 * on only when it is sent.
 *
 * A ROLE THAT NAMES NO CONVERSATIONS: our review's yes is the send (server `inviteToConversations`), and stamps
 * `to_circle` with it. One answered before that stamp was written reads it from the round its yes opened.
 */
export function sentToCircleOf(steps: ReadonlyArray<{ kind: string; at: Date | number }>, interviews: ReadonlyArray<{ state: string; final: boolean }>): boolean {
  if (steps.some((s) => s.kind === "to_circle")) return true;
  const ms = (v: Date | number) => (typeof v === "number" ? v : v.getTime());
  const scoresIn = steps.find((s) => s.kind === "scores_in");
  const consent = steps.find((s) => s.kind === "consent");
  const review = steps.find((s) => s.kind === "review");
  if (!interviews.length) return !!review && !!consent && ms(consent.at) >= ms(review.at);
  // In flight: the round the final write-up opened. A round the older code opened early (after the Community
  // write-up, before any final: QA pass 1) is not a send, and the applicant still sends it on.
  const finals = interviews.filter((i) => i.final);
  return !!scoresIn && !!consent && ms(consent.at) >= ms(scoresIn.at) && finals.length > 0 && finals.every((i) => done(i.state));
}

/**
 * Whether the proposal may go to the anchor circle now: undecided, not sent, and the final conversation written up
 * (a role with no final conversation at all: every conversation written up after a shortlist yes).
 */
export function mayGoToCircle(f: TrackFacts): boolean {
  if (f.decided || (f.sentToCircle ?? false) || f.jumpedTo === "agreement") return false;
  const finals = f.interviews.filter((i) => i.final);
  if (finals.length) return finals.every((i) => done(i.state));
  if (f.finalExpected) return false;
  const talks = f.interviews.filter((i) => !i.final);
  return f.shortlist === "yes" && talks.length > 0 && talks.every((i) => done(i.state));
}

/** Where an offline move may go: straight to the decision. The stages between open conversations and ask the applicant for things, each by its own act and letter, so the one-step Move to stays for them. */
export const OFFLINE_TARGETS = ["agreement"] as const satisfies readonly TrackStage[];
export type OfflineTarget = (typeof OFFLINE_TARGETS)[number];

/**
 * The stage an application was moved to offline and not moved back from: the latest `offline_to` step whose round no
 * `offline_undo` step undoes, or null. PURE.
 */
export function jumpedToOf(steps: ReadonlyArray<{ kind: string; subject: string; detail?: unknown }>): TrackStage | null {
  const undone = new Set(steps.filter((s) => s.kind === "offline_undo").map((s) => s.subject));
  const live = steps.filter((s) => s.kind === "offline_to" && !undone.has(s.subject)).sort((a, b) => Number(b.subject) - Number(a.subject))[0];
  const to = (live?.detail as { to?: unknown } | undefined)?.to;
  return typeof to === "string" && (TRACK as readonly string[]).includes(to) ? (to as TrackStage) : null;
}

/** Where the live offline move took the application from (its `from`), or null: the only column a drag back may land on. PURE. */
export function jumpedFromOf(steps: ReadonlyArray<{ kind: string; subject: string; detail?: unknown }>): TrackStage | null {
  const round = liveOfflineRound(steps);
  const from = (steps.find((s) => s.kind === "offline_to" && s.subject === round)?.detail as { from?: unknown } | undefined)?.from;
  return typeof from === "string" && (TRACK as readonly string[]).includes(from) ? (from as TrackStage) : null;
}

/** The next round's number for an offline move (each move and its undo share one). PURE. */
export const nextOfflineRound = (steps: ReadonlyArray<{ kind: string }>): string => String(steps.filter((s) => s.kind === "offline_to").length + 1);

/** The live offline move's round, the one an undo names, or null. PURE. */
export function liveOfflineRound(steps: ReadonlyArray<{ kind: string; subject: string }>): string | null {
  const undone = new Set(steps.filter((s) => s.kind === "offline_undo").map((s) => s.subject));
  const live = steps.filter((s) => s.kind === "offline_to" && !undone.has(s.subject)).sort((a, b) => Number(b.subject) - Number(a.subject))[0];
  return live ? live.subject : null;
}

export interface TrackRoles {
  /** The role that sends first replies (`org.onboarding_role`), by name, or null. */
  welcome: string | null;
  /** The role every reference defaults to, by name, or null. */
  followup: string | null;
  /** The role that makes the final call, by name, or null. */
  finalCall: string | null;
  /** The anchor circle, by its own name, which reviews the proposal at Agreement; null names it "the anchor circle". */
  anchorCircle?: string | null;
  /**
   * The roles that act for the power to place people (the roles carrying it, and the welcoming role beside them), by
   * name: "Operations or Stewards". Null or absent where none can be named, which reads PLACING_POWER_WORDS.
   */
  placing?: string | null;
}

export interface Track {
  stages: Array<{ key: TrackStage; label: string; state: TrackState }>;
  now: TrackStage;
  /** Who acts next, said as a role. Never a person, never a score. */
  who: string;
  /** What happens next, one line. */
  next: string;
  primary: PrimaryAction;
  /** Who that act waits on: the board's colours and "your move" read this, never the words. */
  waits: WaitsOn;
  /** Whose turn the conversation in play is. Null while none is, or it is not known. */
  turn: TalkTurn | null;
  /** Who on our side acts on it: the role holding it, or, while nobody holds that role, whoever can place somebody in it. */
  talk: string | null;
}

const done = (s: string) => s === "scored" || s === "skipped";

/** The power that places people in roles, said the same way everywhere it stands for a role nobody named. */
export const PLACING_POWER_WORDS = "the holders of the power to place people in roles";

/** Where each stage stands, from the facts. Shared by the team's track and the applicant's own page. PURE. */
export function trackStates(f: TrackFacts): { state: Record<TrackStage, TrackState>; now: TrackStage } {
  const talks = f.interviews.filter((i) => !i.final);
  const finals = f.interviews.filter((i) => i.final);
  const firstTalkDone = talks.length === 0 || done(talks[0].state);
  const talksDone = talks.every((i) => done(i.state));
  const followedUp = f.refsGiven && f.references.every((r) => r.followedUp);
  const finalDone = finals.length > 0 && finals.every((i) => done(i.state));
  const no = f.shortlist === "no" || f.reviewStage === "not_invited";
  const yes = f.shortlist === "yes";
  // Our review ends when the first conversation is written up, or sooner when the team has already asked for references.
  const reviewDone = yes && (firstTalkDone || f.refsAsked);
  // THE FINAL CONVERSATION OPENS ONLY BY A PERSON'S ACT (the lead, 27 Nov 2026: "once they have their proposal solid
  // and they passed this step they move to their final conversation"). References and proposal ends when somebody
  // moves the application on, which opens the final conversation; nothing opens it by itself.
  const movedToFinal = finals.some((i) => i.state !== "waiting");
  /** Everything References and proposal asks is in: the moment to move on, never a move by itself. */
  const readyForFinal = reviewDone && talksDone && followedUp;
  // RULING 7 (the lead, 27 Nov 2026): writing up the final conversation neither fixes the proposal nor moves it to
  // Agreement. The applicant refines it, then sends it to the anchor circle (or Ops or the Visionary does): that act
  // ends the Final conversation and begins Agreement.
  const sent = f.sentToCircle ?? finalDone;
  // Straight to the circle, with no conversations: nobody was asked for references, so that stage never happened.
  const straight = sent && !f.interviews.length && !f.refsAsked;

  const state: Record<TrackStage, TrackState> = {
    received: "done",
    review: reviewDone || movedToFinal || sent ? "done" : "now",
    references: no || straight ? "skipped" : movedToFinal || sent ? "done" : reviewDone ? "now" : "later",
    final_interview: no ? "skipped" : sent ? (finals.length ? "done" : "skipped") : movedToFinal ? "now" : "later",
    agreement: no ? "skipped" : f.decided === "adopted" ? "done" : sent ? "now" : "later",
    start: f.decided === "adopted" ? "done" : "later",
  };
  // MOVED ON, DONE OFFLINE: every stage before the one it was moved to reads done, and that one is where it stands,
  // unless the record already stands further on. A "no" is never moved past: it is decided on its page.
  if (f.jumpedTo && !no) {
    const to = TRACK.indexOf(f.jumpedTo);
    if (to > TRACK.indexOf(TRACK.find((k) => state[k] === "now") ?? "agreement") || !TRACK.some((k) => state[k] === "now")) {
      TRACK.forEach((k, i) => {
        if (i < to && (state[k] === "now" || state[k] === "later")) state[k] = "done";
      });
      if (state[f.jumpedTo] !== "done") state[f.jumpedTo] = "now";
    }
  }
  if (f.decided) {
    // Once decided, a stage that never happened reads as skipped. Adopted: they start. Declined or withdrawn: the
    // stage it ended at reads done, and Start never happened.
    const endedAt = TRACK.find((k) => state[k] === "now") ?? "agreement";
    for (const k of TRACK) if (state[k] === "now" || state[k] === "later") state[k] = "skipped";
    if (f.decided === "adopted") {
      state.agreement = "done";
      state.start = "done";
      return { state, now: "start" };
    }
    state[endedAt] = "done";
    return { state, now: endedAt };
  }
  return { state, now: TRACK.find((k) => state[k] === "now") ?? "agreement" };
}

/** Everything References and proposal asks is in, and the final conversation has not opened. */
export function readyForFinalOf(f: TrackFacts): boolean {
  const talks = f.interviews.filter((i) => !i.final);
  const followedUp = f.refsGiven && f.references.every((r) => r.followedUp);
  return f.shortlist === "yes" && talks.every((i) => done(i.state)) && followedUp && !f.interviews.some((i) => i.final && i.state !== "waiting");
}

const WRITE_UP = "write the notes and the scorecard";

/**
 * WHAT HAPPENS NEXT WITH THE CONVERSATION IN PLAY, one sentence for each turn, said to whoever acts. `which` names it:
 * the first (part of our review), the next (beside the references) or the final one.
 */
function talkNext(which: "first" | "next" | "final", turn: TalkTurn, role: string | null, welcome: string | null): string {
  const it = `the ${which} conversation`;
  switch (turn) {
    case "unheld":
      return `Nobody holds ${role ?? "the role this conversation is with"} right now, so nobody can hold ${it}. Seat somebody in it, or move the application on, done offline, from its card.`;
    case "writes": {
      // Only the role that welcomes people and the people who accept proposals can write to an applicant from here.
      const how = welcome && welcome !== role ? `Give your times to ${welcome}, who can write to them,` : "Write to them with times from their card at the Gate,";
      return `The applicant is waiting for times to talk, because ${it} has no booking link. ${how} or add your booking link in your profile settings so they can pick one. Then hold it, and ${WRITE_UP}.`;
    }
    case "opens":
      return `Nothing is booked before this role's review opens. The ${which} conversation follows then: hold it, and ${WRITE_UP}.`;
    case "ahead":
      return `The ${which} conversation is booked. Hold it, then ${WRITE_UP}.`;
    case "held":
      return `The time booked for ${it} has passed. Write the notes and the scorecard, or set a new time if you have not talked yet.`;
    case "books":
      return `The applicant books ${it}${which === "first" ? ", which is part of our review" : which === "final" ? ", a chance for them to connect with the source of this village" : ""}. Hold it, then ${WRITE_UP}.`;
  }
}

/** Who a conversation's turn waits on. */
const TURN_WAITS: Record<TalkTurn, WaitsOn> = { unheld: "team", opens: "day", books: "applicant", writes: "team", ahead: "day", held: "team" };

/**
 * WHERE ONE APPLICATION STANDS, as a track of six stages, with who acts next and the one act that moves it. The
 * reference follow-ups, the applicant's refining of their proposal and the community conversation run side by side in
 * one stage: none waits for the others.
 */
export function trackOf(f: TrackFacts, roles: TrackRoles): Track {
  // The waits line names the role (the lead, 30 Nov 2026): the roles that place people, by name, when the server knows them.
  const placing = roles.placing?.trim() || PLACING_POWER_WORDS;
  const deciders = roles.finalCall ?? placing;
  const { state, now } = trackStates(f);
  const stages = TRACK.map((key) => ({ key, label: TRACK_WORDS[key], state: state[key] }));
  const talks = f.interviews.filter((i) => !i.final);
  const finals = f.interviews.filter((i) => i.final);
  const no = f.shortlist === "no" || f.reviewStage === "not_invited";
  const anchor = roles.anchorCircle ? `The ${roles.anchorCircle}` : "The anchor circle";
  const at = (who: string, next: string, primary: PrimaryAction, waits: WaitsOn = "team"): Track => ({ stages, now, who, next, primary, waits, turn: null, talk: null });
  /** The conversation as the stage's own act: who acts on it follows its turn. `known`: the sentence when no turn is known. */
  const talking = (which: "first" | "next" | "final", talk: TrackFacts["interviews"][number] | undefined, primary: PrimaryAction, holder: string, known: string): Track => {
    const turn = talk?.turn ?? null;
    const who = turn === "books" ? "The applicant" : turn === "unheld" ? placing : holder;
    return { ...at(who, turn ? talkNext(which, turn, talk?.role ?? null, roles.welcome) : known, primary, turn ? TURN_WAITS[turn] : "team"), turn, talk: turn === "unheld" ? placing : (talk?.role ?? null) };
  };

  if (f.decided === "adopted")
    // Start (QA pass 2: "says nobody acts"): the welcoming role welcomes them and is their buddy unless another was picked.
    return at(roles.welcome ?? placing, "Welcome them on their start day and be their buddy for the first week, unless the adoption named another buddy. Their first-week steps are on their profile.", "welcome");
  if (f.decided) return at("Nobody. The decision is made.", "Nothing is left to do here.", "none");
  switch (now) {
    case "review": {
      if (no) return at(deciders, "Not shortlisted. Send the decline with its letter, or reopen by talking it through with the team.", "decide");
      // BEFORE ITS ROLE'S REVIEW OPENS NOTHING WAITS ON THE TEAM (ruling 17: "we review 1-2 weeks after the application
      // deadline"), the rule the reminders already keep. The act stays theirs to take early; it is not due.
      const ours = (who: string, next: string, primary: PrimaryAction): Track => (f.opensAt ? at(who, `This role's review has not opened yet, and nothing is booked before it does. ${next}`, primary, "day") : at(who, next, primary));
      if (f.reviewStage === "review") return ours(placing, "Read the application, then invite the applicant to the conversations or send the not-invited letter.", "review");
      // D1 (the Gate's overseer, 28 Nov 2026): the first reply is its own act. It was "review", a link to a panel that
      // holds only Adopt and Decline, so on the default path the shortlist below was never reached.
      if (f.reviewStage === null && !f.firstReplied) return ours(roles.welcome ?? placing, "Send the applicant a first reply.", "first_reply");
      // REVIEW-FIRST IN STEP WITH THE SIX STAGES (QA pass 2): the invitation opened the first conversation, which is
      // part of Our review, exactly as the applicant's page says. It is held first, then the shortlist answers.
      const first = talks[0];
      const talkFirst = f.shortlist !== null || (f.reviewStage === "invited" && first?.state === "open");
      if (!talkFirst)
        return ours(
          placing,
          f.reviewStage === "invited" ? "Shortlist this application, or say it is not shortlisted. Shortlisting begins References and proposal." : "Shortlist this application, or say it is not shortlisted. Shortlisting opens the first conversation to book.",
          "shortlist",
        );
      return talking("first", first, "conversation", first?.role || placing, `The applicant books the first conversation, which is part of our review. Hold it, then ${WRITE_UP}.`);
    }
    case "references": {
      if (readyForFinalOf(f)) {
        const ready = "The references are followed up and the conversations written up. When the applicant is ready, move the application to the final conversation. They keep refining their proposal.";
        // The move needs a role for the final call, unless the role's own list already holds a final (the door's own
        // rule, server/lib/applicantOnboarding.ts `addFinalConversation`). Without one nobody may press it, so the page
        // says why here, before anyone presses, instead of a dead end that names no reason.
        const blocked = !roles.finalCall && !finals.some((i) => i.state === "waiting");
        return at(deciders, blocked ? `${ready} ${ONBOARDING_WORDS.finalNoRole}` : ready, "add_final");
      }
      // THE NEXT CONVERSATION RUNS BESIDE THE REFERENCES, and its turn is said beside theirs: where the team owes the
      // applicant a time or a write-up, the stage waits on the team as well.
      const talk = talks.find((i) => i.state === "open");
      const turn = talk?.turn ?? null;
      const beside = turn && turn !== "books" ? ` ${talkNext("next", turn, talk?.role ?? null, roles.welcome)}` : "";
      const owed = turn !== null && TURN_WAITS[turn] === "team";
      const withTalk = (t: Track): Track => ({ ...t, turn, talk: turn === "unheld" ? placing : (talk?.role ?? null) });
      if (!f.refsAsked)
        return withTalk(at(placing, `Ask the applicant for references. The letter goes in their language. They refine their proposal ${talk && !beside ? "and book the next conversation meanwhile" : "meanwhile"}.${beside}`, "ask_references"));
      if (!f.refsGiven)
        return withTalk(
          at(
            owed ? `The applicant, and ${turn === "unheld" ? placing : (talk?.role ?? placing)}` : "The applicant",
            `The applicant adds their references${talk && !beside ? ", refines their proposal and books the next conversation" : " and refines their proposal"}, from their status page.${beside}`,
            "wait_applicant",
            owed ? "team" : "applicant",
          ),
        );
      // Every reference followed up and a conversation still to write up: that conversation is all that is left.
      if (talk && f.references.every((r) => r.followedUp)) return talking("next", talk, "conversation", talk.role ?? placing, `The applicant books the next conversation. Hold it, then ${WRITE_UP}.`);
      return withTalk(
        at(
          `${roles.followup ? `${roles.followup} and the other follow-up owners` : "The follow-up owners"}${talk ? ", and the conversation roles" : ""}`,
          `Each owner follows up with their reference and writes notes.${!talk ? "" : beside || (turn === "books" ? " The applicant books the next conversation meanwhile." : " The next conversation goes on alongside.")}`,
          "follow_up",
        ),
      );
    }
    case "final_interview": {
      if (mayGoToCircle(f))
        return at(
          "The applicant",
          `The final conversation is written up. The applicant refines their proposal, then sends it to ${anchor.replace(/^The /, "the ")}. ${roles.welcome ?? "Ops"} or ${deciders} may send it on from here. It is fixed from that moment.`,
          "send_to_circle",
          "applicant",
        );
      const final = finals.find((i) => i.state === "open");
      return talking("final", final, "final_conversation", deciders, `Hold the final conversation, a chance for the applicant to connect with the source of this village, then ${WRITE_UP}. The applicant keeps refining their proposal.`);
    }
    case "agreement":
    default:
      // Moved here offline: the circle's step was done offline too, so the decision is the deciders' own press.
      if (f.jumpedTo === "agreement" && !(f.sentToCircle ?? false)) return at(deciders, "The steps before were done offline. Accept or decline the proposal on its page; the decision letter goes as always.", "decide");
      if (f.offerWaits) return at("The applicant", `The applicant answers our counter-offer on their page. ${anchor} reads their answers next.`, "wait_applicant", "applicant");
      // THE CIRCLE'S ROUND IS OVER, so the decision is the deciders' to press. While it is open, the circle reads.
      switch (f.round ?? "open") {
        case "consented":
          return at(placing, "The circle consented. Accept the proposal, and the letter with their next steps goes to them.", "decide");
        case "objected":
          return at(placing, "Somebody in the circle objected. Read why on the proposal's page, then counter the proposal or talk it through before you decide.", "decide");
        case "lapsed":
          return at(placing, "The circle's two business days passed with no answer. Accept the proposal, counter it, or talk it through with the circle first.", "decide");
        case "no-other-holders":
          return at(placing, "There is nobody else in the circle to ask. Accept the proposal, counter it or decline it.", "decide");
        default:
          // The anchor circle reviews the proposal (QA pass 2: the Visionary was named here).
          return at(anchor, `${anchor} accepts the proposal as it is, or counters it. Counter until both sides agree, then accept it. A placer presses accept or counter on the circle's behalf.`, "decide", "circle");
      }
  }
}

export interface MemberTrackFacts {
  decided: "adopted" | "declined" | "withdrawn" | null;
  refsAsked: boolean;
  refsGiven: boolean;
  references: ReadonlyArray<{ followedUp: boolean }>;
}

/** The stages a member's first-role application walks here: no review or conversations, which its own page holds. */
export const MEMBER_TRACK: readonly TrackStage[] = ["received", "references", "agreement", "start"];

/**
 * WHERE A MEMBER'S FIRST-ROLE APPLICATION STANDS on its references: asked, given, followed up, then the agreement on
 * the application's own page. Who acts is said as a role, never a person, never a score.
 */
export function memberTrackOf(f: MemberTrackFacts, placingRoles: string | null = null): Track {
  const placing = placingRoles?.trim() || PLACING_POWER_WORDS;
  const followedUp = f.refsGiven && f.references.every((r) => r.followedUp);
  const state: Record<TrackStage, TrackState> = {
    received: "done",
    review: "skipped",
    references: followedUp ? "done" : "now",
    final_interview: "skipped",
    agreement: f.decided === "adopted" ? "done" : followedUp ? "now" : "later",
    start: f.decided === "adopted" ? "done" : "later",
  };
  if (f.decided) {
    for (const k of MEMBER_TRACK) if (state[k] === "now" || state[k] === "later") state[k] = "skipped";
    if (f.decided === "adopted") state.agreement = state.start = "done";
    else state.agreement = "done";
  }
  const stages = MEMBER_TRACK.map((key) => ({ key, label: TRACK_WORDS[key], state: state[key] }));
  const at = (now: TrackStage, who: string, next: string, primary: PrimaryAction, waits: WaitsOn = "team"): Track => ({ stages, now, who, next, primary, waits, turn: null, talk: null });
  if (f.decided) return at(f.decided === "adopted" ? "start" : "agreement", "Nobody. The decision is made.", "Nothing is left to do here.", "none");
  if (!f.refsGiven) {
    return f.refsAsked
      ? at("references", "The applicant", "The member adds their references on their application's page.", "wait_applicant", "applicant")
      : at("references", placing, "Ask the member for references. This is their first long-term role.", "ask_references");
  }
  if (!followedUp) return at("references", "The follow-up owners", "Each owner follows up with their reference and writes notes.", "follow_up");
  return at("agreement", "The people who accept this proposal", "Read the follow-up notes, then accept or decline the proposal on this page.", "decide");
}

/** The order of the admin list: by stage, then by the day the application arrived. Never by anything about the person. */
export function byStageThenDate<T extends { stage: TrackStage; confirmedAt: string | null }>(rows: readonly T[]): T[] {
  const at = (r: T) => (r.confirmedAt ? Date.parse(r.confirmedAt) : 0) || 0;
  return [...rows].sort((a, b) => TRACK.indexOf(a.stage) - TRACK.indexOf(b.stage) || at(a) - at(b));
}

// ── Words the admin side draws ──────────────────────────────────────────────

export const ONBOARDING_WORDS = {
  heading: "Where this proposal stands",
  intro: "One stage at a time. People decide every step: nothing here ranks, scores or judges the applicant.",
  whoActs: "Who acts next",
  whatNext: "What happens next",
  stateWords: { done: "Done", now: "Now", later: "Later", skipped: "Skipped" } as Record<TrackState, string>,
  primary: {
    review: "Go to our review",
    first_reply: "Send the first reply",
    shortlist: "Shortlist",
    conversation: "Go to the conversation",
    ask_references: "Ask for references",
    wait_applicant: "Waiting on the applicant",
    follow_up: "Go to the follow-ups",
    add_final: "Move to the final conversation",
    final_conversation: "Go to the final conversation",
    send_to_circle: "Send it to the anchor circle",
    decide: "Go to the decision",
    welcome: "Welcome them",
    none: "Nothing to do",
  } as Record<PrimaryAction, string>,
  /** Said above "Send the first reply", before the press: what it does and who is told (the route's letter, `first_reply`). */
  firstReplyTells: "Emails the applicant that the role that welcomes people has their proposal and will write to book a time. The shortlist opens next.",
  notShortlist: "Not shortlisted",
  shortlisted: "Shortlisted.",
  notShortlisted: "Not shortlisted. The decision stays with the people who decide: decline with its letter when you are ready.",
  shortlistDone: "This proposal already has a shortlist answer.",
  reopened: "Reopened. The shortlist waits for its answer again.",
  reopenNeedsNo: "Only a shortlist answered no can be reopened.",
  reopenShortlist: "Reopen the shortlist",
  shortlistWaitsReview: "Our review comes first: invite the applicant to the conversations before the shortlist.",
  referencesHeading: "References and follow-ups",
  referencesKicker: "Who vouches for them",
  referencesShort: "Private to the team, and deleted with the proposal.",
  whoReads: "Who reads these",
  referencesPrivate: "Personal details of people who never signed up. Only the people who hold this proposal's conversations, the people who place roles and each reference's owner read them. No AI reads them. They are deleted with the proposal.",
  sendToCircle: {
    ask: "Send it to the anchor circle now? The proposal is fixed from that moment.",
    yes: "Send it",
    keep: "Not yet",
    sent: "Sent. The anchor circle has it now.",
    failed: "That did not go through. Try again.",
  },
  startNow: {
    button: "Start them the day they are accepted",
    ask: "Start them the day they are accepted, not on the next season's first all-hands day? Ops decides this.",
    yes: "Start now",
    keep: "Not now",
    chosen: "Ops chose to start now: their roles start the day they are accepted.",
  },
  startNowDone: "Start now is already chosen.",
  referencesAsked: "References were asked for. The applicant adds them from their status page.",
  referencesAskedNow: "Asked. The letter went to the applicant in their language.",
  referencesAskedAlready: "References were already asked for.",
  referencesNeedShortlist: "Shortlist the proposal before asking for references.",
  referencesFirstRoleOnly: "References are asked of a member only for their first long-term role, and this member already holds a role.",
  referencesNone: "No references yet.",
  owner: "Follows up",
  ownerDefault: (role: string) => `${role} (the default)`,
  ownerNobody: "Nobody yet",
  ownerPick: "Pick who follows up",
  ownerRole: "A role",
  ownerMember: "A member",
  ownerSaved: "Saved. They have been told.",
  ownerGive: "Give it to them",
  notes: "Follow-up notes",
  notesSave: "Save my notes",
  notesSaved: "Saved.",
  followedUp: "Followed up",
  notFollowedUp: "Not followed up yet",
  notYours: "Only this reference's follow-up owner writes its notes.",
  claimTaken: "Somebody else is following this one up.",
  claim: "I'll follow up",
  claimed: "It's yours. Add your notes and mark it done.",
  referencesPage: "Open the references page",
  howKnown: "How they know the applicant",
  ally: "Why they might be an ally or partner",
  contact: "How to reach them",
  gatheredHeading: "Gathered for the final call",
  gatheredKicker: "Before the final conversation",
  gatheredShort: (role: string) => `Everything ${role} reads, as written.`,
  gatheredMore: "What this holds",
  decideBelow: "Accept or decline the proposal below.",
  gatheredIntro: (role: string) => `Everything ${role} reads before the final conversation and the decision: each reference's follow-up notes and each conversation's scorecard. Nothing is totalled or ranked.`,
  gatheredHidden: "This view is for the role that makes the final call and the people who decide.",
  scorecardsHidden: "Scorecards open to you once you have added your own.",
  finalAdded: "The final conversation is open. The applicant books it now, and keeps refining their proposal until they send it to the anchor circle.",
  finalExists: "The final conversation is already open or done.",
  finalTalksFirst: "Write up the conversations before it first. Then move the proposal to the final conversation.",
  finalAtReferences: "The final conversation comes once References and proposal is done: the proposal shortlisted, its conversations written up, and each reference given and followed up.",
  finalNoRole: "No role is named for the final call. A founder names it in the village's settings.",
  notAllowed: "This is for the people who review this proposal.",
  notFound: "That proposal is not here.",
  decided: "This proposal has been decided.",
  listHeading: "Proposals by stage",
  listIntro: "Every open proposal, by stage and then by the day it arrived. Nothing here is ranked.",
  listEmpty: "No proposal is waiting.",
  arrivedOn: (day: string) => `Arrived ${day}`,
} as const;

/** The notices this stage sends. Bell only; none carries a name, a contact or a note. */
export const ONBOARDING_NOTICES = {
  referencesIn: (roles: readonly string[]) => `References arrived for an application for ${roles.join(", ") || "a role"}. Claim the ones you will follow up.`,
  ownerTitle: (roles: readonly string[]) => `You follow up with a reference for an application for ${roles.join(", ") || "a role"}`,
  ownerBody: "Open the application to read how to reach them, then write your follow-up notes on the reference.",
  /** To the member, on their own application for a first long-term role. No name or contact rides on it. */
  memberAskedTitle: (roles: readonly string[]) => `References are asked for your application for ${roles.join(", ") || "a role"}`,
  memberAskedBody: "This is your first long-term role with us. Add the people who know your work on your application's page.",
} as const;
