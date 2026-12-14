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
  "WINDOW_PASSED",
  "NAME_NOT_PUBLISHABLE",
  "NO_ROLE_LIBRARY",
  // K35 a (fix wave 4): a steward changed a value since the person read the offer, so the confirm is refused. MEMBER's
  // mirror carries it ahead of ENGINE's list.
  "OFFER_CHANGED",
] as const;
export type RouteCode = (typeof ROUTE_CODES)[number];
