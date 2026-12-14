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
  "WINDOW_PASSED",
  "NAME_NOT_PUBLISHABLE",
  "NO_ROLE_LIBRARY",
] as const;
export type RouteCode = (typeof ROUTE_CODES)[number];
