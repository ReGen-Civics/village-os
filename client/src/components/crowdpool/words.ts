/**
 * THE CO-FOUNDER'S WORDS (lane MEMBER): every sentence the crowdpool pages say about a rule, a state or a door,
 * keyed by the contract's own unions, so a code the contract adds fails the compiler here until it has words
 * (plan.md section 8; CLAUDE.md "a hand-kept map typed Record<string, T> is a promise nobody checks").
 *
 * Copy follows research.md section 13 in the platform's neutral voice: no village's name, figure or currency. A
 * village's own disclaimer, when it wrote one, arrives with the campaign and wins over the default here.
 *
 * "Seat" is never a noun in member copy (check-voice's SEAT_RULE, Rye 2026-10-21: a seat is a role). A campaign
 * run by seats (`mode: "seats"`) is therefore worded as PLACES in the village, and a lot keeps its own word.
 */
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import type { CeilingPeriod } from "@shared/roleCardSections";
import { PLATFORM_ACKNOWLEDGEMENT, PLATFORM_DISCLAIMER, ROUTE_CODES, type RouteCode } from "./routeCodes";
import type { LeaseNoteCode, LeaseState } from "./api";
import { MIN_ROLE_COMMITMENT_PCT, liveLots, lotMinimumMinor, type CampaignSettings, type Lot, type LotCategory, type NameRefusal, type CampaignMode, type CampaignStatus, type DeliveryState, type OfferState, type PartKind, type RefusalCode, type SeatKind, type ShortlistVerdict } from "@shared/crowdpool";

/** The figures a refusal's sentence may name, already formatted for the reader. */
export interface RefusalFacts {
  mode: CampaignMode;
  /** The value the offer still lacks, formatted. */
  gap: string;
  /** The place's minimum, formatted. */
  minimum: string;
  /** The least cash with a place, and how much more is needed, formatted. */
  minCash: string;
  cashGap: string;
  maxYears: number;
  minRoleYears: number;
  /** The role's least commitment in percent, when the refusal is about one role. */
  roleMin: number | null;
  /** R55: whether every role on the offer stands at its person's own figure, so more years or commitment add nothing. */
  rolesByFigure?: boolean;
}

export interface RefusalWords {
  /** What is wrong, said once. */
  says: MessageDescriptor;
  /** What to do about it. */
  next: MessageDescriptor;
}

