/**
 * LOTS, THE TWO DOORS AND THE LEASE (tasks.md ENGINE-9, lane FLOW; clarify Q16, S13; rulings R19, R21, R27, R29).
 *
 * A LOT IS NEVER HELD BY THE CROWDPOOL AND THE INVESTOR PATH AT ONCE. One inventory of places serves both doors
 * (server/repos/placeHolds.ts). The crowdpool holds a lot inside itself from shortlisting and reserves it against the
 * investor path at confirmation (S13). From then:
 *   - the crowdpool refuses to reserve a lot whose place an open investor invitation, a home handed over or a parcel
 *     sold already holds (`lotReservationRefusal`, for ENGINE's confirm route);
 *   - the investor path refuses to hand a home over, or sell a parcel, on a place a confirmed crowdpool offer holds
 *     for somebody else (`crowdpoolPlaceRefusal`, called from server/lib/investorMilestones.ts).
 * The one place both doors meet is the co-founder's own lease: their lot's lease IS recorded through the home way
 * (Q16), so a handover to the person the crowdpool holds the lot for is the lease, never a second holder.
 *
 * ONE PLACE, ONE WRITER AT A TIME. A check and its write are two statements, and two doors pressing together could
 * each read "free" and both write. `withPlaceLock` serializes every check-then-write on one place with a named
 * lock that is per database (two villages on one server never share it) and per place, held on one connection
 * for the check and the write.
 *
 * THE LEASE LOCK (R19). While a lease holds, the N units backing it are locked from claim to Hypha, redemption,
 * sending and exit, and keep every right they carry (Voice among them). `leaseLockedUnits` is the one answer to
 * "how many of this person's units are locked", N per lease (`leaseUnitsForLot`, the contract). Measured on
 * 67f644c3 where those four doors are: sending is already closed for equity (only credit tokens may be
 * transferable, a ledger boot invariant) and redemption is credit-only (server/lib/redemption.ts). The claim
 * (server/lib/voiceClaim.ts `requestClaim`, equity lane) and the exit sweep (server/lib/exit.ts) are not this lane's
 * files: each must ask `leaseLockedUnits` before it moves equity. That wiring is reported, not done here.
 *
 * FIRST COME, FIRST SERVED (R27, R29 item 2) is the contract's `assignLotsFirstCome` in v1.2; this file applies it
 * once v1.2 is vendored, and never computes a second order of its own.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { leaseUnitsForLot } from "../../shared/crowdpool";
import { minorDigits } from "../../shared/seatSettings";
import {
  crowdpoolHoldsOn,
  crowdpoolLeasesOf,
  currentDatabase,
  investorHoldsOn,
  releaseNamedLock,
  takeNamedLock,
  type CrowdpoolHold,
  type InvestorHold,
} from "../repos/placeHolds";

type Db = Pool | PoolConnection;

// ── One writer per place ────────────────────────────────────────────────────

/** How long a press waits for another door's press on the same place before it gives up and says so. */
export const PLACE_LOCK_SECONDS = 10;

/** The lock's name: per database and per place, hashed to fit MySQL's 64-character limit. */
export function placeLockName(database: string, placeRef: string): string {
  return `place:${crypto.createHash("sha256").update(`${database}\u0000${placeRef}`).digest("hex").slice(0, 56)}`;
}

export class PlaceBusyError extends Error {
  constructor() {
    super("another press on this place is still working; try again in a moment");
  }
}

/** Run a check and its write with no other door's check-then-write on the same place in between. */
export async function withPlaceLock<T>(pool: Pool, placeRef: string, fn: (conn: PoolConnection) => Promise<T>, timeoutSeconds = PLACE_LOCK_SECONDS): Promise<T> {
  const conn = await pool.getConnection();
  const name = placeLockName(await currentDatabase(conn), placeRef);
  let held = false;
  try {
    held = await takeNamedLock(conn, name, timeoutSeconds);
    if (!held) throw new PlaceBusyError();
    return await fn(conn);
  } finally {
    if (held) {
      try {
        await releaseNamedLock(conn, name);
      } catch {
        /* the lock goes with the connection */
      }
    }
    conn.release();
  }
}

