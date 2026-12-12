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
import {
  PlaceBusyError,
  crowdpoolHoldsRefuse,
  crowdpoolPlaceRefusal,
  investorHoldsRefuse,
  leaseLockedUnits,
  lotReservationRefusal,
  movableUnits,
  placeLockName,
  recordLotLease,
  unitsFreeForALease,
  withPlaceLock,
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

  it("R19: a door moves only what no lease locks, and nothing while a lock cannot be sized", () => {
    expect(movableUnits(250, { units: 200, locksAll: false })).toBe(50);
    expect(movableUnits(150, { units: 200, locksAll: false })).toBe(0);
    expect(movableUnits(250, { units: 0, locksAll: true })).toBe(0);
    expect(movableUnits(Number.NaN, { units: 0, locksAll: false })).toBe(0);
    expect(unitsFreeForALease(250, { units: 200, locksAll: false })).toBe(50);
    expect(unitsFreeForALease(250, { units: 0, locksAll: true })).toBeNull();
  });

  it("names its lock per database and per place, inside MySQL's 64 characters", () => {
    const a = placeLockName("village_a", "lot-1");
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

/** ENGINE's five tables as plan.md section 3 names them, only the columns read here. No-ops once ENGINE's exist. */
async function crowdpoolTables(): Promise<void> {
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_campaigns` (`id` varchar(40) NOT NULL, `currency` char(3) NULL, `tokens_per_unit` decimal(18,6) NULL, PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_lot_categories` (`id` varchar(40) NOT NULL, `campaign_id` varchar(40) NOT NULL, `minimum_minor` bigint NOT NULL, PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_lots` (`id` varchar(40) NOT NULL, `campaign_id` varchar(40) NOT NULL, `category_id` varchar(40) NOT NULL, `minimum_minor` bigint NULL, `place_ref` varchar(64) NULL, PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_offers` (`id` varchar(40) NOT NULL, `campaign_id` varchar(40) NOT NULL, `user_id` varchar(64) NULL, `assigned_lot_id` varchar(40) NULL, `state` varchar(16) NOT NULL, PRIMARY KEY (`id`))");
  await q("CREATE TABLE IF NOT EXISTS `crowdpool_offer_holders` (`offer_id` varchar(40) NOT NULL, `ref` varchar(64) NOT NULL, `user_id` varchar(64) NULL)");
}

async function lot(id: string, placeRef: string, minimumMinor: number | null, campaign = "camp-l", category = "cat-l"): Promise<void> {
  await q("INSERT INTO `crowdpool_lots` (`id`, `campaign_id`, `category_id`, `minimum_minor`, `place_ref`) VALUES (?,?,?,?,?)", [id, campaign, category, minimumMinor, placeRef]);
}

async function offer(id: string, lotId: string | null, state: string, userId: string | null, holders: string[] = []): Promise<void> {
  await q("INSERT INTO `crowdpool_offers` (`id`, `campaign_id`, `user_id`, `assigned_lot_id`, `state`) VALUES (?,?,?,?,?)", [id, "camp-l", userId, lotId, state]);
  for (const h of holders) await q("INSERT INTO `crowdpool_offer_holders` (`offer_id`, `ref`, `user_id`) VALUES (?,?,?)", [id, h, h]);
}

const home = (homeRef: string, userId: string, earnedUnits = 1_000_000) => ({
  homeRef, reservationId: null, userId, recordedBy: "u-steward", minShares: 1, investedUnits: 0, earnedUnits, badgesOn: false,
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

  it("before ENGINE's tables exist, no crowdpool lot holds anything, and the investor door is unchanged", async () => {
    expect(await crowdpoolHoldsOn(pool, "place-early")).toEqual([]);
    expect(await crowdpoolPlaceRefusal(pool, "place-early", "u-a")).toBeNull();
    expect(await leaseLockedUnits(pool, "u-a")).toEqual({ units: 0, leases: [], locksAll: false });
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

  it("R19: a lease on a crowdpool lot locks the lot's N units; a blank rate locks everything", async () => {
    await q("INSERT INTO `crowdpool_campaigns` (`id`, `currency`, `tokens_per_unit`) VALUES ('camp-l', 'USD', 1), ('camp-blank', 'USD', NULL)");
    await q("INSERT INTO `crowdpool_lot_categories` (`id`, `campaign_id`, `minimum_minor`) VALUES ('cat-l', 'camp-l', 20000000)");
    // u-b's lease on place-r (handed over above): $200,000 at 1 per $1 is 200000 whole units.
    expect(await leaseLockedUnits(pool, "u-b")).toMatchObject({ units: 200_000, locksAll: false, leases: [{ lotId: "lot-r", units: 200_000 }] });
    // A lot with no price of its own reads its category's.
    await lot("lot-cat", "place-cat", null);
    await offer("off-cat", "lot-cat", "confirmed", "u-c");
    expect((await handOverHome(pool, home("place-cat", "u-c"))).ok).toBe(true);
    expect((await leaseLockedUnits(pool, "u-c")).units).toBe(200_000);
    // A campaign with no rate yet: the lock cannot be sized, so it locks everything.
    await lot("lot-blank", "place-blank", 5_000_000, "camp-blank");
    await offer("off-blank", "lot-blank", "confirmed", "u-c");
    expect((await handOverHome(pool, home("place-blank", "u-c"))).ok).toBe(true);
    const lock = await leaseLockedUnits(pool, "u-c");
    expect(lock.locksAll).toBe(true);
    expect(movableUnits(10_000_000, lock)).toBe(0);
  });

  it("Q16, R19: a lot's lease is recorded once its N is held, never counting units another lease already locks", async () => {
    const u = await member("u-lease");
    await lot("lot-l1", "place-l1", 20_000_000);
    await lot("lot-l2", "place-l2", 10_000_000);
    await offer("off-l1", "lot-l1", "confirmed", u);
    await offer("off-l2", "lot-l2", "confirmed", u);
    const lotOf = (placeRef: string, minimumMinor: number) => ({ placeRef, minimumMinor, currency: "USD", tokensPerUnit: 1 });
    const args = (placeRef: string, min: number, earned: number) => ({ userId: u, lot: lotOf(placeRef, min), earnedWholeUnits: earned, investedWholeUnits: 0, recordedBy: "u-steward", badgesOn: false });

    expect(await recordLotLease(pool, args("place-l1", 20_000_000, 199_999), handOverHome)).toMatchObject({ ok: false, code: "LEASE_UNITS_SHORT" });
    expect(await recordLotLease(pool, args("place-l1", 20_000_000, 250_000), handOverHome)).toMatchObject({ ok: true, units: 200_000 });
    // 250000 held, 200000 locked by the first lease: 50000 free, under the second lot's 100000.
    expect(await recordLotLease(pool, args("place-l2", 10_000_000, 250_000), handOverHome)).toMatchObject({ ok: false, code: "LEASE_UNITS_SHORT" });
    expect(await recordLotLease(pool, args("place-l2", 10_000_000, 300_000), handOverHome)).toMatchObject({ ok: true, units: 100_000 });
    expect((await leaseLockedUnits(pool, u)).units).toBe(300_000);
    // Never for a lot no confirmed offer holds for them, and never with a blank rate.
    expect(await recordLotLease(pool, { ...args("place-s", 20_000_000, 1_000_000), userId: "u-a" }, handOverHome)).toMatchObject({ ok: false, code: "LOT_NOT_HELD_FOR_PERSON" });
    expect(await recordLotLease(pool, { ...args("place-l1", 20_000_000, 1_000_000), lot: { ...lotOf("place-l1", 20_000_000), tokensPerUnit: null } }, handOverHome)).toMatchObject({ ok: false, code: "LEASE_RATE_UNSET" });
  });
});
