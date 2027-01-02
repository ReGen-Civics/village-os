/**
 * OPEN ROLE PROPOSALS, THE DECISION (part B): the words and the shapes. PURE,
 * so the member page, the task board and the server read one spelling.
 *
 * Part A (shared/openProposals.ts) takes a proposal from somebody with no
 * account and holds it until its address confirms. Part B makes a confirmed
 * proposal decidable:
 *
 *   1. CONFIRMING ASKS THE CIRCLE. Every live holder of a role in the circles
 *      of the proposed roles is asked to consent or object within 2 business
 *      days (shared/roleProposalConsent.ts, the member proposals' window), and
 *      the live holders of the power to place people in roles hear it waits on them.
 *      Nothing is asked and nobody hears before the address confirms.
 *   2. A MEMBERS-ONLY PAGE, `/open-proposals/:id`, where a member reads it, an
 *      asked holder consents or objects, and a holder of the power adopts it or
 *      declines it.
 *   3. WHO DECIDES (Rye, 2026-10-31, sheet 24a): "The default for adopting a
 *      role proposal is those in founder roles until they give that power to
 *      the community to use governance to do". In code, the rule member
 *      applications already use: a live holder of a role carrying `org.seat`,
 *      never on their own proposal (`adoptRefusal`). Once the village holds
 *      that power nobody adopts one at the door, and the page says so.
 *   4. ADOPTING makes the person's place: an address that already has an
 *      account here is given the roles; any other address is sent a one-use
 *      invitation, and the account it makes has the roles waiting. Adoption
 *      admits nobody: Member, and with it a vote, comes with the signed Love
 *      Letter (Rye's ruling; server/lib/admission.ts), which the letters ask for.
 *   5. DECLINING sends a short, kind no.
 *
 * In the 2026-10-02 voice: say what happens next, never how.
 */
import { andList } from "./openProposals";
import { LANGUAGES, wordsIn, type ApplicantLanguage } from "./applicantWords";
import { changedIn, currentCommitment, currentWords, openTalks, type CounterOffer, type OfferKey } from "./counterOffer";
import { TERM_KEYS, type TermAnswers, type TermsWords } from "./termsWords";
import { bookingLinksText, type BookingLink } from "./interviewBooking";

/** The member page, and the shape of a proposal's id (server/routes/openProposals.ts mints `op-` and 20 hex). */
export const OPEN_PROPOSAL_ID = /^op-[0-9a-f]{20}$/;
export const openProposalHref = (id: string): string => `/open-proposals/${encodeURIComponent(id)}`;
/**
 * Where a decider makes the link to the full proposal for a "Start a conversation" application
 * (server/routes/openProposalDecide.ts `full-proposal-link`). One helper for the page and the route's test, so the two
 * cannot name different doors (D3: the page posted to `/api/open-proposals/...`, which nothing serves).
 */
export const fullProposalLinkPath = (id: string): string => `/api/governance/open-proposals/${encodeURIComponent(id)}/full-proposal-link`;

/**
 * The invitation an adopted proposal carries, named after the proposal, so a
 * second look finds it without a column, and the sign-up it makes can be told
 * apart from every other invitation.
 */
export const OPEN_INVITE_PREFIX = "inv-open-";
export const openInviteId = (proposalId: string): string => `${OPEN_INVITE_PREFIX}${proposalId}`.slice(0, 64);
/** The proposal an invitation was made for, or null for any other invitation. */
export function proposalOfInvite(inviteId: string): string | null {
  if (!inviteId.startsWith(OPEN_INVITE_PREFIX)) return null;
  const id = inviteId.slice(OPEN_INVITE_PREFIX.length);
  return OPEN_PROPOSAL_ID.test(id) ? id : null;
}

/** A first name for a greeting or a row, or null when the proposal gave none worth using. */
export function greetingName(raw: unknown): string | null {
  const first = String(raw ?? "").trim().split(/\s+/)[0] ?? "";
  if (!first || first.includes("@") || first.length > 40) return null;
  return first;
}

/**
 * THE DECISION, as it is kept on the proposal: the record in words, which
 * names a role and never a person, and the authority an adoption was made
 * under (`org.seat@<role id>`), which the application written for the person
 * carries when they arrive.
 */
export interface OpenDecision {
  words: string | null;
  authority: string | null;
}

/** "Declined on 4 November". The day is the caller's, in the village's zone. */
export const declinedWords = (shortDay: string): string => `Declined on ${shortDay}`;
/**
 * WHERE A PROPOSAL STANDS, by key, for a page to say in its reader's own language: the row's status and our review's answer.
 * `statusWords` beside it stays the server's English, with the power that decided it, for the record.
 */
export type Stands = "in_review" | "invited" | "with_circle" | "waiting" | "accepted" | "not_invited" | "declined" | "withdrawn";
/** `withCircle`: our yes was the send, on a role that names no conversations (`sentToCircleOf`). */
export function standsOf(status: string, stage: "review" | "invited" | "not_invited" | null, withCircle = false): Stands {
  if (status === "adopted") return "accepted";
  if (status === "withdrawn") return "withdrawn";
  if (status === "declined") return stage === "not_invited" ? "not_invited" : "declined";
  return stage === "review" ? "in_review" : stage === "invited" ? (withCircle ? "with_circle" : "invited") : "waiting";
}

/** The role a decision was made through, out of its recorded authority ("org.seat@<role>"), or null for a badge or none. PURE. */
export function decidingRoleId(authority: string | null | undefined): string | null {
  const id = String(authority ?? "").split("@")[1] ?? "";
  return id && id !== "badge" ? id : null;
}

/** "Not invited, on 4 November": our review's answer, kept as the decision's words. */
export const notInvitedWords = (shortDay: string): string => `Not invited, on ${shortDay}`;

/** Why an email did not go out, in the decider's words. */
export type NotSentWhy = "not_set_up" | "bad_address" | "no_address" | "failed";

const NOT_SENT: Record<NotSentWhy, string> = {
  not_set_up: "Email is not set up yet, so nothing went out.",
  bad_address: "Their address does not look like an email address, so nothing went out.",
  no_address: "Their address was taken off, so nothing went out.",
  failed: "The email did not go through.",
};

/** Who may decide at the door now, in the words the page shows a reader who may not. */
export type DoorReason = "village-holds-it" | "a-role-holds-it" | "nobody-holds-it" | "the-scaffolding-holds-it";

/**
 * The same three readings by name, for client code: the dash guard
 * (scripts/check-hyphen-dash.mjs) reads raw text under client/src and takes
 * "-it" for a hyphen standing in for a dash.
 */