export function refusalWords(code: RefusalCode, f: RefusalFacts): RefusalWords {
  const lots = f.mode === "lots";
  const table: Record<RefusalCode, RefusalWords> = {
    APPROVALS_MISSING: {
      says: msg({ message: "The village has not yet recorded the approvals this campaign needs, so it cannot take offers yet.", context: "crowdpool offer: refusal, approvals not recorded, R33" }),
      next: msg({ message: "Your offer stays saved here. Send it once the campaign opens.", context: "crowdpool offer: next step, the campaign's settings are blank" }),
    },
    SETTINGS_INCOMPLETE: {
      says: msg({ message: "The village is still setting up this campaign, so it cannot take offers yet.", context: "crowdpool offer: refusal, the campaign's settings are blank" }),
      next: msg({ message: "Your offer stays saved here. Send it once the campaign opens.", context: "crowdpool offer: next step, the campaign's settings are blank" }),
    },
    PLACE_WRONG_MODE: {
      says: lots
        ? msg({ message: "This campaign gives out lots, and your offer asks for another kind of place.", context: "crowdpool offer: refusal, wrong kind of place, campaign by lots" })
        : msg({ message: "This campaign gives out places in the village, and your offer asks for a lot.", context: "crowdpool offer: refusal, wrong kind of place, campaign by places" }),
      next: msg({ message: "Choose your place again from this campaign's list.", context: "crowdpool offer: next step, wrong kind of place" }),
    },
    UNKNOWN_CATEGORY: {
      says: msg({ message: "The category you chose is no longer in this campaign.", context: "crowdpool offer: refusal, unknown lot category" }),
      next: msg({ message: "Choose a category from the list.", context: "crowdpool offer: next step, unknown lot category" }),
    },
    UNKNOWN_LOT: {
      says: msg({ message: "One of the lots you ranked is outside your category.", context: "crowdpool offer: refusal, a ranked lot is not in the category" }),
      next: msg({ message: "Take it off your list, or choose lots from your category.", context: "crowdpool offer: next step, a ranked lot is not in the category" }),
    },
    TOO_MANY_PREFERENCES: {
      says: msg({ message: "You can rank up to three lots, each one once.", context: "crowdpool offer: refusal, too many ranked lots" }),
      next: msg({ message: "Take a lot off your list.", context: "crowdpool offer: next step, too many ranked lots" }),
    },
    CASH_ONLY: {
      says: msg({ message: "Every co-founder brings a role. Add one to send this offer. To put in cash alone, use the investor route.", context: "crowdpool offer: the cash-only door, research section 13" }),
      next: msg({ message: "Add a role, or go to the investor route.", context: "crowdpool offer: next step, cash only" }),
    },
    CASH_NEEDS_ROLE: {
      says: msg({ message: "Cash comes with a role here. Add a role to bring cash, or use the investor route for cash alone.", context: "crowdpool offer: refusal, cash with no role on an offer taking no place, K7 and R40" }),
      next: msg({ message: "Add a role, or go to the investor route.", context: "crowdpool offer: next step, cash only" }),
    },
    NO_ROLE: {
      says: msg({ message: "Every co-founder takes a role. It is how you help build the village.", context: "crowdpool offer: refusal, no role" }),
      next: msg({ message: "Add a role to your offer.", context: "crowdpool offer: next step, no role" }),
    },
    EMPTY_OFFER: {
      says: msg({ message: "Your offer has nothing in it yet.", context: "crowdpool offer: refusal, empty offer" }),
      next: msg({ message: "Start with a role, then add anything else you can bring.", context: "crowdpool offer: next step, empty offer" }),
    },
    NO_HOLDERS: {
      says: msg({ message: "Your offer names nobody to hold its role.", context: "crowdpool offer: refusal, nobody holds the role" }),
      next: msg({ message: "Add yourself, or a member of your household or organisation.", context: "crowdpool offer: next step, nobody holds the role" }),
    },
    ROLE_HOLDER_UNKNOWN: {
      says: msg({ message: "A role is held by someone who is no longer on this offer.", context: "crowdpool offer: refusal, the role's holder is not on the offer" }),
      next: msg({ message: "Choose who holds it from the people on this offer.", context: "crowdpool offer: next step, the role's holder is not on the offer" }),
    },
    ROLE_TOO_SHORT: {
      says: msg({ message: `${plural(f.minRoleYears, { one: "A role runs for at least # year.", other: "A role runs for at least # years." })}`, context: "crowdpool offer: refusal, the role is offered for too few years" }),
      next: msg({ message: "Add years to the role.", context: "crowdpool offer: next step, the role is offered for too few years" }),
    },
    ROLE_BELOW_CARD_MINIMUM: {
      says: msg({ message: `This role asks at least ${f.roleMin ?? 0}% of your time and attention.`, context: "crowdpool offer: refusal, commitment under the role card's minimum" }),
      next: msg({ message: `Move your commitment up to ${f.roleMin ?? 0}% or more.`, context: "crowdpool offer: next step, commitment under the role card's minimum" }),
    },
    PART_TOO_LONG: {
      says: msg({ message: `Everything you bring arrives within ${f.maxYears} years, and no payment date is already past.`, context: "crowdpool offer: refusal, a part takes longer than the most years or has a date already past, v1.2.2" }),
      next: msg({ message: `Set this part to ${f.maxYears} years or fewer, with every date from today on.`, context: "crowdpool offer: next step, a part takes longer than the most years or has a date already past, v1.2.2" }),
    },
    ROLE_TOO_SMALL: {
      says: msg({ message: `A role takes at least ${MIN_ROLE_COMMITMENT_PCT}% of your time and attention.`, context: "crowdpool offer: refusal, a role under the least commitment any role takes, K12" }),
      next: msg({ message: `Move your commitment up to ${MIN_ROLE_COMMITMENT_PCT}% or more.`, context: "crowdpool offer: next step, a role under the least commitment any role takes, K12" }),
    },
    VALUE_ABOVE_CAP: {
      says: msg({ message: "One part is worth more than any single part can be recorded at.", context: "crowdpool offer: refusal, a part above the platform's cap on one part, K10" }),
      next: msg({ message: "Check that part's amount, or split it into smaller parts.", context: "crowdpool offer: next step, a part above the platform's cap on one part, K10" }),
    },
    VALUE_NOT_AGREED: {
      says: msg({ message: "A steward has not yet valued every part of this offer.", context: "crowdpool offer: refusal, a part awaits a steward's valuation, K19" }),
      next: msg({ message: "The stewards value each part before they shortlist an offer. You need do nothing.", context: "crowdpool offer: next step, a part awaits a steward's valuation, K19" }),
    },
    HOLDER_UNVERIFIED: {
      says: msg({ message: "Someone named on this offer has not confirmed their address yet.", context: "crowdpool offer: refusal, a person named has not confirmed, K16" }),
      next: msg({ message: "We email them as soon as your offer saves. The stewards can shortlist your offer once everyone named has confirmed from that email.", context: "crowdpool offer: next step, a person named has not confirmed, the stewards wait, K16" }),
    },
    // K33 (v1.2.12): someone named with no account and no address gets no letter and could never confirm, so Send
    // waits. Said once however many people it names (`shownRefusals` keeps one per code).
    HOLDER_UNREACHABLE: {
      says: msg({ message: "Someone named on your offer has no email address yet, so we cannot ask them to confirm.", context: "crowdpool offer: refusal, a named person with no address, K33 b" }),
      next: msg({ message: "Add an email address for each person you name, or take them off the offer.", context: "crowdpool offer: next step, a named person with no address, K33 b" }),
    },
    VALUE_BELOW_MINIMUM: {
      says: lots
        ? msg({ message: `Your offer is ${f.gap} short of your lot's minimum of ${f.minimum}.`, context: "crowdpool offer: refusal, under the lot's minimum" })
        : msg({ message: `Your offer is ${f.gap} short of the minimum of ${f.minimum} for a place.`, context: "crowdpool offer: refusal, under the place's minimum" }),
      next: f.rolesByFigure
        ? msg({ message: "Add another part, or look again at what you think your role is worth.", context: "crowdpool offer: next step, under the minimum with a role at the person's own figure, R55" })
        : msg({ message: "Add years to your role, raise your commitment, or add another part.", context: "crowdpool offer: next step, under the minimum" }),
    },
    CASH_BELOW_MINIMUM: {
      says: msg({ message: `This campaign asks at least ${f.minCash} in cash with each place.`, context: "crowdpool offer: refusal, under the minimum cash" }),
      next: msg({ message: `Add ${f.cashGap} more cash.`, context: "crowdpool offer: next step, under the minimum cash" }),
    },
    BAD_PART: {
      says: msg({ message: "One of the amounts or dates in your offer is not one we can read.", context: "crowdpool offer: refusal, a malformed amount or date" }),
      next: msg({ message: "Check each part's amount, and that the payment dates add up to the cash.", context: "crowdpool offer: next step, a malformed amount or date" }),
    },
  };
  return table[code];
}

