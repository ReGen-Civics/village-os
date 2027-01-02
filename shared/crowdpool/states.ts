/**
 * THE OFFER'S STATES AND WHO MAY MOVE IT (the coordinator's reading C5, kept, with the moves made explicit).
 *
 *   draft -> submitted -> shortlisted | waitlisted | declined
 *   shortlisted -> accepted  (only through "accept all shortlisted offers", R4)
 *   waitlisted  -> accepted  (a steward offers a freed place, in waitlist order)
 *   accepted    -> confirmed (the person, through the email, R4) | lapsed (their window passed)
 *   confirmed   -> delivering (the first delivery is recorded) -> complete
 *   withdrawn, declined, lapsed and complete are endings.
 *
 * NOTHING MOVES ON A TIMER except `accepted -> lapsed`, and only when the village set a confirmation window
 * (clarify Q5). A lapsed place is refilled by a steward's press, never by a job.
 *
 * A waitlisted or declined offer carries a reason (C5; spec "shortlist, waitlist and decline with reasons").
 * Value delivered before a withdrawal stays delivered: tallies read delivery records, never the state alone.
 *
 * ONE WITHDRAWAL RULE (research REC-26): the person withdraws on their own until they confirm; after confirming,
 * a withdrawal is recorded by a steward after a conversation with them.
 *
 * Pure: no clock but the one handed in, no database.
 */
import { OFFER_STATES, type OfferState } from "./model";

/** Who is pressing. `system` is the lapse check alone. */
export type Mover = "person" | "steward" | "system";

/** The moves, by who may make them. Anything absent is refused. */
export const MOVES: Readonly<Record<OfferState, Readonly<Partial<Record<OfferState, readonly Mover[]>>>>> = {
  draft: { submitted: ["person"], withdrawn: ["person"] },
  submitted: { shortlisted: ["steward"], waitlisted: ["steward"], declined: ["steward"], withdrawn: ["person"] },
  shortlisted: { submitted: ["steward"], waitlisted: ["steward"], declined: ["steward"], accepted: ["steward"], withdrawn: ["person"] },
  waitlisted: { shortlisted: ["steward"], declined: ["steward"], accepted: ["steward"], withdrawn: ["person"] },
  declined: {},
  accepted: { confirmed: ["person"], lapsed: ["system"], withdrawn: ["person"] },
  confirmed: { delivering: ["steward", "system"], withdrawn: ["steward"] },
  delivering: { complete: ["steward"], withdrawn: ["steward"] },
  complete: {},
  withdrawn: {},
  lapsed: {},
};

export const ENDINGS: readonly OfferState[] = ["declined", "complete", "withdrawn", "lapsed"];

/** A move to one of these states must carry a reason. */
export const REASON_REQUIRED: readonly OfferState[] = ["waitlisted", "declined"];

export type MoveVerdict = { ok: true } | { ok: false; code: "UNKNOWN_STATE" | "NOT_A_MOVE" | "NOT_YOURS" | "REASON_REQUIRED" };

export function canMove(from: OfferState, to: OfferState, mover: Mover, reason?: string | null): MoveVerdict {
  if (!(OFFER_STATES as readonly string[]).includes(from) || !(OFFER_STATES as readonly string[]).includes(to)) return { ok: false, code: "UNKNOWN_STATE" };
  const who = MOVES[from][to];
  if (!who) return { ok: false, code: "NOT_A_MOVE" };
  if (!who.includes(mover)) return { ok: false, code: "NOT_YOURS" };
  if (REASON_REQUIRED.includes(to) && !(typeof reason === "string" && reason.trim() !== "")) return { ok: false, code: "REASON_REQUIRED" };
  return { ok: true };
}

/**
 * THE TIERS the tally counts (R29 item 7, superseding C6): each holds the offers that reached it and have not ended.
 * They nest (confirmed offers were shortlisted, shortlisted ones were offered), which is why the numbers are shown
 * apart and NEVER SUMMED.
 * Delivered is not a tier of states: it is the sum of delivery records, whatever state the offer is in now.
 */
export const TIER_STATES = {
  /** Every offer sent and not ended (R29 item 7), the waitlist included. */
  offered: ["submitted", "shortlisted", "waitlisted", "accepted", "confirmed", "delivering", "complete"],
  shortlisted: ["shortlisted", "accepted", "confirmed", "delivering", "complete"],
  confirmed: ["confirmed", "delivering", "complete"],
} as const satisfies Record<string, readonly OfferState[]>;

