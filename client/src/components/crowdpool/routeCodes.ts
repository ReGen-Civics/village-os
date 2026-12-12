/**
 * The codes ENGINE's routes answer with beside the contract's `RefusalCode`s (CROWDPOOL_ROUTE_CODES in
 * server/routes/crowdpoolVillage.ts). Mirrored here until the list moves to shared/ (asked of ENGINE): the words for
 * them are keyed by this union, so a code missing here fails the compiler where it is worded.
 */
export const ROUTE_CODES = [
  "SIGN_IN_FIRST",
  "NO_CAMPAIGN",
  "NOT_TAKING_OFFERS",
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
] as const;
export type RouteCode = (typeof ROUTE_CODES)[number];