export const DOOR = {
  villageHolds: "village-holds-it",
  nobodyHolds: "nobody-holds-it",
  aRoleHolds: "a-role-holds-it",
  scaffoldingHolds: "the-scaffolding-holds-it",
} as const satisfies Record<string, DoorReason>;

/**
 * THE STEPS A PROPOSAL MAY BE ACCEPTED BEFORE (the lead, 30 Nov 2026: "we can accept a proposal at any step (it's up to
 * us) but likely we keep moving them through as the process is just to get more clarity on wether or not to accept").
 * Each was a refusal; each is now a confirm that names it, and the Story keeps which were skipped.
 */
export const SKIPPABLE_STEPS = ["review", "conversations", "anchor_circle"] as const;
export type SkippableStep = (typeof SKIPPABLE_STEPS)[number];

/**
 * The steps an acceptance would skip now, named for its deliberate tick. None when the proposal was moved to Agreement
 * offline (the lead, 11 Dec 2026): those steps were done offline and are recorded as such. PURE.
 */
export function stepsSkippedNow(f: { reviewWaits: boolean; talksIn: boolean; waitsForSend: boolean; offline: boolean }): SkippableStep[] {
  if (f.offline) return [];
  return [...(f.reviewWaits ? (["review"] as const) : []), ...(!f.talksIn ? (["conversations"] as const) : []), ...(f.waitsForSend ? (["anchor_circle"] as const) : [])];
}

export const DECIDE_WORDS = {
  moonEnded: "The moon this was proposed for has ended. You can accept it for the moon running now; the letter will say so.",
  // The page.
  heading: (proposer: string | null, roles: readonly string[], moon = false) =>
    `${proposer || "Somebody"} proposes to hold ${andList(roles) || "a role"} ${moon ? "this moon" : "next season"}`,
  /** A founding application (our review comes first): it applies for one role, and names no moon's dates (D-08). */
  applies: (proposer: string | null, roles: readonly string[]) => `${proposer || "Somebody"} applies for ${andList(roles) || "a role"}`,
  appliedFromOutside: "Applied through the village's public page. Accepted, they begin with a first cycle together.",
  fromOutside: "Proposed through the village's public page. Accepted, they hold these roles from the season's first day.",
  fromOutsideMoon: (from: string, to: string) => `Proposed through the village's public page, for this moon. Accepted, they hold these roles from acceptance (never before ${from}) to the next new moon, ${to}.`,
  rolesHeading: "The roles",
  wordsHeading: "In their words",
  why: "Why them, and why now",
  aim: "Their aim for the season",
  roleGone: "A role no longer offered",
  membersOnly: "Members read role proposals.",
  membersOnlyLine: "A proposal carries what somebody wrote to the village, so it opens at the member rung.",
  missing: "There is no proposal at this address.",
  loadFailed: "The proposal did not load. Try again.",
  loading: "Reading the proposal",

  // Where it stands.
  status: {
    confirmed: "Waiting for the village",
    adopted: "Accepted",
    declined: "Declined",
    withdrawn: "Withdrawn",
  },

  // The decider's card.
  deciderHeading: "Your decision",
  /** The same card for a reader who may not decide, and once it is decided. */
  decisionHeading: "The decision",
  deciderLine: "You hold the power to place people in roles. Accept the proposal for the village, or decline it.",
  adopt: "Accept the proposal",
  /** Above Accept once the circle has consented (the lead, 30 Nov 2026: "Accept the proposal" wherever it shows). */
  consentedLine: "The circle consented. Accept the proposal for the village.",
  decline: "Decline the proposal",
  declineAsk: "Decline it? They get a short, kind email saying no.",
  declineYes: "Yes, decline it",
  declineNo: "Keep it",
  ownProposal: "This proposal came from your own address, so it is decided by another holder of the power to place people in roles.",
  /** A former member's address (coordinator, 2026-10-31, after Rye's ruling that former members never invite). */
  formerMember: "This address belongs to somebody who left the village. Welcoming a former member back is its own act, so this proposal is not accepted here. You can still decline it.",
  /** The door after a handover, and with nobody in the chair. Plain, and no path invented. */
  door: {
    "village-holds-it": "The village holds the power to place people in roles now, so nobody accepts this proposal on their own. It waits here until the village settles how it accepts one from outside.",
    "nobody-holds-it": "Right now nobody holds the power to place people in roles, so this proposal waits here until somebody does.",
    "a-role-holds-it": "It is accepted or declined by a holder of the power to place people in roles.",
    // Answered only when a caller names who carries the power until the village holds it (shared/powerHands.ts).
    "the-scaffolding-holds-it": "Until the village holds the power to place people in roles, the founders and stewards accept or decline it.",
  } satisfies Record<DoorReason, string>,

  // What a decision answers. Every one that sends nothing says what to do instead.
  adoptedEmailed: (days: number) => `Accepted. Their invitation went to them by email. It works once and lasts ${days} days. If it does not reach them, make a new one from this page.`,
  adoptedNotEmailed: (why: NotSentWhy) => `Accepted. ${NOT_SENT[why]} Copy their invitation below and send it to them yourself.`,
  // No account yet, in the flow: the start day the letter names, said after the invitation's words, as the account
  // path says it (the review of 28 Nov 2026). With start now the place is made when they make their account
  // (server/lib/openProposalDecide.ts `arrivalFor`), so that is when their roles start.
  inviteStartsOn: (day: string) => `Their roles start on ${day}.`,
  inviteStartsNow: "Their roles start when they make their account, because Ops chose to start now.",
  adoptedAccount: "Accepted. That address already has an account here, so no invitation was needed: their roles start on the season's first day.",
  // A proposal for this moon starts its seat the day it is adopted, so it never says "the season's first day" (launch rehearsal F12).
  adoptedAccountMoon: "Accepted. That address already has an account here, so no invitation was needed: their roles start today, for this moon.",
  // An application that went through the conversation flow starts by the start rule (shared/startDay.ts): one day, said here as the letter says it.
  adoptedAccountOn: (day: string) => `Accepted. That address already has an account here, so no invitation was needed: their roles start on ${day}.`,
  adoptedAccountNow: "Accepted. That address already has an account here, so no invitation was needed: their roles start today, because Ops chose to start now.",
  accountTold: "They were told by email as well.",
  accountNotTold: (why: NotSentWhy) => `${NOT_SENT[why]} They see it in their notifications when they sign in.`,
  declinedEmailed: "Declined. A kind no went to them by email.",
  declinedNotEmailed: (why: NotSentWhy) => `Declined. ${NOT_SENT[why]}`,
  reissued: (days: number) => `A new invitation is ready, and the old one no longer works. It works once and lasts ${days} days.`,
  reissuedEmailed: "It went to them by email.",
  reissuedNotEmailed: (why: NotSentWhy) => `${NOT_SENT[why]} Copy it below and send it to them yourself.`,
  reissue: "Make a new invitation",
  reissueLine: "They have not used their invitation yet. A new one replaces it, and goes to them by email.",
  invitationUsed: "They made their account with their invitation.",
  /** The applicant pressed "send me a new invitation" on their status page. Nothing was reissued: a holder decides. */
  newInvitationAsked: "Their invitation expired, and they asked for a new one.",
  /** The bell's line to the holders who make invitations, by role names only. */
  newInvitationAskedNotice: (roles: string) => `An applicant for ${roles} asked for a new invitation. Their first one expired.`,
  invitationSent: (when: string, emailed: boolean) => (emailed ? `The invitation went to them by email ${when}.` : `The invitation was made ${when}, and the email did not go. Send it again, or hand them the link.`),
  copy: "Copy invitation",
  copied: "Copied",

  // Refusals, each with what to do.
  notAHolder: "Accepting or declining a proposal is for a live holder of the power to place people in roles.",
  pending: "That address already has a proposal waiting for one of these roles. Decide that one on its page first.",
  decided: "This proposal has been decided, so there is nothing left to decide.",
  raced: "Somebody else decided this proposal a moment ago. Read it again.",
  noTermsForAnAgent: "An agent holds a role with no pay, allowance or commitment, so there are no terms to change.",
  noInvitation: "There is no invitation to replace: they already made their account, or this proposal was not accepted.",
  notAPlace: "This proposal was accepted, and its roles could not be set up. Nothing was changed. Read the roles on the chart, then try again.",
  failed: "That did not reach the server. Try again.",
  tooMany: "That is a lot of decisions in a few minutes. Wait a little and try again.",

  // Every seat taken (audit B3, 11 Nov 2026): refused by default, adopted for later only on purpose.
  seatsFull: (full: readonly FullSeatWords[]) =>
    `${full.map(seatCountLine).join(". ")}. Accepting now would promise a role nobody can start. You can accept them for when a place opens: we tell them their role starts then, never sooner.`,
  adoptWhenASeatOpens: "Accept the proposal for when a place opens",
  forWhenASeatOpens: "for when a place opens",
  adoptedAccountWaits: "Accepted for when a place opens. That address already has an account here, so no invitation was needed: their role starts once a place is free.",

  // What is left before Adopt can be pressed (audit M10).
  leftHeading: "Before you can accept the proposal",
  conversationMissing: (role: string) => `The conversation with ${role} is not written up yet.`,
  conversationUnheld: (role: string) => `Nobody holds ${role} right now, so nobody can hold that conversation. Seat somebody in ${role} on the chart, and they can hold it.`,
  chartLink: "Open the chart",

  // Our review (Phase A): invite to the conversations, or send the not-invited letter. Calm, and never personal.
  /** The confirm before accepting a proposal that has not been through every step, one sentence per step skipped. */
  skips: {
    review: "Our review hasn't answered yet.",
    conversations: "The conversations aren't all written up yet.",
    anchor_circle: "The proposal hasn't gone to the anchor circle yet.",
  } satisfies Record<SkippableStep, string>,
  skipsAsk: "Accept the proposal anyway?",
  skipsYes: "Yes, accept it anyway",
  review: {
    heading: "Our review",
    line: "Read it through, then answer.",
    conversations: "The conversations, in order",
    noConversations: "This role names no conversations, so your yes sends the proposal straight to the circle.",
    invite: "Invite to the conversations",
    notInvite: "Send the not-invited letter",
    notInviteAsk: "Send the not-invited letter? It thanks them, says we found someone more closely matched to this role, and points to open ways to stay close. It names no reason of its own, and your note rides with it only if you write one.",
    notInviteYes: "Yes, send the letter",
    notInviteNo: "Keep reading",
    invitedEmailed: "Invited. The invitation went by email, and the first conversation is open.",
    invitedNotEmailed: (why: NotSentWhy) => `Invited. ${NOT_SENT[why]} The first conversation is open, so tell them yourself.`,
    notInvitedEmailed: "The not-invited letter went by email.",
    notInvitedNotEmailed: (why: NotSentWhy) => `Recorded as not invited. ${NOT_SENT[why]}`,
    first: "Our review comes first: invite them to the conversations, or send the not-invited letter.",
    done: "Our review of this proposal is already answered.",
    none: "This proposal has no review step, so there is nothing to invite to.",
    invited: "Invited to the conversations",
    inReview: "Waiting for our review",
  },
} as const;

