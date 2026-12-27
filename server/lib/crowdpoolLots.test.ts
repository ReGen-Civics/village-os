/**
 * Lots, the two doors and the lease (tasks.md ENGINE-9; Q16, S13, R19).
 *
 * The investor path's tables and functions are the real ones on a scratch schema (`handOverHome`, `sellParcel`,
 * `insertInvitation`). The crowdpool's own tables are ENGINE's and are not on main yet, so this file makes the five it
 * reads, with only the columns plan.md section 3 gives them, under `CREATE TABLE IF NOT EXISTS`; once ENGINE's
 * migration is vendored those statements are no-ops and the inserts below meet ENGINE's real columns.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertInvitation } from "../repos/investorMilestones";
import { crowdpoolHoldsOn } from "../repos/placeHolds";
import { handOverHome, sellParcel } from "./investorMilestones";
import { EARNED_EQUITY } from "./economy";
import { EARNED_EQUITY_TOKEN } from "../../shared/crowdpool";
import {
  PlaceBusyError,
  crowdpoolHoldsRefuse,
  crowdpoolPlaceRefusal,
  investorHoldsRefuse,
  endLotLease,
  leaseIdFor,
  markLeaseShort,
  leaseLockRef,
  leaseLockedUnits,
  leaseCandidates,
  leaseNoteFor,
  lotReservationRefusal,
  movableUnits,
  noteLeaseAttempt,
  pickLeaseOutcome,
  placeLockName,
  recordLotLease,
  releaseVerdict,
  withPlaceLock,
  type LeaseResult,
  type LockUnits,
  type OfferLeaseOutcome,
} from "./crowdpoolLots";

describe("the two doors, as rules (pure)", () => {
  it("an open invitation or a parcel always holds a place; a home handed over holds it unless it is the person's own lease", () => {
    expect(investorHoldsRefuse([], ["u-a"])).toBeNull();
    expect(investorHoldsRefuse([{ kind: "invitation", id: "i1", userId: null }], ["u-a"])?.code).toBe("LOT_HELD_BY_INVESTOR_PATH");
    expect(investorHoldsRefuse([{ kind: "parcel", id: "s1", userId: "u-a" }], ["u-a"])?.code).toBe("LOT_HELD_BY_INVESTOR_PATH");
    expect(investorHoldsRefuse([{ kind: "handover", id: "h1", userId: "u-a" }], ["u-a"])).toBeNull();
    expect(investorHoldsRefuse([{ kind: "handover", id: "h1", userId: "u-b" }], ["u-a"])?.code).toBe("LOT_HELD_BY_INVESTOR_PATH");
  });

  it("a confirmed crowdpool hold refuses every investor record but the holder's own, and an unknown buyer always", () => {
    const holds = [{ offerId: "o1", lotId: "l1", state: "confirmed", userIds: ["u-a", "u-b"] }];
    expect(crowdpoolHoldsRefuse([], "u-z")).toBeNull();
    expect(crowdpoolHoldsRefuse(holds, "u-b")).toBeNull();
    expect(crowdpoolHoldsRefuse(holds, "u-z")?.code).toBe("PLACE_HELD_BY_CROWDPOOL");
    expect(crowdpoolHoldsRefuse(holds, null)?.code).toBe("PLACE_HELD_BY_CROWDPOOL");
  });

  it("R19: a door moves only what no lease locks, never a negative, and nothing when the lock is not a number", () => {
    expect(movableUnits(250, 200)).toBe(50);
    expect(movableUnits(150, 200)).toBe(0);
    expect(movableUnits(Number.NaN, 0)).toBe(0);
    expect(movableUnits(250, Number.NaN)).toBe(0);
  });

  it("a lease's ledger lock is named lease:<id>, as the economics lane and contract v1.2 spell it", () => {
    expect(leaseLockRef("lease-off-1")).toBe("lease:lease-off-1");
  });

  it("one lease per offer, its id inside the table's 40 characters", () => {
    expect(leaseIdFor("off-0123456789abcdef")).toBe("lease-off-0123456789abcdef");
    expect(leaseIdFor("x".repeat(40)).length).toBeLessThanOrEqual(40);
    expect(leaseIdFor("off-1", 2)).toBe("lease-off-1-2");
    expect(leaseIdFor("x".repeat(40), 3).endsWith("-3")).toBe(true);
    expect(leaseIdFor("x".repeat(40))).toBe(leaseIdFor("x".repeat(40)));
  });

  it("names its lock per database and per place, inside MySQL's 64 characters", () => {
    const a = placeLockName("village_a", "lot-1");
    // ADV (d): one place is one lock however its reference is spelled.
    expect(placeLockName("village_a", " LOT-1 ")).toBe(a);
    expect(placeLockName("village_a", "ｌｏｔ-1")).toBe(a);
    expect(a.length).toBeLessThanOrEqual(64);
    expect(placeLockName("village_b", "lot-1")).not.toBe(a);
    expect(placeLockName("village_a", "lot-2")).not.toBe(a);
    expect(placeLockName("village_a", "lot-1")).toBe(a);
  });
});

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

async function member(id: string): Promise<string> {
  await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)", [id, id, `${id}@examples.invalid`]);
  return id;
}

/**
 * ENGINE's tables as its migration (`0471_crowdpool_village_campaigns.sql`, first written as 9999_ on wt/crowdpool-engine 5e910b48) makes
 * them, only the columns read or required here, with ENGINE's keys (a lot id is unique inside its campaign). No-ops
 * once ENGINE's migration is vendored and runs at provisioning.
 */
