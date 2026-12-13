/**
 * ECON'S LEDGER DOORS FOR A LOT LEASE, IN ONE PLACE (R19; the coordinator, 12 Dec).
 *
 * A lease locks the lot's N units under `lease:<id>` (ECON's `lockUnits`) and frees them when it ends (ECON's
 * `releaseUnits`). The two are one value here, so they are wired together or not at all: a lock always has its release.
 * Every FLOW caller reads it from here: the delivery routes (the lease after an issue, the steward's retry) and the
 * lapse job (a lapse ends the offer's leases).
 *
 * Null until ECON's #2493 is on the composed tree. At composition this function's body becomes:
 *
 *   import { lockUnits, releaseUnits } from "./ledger";
 *   return { lockUnits: (i) => lockUnits(pool, i), releaseUnits: (i) => releaseUnits(pool, i) };
 *
 * and nothing else changes. See village-os-ops internal/spec/crowdpool/notes/FLOW-wiring.md, section 3.
 */
import type { Pool } from "mysql2/promise";
import { lockUnits, releaseUnits } from "./ledger";
import type { LeaseLedger } from "./crowdpoolLots";

// Wired at composition (wt/crowdpool-integration): ECON's #2493 is on the tree, so the lock and its release switch on together.
export function crowdpoolLeaseLedger(pool: Pool): LeaseLedger | null {
  return { lockUnits: (i) => lockUnits(pool, i), releaseUnits: (i) => releaseUnits(pool, i) };
}