export function partKindWord(i18n: I18n, kind: PartKind): string {
  const words: Record<PartKind, MessageDescriptor> = {
    role: msg({ message: "Role", context: "crowdpool offer: a part's kind" }),
    cash: msg({ message: "Cash", context: "crowdpool offer: a part's kind" }),
    equipment: msg({ message: "Equipment", context: "crowdpool offer: a part's kind" }),
    land: msg({ message: "Land", context: "crowdpool offer: a part's kind" }),
    materials: msg({ message: "Materials", context: "crowdpool offer: a part's kind" }),
    connections: msg({ message: "Connections", context: "crowdpool offer: a part's kind" }),
    knowledge: msg({ message: "Know-how", context: "crowdpool offer: a part's kind" }),
    other: msg({ message: "Something else", context: "crowdpool offer: a part's kind" }),
  };
  return i18n._(words[kind]);
}

export function seatKindWord(i18n: I18n, kind: SeatKind): { title: string; line: string } {
  const words: Record<SeatKind, { title: MessageDescriptor; line: MessageDescriptor }> = {
    person: {
      title: msg({ message: "Just me", context: "crowdpool offer: who offers, a person" }),
      line: msg({ message: "You hold the role and bring the rest yourself.", context: "crowdpool offer: who offers, a person" }),
    },
    household: {
      title: msg({ message: "My household", context: "crowdpool offer: who offers, a household" }),
      line: msg({ message: "You meet the minimum together. At least one of you takes a role, and anyone may.", context: "crowdpool offer: who offers, a household" }),
    },
    organisation: {
      title: msg({ message: "An organisation", context: "crowdpool offer: who offers, an organisation" }),
      line: msg({ message: "A named person from the organisation holds the role.", context: "crowdpool offer: who offers, an organisation" }),
    },
  };
  const w = words[kind];
  return { title: i18n._(w.title), line: i18n._(w.line) };
}

/** Where an offer stands and what happens next, in the person's words (research REC-27). */
export function offerStateWords(i18n: I18n, state: OfferState): { title: string; next: string } {
  const words: Record<OfferState, { title: MessageDescriptor; next: MessageDescriptor }> = {
    draft: {
      title: msg({ message: "Not sent yet", context: "crowdpool offer state: draft" }),
      next: msg({ message: "Your offer saves itself as you build it. Send it when it is ready.", context: "crowdpool offer state: draft, what next" }),
    },
    submitted: {
      title: msg({ message: "Sent, waiting for the stewards", context: "crowdpool offer state: submitted" }),
      next: msg({ message: "You can still change or withdraw it until the stewards shortlist it.", context: "crowdpool offer state: submitted, what next" }),
    },
    shortlisted: {
      title: msg({ message: "Shortlisted", context: "crowdpool offer state: shortlisted" }),
      next: msg({ message: "Your offer is held while the village gathers the rest. When the shortlist reaches the village's minimums, the stewards accept every shortlisted offer together and we email you to confirm. Nothing is asked of you before then.", context: "crowdpool offer state: shortlisted, what next" }),
    },
    waitlisted: {
      title: msg({ message: "On the waitlist", context: "crowdpool offer state: waitlisted" }),
      next: msg({ message: "If a place opens, we email you and you have time to confirm. You can withdraw at any time.", context: "crowdpool offer state: waitlisted, what next" }),
    },
    declined: {
      title: msg({ message: "Not accepted this round", context: "crowdpool offer state: declined" }),
      next: msg({ message: "Nothing you offered has been taken or recorded. Reply to the stewards' email to talk it through.", context: "crowdpool offer state: declined, what next" }),
    },
    accepted: {
      title: msg({ message: "Accepted: please confirm", context: "crowdpool offer state: accepted" }),
      next: msg({ message: "Confirm your place by the date below. If we do not hear from you by then, the place goes to the next person on the waitlist.", context: "crowdpool offer state: accepted, what next" }),
    },
    confirmed: {
      title: msg({ message: "Confirmed: you are a co-founder", context: "crowdpool offer state: confirmed" }),
      next: msg({ message: "Your delivery plan starts now. Each part counts when it is delivered and a steward confirms it.", context: "crowdpool offer state: confirmed, what next" }),
    },
    delivering: {
      title: msg({ message: "Delivering", context: "crowdpool offer state: delivering" }),
      next: msg({ message: "Each part counts when it is delivered and a steward confirms it.", context: "crowdpool offer state: delivering, what next" }),
    },
    complete: {
      title: msg({ message: "Complete", context: "crowdpool offer state: complete" }),
      next: msg({ message: "Everything you offered has been delivered. Thank you.", context: "crowdpool offer state: complete, what next" }),
    },
    withdrawn: {
      title: msg({ message: "Withdrawn", context: "crowdpool offer state: withdrawn" }),
      next: msg({ message: "Anything you already delivered keeps what it earned.", context: "crowdpool offer state: withdrawn, what next" }),
    },
    lapsed: {
      title: msg({ message: "Not confirmed in time", context: "crowdpool offer state: lapsed" }),
      next: msg({ message: "The place went to the next person on the waitlist. Your offer is still saved, and you can make a new offer from it.", context: "crowdpool offer state: lapsed, what next" }),
    },
  };
  const w = words[state];
  return { title: i18n._(w.title), next: i18n._(w.next) };
}