// ── The two doors (ENGINE-9) ────────────────────────────────────────────────

export type PlaceRefusalCode = "LOT_HELD_BY_INVESTOR_PATH" | "PLACE_HELD_BY_CROWDPOOL";

export interface PlaceRefusal {
  code: PlaceRefusalCode;
  /** Words for the steward, naming the record and never a person. */
  message: string;
}

/**
 * Pure: whether the investor path's holds leave a lot free for these people. An open invitation or a parcel always
 * holds it; a home handed over holds it unless it was handed to one of the people the lot is for (their own lease).
 */
export function investorHoldsRefuse(holds: readonly InvestorHold[], forUserIds: readonly string[]): PlaceRefusal | null {
  const blocking = holds.filter((h) => !(h.kind === "handover" && h.userId !== null && forUserIds.includes(h.userId)));
  if (!blocking.length) return null;
  const what = blocking[0].kind === "invitation" ? "an open investor invitation" : blocking[0].kind === "handover" ? "a home handed over on its lease" : "a parcel sold";
  return { code: "LOT_HELD_BY_INVESTOR_PATH", message: `This lot's place is held by ${what} on the investor path.` };
}

/** Pure: whether a crowdpool hold refuses an investor-path record for this person (null: free, or theirs). */
export function crowdpoolHoldsRefuse(holds: readonly CrowdpoolHold[], forUserId: string | null): PlaceRefusal | null {
  const blocking = holds.filter((h) => forUserId === null || !h.userIds.includes(forUserId));
  if (!blocking.length) return null;
  return { code: "PLACE_HELD_BY_CROWDPOOL", message: "This place is a crowdpool lot a co-founder has confirmed." };
}

/** For the crowdpool's confirm press: may this lot's place be reserved for these people now? */
export async function lotReservationRefusal(db: Db, input: { placeRef: string | null; forUserIds: readonly string[] }): Promise<PlaceRefusal | null> {
  // A lot with no place in the registry cannot be held on the investor path, which names places by key.
  if (!input.placeRef) return null;
  return investorHoldsRefuse(await investorHoldsOn(db, input.placeRef), input.forUserIds);
}

/**
 * For the investor path's writes on a place: refused when a confirmed crowdpool offer holds it for somebody else.
 * `forUserId` is who the investor record is for (null for a parcel sold before the platform knew the buyer, which
 * is refused on any crowdpool hold).
 */
export async function crowdpoolPlaceRefusal(db: Db, placeRef: string, forUserId: string | null): Promise<PlaceRefusal | null> {
  return crowdpoolHoldsRefuse(await crowdpoolHoldsOn(db, placeRef), forUserId);
}

// ── The lease and its lock (Q16, R19, R21) ──────────────────────────────────

export interface LeaseLock {
  /** Whole units locked across every lease this person holds. */
  units: number;
  /** One line per lease. `units` null: the campaign's rate is blank, and the lock fails closed (see `locksAll`). */
  leases: Array<{ handoverId: string; lotId: string; units: number | null }>;
  /**
   * True when a lease's N cannot be worked out (a blank rate or a lot with no minimum). A door that moves equity
   * then moves none of it: a lock that cannot be sized locks everything, never nothing.
   */
  locksAll: boolean;
}

/**
 * How many of this person's equity units are locked by the leases they hold (R19). Whole units of the village's
 * equity (invested plus Earned), the scale `homeLeaseCheck` reads.
 */
export async function leaseLockedUnits(db: Db, userId: string): Promise<LeaseLock> {
  const out: LeaseLock = { units: 0, leases: [], locksAll: false };
  for (const l of await crowdpoolLeasesOf(db, userId)) {
    const n = l.lotMinimumMinor === null ? null : leaseUnitsForLot(l.lotMinimumMinor, minorDigits(l.currency ?? undefined), l.tokensPerUnit);
    out.leases.push({ handoverId: l.handoverId, lotId: l.lotId, units: n });
    if (n === null) out.locksAll = true;
    else out.units += n;
  }
  return out;
}

