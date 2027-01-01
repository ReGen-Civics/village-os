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

export const REASON_MAX = 500;
export const IMPORT_MAX_ROWS = 500;

/**
 * A typed amount: plain digits with one decimal mark, a point or a comma, and one or two decimals.
 * The comma is what a Spanish keyboard types (shared/payLink.ts). A mark followed by three digits
 * reads two ways, so it is refused and never guessed (shared/budgets.ts). Null is unreadable. The page
 * that says what a line will send reads it here too, so it never promises what the server refuses.
 */
export function readAmount(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const m = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(String(v ?? "").trim());
  return m ? Number(`${m[1]}.${m[2] ?? "0"}`) : null;
}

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
  /** `before` the vote carries, then where its sending stands. */
  state: "before" | "sending" | "sent" | "held";
  /**
   * Why it waits or could not be sent, as a word the page has its own sentence for: `left`, the person had left the
   * village; `token`, the token changed after the vote; `equity`, the village has not written what the token is a share of.
   */
  why: "left" | "token" | "equity" | null;
  /** What else is already on its way to them in this token: a moon share, a mint waiting for a second signer. */
  waitingMoon: number;
  waitingMint: number;
  /** The line is the reader's own, or it is for a founder. */
  mine: boolean;
  founder: boolean;
  /** A line that could not be sent, to somebody still here in a token that still takes a mint. */
  mintCanHelp: boolean;
}

export interface FounderList {
  lines: ContributionLine[];
  revision: string;
  summary: ContributionSummary;
  /** Why the list cannot change now, or null. `landing` is a vote that passed and has not taken effect. `ballotId` is the vote to read. */
  shut: { code: "open" | "landing" | "carried"; ballotId: string | null } | null;
  /** The launch votes whose document names people with what they receive. It stays to be read however the vote ended. */
  namedIn: string[];
  /** Who a line can be for, and what each holds now by token (whole tokens, nothing where they hold none). */
  people: Array<{ id: string; name: string; handle: string; holds: Record<string, number> }>;
  /** The tokens a line can be in. */
  tokens: Array<{ slug: string; name: string; decimals: number }>;
}

export interface ContributionTotal {
  tokenSlug: string;
  tokenName: string;
  amount: number;
  people: number;
}

/** Totals and head counts, never a name. Who receives what stands beside it and goes into the launch document alone (server/lib/launchProposal.ts). */
export interface ContributionSummary {
  totals: ContributionTotal[];
  people: number;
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