export function deliveryStateWord(i18n: I18n, state: DeliveryState): string {
  const words: Record<DeliveryState, MessageDescriptor> = {
    upcoming: msg({ message: "Upcoming", context: "crowdpool delivery state" }),
    due: msg({ message: "Due", context: "crowdpool delivery state" }),
    behind: msg({ message: "Time to check in", context: "crowdpool delivery state: past the behind point, research REC-35" }),
    delivered: msg({ message: "You said it is delivered", context: "crowdpool delivery state" }),
    confirmed: msg({ message: "Delivered and confirmed", context: "crowdpool delivery state" }),
    held: msg({ message: "Arrived and confirmed", context: "crowdpool delivery state: confirmed cash whose units wait on the village's switch, R35" }),
    paused: msg({ message: "Paused", context: "crowdpool delivery state" }),
    ended: msg({ message: "Ended when you left", context: "crowdpool delivery state: not confirmed when the person left, K63" }),
  };
  return i18n._(words[state]);
}

/**
 * Where a recorded payment stands between the stewards' record and its units: waiting for the person's own yes, then
 * for the second key. Null for every other delivery, which keeps its own state word. The second stage claims only
 * what the row shows (a record that waits), never that a yes was said. PURE.
 */
export type RecordedStage = "awaiting-yes" | "awaiting-second-key";
type RecordedRow = { issued: boolean; held: boolean; holds: readonly string[]; moneyIn?: { awaitingYes: boolean } | null };
export const recordedStage = (d: RecordedRow): RecordedStage | null =>
  d.issued || d.held ? null : d.moneyIn?.awaitingYes ? "awaiting-yes" : d.holds.includes("awaiting-money-in") ? "awaiting-second-key" : null;

/** A delivery's state in words: a recorded payment by where it stands (`recordedStage`), every other by its state. */
export function deliveryWord(i18n: I18n, state: DeliveryState, d: RecordedRow): string {
  const stage = recordedStage(d);
  return stage === "awaiting-yes"
    ? i18n._(msg({ message: "Recorded by the stewards, waiting for your yes", context: "crowdpool delivery state: a payment the stewards recorded, before the person's own yes" }))
    : stage
      ? i18n._(msg({ message: "Recorded, waiting for the stewards' second key", context: "crowdpool delivery state: a recorded payment, before the second key" }))
      : deliveryStateWord(i18n, state);
}

export function campaignStatusWord(i18n: I18n, status: CampaignStatus): string {
  const words: Record<CampaignStatus, MessageDescriptor> = {
    open: msg({ message: "Taking offers", context: "crowdpool campaign status" }),
    accepting: msg({ message: "Confirming co-founders", context: "crowdpool campaign status" }),
    closed: msg({ message: "Closed", context: "crowdpool campaign status" }),
  };
  return i18n._(words[status]);
}

/**
 * The co-founder line (R16, R28, R29 item 8). `body` is the disclaimer's platform default, the same words ENGINE sends
 * when the village wrote none; a village's own words replace it. `lead` is R28's own point, that every co-founder
 * gives time through a role, and it opens the pop-up whatever the disclaimer says. `atSend` repeats the line at Send.
 */
export function cofounderLine(i18n: I18n): { heading: string; lead: string; body: string; atSend: string } {
  return {
    heading: i18n._(msg({ message: "This is for co-founders", context: "crowdpool co-founder pop-up: heading" })),
    lead: i18n._(
      msg({
        message: "Co-founders bring value of every kind, and each one gives some of their own time through a role, so everyone helps make the village happen.",
        context: "crowdpool co-founder pop-up: R28, a minimum of one's own time through a role",
      }),
    ),
    body: i18n._(
      msg({
        message: "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route.",
        context: "crowdpool co-founder line: the platform's default, R16",
      }),
    ),
    atSend: i18n._(
      msg({
        message: "You are joining as a co-founder. If you meant to invest, the investor route is the place for that.",
        context: "crowdpool co-founder line at Send, research section 13",
      }),
    ),
  };
}

/**
 * The crowdpool's gate (R32), the platform's words when the village has written none. Rye, 12 Dec 2026: "acknowledge
 * that this isn't an investment vehicle with passive upside but rather a co-founder opportunity where you're going to
 * be part of the mission of making it succeed and sharing in the benefits of our success", said here without the
 * contrast framing the house voice forbids. Counsel's question 9 asks about "sharing in the benefits"; a village
 * writes its own words, versioned, and those win.
 */
/**
 * The version of the platform's gate words below. Change the words, change this id, and everyone is asked again: the
 * text is ONE translatable message so that a change (counsel's question 9 may ask for one) is one edit. A village's own
 * words carry the server's version instead.
 */
export const GATE_WORDS_VERSION = "platform-2026-12-12";

export function gateWords(i18n: I18n): { heading: string; text: string; tick: string; acknowledge: string } {
  return {
    heading: i18n._(msg({ message: "Before you go in", context: "crowdpool gate: heading, R32" })),
    text: i18n._(
      msg({
        message: "Crowdpooling is a co-founder opportunity. You join the mission of making the village succeed, through your own time in a role and everything else you bring, and you share in the benefits of its success. It is no investment with passive upside: if you want to invest, please use the investor route.",
        context: "crowdpool gate: the platform's words to acknowledge, R32",
      }),
    ),
    tick: i18n._(msg({ message: "I have read this. I am joining as a co-founder, and I understand this is no investment.", context: "crowdpool gate: the explicit tick, R32" })),
    acknowledge: i18n._(msg({ message: "Go in as a co-founder", context: "crowdpool gate: the acknowledgement button, R32" })),
  };
}

/**
 * The rule for who gets which lot, shown before the picker (R27, R29 item 2): first come, first served by default; a
 * village may give lots out by its stewards' published criteria instead (the campaign's `lotAssignment`).
 */
