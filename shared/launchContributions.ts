/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN: the words both sides of the wire share.
 *
 * Founders list it, the launch vote carries it, and the closer of a vote that carried issues it
 * (server/lib/launchContributions.ts). These two ledger sources are that distribution and nothing
 * else: they alone are left out of the moon's issuance count, because the village voted the
 * amounts in with the launch (the founder, 27 Nov 2026).
 */
export const LAUNCH_CONTRIBUTION_SOURCE = "launch_contribution";
/** The same, for Voice a founder marked as cash given, so a village's cap on cash Voice still sees it. */
export const LAUNCH_CONTRIBUTION_CASH_SOURCE = "launch_contribution_cash";
export const LAUNCH_CONTRIBUTION_SOURCES: readonly string[] = [LAUNCH_CONTRIBUTION_SOURCE, LAUNCH_CONTRIBUTION_CASH_SOURCE];

/** A token's total is shown to the village only where at least this many people have a line in it. */
export const PEOPLE_TO_SHOW_A_TOTAL = 3;
export const REASON_MAX = 500;
export const IMPORT_MAX_ROWS = 500;

/** A line as a founder reads it. Amounts are whole tokens. */
export interface ContributionLine {
  id: string;
  userId: string;
  name: string;
  handle: string;
  tokenSlug: string;
  tokenName: string;
  kind: "cash" | "other";
  total: number;
  given: number;
  /** What the launch will send: total less given. */
  amount: number;
  /** What their wallet holds of this token now. */
  held: number;
  reason: string;
  enteredBy: string;
  changedBy: string;
  revision: number;
}

export interface ContributionTotal {
  tokenSlug: string;
  tokenName: string;
  amount: number;
  people: number;
}

export interface ContributionSummary {
  totals: ContributionTotal[];
  people: number;
  /** How many lines are for founders themselves. A number, never a name. */
  founderLines: number;
  /** A founder has said nobody gave anything before. */
  none: boolean;
}

/** A member's own line: nothing in it shows that another exists. */
export interface OwnContributionLine {
  tokenSlug: string;
  tokenName: string;
  amount: number;
  reason: string;
  /** `before` the vote carries, `sending` once it has, `sent`, or `held` when it could not be sent. */
  state: "before" | "sending" | "sent" | "held";
}
