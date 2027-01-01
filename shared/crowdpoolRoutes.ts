/**
 * WHAT THE CROWDPOOL'S ROUTES ANSWER WITH, AND THE PLATFORM'S OWN WORDS (crowdpool lane ENGINE).
 *
 * The routes (server/routes/crowdpoolVillage.ts, server/routes/crowdpoolAdmin.ts) answer in CODES, never
 * English, beside the contract's own unions (`RefusalCode`, `AcceptAllCode`, the `canMove` codes in
 * shared/crowdpool/). The client keys its words by these unions, so a code added here fails the compiler
 * on the client until it has words. This file is not the contract folder: that one is lane SPEC's.
 *
 * The two texts below are the platform's neutral defaults. A village writes its own in the Crowdpool room
 * (the campaign's `disclaimer` and `ackText`); these speak when it has written none.
 */

/** The co-founder's routes. */
export const CROWDPOOL_ROUTE_CODES = [
  "SIGN_IN_FIRST",
  "NO_CAMPAIGN",
  "NOT_TAKING_OFFERS",
  "APPROVALS_MISSING",
  "CAMPAIGN_CLOSED",
  "ACKNOWLEDGEMENT_NEEDED",
  "NOT_YOURS",
  "NO_OFFER",
  "BAD_BODY",
  "UNKNOWN_ROLE",
  "NOT_EDITABLE",
  "OFFER_REFUSED",
  "NOT_A_MOVE",
  "TOO_MANY_OFFERS",
  "SLOW_DOWN",
  "NO_AGREEMENT",
  "AGREEMENT_CHANGED",
  "OFFER_CHANGED",
  // K36 a: the yes re-runs the contract's `shortlistCheck` on the offer as it stands, and refuses with its code.
  "HOLDER_UNVERIFIED",
  "VALUE_ABOVE_CAP",
  "BAD_PART",
  "VALUE_NOT_AGREED",
  "VALUE_BELOW_MINIMUM",
  // K44 a: a person cannot send cash of 0 (at send, at an edit of a sent offer, as an add-on).
  "CASH_AMOUNT_ZERO",
  // K47: a write whose campaign (a TEST one, removed) or offer was gone once its locks were granted; nothing written.
  "CAMPAIGN_GONE",
  "OFFER_GONE",
  "WINDOW_PASSED",
  "NAME_NOT_PUBLISHABLE",
  "NO_ROLE_LIBRARY",
  // K53 point 7: a press whose lock was not granted within 5 s; nothing was written, and pressing again is safe. 503.
  "BUSY",
] as const;
export type CrowdpoolRouteCode = (typeof CROWDPOOL_ROUTE_CODES)[number];

/**
 * The most characters the words for a thing or a skill hold ("2 small tractors", "permaculture design and water
 * systems"): the store's column (drizzle 0473), the server and the builder's field share this one number. Longer words
 * are never cut: the field keeps them and says what to trim, Send waits, and the server refuses them.
 */
export const OFFER_WORDS_MAX = 160;