export type Tier = keyof typeof TIER_STATES;

export function inTier(state: OfferState, tier: Tier): boolean {
  return (TIER_STATES[tier] as readonly OfferState[]).includes(state);
}

/** Whether an accepted offer's window has passed. Null window: never. */
export function lapseDue(acceptedAt: Date, windowDays: number | null, now: Date): boolean {
  if (windowDays === null || !Number.isFinite(windowDays) || windowDays <= 0) return false;
  return now.getTime() - acceptedAt.getTime() >= windowDays * 86_400_000;
}

/** When a window closes, for the email and the room. Null window: never. */
export function confirmBy(acceptedAt: Date, windowDays: number | null): Date | null {
  if (windowDays === null || !Number.isFinite(windowDays) || windowDays <= 0) return null;
  return new Date(acceptedAt.getTime() + windowDays * 86_400_000);
}

/**
 * Whether the campaign still takes offers on `today` (YYYY-MM-DD in the village's zone): until its close date,
 * or its one announced extension (clarify Q22). No date set: open. Offers already in take their course.
 */
export function takesOffersOn(settings: { closesOn: string | null; extendedTo: string | null }, today: string): boolean {
  const last = settings.extendedTo ?? settings.closesOn;
  return last === null || today <= last;
}

/** Whether the person may still change the offer itself in place (research REC-18): until it is shortlisted. */
export function canEditCore(state: OfferState): boolean {
  return state === "draft" || state === "submitted";
}

/**
 * The changes a steward may make after acceptance that need the person's yes again, shown old and new with "keep
 * my offer" and "withdraw" (research REC-32). Anything else, a date extension or the campaign's story, asks nothing.
 */
export const RECONFIRM_CHANGES = ["lot-minimum", "lot-category", "role-terms", "delivery-dates"] as const;
export type ReconfirmChange = (typeof RECONFIRM_CHANGES)[number];

// ── Delivery over years (research REC-34, REC-35, REC-36) ───────────────────

/**
 * Where one scheduled delivery of a part stands. The person may say it is delivered; a steward (or the team that
 * received it) confirms it, and only a confirmed delivery issues anything; one whose units wait on a hold reads
 * `held` (R35). Behind starts a conversation and
 * changes nothing else: no seat, token or lot moves because of it.
 * `ended` (K63): the person left after confirming, so what was not confirmed by then never falls due.
 */
export type DeliveryState = "upcoming" | "due" | "behind" | "delivered" | "confirmed" | "held" | "paused" | "ended";

export interface DeliveryFacts {
  /** YYYY-MM-DD the delivery falls due, in the village's zone. */
  dueOn: string;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
  /** Confirmed, and its units wait on a hold (R35: the village's legal switch for cash is off). */
  issueHeld?: boolean;
  /** K63: the offer was withdrawn after its person confirmed it: they left. */
  offerLeft?: boolean;
}

/**
 * A calendar day written YYYY-MM-DD that exists and reads back as itself (ADV on v1.2.2): 2045-13-45 is no day, and
 * 2027-02-30 is refused, never read as 2 March.
 */
export function isCalendarDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === day;
}

/** Whole days from one calendar day to another (UTC arithmetic on the dates alone). NaN unless both are real days. */
export function daysBetween(fromDay: string, toDay: string): number {
  if (!isCalendarDay(fromDay) || !isCalendarDay(toDay)) return Number.NaN;
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000);
}

export function deliveryState(d: DeliveryFacts, today: string, behindAfterDays: number | null): DeliveryState {
  if (d.confirmed) return d.issueHeld === true ? "held" : "confirmed";
  if (d.offerLeft === true) return "ended";
  if (d.saidDelivered) return "delivered";
  if (d.paused) return "paused";
  const late = daysBetween(d.dueOn, today);
  // A due day that does not exist is never quietly on time: the steward sees it as behind.
  if (!Number.isFinite(late)) return "behind";
  if (late < 0) return "upcoming";
  if (behindAfterDays !== null && Number.isFinite(behindAfterDays) && behindAfterDays >= 0 && late > behindAfterDays) return "behind";
  return "due";
}

export type OpenVerdict = { ok: true } | { ok: false; code: "APPROVALS_MISSING" | "CAMPAIGN_CLOSED" };