/**
 * THE HOLDER'S WORDS WHEN EVERY SEAT IS TAKEN (audit B3): in the bell and on the profile's start
 * steps, in place of "Your role starts within the hour after the last one", which would not be true.
 */
export const SEAT_OPENS_WORDS = {
  after: (roles: readonly string[]) =>
    `Every place in ${andList(roles) || "your role"} is filled right now, so your role starts when a place opens, after these steps. We will tell you the day it does. Aligning is the village's way of signing.`,
  heldTitle: "Your role starts when a place opens",
  held: (roles: readonly string[]) => `Every place in ${andList(roles) || "your role"} is filled right now. Your terms are kept, and your role starts when a place opens. We will tell you the day it does.`,
} as const;

/** A role that has no free place, as the deciders read it: its name, how many seats it has, how many are taken or promised. */
export interface FullSeatWords {
  name: string;
  seats: number;
  taken: number;
}

/** "Lead Financial Steward has room for 1 person, and that place is filled" */
export function seatCountLine(s: FullSeatWords): string {
  if (s.seats <= 0) return `${s.name} has no places`;
  if (s.seats === 1) return `${s.name} has room for 1 person, and that place is filled`;
  if (s.seats === 2) return `${s.name} has room for 2 people, and both places are filled`;
  return `${s.name} has room for ${s.seats} people, and all ${s.seats} places are filled`;
}

// ── What was agreed is what is signed (audit B2) ───────────────────────────

/**
 * THE TERMS AS AGREED AT ADOPTION: the role's offer, each counter-offer
 * revision on top, and the applicant's last answer to each setting. PURE.
 *
 *   words          the wording now for each setting (`currentWords`)
 *   commitmentPct  the commitment now (`currentCommitment`): theirs, or the last change
 *   answers        their answer per setting: a CHANGED setting reads their reply to its
 *                  latest change, and one still waiting reads "talk"; an unchanged one
 *                  reads what they sent on the form
 *   open           the settings still being talked about, by key
 *
 * This is what becomes the application's settings and the words the holder aligns with,
 * so nothing negotiated is dropped at the door.
 */
