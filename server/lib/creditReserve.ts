/**
 * THE RESERVE THAT BACKS CREDITS (0466; the lead, 8 Dec 2026: credits "backed 500-1 token for colones"), the record
 * and the reading. The arithmetic is shared/creditReserve.ts.
 *
 * WHAT IS BUILT AND WHAT WAITS. This file records an entry and reads the reserve against what it backs. It has no
 * route yet, and nothing refuses issuance on it yet: which role records entries and who reads their references is
 * the lead's question 10, and the issuing door it would gate (step 3) waits on questions 6 to 8.
 *
 * WHAT THE RESERVE BACKS, read from the ledger and never stored: for every token that expires (usage credits), what
 * its faucet issued, less what expired and less what was redeemed and retired. A usage credit waiting in a venture
 * redemption's hold is still out, so it is still backed. Credits converted from usage credits join this when the
 * conversion is built (question 13).
 *
 * THE RECORD NEVER TOUCHES THE LEDGER. It is a record beside it, like `cash_owed`, so conservation and every boot
 * invariant are untouched, and a reserve that lags the bank is a finding to show, never a reason to refuse boot.
 */
import type { Pool } from "mysql2/promise";
import { allTokens, balanceOf } from "./ledger";
import { fromLedgerUnits } from "./economy";
import { REDEEMED } from "./redemption";
import { orgRedemptionCurrencies, orgRedemptionPegRate } from "./orgRedemptions";
import { exponentOf } from "../../shared/money";
import { USAGE_EXPIRED, USAGE_MINT } from "../../shared/usageCredits";
import {
  RESERVE_NOTE_MAX,
  RESERVE_REFERENCE_MAX,
  reserveCoverage,
  reserveEntryRefusal,
  type ReserveCoverage,
  type ReserveEntryKind,
} from "../../shared/creditReserve";
import { insertReserveEntry, recentReserveEntries, reserveBalanceRows, type ReserveEntryRow } from "../repos/creditReserve";

const newId = () => `rsv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** The reserve's currency and what one credit is worth in its minor units, from the venture redemption's peg. */
export function reservePeg(): { currency: string; pegMinor: number } {
  const currency = orgRedemptionCurrencies()[0] ?? "";
  const rate = orgRedemptionPegRate();
  return { currency, pegMinor: currency && rate > 0 ? Math.round(rate * Math.pow(10, exponentOf(currency))) : 0 };
}

/** Whole credits the reserve backs, per expiring token and in total. */
export async function backedCredits(pool: Pool): Promise<{ byToken: Record<string, number>; total: number }> {
  const byToken: Record<string, number> = {};
  let total = 0;
  for (const t of allTokens().filter((x) => x.expiryPolicy && x.governance === "platform")) {
    const issued = -(await balanceOf(pool, USAGE_MINT, t.slug));
    const expired = await balanceOf(pool, USAGE_EXPIRED, t.slug);
    const retired = await balanceOf(pool, REDEEMED, t.slug);
    const out = fromLedgerUnits(t.slug, Math.max(0, issued - expired - retired));
    byToken[t.slug] = out;
    total += out;
  }
  return { byToken, total };
}

export interface ReserveReport extends ReserveCoverage {
  currency: string;
  pegMinor: number;
  reserveMinor: number;
  entries: number;
  backedCredits: number;
  backedByToken: Record<string, number>;
  /** Entries recorded in a currency other than the reserve's, which the balance above leaves out. */
  otherCurrencies: Array<{ currency: string; minor: number; entries: number }>;
}

/** The reserve against what it backs, as people read it. */
export async function reserveReport(pool: Pool): Promise<ReserveReport> {
  const { currency, pegMinor } = reservePeg();
  const balances = await reserveBalanceRows(pool);
  const own = balances.find((b) => b.currency === currency);
  const backed = await backedCredits(pool);
  const reserveMinor = own?.minor ?? 0;
  return {
    currency,
    pegMinor,
    reserveMinor,
    entries: own?.entries ?? 0,
    backedCredits: backed.total,
    backedByToken: backed.byToken,
    otherCurrencies: balances.filter((b) => b.currency !== currency),
    ...reserveCoverage({ reserveMinor, backedCredits: backed.total, pegMinor }),
  };
}

export type RecordReserveOutcome = { ok: true; id: string } | { ok: false; status: number; error: string };

/** Record one entry. The caller has already asked the gate whether this person may (question 10). */
export async function recordReserveEntry(
  pool: Pool,
  input: { kind: string; amountMinor: number; currency: string; reference?: string | null; note?: string | null; recordedBy: string | null },
): Promise<RecordReserveOutcome> {
  const { currency } = reservePeg();
  const reference = String(input.reference ?? "").trim().slice(0, RESERVE_REFERENCE_MAX);
  const refusal = reserveEntryRefusal({ kind: input.kind, amountMinor: input.amountMinor, currency: input.currency, reserveCurrency: currency, reference });
  if (refusal) return { ok: false, status: 400, error: refusal };
  const id = newId();
  await insertReserveEntry(pool, {
    id,
    kind: input.kind as ReserveEntryKind,
    amountMinor: input.amountMinor,
    currency,
    reference: reference || null,
    note: String(input.note ?? "").trim().slice(0, RESERVE_NOTE_MAX) || null,
    recordedBy: input.recordedBy,
  });
  return { ok: true, id };
}

/** The newest entries, for the people who keep the record. */
export async function reserveEntries(pool: Pool, limit = 50): Promise<ReserveEntryRow[]> {
  return recentReserveEntries(pool, limit);
}