export function lotRuleWords(i18n: I18n, how: { rule: string; criteria: string | null } = { rule: "first-come", criteria: null }): { rule: string; promise: string } {
  const criteria = how.criteria?.trim() ?? "";
  const rule =
    how.rule === "steward"
      ? criteria
        ? i18n._(msg({ message: `The stewards give out lots by the village's published criteria: ${criteria}`, context: "crowdpool offer: how lots are given out, by the stewards' criteria" }))
        : i18n._(msg({ message: "The stewards give out lots by criteria the village publishes.", context: "crowdpool offer: how lots are given out, by the stewards, no criteria written yet" }))
      : i18n._(
          msg({
            message: "Lots go first come, first served. When offers close, the earliest offer to reach its minimum gets its highest choice still free, then the next, and so on.",
            context: "crowdpool offer: how lots are given out, before the lot picker",
          }),
        );
  return {
    rule,
    promise: i18n._(
      msg({
        message: "Your choices are read in the order you rank them. They are wishes, and the lot you get is confirmed when the stewards shortlist your offer.",
        context: "crowdpool offer: what ranking a lot promises",
      }),
    ),
  };
}

/** ENGINE's own answers beside the contract's refusal codes, each a sentence with what to do. */
/**
 * K36 a: the sentence each of the contract's checks says when the confirm waits on it with nothing listed: the route
 * code's own words (ENGINE 9546d8fe answers the yes with these codes) and the wait's, one message each.
 */
const CONFIRM_WAIT_SAYS = {
  VALUE_NOT_AGREED: msg({ message: "A steward still needs to value a part of your offer before you can confirm.", context: "crowdpool status: the confirm waits for a valuation, K36 a" }),
  VALUE_ABOVE_CAP: msg({ message: "A part of your offer is valued above the most one part can be recorded at, so you cannot confirm yet.", context: "crowdpool status: the confirm waits, a part above the cap, K36 a" }),
  BAD_PART: msg({ message: "One of the amounts or dates in your offer is not one we can read, so you cannot confirm yet.", context: "crowdpool status: the confirm waits, a malformed amount or date, K36 a" }),
  HOLDER_UNVERIFIED: msg({ message: "Someone named on your offer still needs to confirm their address before you can confirm.", context: "crowdpool status: the confirm waits for a person named, K36 a" }),
  VALUE_BELOW_MINIMUM: msg({ message: "The values agreed for your offer do not reach your place's minimum, so you cannot confirm yet.", context: "crowdpool status: the confirm waits, under the minimum, no figure, K36 a" }),
} satisfies Record<ConfirmWaitCode, MessageDescriptor>;

export function routeCodeWords(i18n: I18n, code: RouteCode): string {
  const words: Record<RouteCode, MessageDescriptor> = {
    SIGN_IN_FIRST: msg({ message: "Come in through the Portal or sign in first, so the offer is yours.", context: "crowdpool: server answer, nobody known is asking" }),
    NO_CAMPAIGN: msg({ message: "This campaign is not open here. Go back to the campaigns and choose one.", context: "crowdpool: server answer, no such campaign" }),
    NOT_TAKING_OFFERS: msg({ message: "This campaign is not taking offers now. Your offer stays saved.", context: "crowdpool: server answer, offers closed" }),
    APPROVALS_MISSING: msg({ message: "The village has not yet recorded the approvals this campaign needs, so it cannot take offers yet.", context: "crowdpool offer: refusal, approvals not recorded, R33" }),
    CAMPAIGN_CLOSED: msg({ message: "This campaign has closed. Your offer stays as it was sent.", context: "crowdpool: server answer, the campaign closed" }),
    ACKNOWLEDGEMENT_NEEDED: msg({ message: "The village's co-founder words changed. Reload to read them again before you go on.", context: "crowdpool: server answer, the gate's words changed or were never acknowledged, R32" }),
    NOT_YOURS: msg({ message: "This offer belongs to someone else.", context: "crowdpool: server answer, not the maker" }),
    NO_OFFER: msg({ message: "We could not find this offer. The link may be wrong or out of date.", context: "crowdpool status: not found" }),
    BAD_BODY: msg({ message: "Part of your offer could not be read. Check each part and try again.", context: "crowdpool: server answer, a malformed offer" }),
    UNKNOWN_ROLE: msg({ message: "One of the roles you chose is no longer open. Choose another role.", context: "crowdpool: server answer, a role that is not listed" }),
    NOT_EDITABLE: msg({ message: "This offer can no longer be changed here, because the stewards have shortlisted it.", context: "crowdpool: server answer, past editing" }),
    OFFER_REFUSED: msg({ message: "The offer does not meet every rule yet. The sentences above say what to change.", context: "crowdpool: server answer, checkOffer refused" }),
    NOT_A_MOVE: msg({ message: "That step is not open for this offer now. Reload to see where it stands.", context: "crowdpool: server answer, a move that is not allowed" }),
    TOO_MANY_OFFERS: msg({ message: "You already have as many live offers here as one person may keep. Withdraw one to make another.", context: "crowdpool: server answer, too many live offers" }),
    SLOW_DOWN: msg({ message: "That was a lot at once. Wait a minute and try again.", context: "crowdpool: server answer, rate limited" }),
    NO_AGREEMENT: msg({ message: "The village has not published its co-founder agreement yet, so confirming waits for it.", context: "crowdpool: server answer, no agreement" }),
    AGREEMENT_CHANGED: msg({ message: "The co-founder agreement changed since this page opened. Reload to read the new version, then confirm.", context: "crowdpool: server answer, the agreement changed" }),
    OFFER_CHANGED: msg({ message: "A steward changed a value on your offer since this page opened. Your offer below now shows it. Read it again, then confirm.", context: "crowdpool status: server answer, a steward changed a value before the confirm, K35 a" }),
    ...CONFIRM_WAIT_SAYS,
    CAMPAIGN_GONE: msg({ message: "This campaign is no longer here, so nothing was saved. Go back to the campaigns to see what is open.", context: "crowdpool: server answer, the campaign was removed while the press waited, K47" }),
    OFFER_GONE: msg({ message: "This offer is no longer here, so nothing was saved. Go back to the campaign to make a new one.", context: "crowdpool: server answer, the offer was removed while the press waited, K47" }),
    CASH_AMOUNT_ZERO: msg({ message: "Cash of 0 cannot be sent, so nothing changed. Write an amount above 0, or remove cash.", context: "crowdpool: server answer, cash of 0, K44 a" }),
    WINDOW_PASSED: msg({ message: "The time to confirm has passed, so the place goes to the next person on the waitlist.", context: "crowdpool: server answer, confirm window passed" }),
    NAME_NOT_PUBLISHABLE: msg({ message: "That name cannot be shown publicly. Try a shorter name with letters and spaces.", context: "crowdpool: server answer, a name that cannot be published" }),
    NO_ROLE_LIBRARY: msg({ message: "The village's roles are not open here yet, so an offer cannot be built. Come back soon.", context: "crowdpool: server answer, the role library is not served" }),
    BUSY: msg({ message: "The village was busy with this offer just then, so nothing changed. Try again in a moment.", context: "crowdpool: server answer, a press whose lock was not granted in time, K53" }),
  };
  return i18n._(words[code]);
}