export function agreedTerms(p: { base: TermsWords; answers: TermAnswers; theirs: number | null; co: CounterOffer | null }): {
  words: TermsWords;
  commitmentPct: number | null;
  answers: TermAnswers;
  open: OfferKey[];
} {
  const co = p.co;
  const at = changedIn(co);
  const answers: TermAnswers = {};
  for (const k of TERM_KEYS) {
    const given = p.answers[k];
    if (co && at[k]) {
      const r = co.replies[k];
      answers[k] = r && r.rev >= (at[k] ?? 0) ? { choice: r.choice, note: r.note } : { choice: "talk", note: given?.note ?? "" };
    } else if (given) {
      answers[k] = { choice: given.choice, note: given.note };
    }
  }
  return { words: currentWords(p.base, co), commitmentPct: currentCommitment(p.theirs, co), answers, open: openTalks({ answers: p.answers, co }) };
}

/** Why an email did not go out, from what the post office answered. PURE. */
export function whyNotSent(r: { reason?: string | null }): NotSentWhy {
  if (r.reason === "not_configured" || r.reason === "no_api_key") return "not_set_up";
  if (r.reason === "bad_address") return "bad_address";
  return "failed";
}

// ── The letters ────────────────────────────────────────────────────────────

export interface AdoptLetterIn {
  /**
   * The application went through the conversation flow (its role names conversations). Only then does the letter
   * carry the start day, the all-hands, the buddy and the page; without it the letter is the one a role adopted
   * outside the flow always had, word for word (e2e round 3, B3).
   */
  flow?: boolean;
  /** Ops chose "start now": the roles start the day they are adopted, and `allHands` is the next one, with its date. */
  startToday?: boolean;
  /** A season role whose start day is the season's first day, so the letter may say "when the season begins". */
  seasonSameDay?: boolean;
  firstName: string | null;
  /** The applicant's page, shown as "See your page" (QA round 5, item 9). */
  statusLink?: string | null;
  /** The anchor circle that accepted it, by its own name ("Anchor Circle accepted your proposal"). */
  anchorCircle?: string | null;
  village: string;
  roleNames: readonly string[];
  /** "Season of Roots", or null when the season has no name. */
  season: string | null;
  /** The season's first day, in words ("1 January 2099"). */
  startsOn: string;
  /** A moon proposal's days, in words; absent for a season one. */
  moon?: { from: string; to: string } | null;
  /** Where the membership agreement is signed (/love-letter), when the village serves it. */
  loveLetter?: string | null;
  lang?: ApplicantLanguage;
  /** A decider's note for the applicant. */
  note?: string | null;
  /** Every seat of a role is taken: adopted for when a seat opens (audit B3). The letter promises no day. */
  waitsForSeat?: boolean;
  /** Our review came first (Phase A): the yes is said as a welcome, with the first cycle. */
  reviewed?: boolean;
  /**
   * The circle's round read consented when this was accepted (shared/roleProposalConsent.ts `consentState`), the same test the
   * decision's own record makes. Outside the flow the letter says "the circle has consented" only then. Left out: it does not.
   */
  consented?: boolean;
  /** The day they start, in words with its weekday ("Monday 1 December 2026"; shared/startDay.ts). */
  startDay?: string | null;
  /** The role that may start them sooner (the welcoming role, by name), or null for the team. */
  soonerRole?: string | null;
  /** The all-hands they join that day: when, in words, and its video link (village settings). */
  allHands?: { when: string; link: string | null } | null;
  /** Their buddy for the first week: by default whoever holds the welcoming role, unless the adopter chose another. */
  buddy?: { name: string; role: string | null } | null;
  /** Start now, a season role: the last day of the season it was proposed for, in words with its weekday. */
  seasonRunsTo?: string | null;
  /** Start now, a moon role whose term ends on or before the all-hands named: that last day, in words with its weekday. */
  moonEndsFirst?: string | null;
}

/** The start day and the all-hands, when the letter knows them, and never for a role still waiting on a seat. */
const startLines = (i: AdoptLetterIn): string[] => {
  if (i.waitsForSeat || !i.flow) return [];
  const w = wordsIn(i.lang).adopt;
  const meeting = (line: (when: string) => string) => (i.allHands ? ["", line(i.allHands.when), ...(i.allHands.link ? [w.allHandsLink(i.allHands.link)] : [])] : []);
  // Start now's end day (the review of 28 Nov 2026): a season role's, beside today; a moon role's, after a meeting it
  // would otherwise be invited to past its end, with the carry on its last week offers.
  const startNow = (day: string) => [
    "",
    w.startToday(day),
    ...(i.seasonRunsTo ? [w.seasonRunsTo(i.seasonRunsTo)] : []),
    ...meeting(w.allHandsNext),
    ...(i.allHands && i.moonEndsFirst ? ["", w.moonEndsFirst(i.moonEndsFirst)] : []),
  ];
  return [
    // Start now: today, with no "start sooner" sentence, and the next all-hands by its own date.
    ...(i.startDay ? (i.startToday ? startNow(i.startDay) : ["", w.startDay(i.startDay), w.startSooner(i.soonerRole ?? null), ...meeting(w.allHands)]) : []),
    ...(i.buddy ? ["", w.buddy(i.buddy.name, i.buddy.role)] : []),
    ...(i.statusLink ? ["", wordsIn(i.lang).statusLinkLine(i.statusLink)] : []),
  ];
};

/** The headline, and the first cycle's line for a reviewed application. */
const yesLines = (i: AdoptLetterIn, w: ReturnType<typeof wordsIn>): string[] => {
  const roles = w.list(i.roleNames) || w.aRole;
  if (!i.reviewed || i.waitsForSeat) return [w.adopt.headline(i.village, roles, forWhen(i), anchorOf(i))];
  const welcome = i.flow
    ? w.adopt.headlineReviewed(i.village, roles, i.anchorCircle ?? null)
    : i.consented
      ? w.adopt.headlineReviewedPlain(i.village, roles)
      : (ADOPT_MORE[i.lang ?? "en"] ?? ADOPT_MORE.en).ownYes(i.village, roles);
  return [welcome, "", w.adopt.firstCycle];
};

/** The circle the letter names: the anchor circle in the conversation flow, and none outside it. */
const anchorOf = (i: AdoptLetterIn): string | null => (i.flow ? (i.anchorCircle ?? null) : null);

