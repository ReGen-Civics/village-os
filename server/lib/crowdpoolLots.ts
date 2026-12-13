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
 * A co-founder's own lot lease is a crowdpool record (`crowdpool_lot_leases`, ENGINE's table), never a home handed
 * over on the investor path: R21 keeps the outer parcels separate, and the investor path's handover is its own act.
 * So the only investor record a crowdpool holder may make on their own lot is a home handed over to them.
 *
 * ONE PLACE, ONE WRITER AT A TIME. A check and its write are two statements, and two doors pressing together could
 * each read "free" and both write. `withPlaceLock` serializes every check-then-write on one place with a named
 * lock that is per database (two villages on one server never share it) and per place, held on one connection
 * for the check and the write.
 *
 * THE LEASE LOCK (R19). While a lease holds, the N units backing it are locked from claim to Hypha, redemption,
 * sending and exit, and keep every right they carry (Voice among them). N is fixed when the lease is recorded
 * (`leaseUnitsForLot`, the contract) and stored on the lease, so `leaseLockedUnits` is a sum of recorded facts, never
 * a figure re-derived from a rate that may since have changed. The lock that BINDS is the ledger's: the economics
 * lane's unit-lock law (`lockUnits` in its server/lib/ledger.ts, on `wt/crowdpool-econ`) refuses every posting that
 * would take a member below their locked sum, whichever module posts it. `recordLotLease` takes that function as
 * `deps.lockUnits`; until the coordinator relays ECON's seam it is null, the lease is recorded unlocked in the ledger,
 * and the result says so (`ledgerLocked: false`). Measured on 67f644c3: sending equity is already closed (only credit
 * tokens may be transferable, a boot invariant) and redemption is credit-only (server/lib/redemption.ts).
 *
 * FIRST COME, FIRST SERVED (R27, R29 item 2) is the contract's `assignLotsFirstCome` in v1.2; this file applies it
 * once v1.2 is vendored, and never computes a second order of its own.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { leaseUnitsForLot, lotMinimumMinor, type TokenRate } from "../../shared/crowdpool";
import { campaignById } from "../repos/crowdpool";
import { appendOfferEvent, offerById, offerEvents } from "../repos/crowdpoolOffers";
import type { NoticeWordsRef } from "../../shared/noticeKeys";
import { minorDigits } from "../../shared/seatSettings";
import {
  crowdpoolHoldsOn,
  currentDatabase,
  holdingLeaseOn,
  endLease,
  holdingLeasesOf,
  leaseById,
  insertLease,
  leasesOfOffer,
  markLeaseShortRow,
  moneyInIdsOfOffer,
  investorHoldsOn,
  offerHoldsLotFor,
  releaseNamedLock,
  takeNamedLock,
  type CrowdpoolHold,
  type InvestorHold,
} from "../repos/placeHolds";

type Db = Pool | PoolConnection;

// ── One writer per place ────────────────────────────────────────────────────

/** How long a press waits for another door's press on the same place before it gives up and says so. */
export const PLACE_LOCK_SECONDS = 10;

/** A place reference as the lock names it: NFKC, trimmed, lower case, as the columns that hold it compare (ADV (d)). */
export function canonicalPlaceRef(placeRef: string): string {
  return String(placeRef ?? "").normalize("NFKC").trim().toLowerCase();
}

/** The lock's name: per database and per place (canonical), hashed to fit MySQL's 64-character limit. */
export function placeLockName(database: string, placeRef: string): string {
  return `place:${crypto.createHash("sha256").update(`${database}\u0000${canonicalPlaceRef(placeRef)}`).digest("hex").slice(0, 56)}`;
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
  /** Whole units locked across every lease this person holds now. */
  units: number;
  leases: Array<{ leaseId: string; lotId: string; units: number }>;
}

/** How many of this person's whole equity units their holding leases lock (R19): the sum of what each recorded. */
export async function leaseLockedUnits(db: Db, userId: string): Promise<LeaseLock> {
  const leases = await holdingLeasesOf(db, userId);
  return { units: leases.reduce((a, l) => a + l.units, 0), leases: leases.map((l) => ({ leaseId: l.id, lotId: l.lotId, units: l.units })) };
}