/**
 * ENGINE's answer with the field it names, when the field changes what to do. K16: the people an offer names are
 * refused as one field (`holders`): an address that is not whole, or the maker's own address given for somebody else.
 */
export function routeWordsFor(i18n: I18n, code: RouteCode, field?: string | null): string {
  // K35 a: a confirm from a page that was served no value version (ENGINE f04d6221). The page reads the offer again.
  if (code === "BAD_BODY" && field === "valueVersion") {
    return i18n._(msg({ message: "This page was out of date, so it has read your offer again. Read it below, then confirm.", context: "crowdpool status: server answer, a confirm sent without the values' version, K35 a" }));
  }
  if (code === "OFFER_CHANGED" && field === "basedOn") {
    return i18n._(msg({ message: "Your offer was changed in another window or on another device after you opened it here, so this change is not saved. Open the newest version to go on.", context: "crowdpool builder: server answer, this page held an older copy of the offer" }));
  }
  if (code === "BAD_BODY" && field === "holders") {
    return i18n._(msg({ message: "One of the people you named could not be saved. Check each email is whole, and give each person their own address, not yours.", context: "crowdpool: server answer, a named person's address refused, K16" }));
  }
  return routeCodeWords(i18n, code);
}

/** The route code in a server answer, when it is one of ENGINE's. */
export function routeCodeOf(error: unknown): RouteCode | null {
  return typeof error === "string" && (ROUTE_CODES as readonly string[]).includes(error) ? (error as RouteCode) : null;
}

/**
 * K36 a: why the person's confirm waits. ENGINE's confirm runs the contract's `shortlistCheck` on the offer as it
 * stands (every part valued, the place's minimum met, everyone named verified) and refuses with its code, so the codes
 * are the contract's verdict's own: a code the contract adds fails the compiler where it is worded.
 */
export type ConfirmWaitCode = Extract<ShortlistVerdict, { ok: false }>["code"];
const CONFIRM_WAIT_CODES: Record<ConfirmWaitCode, true> = { HOLDER_UNVERIFIED: true, VALUE_ABOVE_CAP: true, BAD_PART: true, VALUE_NOT_AGREED: true, VALUE_BELOW_MINIMUM: true };

/** The check's code, and the parts or people it names: their ids, and how many (null when the answer listed none). */
export interface ConfirmWait {
  code: ConfirmWaitCode;
  count: number | null;
  ids: readonly string[];
}

/** The wait the contract's own check gives, or null when the offer passes it. */
export function confirmWaitOf(v: ShortlistVerdict): ConfirmWait | null {
  if (v.ok) return null;
  if (v.code === "HOLDER_UNVERIFIED") return { code: v.code, count: v.refs.length, ids: v.refs };
  if (v.code === "VALUE_BELOW_MINIMUM") return { code: v.code, count: null, ids: [] };
  return { code: v.code, count: v.partIds.length, ids: v.partIds };
}

/**
 * The wait a refused confirm names (ENGINE 9546d8fe): a 409 whose `error` is the check's code, with the `holders`
 * (HOLDER_UNVERIFIED) or `parts` (VALUE_NOT_AGREED, VALUE_ABOVE_CAP, BAD_PART) it lists, as its read's `confirmCheck`.
 */
export function confirmWaitOfRefusal(r: { error?: unknown; parts?: unknown; holders?: unknown } | null): ConfirmWait | null {
  if (r === null) return null;
  const code = typeof r.error === "string" && Object.keys(CONFIRM_WAIT_CODES).includes(r.error) ? (r.error as ConfirmWaitCode) : null;
  if (code === null) return null;
  const listed = code === "HOLDER_UNVERIFIED" ? r.holders : code === "VALUE_BELOW_MINIMUM" ? null : r.parts;
  const ids = Array.isArray(listed) ? listed.filter((x): x is string => typeof x === "string") : [];
  return { code, count: ids.length > 0 ? ids.length : null, ids };
}

/**
 * What the status page says while the confirm waits (K36 a): what is missing, and what happens next. `minimum` is the
 * place's minimum from the contract's `placeMinimumMinor`, formatted, or null when it gives none.
 */