/**
 * THE ADOPTION LETTER'S EXTRA LINES (audit P11 and B3), in every applicant language. Kept here
 * beside the letters so the two languages are judged together (shared/applicantWords.ts holds the rest).
 */
export const ADOPT_MORE: Record<ApplicantLanguage, {
  nextHeading: string;
  stepCreate: string;
  stepSignIn: string;
  stepAgreements: string;
  stepFirstDays: string;
  seatOpens(roles: string): string;
  /** The headline's "for when", when every place is taken: never "this moon" or "next season", which would promise a day. */
  forAPlace: string;
  /** The welcome when the people who accept proposals said yes by their own power: it claims no consent the circle did not give. */
  ownYes(village: string, roles: string): string;
}> = {
  en: {
    nextHeading: "What comes next:",
    stepCreate: "1. Create your profile with the button above.",
    stepSignIn: "1. Sign in with this address.",
    stepAgreements: "2. Your profile lists any agreements we ask you to align with before your role starts, such as our confidentiality agreement and your role's terms. Each one has its own door there.",
    stepFirstDays: "3. Once your role starts, your profile shows your first days with us, step by step.",
    seatOpens: (roles) => `Every place in ${roles} is filled right now, so your role starts when a place opens. We will tell you the day it does.`,
    forAPlace: "for when a place opens",
    ownYes: (v, roles) => `${v} said yes to your proposal: we would love you to hold ${roles}. Welcome.`,
  },
  es: {
    nextHeading: "Lo que sigue:",
    stepCreate: "1. Cree su perfil con el botón de arriba.",
    stepSignIn: "1. Inicie sesión con este correo.",
    stepAgreements: "2. Su perfil muestra los acuerdos con los que le pedimos alinearse antes de que empiece su rol, como nuestro acuerdo de confidencialidad y los términos de su rol. Cada uno tiene allí su propia puerta.", // check: "alinear", "puerta"
    stepFirstDays: "3. Cuando empiece su rol, su perfil muestra sus primeros días con nosotros, paso a paso.",
    seatOpens: (roles) => `Todos los lugares de ${roles} están ocupados ahora, así que su rol empieza cuando se abra un lugar. Le avisaremos el día que eso pase.`, // check: "lugar" for a place in a role
    forAPlace: "para cuando se abra un lugar",
    ownYes: (v, roles) => `${v} aceptó su propuesta: nos encantaría que ocupe ${roles}. Bienvenida, bienvenido.`, // needs-native-review: 23 Dec 2026
  },
};

/**
 * OUR REVIEW'S YES TO A ROLE THAT NAMES NO CONVERSATIONS sends the proposal straight to the circle, so one letter goes,
 * the Agreement stage's own (shared/applicantStageLetters.ts `stageLetter`, `reviewed`). These are the team's lines for
 * that press, and the bell a new account reads later about the same moment.
 */
export const TO_CIRCLE_WORDS = {
  /** The page's status line. */
  status: "With the circle",
  emailed: "Sent to the circle. One letter went by email: we read their proposal with care, and the circle has it now.",
  notEmailed: (why: NotSentWhy) => `Sent to the circle. ${NOT_SENT[why]} Tell them yourself that the circle has their proposal now.`,
} as const;

/** The same press for somebody who asked only to talk ("Start a conversation"): there is no proposal for a circle yet. */
export const TALK_FIRST_WORDS = {
  emailed: "Invited to talk. The letter went by email and says we write to them with times. Once you have talked, make them the link to the full proposal on this page.",
  notEmailed: (why: NotSentWhy) => `Invited to talk. ${NOT_SENT[why]} Write to them yourself with times.`,
} as const;
const WITH_CIRCLE: Record<ApplicantLanguage, (roles: string) => string> = {
  en: (roles) => `Your proposal to hold ${roles} is now with the circle. Watch your email or your page for what comes next.`,
  es: (roles) => `Su propuesta para ocupar ${roles} ahora está con el círculo. Revise su correo o su página para lo que sigue.`, // needs-native-review: 23 Dec 2026
};

/**
 * The steps as the conversation flow's start letter lists them (the lead, 27 Nov 2026: every multi-step line a list).
 * A role adopted outside the flow keeps ADOPT_MORE's numbered ones, word for word (e2e round 3, B3).
 */
const ADOPT_STEPS_FLOW: Record<ApplicantLanguage, { stepCreate: string; stepSignIn: string; stepAgreements: string; stepFirstDays: string }> = {
  en: {
    stepCreate: "- Make your profile with the button above.",
    stepSignIn: "- Sign in with this address.",
    stepAgreements: "- Align with what your profile lists before you start, like our confidentiality agreement and your role's terms. Each one has its own button there.",
    stepFirstDays: "- Once you start, your profile walks you through your first days with us.",
  },
  es: {
    stepCreate: "- Cree su perfil con el botón de arriba.",
    stepSignIn: "- Inicie sesión con este correo.",
    stepAgreements: "- Alinéese con lo que muestra su perfil antes de empezar, como nuestro acuerdo de confidencialidad y los términos de su rol. Cada uno tiene allí su botón.", // check: "alinear"; needs-native-review: the voice pass, 27 Nov 2026
    stepFirstDays: "- Cuando empiece, su perfil le acompaña en sus primeros días con nosotros.",
  },
};

const nextSteps = (i: AdoptLetterIn, first: "create" | "signIn"): string[] => {
  const m = ADOPT_MORE[i.lang ?? "en"] ?? ADOPT_MORE.en;
  const s = i.flow ? (ADOPT_STEPS_FLOW[i.lang ?? "en"] ?? ADOPT_STEPS_FLOW.en) : m;
  return ["", m.nextHeading, first === "create" ? s.stepCreate : s.stepSignIn, s.stepAgreements, s.stepFirstDays];
};

const noteLines = (lang: ApplicantLanguage | undefined, note: string | null | undefined): string[] => (note ? ["", wordsIn(lang).noteIntro, note] : []);

/** Signing comes before seating and before any vote (Rye's ruling; the role card's Agreements). */
const signFirst = (i: AdoptLetterIn): string[] => (i.loveLetter ? ["", wordsIn(i.lang).adopt.signFirst(), i.loveLetter] : []);