/** Pure: how many whole units a door may move out of a holding, given the locks. Never negative. */
export function movableUnits(heldWholeUnits: number, lockedUnits: number): number {
  const held = Number.isFinite(heldWholeUnits) ? Math.floor(Math.max(0, heldWholeUnits)) : 0;
  const locked = Number.isFinite(lockedUnits) ? Math.max(0, lockedUnits) : held;
  return Math.max(0, held - locked);
}

/** The ledger lock's reference for a lease: `lease:<id>`, as the economics lane's `lockUnits` and contract v1.2's `leaseLockRef` spell it. */
export function leaseLockRef(leaseId: string): string {
  return `lease:${leaseId}`;
}

/**
 * A lease's id, from the offer that holds the lot (one offer holds one lot, R14) and its generation: 0 for the first
 * lease, then 1, 2 and on for each lease recorded again after one went short. A new generation is a new lock reference,
 * because the ledger never re-locks a released one.
 */
export function leaseIdFor(offerId: string, generation = 0): string {
  const tail = generation > 0 ? `-${generation}` : "";
  const id = `lease-${offerId}${tail}`;
  return id.length <= 40 ? id : `lease-${crypto.createHash("sha256").update(offerId).digest("hex").slice(0, 30)}${tail}`.slice(0, 40);
}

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
 * What a ledger answer means for ending a lease (ECON, 2026-12-12). Released, or released before (a duplicate);
 * `nothing-locked` when no lock was ever made under the lease's reference (a lease recorded while the lock door was
 * not wired), so the ending stands with nothing to free; any other refusal rolls the ending back.
 */
export function releaseVerdict(r: { ok: boolean; duplicate?: boolean; notFound?: boolean }): "released" | "duplicate" | "nothing-locked" | "refused" {
  if (r.ok) return r.duplicate === true ? "duplicate" : "released";
  return r.notFound === true ? "nothing-locked" : "refused";
}

/**
 * End a lease (the offer withdrawn, lapsed or complete, the person leaving, the lot reassigned) and free exactly its
 * units (R19; ADV K-9; ADV's FLOW finding 1). The lease row is read LOCKED and everything after uses its STORED id,
 * never the caller's spelling (the column matches any case, the ledger's lock reference matches byte for byte). The row
 * is ended and the ledger asked to release inside one transaction: a refused or failed release rolls the ending back,
 * so a lease never reads as ended while its units stay locked. If the release went through and the commit did not,
 * the next press finds the lease still holding and the release a duplicate, and ends it: a retry heals. A lease the
 * ledger never locked (recorded before the lock door was wired) ends with nothing to release (`releaseVerdict`).
 */
export async function endLotLease(
  pool: Pool,
  input: { leaseId: string; endedBy: string },
  deps: { releaseUnits: ReleaseUnits | null; now(): Date },
): Promise<{ ok: true; ended: boolean; released: boolean } | { ok: false; code: "NO_SUCH_LEASE" | "LEDGER_RELEASE_REFUSED"; message: string }> {
  // K30 (c): the ledger is asked with no connection held. The lease is read by its STORED id, its lock released through
  // ECON's door, and only then is the row ended: a refused release ends nothing. A crash between the two leaves the lease
  // holding with its lock already gone, which still counts as locked (the safe side); the next ending finds the release
  // done (a duplicate, or notFound) and ends the row.
  const lease = await leaseById(pool, input.leaseId);
  if (!lease) return { ok: false, code: "NO_SUCH_LEASE", message: "There is no such lease." };
  let released = false;
  if (deps.releaseUnits) {
    const r = await deps.releaseUnits({ lockRef: leaseLockRef(lease.id), releasedBy: input.endedBy });
    const verdict = releaseVerdict(r);
    if (verdict === "refused") return { ok: false, code: "LEDGER_RELEASE_REFUSED", message: r.error ?? "The ledger refused to release the lease's units." };
    released = verdict === "released";
  }
  const ended = await endLease(pool, lease.id, deps.now());
  return { ok: true, ended, released };
}

/** A steward notice, the notification spine's shape (server/lib/notify.ts). */
export interface LeaseNotice {
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  dedupeKey: string;
  /** The notice's key and values (shared/noticeAreas/crowdpool.ts), so the steward reads it in their own language. */
  words?: NoticeWordsRef;
}