/** The plain words for each, which the client also says in the reader's language. */
export const OPEN_REFUSAL_WORDS: Record<"APPROVALS_MISSING" | "CAMPAIGN_CLOSED", string> = {
  APPROVALS_MISSING: "Offers open once the village has recorded that its approvals are in place.",
  CAMPAIGN_CLOSED: "This campaign has closed to new offers.",
};

/** Zero-width and invisible characters a text can hide behind (K12). */
const INVISIBLE = /[\u00AD\u180E\u200B-\u200F\u2028-\u202F\u205F-\u206F\uFEFF]/g;
/**
 * Every Unicode default-ignorable code point (Hangul fillers, variation selectors, tag characters, the combining
 * grapheme joiner and the like), every control and format character (ADV on v1.2.3: U+0001, U+FFF9, U+13430), and
 * the Braille blank (ADV on v1.2.2). An emoji joined with ZWJ keeps its visible base characters. Built from a string so the compiler's older
 * target accepts it; every runtime this ships to reads Unicode property escapes.
 */
const IGNORABLE = new RegExp("[\\p{Default_Ignorable_Code_Point}\\p{Cc}\\p{Cf}\\u2800\\u303F\\u{1D159}]", "gu");

/** A text with every invisible character and every space removed: empty means nothing a person can read (K12). */
export function visibleText(text: unknown): string {
  return typeof text === "string" ? text.replace(INVISIBLE, "").replace(IGNORABLE, "").replace(/\s+/g, "") : "";
}

/** A time as an instant in milliseconds, or null when it is not one. Times compare as instants, never as text (K12). */
export function instantOf(iso: string | null | undefined): number | null {
  if (typeof iso !== "string" || iso.trim() === "") return null;
  // The day in it must exist: 2027-02-30T10:00Z is no instant, never 2 March.
  const day = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (day && !isCalendarDay(day[1])) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Earlier first; a missing or unreadable time comes after every real one. 0 when equal. */
export function instantOrder(a: string | null | undefined, b: string | null | undefined): number {
  const x = instantOf(a);
  const y = instantOf(b);
  if (x !== null && y !== null) return x - y;
  if (x !== null) return -1;
  if (y !== null) return 1;
  return 0;
}

/**
 * Whether an approvals record is explicit (K12): an account, a readable time, `approved` exactly true and a note
 * with visible words. An empty object, blank fields or the word "no" open nothing.
 */
export function approvalsValid(a: unknown): boolean {
  if (!a || typeof a !== "object" || Array.isArray(a)) return false;
  const r = a as Record<string, unknown>;
  return typeof r.recordedBy === "string" && visibleText(r.recordedBy) !== ""
    && instantOf(r.recordedAt as string) !== null
    && r.approved === true
    && visibleText(r.note) !== "";
}

/**
 * Whether the campaign takes offers on `today`: only once an explicit approvals record exists (R33, K12), and
 * through its close date or its one extension (clarify Q22).
 */
export function offersOpen(settings: { approvals: unknown; closesOn: string | null; extendedTo: string | null }, today: string): OpenVerdict {
  if (!approvalsValid(settings.approvals)) return { ok: false, code: "APPROVALS_MISSING" };
  if (!takesOffersOn(settings, today)) return { ok: false, code: "CAMPAIGN_CLOSED" };
  return { ok: true };
}

/**
 * An offer's place in line after its maker edits it (X13, confirmed by Rye in R42: "New place in line"): an edit
 * within the same category, or to one with a lower or equal minimum, keeps the place it had; a move to a category
 * with a HIGHER minimum takes a new place, from the moment the offer first meets that category's minimum
 * (`nowIso` when it meets it with this edit, null until it does).
 */
export function commitAfterEdit(
  before: { categoryId: string | null; committedAt: string | null },
  after: { categoryId: string | null; meetsMinimum: boolean },
  minimumOf: (categoryId: string) => number | null,
  nowIso: string,
): string | null {
  // Leaving every category: the old place in line no longer matters, and a later return takes a new one.
  if (after.categoryId === null) return before.committedAt;
  if (before.categoryId === after.categoryId) return before.committedAt;
  if (before.categoryId !== null) {
    const was = minimumOf(before.categoryId);
    const now = minimumOf(after.categoryId);
    if (was !== null && now !== null && now <= was) return before.committedAt;
  }
  // Into a dearer category, or into one for the first time (ADV on v1.2.2): a new place, from now if it meets it.
  return after.meetsMinimum ? nowIso : null;
}