const whenRolesStart = (i: AdoptLetterIn) => {
  const w = wordsIn(i.lang);
  // A role with every seat taken starts when one opens, and the letter promises no day (audit B3).
  if (i.waitsForSeat) return (ADOPT_MORE[i.lang ?? "en"] ?? ADOPT_MORE.en).seatOpens(w.list(i.roleNames) || w.aRole);
  if (i.moon) return w.adopt.moonRuns(i.moon.from, i.moon.to);
  // In the flow the start line says the day. "When the season begins" is said beside it only when that is the same day.
  return i.flow && !i.seasonSameDay ? "" : w.adopt.seasonStarts(i.season, i.startsOn);
};
// In the flow the start line says when: "this moon" and "next season" could both name another day.
const forWhen = (i: AdoptLetterIn) =>
  i.waitsForSeat ? (ADOPT_MORE[i.lang ?? "en"] ?? ADOPT_MORE.en).forAPlace : i.flow ? "" : i.moon ? wordsIn(i.lang).adopt.forThisMoon : wordsIn(i.lang).adopt.forNextSeason;

/**
 * START NOW'S LAST DAYS, as civil dates (the review of 28 Nov 2026). PURE.
 *
 *   seasonRunsTo   a season role started now runs from today to the end of the season it was proposed for
 *                  (`seasonEndsOn` of the start plan), so the letter says that day;
 *   moonEndsFirst  a moon role started now ends on its moon's last day. A term ends at the first moment of that day
 *                  (shared/seatTerms.ts `civilDateInstant`), so an all-hands on it or after it falls past the end,
 *                  and the letter says the day beside the meeting. Null when the letter names no meeting.
 */
export function startNowEnds(i: { startNow: boolean; moonEndsOn: string | null; seasonEndsOn: string | null; meetingIso: string | null }): { seasonRunsTo: string | null; moonEndsFirst: string | null } {
  if (!i.startNow) return { seasonRunsTo: null, moonEndsFirst: null };
  const day = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const moon = day(i.moonEndsOn);
  const meeting = day(i.meetingIso);
  return {
    seasonRunsTo: moon ? null : day(i.seasonEndsOn),
    moonEndsFirst: moon && meeting && meeting >= moon ? moon : null,
  };
}

/**
 * THE DAY A MOON ROLE STARTS, as the letter says it: the day it is adopted, and
 * never before the moon's first day. Both are civil dates (YYYY-MM-DD), so the
 * later one is the larger string.
 */
export function roleStartsOn(moonStartsOn: string, adoptedOn: string): string {
  return adoptedOn > moonStartsOn ? adoptedOn : moonStartsOn;
}

/** The yes, with the invitation, for an address with no account here. The email shows `button` as a button and keeps the link in the text. */
export function adoptedInviteLetter(i: AdoptLetterIn & { link: string; days: number }): { subject: string; text: string; button: { label: string; url: string } } {
  const w = wordsIn(i.lang);
  return {
    subject: w.adopt.subject(i.village, anchorOf(i)),
    button: { label: w.adopt.button, url: i.link },
    text: [
      w.hello(i.firstName),
      "",
      ...yesLines(i, w),
      ...noteLines(i.lang, i.note),
      "",
      w.adopt.inviteIntro,
      i.link,
      "",
      w.adopt.inviteWorks(i.days, whenRolesStart(i)).trim(),
      ...startLines(i),
      "",
      w.adopt.nextAfterProfile,
      ...nextSteps(i, "create"),
      ...signFirst(i),
      "",
      ...(i.flow ? [w.shape.who, w.shape.adoptWho, ""] : []),
    ].join("\n"),
  };
}

/** The button's label, and what we tell a person to do once their profile exists. */
export const INVITE_BUTTON = LANGUAGES.en.adopt.button;
export const NEXT_AFTER_PROFILE = LANGUAGES.en.adopt.nextAfterProfile;

/** The yes, for an address that already has an account here. */
export function adoptedAccountLetter(i: AdoptLetterIn & { signIn: string }): { subject: string; text: string } {
  const w = wordsIn(i.lang);
  return {
    subject: w.adopt.subject(i.village, anchorOf(i)),
    text: [
      w.hello(i.firstName),
      "",
      ...yesLines(i, w),
      ...noteLines(i.lang, i.note),
      "",
      w.adopt.signIn(whenRolesStart(i)).trim(),
      i.signIn,
      ...startLines(i),
      ...nextSteps(i, "signIn"),
      ...signFirst(i),
      "",
      ...(i.flow ? [w.shape.who, w.shape.adoptWho, ""] : []),
    ].join("\n"),
  };
}

/**
 * WHERE THE TWO GOODBYES POINT (the lead, 11 Dec 2026): come and meet us, keep an eye on new roles, explore the
 * ventures. All village data or the village's own pages, so the words name no village.
 */
export interface StayConnected {
  /** `org.letter_gathering`, such as "our weekly potluck", or null: the line then says "one of our events". */
  gathering: string | null;
  /** `org.letter_events_link` when set (https), else the village's own /events while that page is public, else null. */
  eventsUrl: string | null;
  /** The open ventures on the roles page. */
  venturesUrl: string | null;
}

/** The three lines under "We'd truly love to stay connected:". */
function stayConnectedLines(i: { village: string; site: string; lang?: ApplicantLanguage; nextSeason?: { name: string | null; startsOn: string } | null; connect?: StayConnected | null }): string[] {
  const w = wordsIn(i.lang);
  const c = i.connect ?? null;
  return [
    w.notInvited.stayClose,
    w.notInvited.meet(c?.gathering?.trim() || null, i.village, c?.eventsUrl ?? null),
    w.notInvited.roles(i.nextSeason ? { name: i.nextSeason.name, day: w.day(i.nextSeason.startsOn) } : null, letterHref(i.site, "/roles")),
    ...(c?.venturesUrl ? [w.notInvited.ventures(i.village, c.venturesUrl)] : []),
  ];
}

/**
 * The kind no after the conversations, softened to match the not-invited letter (the lead, 11 Dec 2026): the thanks,
 * the decider's note, a reason that is never personal, then the same three ways to stay connected, always, and after
 * them only those of the village's own next steps the three do not name ("Let the three lines win", 11 Dec 2026).
 */