export function confirmWaitWords(i18n: I18n, wait: ConfirmWait, mode: CampaignMode, minimum: string | null): { says: string; next: string } {
  const count = wait.count;
  const fix = msg({ message: "A steward needs to correct it first. Confirm opens on this page once they have.", context: "crowdpool status: next step, a part a steward must correct before the confirm, K36 a" });
  const table: Record<ConfirmWaitCode, RefusalWords> = {
    VALUE_NOT_AGREED: {
      says:
        count === null
          ? CONFIRM_WAIT_SAYS.VALUE_NOT_AGREED
          : msg({ message: `${plural(count, { one: "A steward still needs to value one part before you can confirm.", other: "A steward still needs to value # parts before you can confirm." })}`, context: "crowdpool status: the confirm waits for a valuation, counted, K36 a" }),
      next: msg({ message: "There is nothing for you to do yet. Confirm opens on this page once every part is valued.", context: "crowdpool status: next step, the confirm waits for a valuation, K36 a" }),
    },
    VALUE_ABOVE_CAP: { says: CONFIRM_WAIT_SAYS.VALUE_ABOVE_CAP, next: fix },
    BAD_PART: { says: CONFIRM_WAIT_SAYS.BAD_PART, next: fix },
    HOLDER_UNVERIFIED: {
      says:
        count === null
          ? CONFIRM_WAIT_SAYS.HOLDER_UNVERIFIED
          : msg({ message: `${plural(count, { one: "One person named on your offer still needs to confirm their address before you can confirm.", other: "# people named on your offer still need to confirm their address before you can confirm." })}`, context: "crowdpool status: the confirm waits for the people named, counted, K36 a" }),
      next: msg({ message: "Ask them to open the email we sent them. The list of the people on this offer, below, shows who is still waiting.", context: "crowdpool status: next step, the confirm waits for a person named, K36 a" }),
    },
    VALUE_BELOW_MINIMUM: {
      says:
        minimum === null
          ? CONFIRM_WAIT_SAYS.VALUE_BELOW_MINIMUM
          : mode === "lots"
            ? msg({ message: `The values agreed for your offer do not reach your lot's minimum of ${minimum}, so you cannot confirm yet.`, context: "crowdpool status: the confirm waits, under the lot's minimum, K36 a" })
            : msg({ message: `The values agreed for your offer do not reach the minimum of ${minimum} for a place, so you cannot confirm yet.`, context: "crowdpool status: the confirm waits, under the place's minimum, K36 a" }),
      next: msg({ message: "A steward needs to look at it with you first. Confirm opens on this page once your offer reaches it.", context: "crowdpool status: next step, the confirm waits under the minimum, K36 a" }),
    },
  };
  const w = table[wait.code];
  return { says: i18n._(w.says), next: i18n._(w.next) };
}

/**
 * The one withdrawal rule (research REC-26), word for word on the summary, the receipt and the status page: change
 * until shortlisted (`canEditCore`), withdraw alone until confirmed, after that through a steward (`MOVES`).
 */
// The production build compiles a file's English only when it imports @lingui/core as a VALUE
// (client/src/i18n/precompileEnglish.ts); `msg` alone leaves none, and the build then fails on
// "English message(s) reached the bundle uncompiled". This default is that import, used.
export function withdrawRule(i18n: I18n = appI18n): string {
  return i18n._(
    msg({
      message: "You can change your offer until the stewards shortlist it, and withdraw it yourself until you confirm. After you confirm, a steward records a withdrawal with you once you have talked it through. Anything already delivered keeps what it earned.",
      context: "crowdpool: the one withdrawal rule, research REC-26 and REC-36",
    }),
  );
}

/** "First choice", "Second choice", "Third choice": the rank of a preferred lot (research REC-28). */
export function rankWord(i18n: I18n, rank: number): string {
  const words: MessageDescriptor[] = [
    msg({ message: "First choice", context: "crowdpool: a ranked lot" }),
    msg({ message: "Second choice", context: "crowdpool: a ranked lot" }),
    msg({ message: "Third choice", context: "crowdpool: a ranked lot" }),
  ];
  const w = words[rank - 1];
  return w ? i18n._(w) : i18n._(msg({ message: `Choice ${rank}`, context: "crowdpool: a ranked lot past the third" }));
}

/**
 * Walk 2, W10: a lot's own minimum when the village priced it apart from its category (R9) at a figure other than
 * the category's, through the contract's `lotMinimumMinor`. Null when the lot asks its category's minimum, or when
 * the lot's category is unknown.
 */
export function lotOwnMinimumMinor(lot: Lot, categories: readonly LotCategory[]): number | null {
  const category = categories.find((c) => c.id === lot.categoryId);
  if (category === undefined) return null;
  const minimum = lotMinimumMinor(lot, categories);
  return minimum !== null && minimum !== category.minimumMinor ? minimum : null;
}

/**
 * Walk 2, W9: some live lot in the category asks more than the category's minimum, so the pages say "from" before
 * the category's figure. The category's minimum stays the least an offer there may be (`placeMinimumMinor`).
 */
export function categoryAsksMore(category: LotCategory, settings: Pick<CampaignSettings, "categories" | "lots">): boolean {
  return liveLots(settings).some((l) => {
    if (l.categoryId !== category.id) return false;
    const minimum = lotMinimumMinor(l, settings.categories);
    return minimum !== null && minimum > category.minimumMinor;
  });
}

/** A role band's period: "a month", "a moon", "a year". */
export function perWord(i18n: I18n, per: CeilingPeriod): string {
  const words: Record<CeilingPeriod, MessageDescriptor> = {
    month: msg({ message: "a month", context: "crowdpool: a role's pay period" }),
    moon: msg({ message: "a moon", context: "crowdpool: a role's pay period" }),
    year: msg({ message: "a year", context: "crowdpool: a role's pay period" }),
  };
  return i18n._(words[per]);
}

/**
 * Why the name rule refuses a name to show: the contract's own `nameVerdict` reason (v1.2.9, K28). Keyed by the
 * contract's type, so a reason it adds is a compile error here and never an empty line. EMPTY means only a blank name,
 * which the field leaves unsaid.
 */
export type NameRefusalReason = Exclude<NameRefusal, "EMPTY">;

