/**
 * THE RESERVE THAT BACKS CREDITS (0466; the lead, 8 Dec 2026), the arithmetic only.
 *
 * The reserve is a record of money held outside the platform, typed by people, added up here and set against the
 * credits it backs. Nothing in this file touches the ledger. The server side, which reads the ledger for what is
 * backed, is server/lib/creditReserve.ts.
 *
 * THE PEG IS THE VENTURE REDEMPTION'S, deliberately: `ledger.org_redemption_rate` in the first of
 * `ledger.org_redemption_currencies` is already what one credit is worth when it leaves as money, so it is what the
 * reserve must hold per credit. A second rate here would be a second answer to the same question.
 */

export const RESERVE_ENTRY_KINDS = ["deposit", "withdrawal", "interest", "correction"] as const;
export type ReserveEntryKind = (typeof RESERVE_ENTRY_KINDS)[number];

export const RESERVE_REFERENCE_MAX = 120;
export const RESERVE_NOTE_MAX = 500;

/** What an entry asks, gathered at the boundary. Minor units of `currency`. */
export interface ReserveEntryAsk {
  kind: string;
  amountMinor: number;
  currency: string;
  /** The currency the reserve is kept in: the peg's. */
  reserveCurrency: string;
  reference: string;
}

/**
 * Why this entry cannot be recorded, or null. A deposit, withdrawal or interest is a positive amount (a withdrawal
 * is subtracted when the record is added up); a correction carries its own sign and is never zero. Every entry is
 * in the reserve's own currency, so the record adds up without a rate, and every money movement names its
 * reference, so somebody can find it in the bank.
 */
export function reserveEntryRefusal(ask: ReserveEntryAsk): string | null {
  if (!(RESERVE_ENTRY_KINDS as readonly string[]).includes(ask.kind)) {
    return "An entry is a deposit, a withdrawal, interest or a correction";
  }
  if (!ask.reserveCurrency) return "The village has not said what one credit is worth, so there is no reserve to record against";
  if (String(ask.currency).toUpperCase() !== ask.reserveCurrency) {
    return `The reserve is kept in ${ask.reserveCurrency}. Record the amount in ${ask.reserveCurrency}`;
  }
  if (!Number.isSafeInteger(ask.amountMinor) || ask.amountMinor === 0) return "How much?";
  if (ask.kind !== "correction" && ask.amountMinor < 0) {
    return "Record the amount as a positive number. A withdrawal is taken off when the reserve is added up";
  }
  if (ask.kind !== "correction" && !ask.reference.trim()) {
    return "Give the bank's reference, so anybody checking can find it";
  }
  return null;
}

/** An entry's effect on the reserve's balance, in minor units. */
export function signedReserveAmount(kind: ReserveEntryKind, amountMinor: number): number {
  return kind === "withdrawal" ? -Math.abs(amountMinor) : amountMinor;
}

export interface ReserveCoverage {
  /** Minor units of the reserve currency the backed credits are worth at the peg. */
  neededMinor: number;
  /** The reserve as a share of what is needed, in basis points (10000 is fully backed). null when nothing is backed. */
  coverageBps: number | null;
  /** How far the reserve falls short, in minor units. 0 when it covers. */
  shortfallMinor: number;
}

/**
 * The reserve against what it backs. `backedCredits` is whole credits (human); `pegMinor` is minor units of the
 * reserve currency for one whole credit. Rounds the need UP, so a fraction of a minor unit never reads as covered.
 */
export function reserveCoverage(input: { reserveMinor: number; backedCredits: number; pegMinor: number }): ReserveCoverage {
  const backed = Math.max(0, input.backedCredits);
  const neededMinor = Math.ceil(backed * Math.max(0, input.pegMinor) - 1e-9);
  if (neededMinor <= 0) return { neededMinor: 0, coverageBps: null, shortfallMinor: 0 };
  return {
    neededMinor,
    coverageBps: Math.floor((Math.max(0, input.reserveMinor) * 10000) / neededMinor),
    shortfallMinor: Math.max(0, neededMinor - input.reserveMinor),
  };
}