export function declinedLetter(i: {
  firstName: string | null;
  village: string;
  roleNames: readonly string[];
  site: string;
  lang?: ApplicantLanguage;
  note?: string | null;
  /**
   * The village's own next steps that the three lines do not name (shared/declineNextSteps.ts `declineExtraLines`),
   * said after them in the same list. The three always show (the lead, 11 Dec 2026: "Let the three lines win", over
   * the 20 Nov ruling, idea 20, that let the village's next steps replace them).
   */
  extraLines?: readonly string[];
  /** Ruling 12, in every mode (QA round 5): the next season, when they may apply again. */
  nextSeason?: { name: string | null; startsOn: string } | null;
  /** Where the ways to stay connected point. */
  connect?: StayConnected | null;
  /** Their page, shown as "See your page". */
  statusLink?: string | null;
}): { subject: string; text: string } {
  const w = wordsIn(i.lang);
  const doors = [...stayConnectedLines(i), ...(i.extraLines ?? [])];
  return {
    subject: w.declined.subject(i.village),
    text: [
      w.hello(i.firstName),
      "",
      w.declined.thanks(w.list(i.roleNames) || w.aRole, i.village),
      ...noteLines(i.lang, i.note),
      "",
      w.declined.notThisTime,
      "",
      ...doors,
      ...(i.statusLink ? ["", w.statusLinkLine(i.statusLink)] : []),
      "",
      w.notInvited.closing,
      "",
    ].join("\n"),
  };
}

/** One conversation as the invitation lists it: the interviewing role's name and its minutes, from the role's own list. */
export interface InvitedConversation {
  role: string;
  minutes: number;
  /** The first way to book it, https or nothing. Only the first conversation's is offered. */
  bookingUrl?: string | null;
  /** Every way to book it: the own link of each person holding the role, else the role's (server `stepBookingOf`). Read before `bookingUrl`. */
  bookingLinks?: readonly BookingLink[];
  /** The role with the people holding it, "Role (First, First)" (shared/roleHolderLabel.ts). Said in place of `role` when given. */
  label?: string;
  /** The final conversation, with the role that makes the final call (the lead, 27 Nov 2026: "mention all 3 calls"). */
  final?: boolean;
}

/**
 * THE INVITATION (Phase A): our review said yes. The conversations come from
 * the role's own list, in order; no person and no role is written here.
 */
export function invitedLetter(i: {
  firstName: string | null;
  /** The anchor circle, by name, as the later letters say it. */
  anchorCircle?: string | null;
  village: string;
  roleNames: readonly string[];
  conversations: readonly InvitedConversation[];
  /** With no conversations to list (somebody who asked only to talk): the role that writes to them with times, or null for the team. */
  writer?: string | null;
  statusLink: string | null;
  lang?: ApplicantLanguage;
  note?: string | null;
}): { subject: string; text: string } {
  const w = wordsIn(i.lang);
  const roles = w.list(i.roleNames) || w.aRole;
  const total = i.conversations.reduce((n, c) => n + c.minutes, 0);
  const first = i.conversations[0];
  const firstBooking = first ? (bookingLinksText(first.bookingLinks ?? []) ?? first.bookingUrl ?? null) : null;
  const talks = i.conversations.length
    ? [
        "",
        // Every call, the final one too, as a list (the lead, 27 Nov 2026: "mention all 3 calls and say they can be
        // ~90 min in all or longer if needed"). No length per call: the total says it.
        w.invite.conversationsIntro,
        ...i.conversations.map((c) => (c.final ? w.invite.finalConversation(c.label || c.role) : w.invite.conversation(c.label || c.role, c.minutes))),
        w.invite.total(total),
        "",
        // The next step, who acts by role, and only the first conversation's way in: it is the one open now. The
        // later ones open in order, each with its own role's link then (the lead, 27 Nov 2026).
        // As a list, like every multi-step line (the lead, 27 Nov 2026).
        w.shape.next,
        `- ${firstBooking ? w.invite.bookFirst(first.label || first.role, firstBooking) : w.invite.writeFirst(first.label || first.role)}`,
        ...(i.conversations.length > 1 ? [`- ${w.invite.laterOpen}`] : []),
        `- ${w.shape.refineAnyTime(i.anchorCircle ?? null)}`,
        "",
        w.shape.who,
        // With no link to book, the role writes with times: the letter says so, never "You book the time" (rehearsal, 10 Dec 2026).
        firstBooking ? w.shape.youBook(first.label || first.role) : w.shape.theyWrite(first.label || first.role),
        "",
        // The path after the conversations, in the six stages (no longer "the circle decides by consent").
        w.shape.inviteAfter(i.anchorCircle ?? null),
      ]
    : // Nothing to book and nobody named: the letter still says what happens next, and who does it.
      ["", w.shape.next, `- ${i.writer ? w.invite.writeFirst(i.writer) : w.update.conversation(roles, null, null, null)}`, ...(i.writer ? ["", w.shape.who, w.shape.theyWrite(i.writer)] : [])];
  return {
    subject: w.invite.subject(i.village),
    text: [
      w.hello(i.firstName),
      "",
      w.invite.headline(roles),
      ...noteLines(i.lang, i.note),
      ...talks,
      "",
      i.statusLink ? w.statusLinkLine(i.statusLink) : w.keepStatusLink,
      "",
    ].join("\n"),
  };
}