export const NAME_REFUSAL_WORDS: Record<NameRefusalReason, MessageDescriptor> = {
  HIDDEN_CHARACTER: msg({ message: "Your name has hidden characters, often from copying and pasting. Please type it in.", context: "crowdpool: the public name refused, hidden characters, v1.2.8" }),
  CONTACT_DETAIL: msg({ message: "This name cannot be shown. Use a name with letters and spaces, and leave out phone numbers and email or web addresses.", context: "crowdpool: the public name refused by the name rule, v1.2.5" }),
  MIXED_SCRIPT: msg({ message: "One word in your name mixes letters from different alphabets. Please type each word in one alphabet.", context: "crowdpool: the public name refused, one word in two alphabets, v1.2.8" }),
};

/**
 * The person's lot lease in words (FLOW's `lease` history entries, relayed by the coordinator on 2026-12-12).
 * `tokens` is the village's own word for its token. Keyed by the codes, so a code added to the mirror is a compile
 * error here until it has words.
 */
export function leaseWords(i18n: I18n, lease: LeaseState, tokens: string): string {
  if (lease.kind === "recorded") {
    const n = lease.units;
    return lease.locked
      ? i18n._(msg({ message: `Your lot's lease is recorded. ${plural(n, { one: `# of your ${tokens} is set aside for it, and it keeps its Voice while it is.`, other: `# of your ${tokens} are set aside for it, and they keep their Voice while they are.` })}`, context: "crowdpool status: the lot lease recorded, its tokens locked in the ledger and keeping their Voice" }))
      : i18n._(msg({ message: `Your lot's lease is recorded for ${n} of your ${tokens}.`, context: "crowdpool status: the lot lease recorded, no ledger lock yet" }));
  }
  const steward = msg({ message: "A steward is sorting out your lot. You don't need to do anything.", context: "crowdpool status: the lot lease waits on a steward" });
  const words: Record<LeaseNoteCode, MessageDescriptor> = {
    LEASE_UNITS_SHORT: msg({ message: `Your lot's lease will be recorded once you hold enough ${tokens} for it.`, context: "crowdpool status: the lot lease waits for enough tokens" }),
    LEASE_RATE_UNSET: msg({ message: "The village hasn't set its token rate yet, so your lease waits.", context: "crowdpool status: the lot lease waits for the token rate" }),
    LOT_NOT_HELD_FOR_PERSON: steward,
    LOT_ALREADY_LEASED: steward,
    LEDGER_LOCK_REFUSED: steward,
    LOT_MINIMUM_UNSET: steward,
    NO_ACCOUNT: steward,
    TOKEN_UNREGISTERED: steward,
  };
  return i18n._(words[lease.code]);
}

/**
 * ENGINE's platform words for the gate (`PLATFORM_ACKNOWLEDGEMENT`, shared/crowdpoolRoutes.ts on wt/crowdpool-engine),
 * in the reader's language. ENGINE serves the words in force and versions them by their English, so the page may only
 * translate those exact words, never show others: each line here is keyed by ENGINE's English, verbatim. A village's own
 * words, or a platform text not listed, read as served. The second line is the wording MEMBER proposed to ENGINE for walk
 * W7 (Rye's X1: part of the mission of making the village succeed, and sharing in the benefits of its success).
 */
export const PLATFORM_GATE_TEXTS: Readonly<Record<string, MessageDescriptor>> = {
  "I am joining as a co-founder of this village. What I bring is my own part in making it happen, and every co-founder gives some of their own time through a role. This is a way to co-found the village. It is no investment, and it promises no passive return.":
    msg({ message: "I am joining as a co-founder of this village. What I bring is my own part in making it happen, and every co-founder gives some of their own time through a role. This is a way to co-found the village. It is no investment, and it promises no passive return.", context: "crowdpool gate: ENGINE's platform words, served verbatim, R32" }),
  [PLATFORM_ACKNOWLEDGEMENT]:
    msg({ message: "I am joining as a co-founder of this village. I will be part of the mission of making it succeed, and I will share in the benefits of its success. What I bring is my own part in making it happen, and every co-founder gives some of their own time through a role. It is no investment, and it promises no passive return.", context: "crowdpool gate: ENGINE's platform words with Rye's mission line, served verbatim, R32 and walk W7" }),
};

/**
 * Walk 3 W28: ENGINE's platform co-founder line (`PLATFORM_DISCLAIMER`, shared/crowdpoolRoutes.ts), served whenever the
 * village wrote none, in the reader's language. Keyed by ENGINE's English, verbatim, as the gate's words are: the line
 * it serves at 9546d8fe, and the shorter one it served before (the page's own default, one message with it). A
 * village's own line reads as served.
 */
export const PLATFORM_DISCLAIMER_TEXTS: Readonly<Record<string, MessageDescriptor>> = {
  [PLATFORM_DISCLAIMER]:
    msg({ message: "Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route.", context: "crowdpool co-founder line: ENGINE's platform words, served verbatim, walk W28" }),
  "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route.":
    msg({ message: "Crowdpooling is for people joining as co-founders, to help make the village happen. If you want to invest, please use the investor route.", context: "crowdpool co-founder line: the platform's default, R16" }),
};

/** The co-founder line served in the reader's language when it is the platform's own, else as served (W28). */
export function disclaimerIn(i18n: I18n, served: string): string {
  const known = PLATFORM_DISCLAIMER_TEXTS[served.trim()];
  return known ? i18n._(known) : served.trim();
}

/** The gate's served words in the reader's language when they are the platform's own, else as served. */
export function gateTextIn(i18n: I18n, served: string): string {
  const known = PLATFORM_GATE_TEXTS[served.trim()];
  return known ? i18n._(known) : served.trim();
}
