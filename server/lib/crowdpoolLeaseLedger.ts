/**
 * ECON'S LEDGER DOORS FOR A LOT LEASE, IN ONE PLACE (R19; the coordinator, 12 Dec).
 *
 * A lease locks the lot's N units under `lease:<id>` (ECON's `lockUnits`) and frees them when it ends (ECON's
 * `releaseUnits`). The two are one value here, so they are wired together or not at all: a lock always has its release.
 * Every FLOW caller reads it from here: the delivery routes (the lease after an issue, the steward's retry), the daily
 * sweep (a lease due on units no FLOW press issued) and the lapse job (a lapse ends the offer's leases).
 *
 * Null until ECON's #2493 is on the composed tree. At composition `crowdpoolLeaseLedger`'s body becomes:
 *
 *   return { lockUnits: (i) => lockUnits(pool, i), releaseUnits: (i) => releaseUnits(pool, i) };
 *
 * with `lockUnits, releaseUnits` added to the import from "./ledger" below, and nothing else changes. See
 * village-os-ops internal/spec/crowdpool/notes/FLOW-wiring.md, section 3.
 */
import type { Pool } from "mysql2/promise";
// The seat-settings wall (shared/seatSettings.boundary.test.ts): this module is on the ledger's side, so it imports the
// ledger and the economy and nothing of the crowdpool contract, whose model reaches the seat settings. The token is the
// economy's own Earned Equity, the same slug as the contract's EARNED_EQUITY_TOKEN (held equal by a test).
import { EARNED_EQUITY } from "./economy";
import { balanceOf, lockUnits, memberAccount, releaseUnits, tokenDef } from "./ledger";

/**
 * The economics lane's `lockUnits` (server/lib/ledger.ts on wt/crowdpool-econ), injected once relayed. `backedBy` names
 * the offer's own money_in records: only the reversal of a NAMED record may take the lock's units, releasing the lock
 * and calling `markLeaseShort` (ECON, ADV finding 2, K6); naming none means no reversal can cut into it at all.
 */
export type LockUnits = (input: { account: string; tokenType: string; units: number; lockRef: string; reason: string; lockedBy: string; backedBy: string[] }) => Promise<{ ok: boolean; duplicate: boolean; error?: string }>;

/**
 * The economics lane's `releaseUnits` (server/lib/ledger.ts, #2500 at `a027573a`), injected once wired. `notFound` is
 * its answer for a reference no lock was ever made under: still a refusal, so a misspelt reference never reads as
 * released, but one a caller may branch on.
 */
export type ReleaseUnits = (input: { lockRef: string; releasedBy: string }) => Promise<{ ok: boolean; duplicate?: boolean; notFound?: boolean; error?: string }>;

/**
 * ECON's two ledger doors for a lease, as ONE value: wired together or not at all, so a lease's lock always has its
 * release (the coordinator, 12 Dec). FLOW takes it from `crowdpoolLeaseLedger` (server/lib/crowdpoolLeaseLedger.ts).
 */
export interface LeaseLedger {
  lockUnits: LockUnits;
  releaseUnits: ReleaseUnits;
}

export interface OfferLeaseDeps {
  /** ECON's lock and release; null while they are not wired, when a lease is recorded with no ledger lock. */
  ledger: LeaseLedger | null;
  /** The person's Earned Equity balance in the token's minor units (the ledger's `balanceOf`). */
  balanceOf(userId: string): Promise<number>;
  /** Earned Equity's decimals as the token registry holds them; undefined when it is not registered. */
  earnedEquityDecimals(): number | undefined;
  account(userId: string): string;
  token: string;
  now(): Date;
}

// Wired at composition (wt/crowdpool-integration): ECON's #2493 is on the tree, so the lock and its release switch on together.
export function crowdpoolLeaseLedger(pool: Pool): LeaseLedger | null {
  return { lockUnits: (i) => lockUnits(pool, i), releaseUnits: (i) => releaseUnits(pool, i) };
}

/**
 * Everything a lease reads from the ledger (the person's Earned Equity, its scale, their account), with ECON's doors
 * from `crowdpoolLeaseLedger` unless a caller hands its own: one shape for the routes and the daily sweep.
 */
export function crowdpoolLeaseDeps(pool: Pool, now: () => Date, ledger: LeaseLedger | null = crowdpoolLeaseLedger(pool)): OfferLeaseDeps {
  return {
    ledger,
    balanceOf: (userId) => balanceOf(pool, memberAccount(userId), EARNED_EQUITY),
    earnedEquityDecimals: () => tokenDef(EARNED_EQUITY)?.decimals,
    account: memberAccount,
    token: EARNED_EQUITY,
    now,
  };
}