/**
 * Pure: how many whole units a door may move out of a holding, given the locks. Never negative, and nothing at all
 * while a lock cannot be sized.
 */
export function movableUnits(heldWholeUnits: number, lock: Pick<LeaseLock, "units" | "locksAll">): number {
  if (lock.locksAll) return 0;
  const held = Number.isFinite(heldWholeUnits) ? Math.floor(Math.max(0, heldWholeUnits)) : 0;
  return Math.max(0, held - lock.units);
}

/**
 * The units a NEW lease may count: what the person holds less what their existing leases already lock, so one
 * holding never backs two leases (R19 with Q16). Null while a lock cannot be sized.
 */
export function unitsFreeForALease(heldWholeUnits: number, lock: Pick<LeaseLock, "units" | "locksAll">): number | null {
  if (lock.locksAll) return null;
  return movableUnits(heldWholeUnits, lock);
}

export type LeaseResult =
  | { ok: true; handoverId: string; units: number }
  | { ok: false; code: "LEASE_RATE_UNSET" | "LEASE_UNITS_SHORT" | "LOT_NOT_HELD_FOR_PERSON" | "LOT_HAS_NO_PLACE" | "LOCK_UNSIZED" | string; message: string };

/**
 * Record a co-founder's lot lease through the home way (Q16) once they hold the lot's N units, counting only units
 * no other lease of theirs already locks (R19). The lot must be one a confirmed crowdpool offer holds for them.
 * `investedWholeUnits` is 0 until `money_in` exists (K1); Earned Equity is read from the ledger by the caller.
 */
export async function recordLotLease(
  pool: Pool,
  input: {
    userId: string;
    lot: { placeRef: string | null; minimumMinor: number; currency: string; tokensPerUnit: number | null };
    earnedWholeUnits: number;
    investedWholeUnits: number;
    recordedBy: string;
    badgesOn: boolean;
  },
  handOver: (pool: Pool, h: { homeRef: string; reservationId: string | null; userId: string; recordedBy: string; minShares: number | null; investedUnits: number; earnedUnits: number; badgesOn: boolean }) => Promise<{ ok: true; handoverId: string } | { ok: false; code: string; message?: string }>,
): Promise<LeaseResult> {
  const placeRef = input.lot.placeRef;
  if (!placeRef) return { ok: false, code: "LOT_HAS_NO_PLACE", message: "This lot names no place in the registry, so its lease has nowhere to be recorded." };
  const n = leaseUnitsForLot(input.lot.minimumMinor, minorDigits(input.lot.currency || undefined), input.lot.tokensPerUnit);
  if (n === null) return { ok: false, code: "LEASE_RATE_UNSET", message: "The campaign has no rate yet, so the lease's units cannot be worked out." };
  const holds = await crowdpoolHoldsOn(pool, placeRef);
  if (!holds.some((h) => h.userIds.includes(input.userId))) {
    return { ok: false, code: "LOT_NOT_HELD_FOR_PERSON", message: "No confirmed offer holds this lot for this person." };
  }
  const lock = await leaseLockedUnits(pool, input.userId);
  const free = unitsFreeForALease(Math.floor(Math.max(0, input.earnedWholeUnits)) + Math.floor(Math.max(0, input.investedWholeUnits)), lock);
  if (free === null) return { ok: false, code: "LOCK_UNSIZED", message: "Another lease of theirs cannot be sized, so no units are counted free." };
  if (free < n) return { ok: false, code: "LEASE_UNITS_SHORT", message: "They do not yet hold the units this lot's lease needs, beyond what their other leases lock." };
  const r = await handOver(pool, { homeRef: placeRef, reservationId: null, userId: input.userId, recordedBy: input.recordedBy, minShares: n, investedUnits: 0, earnedUnits: free, badgesOn: input.badgesOn });
  if (!r.ok) return { ok: false, code: r.code, message: r.message ?? "The home way refused the lease." };
  return { ok: true, handoverId: r.handoverId, units: n };
}