/**
 * THE SHORT-LEASE HOOK the economics lane calls when it reverses the record that backed a lease's units (bounced cash).
 * The server wires it at boot: `setLeaseShortListener((pool, e) => markLeaseShort(pool, e, deps))`, ECON's export from
 * server/lib/moneyIn.ts, which calls it once per lock a reversal released, with a canonical `lockRef` and
 * `reversalRef` = `money-in-reversal:<recordId>`, the same on every retry
 * and releases or shrinks that lease's lock (ADV's ECON finding 7; the coordinator's K6). The lease stops counting as
 * held until its N is met again and recorded as a new generation (`recordLotLease`); each steward hears once per
 * reversal. Calling it again for the same reversal changes nothing.
 */
export async function markLeaseShort(
  pool: Pool,
  input: { lockRef: string; reversalRef: string; reason: string },
  deps: { notify(n: LeaseNotice): Promise<{ fresh: boolean }>; stewards(): Promise<string[]> },
): Promise<{ ok: true; marked: boolean } | { ok: false; code: "NOT_A_LEASE_LOCK" }> {
  const m = /^lease:(lease-[A-Za-z0-9_-]{1,34})$/.exec(String(input.lockRef ?? ""));
  if (!m) return { ok: false, code: "NOT_A_LEASE_LOCK" };
  const leaseId = m[1];
  const marked = await markLeaseShortRow(pool, leaseId);
  const ref = String(input.reversalRef ?? "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 64) || "reversal";
  // The economics lane's own reason for the reversal, when it gives one, travels as written.
  const reason = String(input.reason ?? "").trim();
  for (const s of await deps.stewards()) {
    await deps.notify({
      userId: s,
      type: "crowdpool.lease_short",
      title: "A lot's lease is short",
      body: reason
        ? `${reason} The lease no longer counts as held until its units are met again.`
        : "The record that backed this lease was reversed. The lease no longer counts as held until its units are met again.",
      link: "/admin/store?view=crowdpool",
      dedupeKey: `cp:lease-short:${leaseId}:${ref}:${s}`,
      words: reason ? { key: "crowdpool.lotLeaseShort", params: { reason } } : { key: "crowdpool.lotLeaseShortRecordBacked", params: {} },
    });
  }
  return { ok: true, marked };
}

/** End every lease an offer has that has not ended (a lapse, a withdrawal): each through `endLotLease`, by its stored id. */
export async function endLeasesOfOffer(
  pool: Pool,
  input: { offerId: string; endedBy: string },
  deps: { releaseUnits: ReleaseUnits | null; now(): Date },
): Promise<Array<Awaited<ReturnType<typeof endLotLease>>>> {
  const out: Array<Awaited<ReturnType<typeof endLotLease>>> = [];
  for (const l of await leasesOfOffer(pool, input.offerId)) out.push(await endLotLease(pool, { leaseId: l.id, endedBy: input.endedBy }, deps));
  return out;
}

export type LeaseResult =
  | { ok: true; leaseId: string; units: number; duplicate: boolean; ledgerLocked: boolean }
  | { ok: false; code: "LEASE_RATE_UNSET" | "LEASE_UNITS_SHORT" | "LOT_NOT_HELD_FOR_PERSON" | "LOT_ALREADY_LEASED" | "LEDGER_LOCK_REFUSED" | "LEASE_RACED"; message: string };

type LeaseInput = { campaignId: string; lotId: string; offerId: string; userId: string; heldWholeUnits: number };

/** What the checks found: an answer to give now, or the lease to lock and record. */
type LeaseStep = { kind: "answer"; result: LeaseResult } | { kind: "record"; leaseId: string };

/**
 * The lease's checks, on whatever connection the caller holds: the offer holds the lot for the person, no other lease
 * holds it, and they hold N beyond what their other leases lock. A lease of this offer already holding is a duplicate.
 */
async function leaseStep(db: Pool | PoolConnection, input: LeaseInput, n: number, ledgerLocked: boolean): Promise<LeaseStep> {
  if (!(await offerHoldsLotFor(db, input))) {
    return { kind: "answer", result: { ok: false, code: "LOT_NOT_HELD_FOR_PERSON", message: "No confirmed offer holds this lot for this person." } };
  }
  // A lease that went short (its backing was reversed) is recorded again as the next generation, never reused.
  const generations = await leasesOfOffer(db, input.offerId);
  const current = generations.find((l) => l.holds);
  const leaseId = current ? current.id : leaseIdFor(input.offerId, generations.length);
  const standing = await holdingLeaseOn(db, input.campaignId, input.lotId);
  if (standing && standing.id !== leaseId) return { kind: "answer", result: { ok: false, code: "LOT_ALREADY_LEASED", message: "Another lease already holds this lot." } };
  if (standing) return { kind: "answer", result: { ok: true, leaseId, units: standing.units, duplicate: true, ledgerLocked } };
  const lock = await leaseLockedUnits(db, input.userId);
  if (movableUnits(input.heldWholeUnits, lock.units) < n) {
    return { kind: "answer", result: { ok: false, code: "LEASE_UNITS_SHORT", message: "They do not yet hold the units this lot's lease needs, beyond what their other leases lock." } };
  }
  return { kind: "record", leaseId };
}

/**
 * Record a co-founder's lot lease (Q16) once they hold the lot's N units beyond what their other leases already lock
 * (R19), and lock those N units in the ledger when the lock door is wired. Only for a lot a confirmed offer holds for
 * them. Safe to press again: the lease's id and the lock's reference are the offer's, so a retry is a duplicate.
 */
export async function recordLotLease(
  pool: Pool,
  input: {
    campaignId: string;
    lotId: string;
    lotLabel: string;
    offerId: string;
    userId: string;
    placeRef: string | null;
    lotMinimumMinor: number;
    currency: string;
    tokensPerUnit: TokenRate | null;
    /** Whole units of the village's equity the person holds now (Earned Equity, plus invested once money_in exists). */
    heldWholeUnits: number;
    recordedBy: string;
  },
  deps: { lockUnits: LockUnits | null; releaseUnits?: ReleaseUnits | null; earnedEquityDecimals: number; account(userId: string): string; token: string; now(): Date },
): Promise<LeaseResult> {
  const n = leaseUnitsForLot(input.lotMinimumMinor, minorDigits(input.currency || undefined), input.tokensPerUnit);
  if (n === null) return { ok: false, code: "LEASE_RATE_UNSET", message: "The campaign has no rate yet, so the lease's units cannot be worked out." };
  const locked = deps.lockUnits !== null;
  // K30 (c): the ledger is never asked while a connection is held. 1. The checks, read on the pool. 2. The ledger's
  // lock, under the lease's own reference (a retry is its duplicate), with nothing held. 3. The same checks again under
  // the place lock, and the row: a lease row never stands without its lock. 4. A lock no row stands behind is given back.
  const first = await leaseStep(pool, input, n, locked);
  if (first.kind === "answer") return first.result;
  const lockRef = leaseLockRef(first.leaseId);
  if (deps.lockUnits) {
    const backedBy = await moneyInIdsOfOffer(pool, input.offerId);
    const r = await deps.lockUnits({
      backedBy,
      account: deps.account(input.userId),
      tokenType: deps.token,
      units: n * 10 ** deps.earnedEquityDecimals,
      lockRef,
      reason: `Lease on lot ${input.lotLabel}`.slice(0, 200),
      lockedBy: input.recordedBy,
    });
    if (!r.ok) return { ok: false, code: "LEDGER_LOCK_REFUSED", message: r.error ?? "The ledger refused to lock the lease's units." };
  }
  let final: LeaseResult;
  try {
    final = await withPlaceLock(pool, input.placeRef ?? `lot:${input.campaignId}:${input.lotId}`, async (conn): Promise<LeaseResult> => {
      const again = await leaseStep(conn, input, n, locked);
      if (again.kind === "answer") return again.result;
      if (again.leaseId !== first.leaseId) return { ok: false, code: "LEASE_RACED", message: "Another press changed this offer's lease while its units were being locked; ask again." };
      const fresh = await insertLease(conn, { id: first.leaseId, campaignId: input.campaignId, lotId: input.lotId, offerId: input.offerId, userId: input.userId, units: n }, deps.now());
      return { ok: true, leaseId: first.leaseId, units: n, duplicate: !fresh, ledgerLocked: locked };
    });
  } catch (err) {
    if (deps.lockUnits) await giveBackLeaseLock(deps.releaseUnits ?? null, lockRef, input.recordedBy);
    throw err;
  }
  if (deps.lockUnits && !(final.ok && final.leaseId === first.leaseId)) await giveBackLeaseLock(deps.releaseUnits ?? null, lockRef, input.recordedBy);
  return final;
}

/** A lease lock that no lease row stands behind is released; failing that, it is said loudly, never silently kept. */
async function giveBackLeaseLock(releaseUnits: ReleaseUnits | null, lockRef: string, by: string): Promise<void> {
  if (!releaseUnits) {
    console.error(`[crowdpool] the lease lock ${lockRef} stands with no lease row, and no release door is wired`);
    return;
  }
  try {
    const r = await releaseUnits({ lockRef, releasedBy: by });
    if (releaseVerdict(r) === "refused") console.error(`[crowdpool] the lease lock ${lockRef} stands with no lease row: the ledger refused its release (${r.error ?? "no reason"})`);
  } catch (err) {
    console.error(`[crowdpool] the lease lock ${lockRef} stands with no lease row: its release failed`, err);
  }
}

// ── The lease for an offer's lot, once its person holds the units (R19, K17, K24) ──────────────────────────

/**
 * ECON's two ledger doors for a lease, as ONE value: wired together or not at all, so a lease's lock always has its
 * release (the coordinator, 12 Dec). FLOW takes it from `crowdpoolLeaseLedger` (server/lib/crowdpoolLeaseLedger.ts).
 */
export interface LeaseLedger {
  lockUnits: LockUnits;
  releaseUnits: ReleaseUnits;
}

export type OfferLeaseOutcome =
  | LeaseResult
  | { ok: false; code: "OFFER_NOT_FOUND" | "OFFER_HOLDS_NO_LOT" | "LOT_MINIMUM_UNSET" | "NO_ACCOUNT" | "TOKEN_UNREGISTERED"; message: string };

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

/**
 * THE LEASE FOR AN OFFER'S LOT (R19: a lot's lease locks the lot's N units; K17, K24). Reads what `recordLotLease`
 * needs: the offer's assigned lot and its minimum (the lot's own, else its category's), the campaign's currency and
 * rate, and the person's whole units. Then it records the lease once they hold the N units beyond their other
 * leases, and locks them when ECON's doors are wired. `userId` is the person whose units it locks: the one whose units
 * just arrived, or one a steward names. With nobody named (the steward's retry, the daily sweep) it asks for everyone
 * the offer holds the lot for, the maker first, and the first who holds the units gets the lease (`leaseCandidates`,
 * `pickLeaseOutcome`). Idempotent by the offer's own reference: a second call is a duplicate. A refusal
 * (`LEASE_UNITS_SHORT`, `LEASE_RATE_UNSET`, ...) is a state, never an error.
 */
export async function leaseForOffer(pool: Pool, input: { offerId: string; userId?: string | null; recordedBy: string }, deps: OfferLeaseDeps): Promise<OfferLeaseOutcome> {
  const rec = await offerById(pool, input.offerId);
  if (!rec) return { ok: false, code: "OFFER_NOT_FOUND", message: "There is no such offer." };
  const place = rec.offer.place;
  const lotId = place.kind === "lot" ? place.assignedLotId : null;
  if (!lotId) return { ok: false, code: "OFFER_HOLDS_NO_LOT", message: "This offer holds no lot, so there is no lease to record." };
  const people = leaseCandidates(rec.userId, rec.holders.map((h) => h.userId), input.userId);
  if (people.length === 0) return { ok: false, code: "NO_ACCOUNT", message: "The person has no account yet, so no units can be locked for them." };
  const c = await campaignById(pool, rec.offer.campaignId);
  const lot = c ? c.settings.lots.find((l) => l.id === lotId) : undefined;
  if (!c || !lot) return { ok: false, code: "OFFER_HOLDS_NO_LOT", message: "The offer's lot is missing from its campaign." };
  const minimum = lotMinimumMinor(lot, c.settings.categories);
  if (minimum === null) return { ok: false, code: "LOT_MINIMUM_UNSET", message: "The lot has no minimum yet, so its lease's units cannot be worked out." };
  const decimals = deps.earnedEquityDecimals();
  if (decimals === undefined || !Number.isInteger(decimals) || decimals < 0) return { ok: false, code: "TOKEN_UNREGISTERED", message: "Earned Equity is not registered on this village." };
  const outcomes: LeaseResult[] = [];
  for (const userId of people) {
    const heldWholeUnits = Math.floor((await deps.balanceOf(userId)) / 10 ** decimals);
    const r = await recordLotLease(
      pool,
      {
        campaignId: c.id, lotId, lotLabel: lot.label, offerId: input.offerId, userId, placeRef: lot.placeRef ?? null,
        lotMinimumMinor: minimum, currency: c.settings.currency, tokensPerUnit: c.table.tokensPerUnit, heldWholeUnits, recordedBy: input.recordedBy,
      },
      { lockUnits: deps.ledger ? deps.ledger.lockUnits : null, releaseUnits: deps.ledger ? deps.ledger.releaseUnits : null, earnedEquityDecimals: decimals, account: deps.account, token: deps.token, now: deps.now },
    );
    outcomes.push(r);
    if (r.ok) break;
  }
  return pickLeaseOutcome(outcomes);
}

/**
 * Whose units a lease may lock: the one a steward or an issue names, else everyone the offer holds the lot for who has
 * an account, the maker first, each once.
 */
export function leaseCandidates(maker: string | null, holders: readonly (string | null)[], named?: string | null): string[] {
  if (named) return [named];
  const out: string[] = [];
  for (const id of [maker, ...holders]) if (id && !out.includes(id)) out.push(id);
  return out;
}

/**
 * One answer from asking for each person in turn: the lease when anybody got it; else the first refusal that is not
 * about one person's units (the rate, the lot, the ledger), since that is what the stewards can act on; else the first.
 */
export function pickLeaseOutcome(outcomes: readonly LeaseResult[]): LeaseResult {
  const got = outcomes.find((o) => o.ok);
  if (got) return got;
  return outcomes.find((o) => !o.ok && o.code !== "LEASE_UNITS_SHORT") ?? outcomes[0] ?? { ok: false, code: "LEASE_UNITS_SHORT", message: "Nobody was asked." };
}

/**
 * What a lease attempt writes to the offer's history, given the last lease line written there: a new lease, or a
 * refusal that differs from the last line. Never the same line twice running (the daily sweep asks every day), never
 * a duplicate lease, and nothing for an offer with no lot. Null: write nothing.
 */
export function leaseNoteFor(outcome: OfferLeaseOutcome, lastNote: string | null): string | null {
  if (outcome.ok && outcome.duplicate) return null;
  if (!outcome.ok && (outcome.code === "OFFER_NOT_FOUND" || outcome.code === "OFFER_HOLDS_NO_LOT")) return null;
  const note = outcome.ok ? `${outcome.leaseId}: ${outcome.units} units${outcome.ledgerLocked ? ", locked" : ""}` : outcome.code;
  return note === lastNote ? null : note;
}

/**
 * A lease attempt, written to the offer's history for its stewards (kind `lease`): a new lease, or a refusal that
 * differs from the last one written, never the same state twice and never a duplicate lease. An offer with no lot has
 * nothing to say. Never throws: the history is a courtesy, and the units and the lease stand without it.
 */
export async function noteLeaseAttempt(pool: Pool, offerId: string, outcome: OfferLeaseOutcome, now: Date): Promise<void> {
  try {
    if (leaseNoteFor(outcome, "") === null) return;
    const last = (await offerEvents(pool, offerId)).filter((e) => e.kind === "lease").pop();
    const note = leaseNoteFor(outcome, last?.note ?? null);
    if (note === null) return;
    await appendOfferEvent(pool, { offerId, kind: "lease", actorRole: "the village", note }, now);
  } catch (err) {
    console.warn("[crowdpool] a lease attempt could not be written to the offer's history", err);
  }
}

/** Ask for an offer's lease and write what it came to for the stewards (once per change): the retry's and the sweep's one door. */
export async function askLeaseForOffer(pool: Pool, input: { offerId: string; userId?: string | null; recordedBy: string }, deps: OfferLeaseDeps): Promise<OfferLeaseOutcome> {
  const outcome = await leaseForOffer(pool, input, deps);
  await noteLeaseAttempt(pool, input.offerId, outcome, deps.now());
  return outcome;
}
