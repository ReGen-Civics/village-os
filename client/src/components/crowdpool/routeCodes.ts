/**
 * The codes ENGINE's member routes answer with beside the contract's `RefusalCode`s: its `CROWDPOOL_ROUTE_CODES`, now in
 * `shared/crowdpoolRoutes.ts` on wt/crowdpool-engine e3669d36. Mirrored here, in its order, until that file lands on
 * main, then this file imports it instead: the words are keyed by this union, so a code missing here fails the
 * compiler where it is worded.
 */
export const ROUTE_CODES = [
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
  // K35 a (fix wave 4, ENGINE f04d6221): a steward changed a value since the person read the offer.
  "OFFER_CHANGED",
  // K36 a (ENGINE 9546d8fe): the yes re-runs the contract's `shortlistCheck` on the offer as it stands, and refuses with its code.
  "HOLDER_UNVERIFIED",
  "VALUE_ABOVE_CAP",
  "BAD_PART",
  "VALUE_NOT_AGREED",
  "VALUE_BELOW_MINIMUM",
  // K44 a (ENGINE 077ca67c): cash of 0, refused at Send, at an edit of a sent offer and as an add-on, with the parts.
  "CASH_AMOUNT_ZERO",
  // K47 (ENGINE 6957d758): a write whose campaign (a TEST one, removed) or offer was gone once its locks were granted;
  // nothing was written. `{ error }` only.
  "CAMPAIGN_GONE",
  "OFFER_GONE",
  "WINDOW_PASSED",
  "NAME_NOT_PUBLISHABLE",
  "NO_ROLE_LIBRARY",
  // K53 point 7 (ENGINE, wt/crowdpool-locks): a press whose lock was not granted within 5 s; nothing was saved.
  "BUSY",
] as const;
export type RouteCode = (typeof ROUTE_CODES)[number];

/**
 * ENGINE's platform texts (`PLATFORM_DISCLAIMER` and `PLATFORM_ACKNOWLEDGEMENT`, shared/crowdpoolRoutes.ts on
 * wt/crowdpool-engine 9688a207), served in English whenever a village wrote none of its own. Mirrored here verbatim, like
 * the codes above, until that file lands on main. The pages translate each by this exact English (words.ts), and a test
 * holds the mirror to ENGINE's own constants wherever that file is in the tree.
 */
export const PLATFORM_DISCLAIMER =
  "Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route."; // i18n-ok: ENGINE's served English, the key the page translates by (words.ts)
export const PLATFORM_ACKNOWLEDGEMENT =
  "I am joining as a co-founder of this village. I will be part of the mission of making it succeed, and I will share in the benefits of its success. What I bring is my own part in making it happen, and every co-founder gives some of their own time through a role. It is no investment, and it promises no passive return."; // i18n-ok: ENGINE's served English, the key the page translates by (words.ts)