async function crowdpoolTables(): Promise<void> {
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_campaigns` (`id` varchar(40) NOT NULL, `slug` varchar(80) NOT NULL, `title` varchar(200) NOT NULL, `currency` char(3) NULL, `tokens_per_unit` decimal(18,6) NULL, PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_lot_categories` (`campaign_id` varchar(40) NOT NULL, `id` varchar(80) NOT NULL, `label` varchar(120) NOT NULL, `minimum_minor` bigint NOT NULL, PRIMARY KEY (`campaign_id`, `id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_lots` (`campaign_id` varchar(40) NOT NULL, `id` varchar(80) NOT NULL, `category_id` varchar(80) NOT NULL, `label` varchar(120) NOT NULL, `minimum_minor` bigint NULL, `place_ref` varchar(64) NULL, PRIMARY KEY (`campaign_id`, `id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_lot_leases` (`id` varchar(40) NOT NULL, `campaign_id` varchar(40) NOT NULL, `lot_id` varchar(80) NOT NULL, `offer_id` varchar(40) NOT NULL, `user_id` varchar(64) NOT NULL, `units` bigint NOT NULL, `holds` tinyint NOT NULL DEFAULT 1, `started_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `ended_at` timestamp(3) NULL, PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_offers` (`id` varchar(40) NOT NULL, `campaign_id` varchar(40) NOT NULL, `user_id` varchar(64) NULL, `seat_kind` varchar(16) NOT NULL, `place_kind` varchar(8) NOT NULL, `assigned_lot_id` varchar(80) NULL, `state` varchar(16) NOT NULL DEFAULT 'draft', PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_offer_holders` (`offer_id` varchar(40) NOT NULL, `ref` varchar(64) NOT NULL, `user_id` varchar(64) NULL, PRIMARY KEY (`offer_id`, `ref`))");
}

async function lot(id: string, placeRef: string | null, minimumMinor: number | null, campaign = "camp-l", category = "cat-l"): Promise<void> {
  await q("INSERT INTO `crowdpool_lots` (`campaign_id`, `id`, `category_id`, `label`, `minimum_minor`, `place_ref`) VALUES (?,?,?,?,?,?)", [campaign, id, category, id.toUpperCase(), minimumMinor, placeRef]);
}

async function offer(id: string, lotId: string | null, state: string, userId: string | null, holders: string[] = [], campaign = "camp-l"): Promise<void> {
  await q("INSERT INTO `crowdpool_offers` (`id`, `campaign_id`, `user_id`, `seat_kind`, `place_kind`, `assigned_lot_id`, `state`) VALUES (?,?,?,?,?,?,?)", [id, campaign, userId, "person", "lot", lotId, state]);
  for (const h of holders) await q("INSERT INTO `crowdpool_offer_holders` (`offer_id`, `ref`, `user_id`) VALUES (?,?,?)", [id, h, h]);
}

const home = (homeRef: string, userId: string, earnedUnits = 1_000_000) => ({
  homeRef, reservationId: null, userId, recordedBy: "u-steward", minShares: 1, investedUnits: 0, earnedUnits, badgesOn: false,
});

describe("the lease ledger's side of the seat-settings wall (pure)", () => {
  it("the economy's Earned Equity, which the lease ledger locks, is the contract's EARNED_EQUITY_TOKEN", () => {
    expect(EARNED_EQUITY).toBe(EARNED_EQUITY_TOKEN);
  });
});

describe("the lease's history and whose units (pure; R19)", () => {
  const short = { ok: false, code: "LEASE_UNITS_SHORT", message: "" } as const;
  const leased: OfferLeaseOutcome = { ok: true, leaseId: "lease-of-1", units: 500, duplicate: false, ledgerLocked: true };

  it("a state is written when it changes, never the same line twice running, so a daily sweep writes nobody up daily", () => {
    // Five days short, then the units arrive, then the sweep and a later issue both find the lease standing.
    const days: OfferLeaseOutcome[] = [short, short, short, short, short, leased, { ...leased, duplicate: true }, { ...leased, duplicate: true }];
    const written: string[] = [];
    for (const outcome of days) {
      const note = leaseNoteFor(outcome, written.at(-1) ?? null);
      if (note !== null) written.push(note);
    }
    expect(written).toEqual(["LEASE_UNITS_SHORT", "lease-of-1: 500 units, locked"]);
    // A new state after an old one is written; a lease with no ledger door says so by leaving "locked" off.
    expect(leaseNoteFor({ ok: false, code: "LEASE_RATE_UNSET", message: "" }, "LEASE_UNITS_SHORT")).toBe("LEASE_RATE_UNSET");
    expect(leaseNoteFor({ ...leased, ledgerLocked: false }, "LEASE_UNITS_SHORT")).toBe("lease-of-1: 500 units");
    // Short again once the lease went short and ended: a change, so written.
    expect(leaseNoteFor(short, "lease-of-1: 500 units, locked")).toBe("LEASE_UNITS_SHORT");
    // An offer with no lot, or no offer: nothing to say.
    expect(leaseNoteFor({ ok: false, code: "OFFER_HOLDS_NO_LOT", message: "" }, null)).toBeNull();
    expect(leaseNoteFor({ ok: false, code: "OFFER_NOT_FOUND", message: "" }, null)).toBeNull();
  });

  it("whose units: the one named, else everyone the offer holds the lot for with an account, the maker first, each once", () => {
    expect(leaseCandidates("u-maker", ["u-maker", "u-holder", null, "u-holder"], null)).toEqual(["u-maker", "u-holder"]);
    expect(leaseCandidates(null, [null, "u-holder"])).toEqual(["u-holder"]);
    expect(leaseCandidates("u-maker", ["u-holder"], "u-named")).toEqual(["u-named"]);
    expect(leaseCandidates(null, [null])).toEqual([]);
  });

  it("one answer from asking each person: the lease if anybody got it, else what the stewards can act on, else short", () => {
    const got: LeaseResult = { ok: true, leaseId: "lease-of-1", units: 500, duplicate: false, ledgerLocked: true };
    const refused: LeaseResult = { ok: false, code: "LEDGER_LOCK_REFUSED", message: "the ledger said no" };
    expect(pickLeaseOutcome([short, got])).toBe(got);
    expect(pickLeaseOutcome([short, refused])).toBe(refused);
    expect(pickLeaseOutcome([short, short])).toBe(short as LeaseResult);
    expect(pickLeaseOutcome([])).toMatchObject({ ok: false, code: "LEASE_UNITS_SHORT" });
  });
});

describe("ending a lease: what the ledger's answer means (pure)", () => {
  it("released, released before, never locked, or refused: only a refusal keeps the lease holding", () => {
    expect(releaseVerdict({ ok: true, duplicate: false })).toBe("released");
    expect(releaseVerdict({ ok: true })).toBe("released");
    expect(releaseVerdict({ ok: true, duplicate: true })).toBe("duplicate");
    // ECON's #2500 at a027573a: no lock was ever made under the reference.
    expect(releaseVerdict({ ok: false, notFound: true })).toBe("nothing-locked");
    // Every other refusal rolls the ending back, and so does a notFound that is not exactly true.
    expect(releaseVerdict({ ok: false })).toBe("refused");
    expect(releaseVerdict({ ok: false, notFound: false })).toBe("refused");
    expect(releaseVerdict({ ok: false, duplicate: true })).toBe("refused");
  });
});

describe.skipIf(!configured)("the two doors on a real schema", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 10 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    for (const u of ["u-a", "u-b", "u-c", "u-steward"]) await member(u);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("with no crowdpool rows yet, no crowdpool lot holds anything, and the investor door is unchanged", async () => {
    expect(await crowdpoolHoldsOn(pool, "place-early")).toEqual([]);
    expect(await crowdpoolPlaceRefusal(pool, "place-early", "u-a")).toBeNull();
    expect(await leaseLockedUnits(pool, "u-a")).toEqual({ units: 0, leases: [] });
    expect((await handOverHome(pool, home("place-early", "u-a"))).ok).toBe(true);
  });

  it("ENGINE-9: the crowdpool refuses a lot an open investor invitation or a parcel sold holds; a closed invitation frees it", async () => {
    await crowdpoolTables();
    const inv = await insertInvitation(pool, { way: "home", title: "A home", placeRef: "place-inv", createdBy: "u-steward" });
    expect((await lotReservationRefusal(pool, { placeRef: "place-inv", forUserIds: ["u-a"] }))?.code).toBe("LOT_HELD_BY_INVESTOR_PATH");
    await q("UPDATE `investor_invitations` SET `status` = 'closed' WHERE `id` = ?", [inv]);
    expect(await lotReservationRefusal(pool, { placeRef: "place-inv", forUserIds: ["u-a"] })).toBeNull();

    const parcel = await insertInvitation(pool, { way: "parcel", title: "A parcel", placeRef: "place-parcel", createdBy: "u-steward" });
    expect((await sellParcel(pool, { invitationId: parcel, userId: "u-b", recordedBy: "u-steward", badgesOn: false })).ok).toBe(true);
    expect((await lotReservationRefusal(pool, { placeRef: "place-parcel", forUserIds: ["u-a"] }))?.code).toBe("LOT_HELD_BY_INVESTOR_PATH");
    // A lot that names no place cannot be held on a door that names places.
    expect(await lotReservationRefusal(pool, { placeRef: null, forUserIds: ["u-a"] })).toBeNull();
  });

  it("ENGINE-9: a home handed over holds the lot against everyone but the person it was handed to", async () => {
    expect((await handOverHome(pool, home("place-home", "u-a"))).ok).toBe(true);
    expect(await lotReservationRefusal(pool, { placeRef: "place-home", forUserIds: ["u-a"] })).toBeNull();
    expect((await lotReservationRefusal(pool, { placeRef: "place-home", forUserIds: ["u-b"] }))?.code).toBe("LOT_HELD_BY_INVESTOR_PATH");
  });

  it("ENGINE-9, the reverse: the investor path refuses a home or a parcel on a place a confirmed offer holds for somebody else", async () => {
    await lot("lot-r", "place-r", 20_000_000);
    await offer("off-r", "lot-r", "confirmed", "u-a", ["u-b"]);
    expect(await handOverHome(pool, home("place-r", "u-c"))).toMatchObject({ ok: false, code: "PLACE_HELD_BY_CROWDPOOL" });
    const parcel = await insertInvitation(pool, { way: "parcel", title: "Same ground", placeRef: "place-r", createdBy: "u-steward" });
    expect(await sellParcel(pool, { invitationId: parcel, userId: "u-c", recordedBy: "u-steward", badgesOn: false })).toMatchObject({ ok: false, code: "PLACE_HELD_BY_CROWDPOOL" });
    expect(await sellParcel(pool, { invitationId: parcel, userId: null, recordedBy: "u-steward", badgesOn: false })).toMatchObject({ ok: false, code: "PLACE_HELD_BY_CROWDPOOL" });
    // A household member the offer names may take the lease: it is their own lot.
    expect((await handOverHome(pool, home("place-r", "u-b"))).ok).toBe(true);
  });

  it("S13: a shortlisted or accepted offer holds its lot inside the crowdpool only; the investor path sees it from confirmation", async () => {
    await lot("lot-s", "place-s", 20_000_000);
    await offer("off-s1", "lot-s", "shortlisted", "u-a");
    await offer("off-s2", "lot-s", "accepted", "u-a");
    expect(await crowdpoolPlaceRefusal(pool, "place-s", "u-c")).toBeNull();
    await q("UPDATE `crowdpool_offers` SET `state` = 'delivering' WHERE `id` = 'off-s2'");
    expect((await crowdpoolPlaceRefusal(pool, "place-s", "u-c"))?.code).toBe("PLACE_HELD_BY_CROWDPOOL");
    // An offer that ended no longer holds anything.
    await q("UPDATE `crowdpool_offers` SET `state` = 'withdrawn' WHERE `id` = 'off-s2'");
    expect(await crowdpoolPlaceRefusal(pool, "place-s", "u-c")).toBeNull();
  });

  it("one writer per place: a second press on the same place waits for the first, and gives up by name when it waits too long", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const first = withPlaceLock(pool, "place-lock", async () => {
      await gate;
      return "first";
    });
    // Let the first take its lock before the second asks.
    await new Promise((r) => setTimeout(r, 150));
    await expect(withPlaceLock(pool, "place-lock", async () => "second", 1)).rejects.toBeInstanceOf(PlaceBusyError);
    // Another place is never held up by it.
    expect(await withPlaceLock(pool, "place-other", async () => "other", 1)).toBe("other");
    const waiting = withPlaceLock(pool, "place-lock", async () => "second", 5);
    release();
    expect(await first).toBe("first");
    expect(await waiting).toBe("second");
  });

  it("Q16, R19: a lease is recorded once N is held beyond what other leases lock, and its N is locked in the ledger under the lease's reference", async () => {
    await q("INSERT INTO `crowdpool_campaigns` (`id`, `slug`, `title`, `currency`, `tokens_per_unit`) VALUES ('camp-l', 'founding', 'Founding', 'USD', 1)");
    const u = await member("u-lease");
    await lot("lot-l1", "place-l1", 20_000_000);
    await lot("lot-l2", null, 10_000_000);
    await offer("off-l1", "lot-l1", "confirmed", u);
    await offer("off-l2", "lot-l2", "delivering", u);
    const locks: Array<Parameters<LockUnits>[0]> = [];
    let refuse = false;
    const lockUnits: LockUnits = async (input) => {
      if (refuse) return { ok: false, duplicate: false, error: "the ledger said no" };
      const dup = locks.some((l) => l.lockRef === input.lockRef);
      if (!dup) locks.push(input);
      return { ok: true, duplicate: dup };
    };
    const deps = { lockUnits, earnedEquityDecimals: 0, account: (id: string) => `mem:${id}`, token: "earned-equity", now: () => new Date("2027-02-01T00:00:00Z") };
    const args = (offerId: string, lotId: string, placeRef: string | null, min: number, held: number) => ({
      campaignId: "camp-l", lotId, lotLabel: lotId.toUpperCase(), offerId, userId: u, placeRef, lotMinimumMinor: min, currency: "USD", tokensPerUnit: 1, heldWholeUnits: held, recordedBy: "u-steward",
    });

    expect(await recordLotLease(pool, args("off-l1", "lot-l1", "place-l1", 20_000_000, 199_999), deps)).toMatchObject({ ok: false, code: "LEASE_UNITS_SHORT" });
    expect(locks).toEqual([]);
    expect(await recordLotLease(pool, args("off-l1", "lot-l1", "place-l1", 20_000_000, 250_000), deps)).toEqual({ ok: true, leaseId: "lease-off-l1", units: 200_000, duplicate: false, ledgerLocked: true });
    expect(locks).toEqual([{ backedBy: [], account: `mem:${u}`, tokenType: "earned-equity", units: 200_000, lockRef: "lease:lease-off-l1", reason: "Lease on lot LOT-L1", lockedBy: "u-steward" }]);
    // Pressed again: the same lease and the same lock, never a second of either.
    expect(await recordLotLease(pool, args("off-l1", "lot-l1", "place-l1", 20_000_000, 250_000), deps)).toMatchObject({ ok: true, duplicate: true });
    expect(locks).toHaveLength(1);
    expect(await leaseLockedUnits(pool, u)).toEqual({ units: 200_000, leases: [{ leaseId: "lease-off-l1", lotId: "lot-l1", units: 200_000 }] });
    // 250000 held, 200000 locked by the first lease: 50000 free, under the second lot's 100000.
    expect(await recordLotLease(pool, args("off-l2", "lot-l2", null, 10_000_000, 250_000), deps)).toMatchObject({ ok: false, code: "LEASE_UNITS_SHORT" });
    // The ledger refuses the lock: no lease row stands without it.
    refuse = true;
    expect(await recordLotLease(pool, args("off-l2", "lot-l2", null, 10_000_000, 300_000), deps)).toMatchObject({ ok: false, code: "LEDGER_LOCK_REFUSED" });
    expect((await leaseLockedUnits(pool, u)).units).toBe(200_000);
    refuse = false;
    expect(await recordLotLease(pool, args("off-l2", "lot-l2", null, 10_000_000, 300_000), deps)).toMatchObject({ ok: true, units: 100_000 });
    expect((await leaseLockedUnits(pool, u)).units).toBe(300_000);

    // A lease ends: its row stops holding, exactly its lock is released, and pressing again changes nothing.
    const released: string[] = [];
    const endDeps = { releaseUnits: async (i: { lockRef: string; releasedBy: string }) => { const dup = released.includes(i.lockRef); if (!dup) released.push(i.lockRef); return { ok: true, duplicate: dup }; }, now: () => new Date("2027-03-01T00:00:00Z") };
    expect(await endLotLease(pool, { leaseId: "lease-off-l1", endedBy: "u-steward" }, endDeps)).toEqual({ ok: true, ended: true, released: true });
    expect(await endLotLease(pool, { leaseId: "lease-off-l1", endedBy: "u-steward" }, endDeps)).toEqual({ ok: true, ended: false, released: false });
    expect(released).toEqual(["lease:lease-off-l1"]);
    expect(await leaseLockedUnits(pool, u)).toEqual({ units: 100_000, leases: [{ leaseId: "lease-off-l2", lotId: "lot-l2", units: 100_000 }] });
    // ECON reverses the cash behind lease-off-l2: the hook marks it short, the stewards hear once, it stops counting.
    const notices: string[] = [];
    const hookDeps = { notify: async (n: { dedupeKey: string }) => { const fresh = !notices.includes(n.dedupeKey); if (fresh) notices.push(n.dedupeKey); return { fresh }; }, stewards: async () => ["st-1", "st-2"] };
    expect(await markLeaseShort(pool, { lockRef: "lease:lease-off-l2", reversalRef: "rev-1", reason: "The payment bounced." }, hookDeps)).toEqual({ ok: true, marked: true });
    expect(await markLeaseShort(pool, { lockRef: "lease:lease-off-l2", reversalRef: "rev-1", reason: "The payment bounced." }, hookDeps)).toEqual({ ok: true, marked: false });
    expect(notices).toEqual(["cp:lease-short:lease-off-l2:rev-1:st-1", "cp:lease-short:lease-off-l2:rev-1:st-2"]);
    expect((await leaseLockedUnits(pool, u)).units).toBe(0);
    expect(await markLeaseShort(pool, { lockRef: "crowdpool:anything", reversalRef: "r", reason: "" }, hookDeps)).toEqual({ ok: false, code: "NOT_A_LEASE_LOCK" });
    // ADV (c): a short lease can be ended, and is stamped ended once.
    const shortEnd = await endLotLease(pool, { leaseId: "lease-off-l2", endedBy: "u-steward" }, { releaseUnits: async () => ({ ok: true, duplicate: true }), now: () => new Date("2027-03-02T00:00:00Z") });
    expect(shortEnd).toEqual({ ok: true, ended: true, released: false });
    const [[endedRow]] = (await q("SELECT `holds`, `ended_at` FROM `crowdpool_lot_leases` WHERE `id` = 'lease-off-l2'")) as any;
    expect(Number(endedRow.holds)).toBe(0);
    expect(endedRow.ended_at).not.toBeNull();
    // N met again: the lease is recorded as the next generation, under a new lock reference, naming the offer's own
    // money_in records as what may back it (ECON: only their reversal may take the lock's units).
    await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `money_in_id`) VALUES ('dl-l2-cash', 'off-l2', 'p-cash', '2027-01-01', 100, 'mi-77')");
    expect(await recordLotLease(pool, args("off-l2", "lot-l2", null, 10_000_000, 300_000), deps)).toMatchObject({ ok: true, leaseId: "lease-off-l2-1", units: 100_000, duplicate: false });
    expect(locks.find((l) => l.lockRef === "lease:lease-off-l2-1")?.backedBy).toEqual(["mi-77"]);
    expect((await leaseLockedUnits(pool, u)).units).toBe(100_000);
    // ADV's FLOW finding 1: a refused release rolls the ending back, so the lease still holds and its units stay counted.
    expect(await endLotLease(pool, { leaseId: "lease-off-l2-1", endedBy: "u-steward" }, { releaseUnits: async () => ({ ok: false, error: "no" }), now: () => new Date() })).toMatchObject({ ok: false, code: "LEDGER_RELEASE_REFUSED" });
    expect((await leaseLockedUnits(pool, u)).units).toBe(100_000);
    // Asked by the id in another case, the ledger is asked for the STORED id's lock, and both come apart never.
    const asked: string[] = [];
    expect(await endLotLease(pool, { leaseId: "LEASE-OFF-L2-1", endedBy: "u-steward" }, { releaseUnits: async (i) => { asked.push(i.lockRef); return { ok: true, duplicate: false }; }, now: () => new Date() })).toEqual({ ok: true, ended: true, released: true });
    expect(asked).toEqual(["lease:lease-off-l2-1"]);
    expect((await leaseLockedUnits(pool, u)).units).toBe(0);
    expect(await endLotLease(pool, { leaseId: "no-such-lease", endedBy: "u-steward" }, endDeps)).toMatchObject({ ok: false, code: "NO_SUCH_LEASE" });
    // A lease recorded while the lock door was not wired: the ledger never locked it and says so (`notFound`), so the
    // lease ends with nothing to release, and stops counting.
    await q("INSERT INTO `crowdpool_lot_leases` (`id`, `campaign_id`, `lot_id`, `offer_id`, `user_id`, `units`) VALUES ('lease-nl-1', 'camp-l', 'lot-nl', 'off-nl', 'u-never-locked', 5)");
    expect((await leaseLockedUnits(pool, "u-never-locked")).units).toBe(5);
    const notFound = async () => ({ ok: false, duplicate: false, notFound: true, error: "no lock stands under \"lease:lease-nl-1\"" });
    expect(await endLotLease(pool, { leaseId: "lease-nl-1", endedBy: "u-steward" }, { releaseUnits: notFound, now: () => new Date() })).toEqual({ ok: true, ended: true, released: false });
    expect((await leaseLockedUnits(pool, "u-never-locked")).units).toBe(0);
  });

  it("Q16: never a lease for a lot no confirmed offer holds for the person, never two on one lot, never with a blank rate", async () => {
    const deps = { lockUnits: null, earnedEquityDecimals: 0, account: (id: string) => `mem:${id}`, token: "earned-equity", now: () => new Date() };
    const base = { campaignId: "camp-l", lotLabel: "X", currency: "USD", tokensPerUnit: 1, heldWholeUnits: 10_000_000, recordedBy: "u-steward", lotMinimumMinor: 20_000_000 };
    // off-s1 is shortlisted only: it holds nothing yet.
    expect(await recordLotLease(pool, { ...base, lotId: "lot-s", offerId: "off-s1", userId: "u-a", placeRef: "place-s" }, deps)).toMatchObject({ ok: false, code: "LOT_NOT_HELD_FOR_PERSON" });
    // u-c is not on off-r.
    expect(await recordLotLease(pool, { ...base, lotId: "lot-r", offerId: "off-r", userId: "u-c", placeRef: "place-r" }, deps)).toMatchObject({ ok: false, code: "LOT_NOT_HELD_FOR_PERSON" });
    // u-b is a holder on off-r: their lease is recorded, unlocked in the ledger while the lock door is unwired, and says so.
    expect(await recordLotLease(pool, { ...base, lotId: "lot-r", offerId: "off-r", userId: "u-b", placeRef: "place-r" }, deps)).toMatchObject({ ok: true, ledgerLocked: false });
    // A second confirmed offer on the same lot (a defect elsewhere) cannot lease it again.
    await offer("off-r2", "lot-r", "confirmed", "u-c");
    expect(await recordLotLease(pool, { ...base, lotId: "lot-r", offerId: "off-r2", userId: "u-c", placeRef: "place-r" }, deps)).toMatchObject({ ok: false, code: "LOT_ALREADY_LEASED" });
    expect(await recordLotLease(pool, { ...base, lotId: "lot-r", offerId: "off-r", userId: "u-b", placeRef: "place-r", tokensPerUnit: null }, deps)).toMatchObject({ ok: false, code: "LEASE_RATE_UNSET" });
  });

  it("K50 finding 4: a lease note on an offer whose campaign a removal took writes nothing; with the campaign there, once", async () => {
    const outcome: OfferLeaseOutcome = { ok: false, code: "NO_ACCOUNT", message: "no account" };
    const notes = async () => Number(((await q("SELECT COUNT(*) AS n FROM `crowdpool_offer_events` WHERE `offer_id` = 'off-gone' AND `kind` = 'lease'")) as any)[0][0].n);
    await offer("off-gone", "lot-gone", "confirmed", "u-a", [], "camp-gone");
    await noteLeaseAttempt(pool, "off-gone", outcome, new Date());
    expect(await notes()).toBe(0);
    await q("INSERT INTO `crowdpool_campaigns` (`id`, `slug`, `title`, `currency`, `tokens_per_unit`) VALUES ('camp-gone', 'gone', 'Gone', 'USD', 1)");
    await noteLeaseAttempt(pool, "off-gone", outcome, new Date());
    await noteLeaseAttempt(pool, "off-gone", outcome, new Date());
    expect(await notes()).toBe(1);
  });
});
