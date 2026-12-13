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
import { EARNED_EQUITY_TOKEN } from "../../shared/crowdpool";
import type { LeaseLedger, OfferLeaseDeps } from "./crowdpoolLots";
import { balanceOf, lockUnits, memberAccount, releaseUnits, tokenDef } from "./ledger";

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
    balanceOf: (userId) => balanceOf(pool, memberAccount(userId), EARNED_EQUITY_TOKEN),
    earnedEquityDecimals: () => tokenDef(EARNED_EQUITY_TOKEN)?.decimals,
    account: memberAccount,
    token: EARNED_EQUITY_TOKEN,
    now,
  };
}