/** A link a letter can carry: a path is made the site's own; an https address stands as it is. */
export function letterHref(site: string, href: string): string {
  const h = href.trim();
  if (/^https:\/\//i.test(h)) return h;
  return `${site.replace(/\/+$/, "")}/${h.replace(/^\/+/, "")}`;
}

/**
 * THE NOT-INVITED LETTER (build list 6.6; rewritten with the lead, 11 Dec 2026). In order: the thanks ("We read every
 * word"), the decider's note when they wrote one, why (more strong proposals than places, never personal), the three
 * ways to stay connected, and the thanks again. The frame signs it ("With love", the team).
 */
export function notInvitedLetter(i: {
  firstName: string | null;
  village: string;
  roleNames: readonly string[];
  site: string;
  lang?: ApplicantLanguage;
  note?: string | null;
  /** Ruling 12: the next season, so they can apply again then. */
  nextSeason?: { name: string | null; startsOn: string } | null;
  /** Where the ways to stay connected point. */
  connect?: StayConnected | null;
}): { subject: string; text: string } {
  const w = wordsIn(i.lang);
  return {
    subject: w.notInvited.subject(i.village),
    text: [
      w.hello(i.firstName),
      "",
      w.notInvited.thanks(w.list(i.roleNames) || w.aRole, i.village),
      ...noteLines(i.lang, i.note),
      "",
      w.notInvited.matched,
      "",
      ...stayConnectedLines(i),
      "",
      w.notInvited.closing,
      "",
    ].join("\n"),
  };
}

/**
 * THE CLOSED LETTER: the application waited and nobody answered it in time, so
 * the tidy job closed it (server/lib/applicantFollowups.ts). One letter, short
 * and kind: thanks, it is closed, quests, the page, and a role team's name
 * under it. `team` is the role that welcomes people, or the village's name.
 * The shared "come and play" block is added under it by the email's one
 * template, `closedEmailFor` (server/lib/applicantFollowups.ts), never here.
 */
export function closedLetter(i: {
  firstName: string | null;
  village: string;
  roleNames: readonly string[];
  site: string;
  team: string;
  statusLink: string | null;
  lang?: ApplicantLanguage;
}): { subject: string; text: string } {
  const w = wordsIn(i.lang);
  return {
    subject: w.closed.subject(i.village),
    text: [
      w.hello(i.firstName),
      "",
      w.closed.thanks(w.list(i.roleNames) || w.aRole, i.village),
      "",
      w.closed.closed,
      "",
      w.shape.next,
      w.shape.closedNext,
      w.closed.quest(letterHref(i.site, "/quests")),
      w.shape.closedAgain,
      "",
      w.shape.who,
      w.shape.closedWho,
      ...(i.statusLink ? ["", w.closed.page(i.statusLink)] : []),
      "",
      w.closed.signed(i.team),
      "",
    ].join("\n"),
  };
}

/** The same no, as the status page says it. Links are paths, so the page makes them its own. */
export const DECLINED_PAGE_WORDS = {
  heading: "Thank you for proposing",
  line: "We can't say yes this time, and we're glad you found us. If you'd like to stay close:",
  quests: { label: "Take a quest", href: "/quests" },
  roles: { label: "Look at other open roles", href: "/roles" },
  again: "Or propose again next season.",
} as const;

/** The reply promise on the status page: one sentence, the moon cycles from the village's setting. */
export const replyPromise = (moons: number, lang?: ApplicantLanguage): string => wordsIn(lang).replyPromise(moons);

// ── Updates about a proposal, to the person who made it ─────────────────────

export type ApplicantUpdateKind = "confirmed" | "first_reply" | "conversation" | "consent" | "terms" | "adopted" | "declined" | "invited" | "not_invited" | "references" | "withdrawn";

/** Kinds that go as an email as well as to the profile. The rest already have a letter of their own, so they only reach the profile. */
export const UPDATE_EMAILS: Record<ApplicantUpdateKind, boolean> = {
  confirmed: false,
  first_reply: true,
  conversation: true,
  consent: true,
  terms: true,
  adopted: false,
  declined: false,
  // Our review's two answers each have a letter of their own (invitedLetter, notInvitedLetter).
  invited: false,
  not_invited: false,
  // A shortlisted applicant is asked for references (shared/applicantOnboarding.ts): the form is on their status page, so the letter carries its link.
  references: true,
  // The receipt for a withdrawal (the lead, 30 Nov 2026): one line, so the applicant has a record that it took.
  withdrawn: true,
};

/** One update's title (the email's subject and the profile's headline) and its text. A decider's note rides under the text. */
export function applicantUpdate(
  kind: ApplicantUpdateKind,
  i: {
    firstName: string | null; village: string; roleNames: readonly string[]; replyMoons: number | null; withRole?: string | null; minutes?: number | null; bookingUrl?: string | null; bookingLinks?: readonly BookingLink[]; lang?: ApplicantLanguage; note?: string | null; statusLink?: string | null;
    /** The anchor circle that accepted it, in the conversation flow only, as the adoption letter names it (`anchorOf`). */
    anchorCircle?: string | null;
    /** `consent`: they had conversations, so "your conversations are written up" is true. Left out, they had. */
    talked?: boolean;
  },
): { title: string; text: string } {
  const w = wordsIn(i.lang);
  const u = w.update;
  const roles = w.list(i.roleNames) || w.aRole;
  const body = (lines: string[]) => [w.hello(i.firstName), "", ...lines, ...noteLines(i.lang, i.note), "", i.statusLink ? w.statusLinkLine(i.statusLink) : w.keepStatusLink, ""].join("\n");
  const withNote = (text: string) => [text, ...noteLines(i.lang, i.note)].join("\n");
  switch (kind) {
    case "confirmed":
      return { title: u.confirmedTitle(i.village), text: u.confirmed(roles, w.replyPromise(i.replyMoons)) };
    case "first_reply":
      return { title: u.firstReplyTitle, text: body([u.firstReply(roles), w.replyPromise(i.replyMoons)]) };
    case "conversation":
      return { title: u.conversationTitle, text: body([u.conversation(roles, i.withRole ?? null, i.minutes ?? null, bookingLinksText(i.bookingLinks ?? []) ?? i.bookingUrl ?? null)]) };
    case "consent":
      return { title: u.consentTitle, text: body([i.talked === false ? WITH_CIRCLE[i.lang ?? "en"](roles) : u.consent(roles)]) };
    case "terms":
      return { title: u.termsTitle, text: body([u.terms(roles)]) };
    case "adopted":
      // The bell says what the email says (the review of 28 Nov 2026): in the flow, "The Anchor Circle accepted your proposal".
      return i.anchorCircle
        ? { title: w.adopt.subject(i.village, i.anchorCircle), text: withNote(`${w.adopt.headline(i.village, roles, "", i.anchorCircle)} ${w.adopt.nextAfterProfile}`) }
        : { title: u.adoptedTitle(i.village), text: withNote(u.adopted(i.village, roles, w.adopt.nextAfterProfile)) };
    case "declined":
      return { title: u.declinedTitle(i.village), text: withNote(u.declined(roles)) };
    case "invited":
      return { title: u.invitedTitle, text: withNote(u.invited(roles)) };
    case "not_invited":
      return { title: u.notInvitedTitle(i.village), text: withNote(u.notInvited(roles)) };
    case "references":
      return { title: u.referencesTitle, text: body([u.references(roles)]) };
    case "withdrawn":
      return { title: u.withdrawnTitle, text: [w.hello(i.firstName), "", u.withdrawn(roles)].join("\n") };
  }
}

// ── The notices ─────────────────────────────────────────────────────────────

export const OPEN_NOTICE_WORDS = {
  waitingTitle: (roles: readonly string[]) => `A role proposal from outside the village waits on you: ${andList(roles) || "a role"}`,
  waitingBody: "Open it to accept the proposal for the village or decline it. It waits under Tasks on your profile too.",
  /** To the admins, when nobody holds the power to place people in roles live, or the village holds it. No vote is opened. */
  nobodyToDecideTitle: (roles: readonly string[]) => `A role proposal from outside the village is waiting, and nobody in a role can accept it now: ${andList(roles) || "a role"}`,
  arrivalFailedTitle: (roles: readonly string[]) => `An accepted proposal's roles could not be set up: ${andList(roles) || "a role"}`,
} as const;