/** The steward's routes. */
export const CROWDPOOL_ADMIN_CODES = [
  "BAD_BODY",
  "NO_CAMPAIGN",
  "NO_OFFER",
  "NO_CATEGORY",
  "BAD_DESCRIPTION",
  "SLUG_TAKEN",
  "SETTINGS_LOCKED",
  "SETTINGS_INCOMPLETE",
  "APPROVALS_MISSING",
  "NOT_A_MOVE",
  "ACCEPT_THROUGH_ACCEPT_ALL",
  // K63: a confirmed co-founder leaves through one door (`/offers/:id/leaving`), never by a bare move to `withdrawn`.
  "WITHDRAW_THROUGH_LEAVING",
  "LEAVING_NOT_CONFIRMED",
  "LEAVING_REASON_NEEDED",
  "LEAVING_DAY_OUT_OF_RANGE",
  "LEAVING_PERIODS_OPEN",
  // K63: what an unfinished role period counts for changes only while the campaign is a draft.
  "PART_WORKED_SETTLED",
  "OWN_OFFER",
  "OWN_OFFER_NO_OTHER_HOLDER",
  // K49: a steward on their own offer with nobody else holding the power (shared/crowdpoolNotice.ts): no notice yet (the
  // room's panel opens one), its vote runs, the village stopped it for good, the passed notice does not cover this
  // press, no vote can open here, the panel's words changed before the press, or the offer does not need one. K52 point
  // 5: the notice ended while members were being told.
  "NOTICE_NEEDED",
  "NOTICE_ENDED",
  "NOTICE_RUNNING",
  "NOTICE_STOPPED",
  "NOTICE_NOT_COVERED",
  "NOTICE_UNAVAILABLE",
  "NOTICE_WORDS_CHANGED",
  "NOTICE_NOT_NEEDED",
  // K48: a steward's write whose campaign (a TEST one, removed) or offer was gone once its locks were granted.
  "CAMPAIGN_GONE",
  "OFFER_GONE",
  // K53: a press whose lock was not granted within 5 s (point 7), and a value another steward moved since this one read
  // it (point 1); nothing was written.
  "BUSY",
  "VALUE_MOVED",
  // K55: a press on one offer whose mark (`basedOn`) is not the offer's now: it changed since the page showed it.
  "OFFER_CHANGED",
  // K56 point 1: a settings save that changes the currency of a campaign that has opened (only a draft's changes).
  "CURRENCY_SETTLED",
  // K57 C3: a draft campaign's currency changed to one with other decimals while amounts are stored in it.
  "CURRENCY_AMOUNTS_HELD",
  "HOLDER_UNVERIFIED",
  "VALUE_NOT_AGREED",
  "VALUE_BELOW_MINIMUM",
  "VALUE_ABOVE_CAP",
  "BAD_PART",
  "VALUE_LOCKED_AT_CONFIRM",
  "VALUE_REQUIRED_AFTER_ACCEPT",
  // K41 a: a core part is never agreed at 0 (any state); an add-on is never accepted at 0.
  "VALUE_ZERO_CORE_PART",
  "VALUE_ZERO_ADD_ON",
  // K46: a TEST campaign (the mark, the hub, and its removal whole by an admin).
  "TEST_MARK_LOCKED",
  "TEST_NOT_SHARED",
  "NOT_A_TEST_CAMPAIGN",
  "CONFIRM_MISMATCH",
  "TEST_REMOVAL_UNWIRED",
  "TEST_REACHED_LEDGER",
  "TEST_REMOVAL_BUSY",
  "LOT_TAKEN",
  "LOT_OUT_OF_REACH",
  "LOT_UNASSIGNED",
  "LOT_HELD",
  "LOTS_REFUSED",
  "NOT_NEXT",
  "NO_FREE_PLACE",
  "OFFER_REFUSED",
  "ACCEPT_ALL_SHUT",
  "PREVIEW_STALE",
  "CASH_AT_FACE",
  "VALUE_OVER_CAP",
  "VALUE_ABOVE_STATED",
  "SECOND_KEY_SAME_PERSON",
  "NOTHING_CHANGED",
] as const;
export type CrowdpoolAdminCode = (typeof CROWDPOOL_ADMIN_CODES)[number];

/**
 * The co-founder line every crowdpool surface carries when the village wrote none (R16, R28, as the
 * coordinator relayed Rye's meaning on 12 Dec 2026).
 */
export const PLATFORM_DISCLAIMER =
  "Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route.";

/**
 * The words a person acknowledges before the crowdpool opens to them (R32), when the village wrote
 * none. Their version is a digest of the words (`ackVersionOf`, server/repos/crowdpool.ts), so changing
 * a word asks everybody again. R32 in Rye's words: "a co-founder opportunity where you're going to be part
 * of the mission of making it succeed and sharing in the benefits of our success", never "an investment
 * vehicle with passive upside" (walk W7 restored the mission line, wording from lane MEMBER).
 */
export const PLATFORM_ACKNOWLEDGEMENT =
  "I am joining as a co-founder of this village. I will be part of the mission of making it succeed, and I will share in the benefits of its success. What I bring is my own part in making it happen, and every co-founder gives some of their own time through a role. It is no investment, and it promises no passive return.";
