/**
 * K30 (c), the pool freeze through FLOW's seams (ADV at the integration head, finding 2). Each burst is twelve at once,
 * each on its own delivery or lease, on a pool of EIGHT (the app's size, server/db/pool.ts), with ECON's door standing in
 * as something that needs a connection from the same pool, as ECON's own functions do. A press that held its connection
 * while it asked would take all eight and wait for a ninth for ever; so every burst must settle inside its deadline.
 *
 * The deliveries start from a CONFIRMED OFFER whose rows the schedule wrote (server/lib/crowdpoolSchedule.ts), never
 * from rows seeded by hand.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertCampaign, replaceLotTable } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import { campaignRate, deliveryStore } from "../repos/flowStore";
import { defaultCampaignSettings, type OfferPart } from "../../shared/crowdpool";
import { villageId } from "./economy";
import { seedEconomy } from "./economySeed";
import { loadTokenRegistry } from "./ledger";
import { issueConfirmedDelivery, pressDeliveryKey, type DeliveryDeps, type MoneyInSeam } from "./crowdpoolDelivery";
import { endLotLease, leaseIdFor, recordLotLease, type LockUnits, type ReleaseUnits } from "./crowdpoolLots";
import { scheduleOffer } from "./crowdpoolSchedule";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

/** Settles within the deadline, or says it froze. */
const within = <T,>(work: Promise<T>, ms = 20_000) => Promise.race([work, new Promise<"frozen">((r) => setTimeout(() => r("frozen"), ms))]);
const TWELVE = Array.from({ length: 12 }, (_, i) => i);
const today = "2027-03-10";
const now = () => new Date("2027-03-10T15:00:00Z");

describe.skipIf(!configured)("K30 (c): twelve at once on a pool of eight, through every ECON door FLOW calls", () => {
  let campaignId = "";
  /** money_in stood in by something that needs a connection from the same pool, as ECON's functions do. */
  const recorded: string[] = [];
  const seam: MoneyInSeam = {
    async record(i) {
      await pool.query("SELECT 1"); // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
      recorded.push(i.deliveryId);
      return { ok: true, moneyInId: `mi-${i.deliveryId}`.slice(0, 64) };
    },
    async personYes() { await pool.query("SELECT 1"); return { ok: true }; }, // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
    async signOff() { await pool.query("SELECT 1"); return { ok: true, issued: true }; }, // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
    async issue() { await pool.query("SELECT 1"); return { ok: true, issued: true, issuedAt: null, signedBy: null }; }, // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
  };
  const deps = (moneyIn: MoneyInSeam | null): DeliveryDeps => ({ pool, store: deliveryStore, context: campaignRate, moneyIn, now, today: () => today });

  /** A confirmed offer of twelve cash instalments, scheduled by the schedule itself: twelve delivery rows. */
  async function twelveInstalments(who: string): Promise<string[]> {
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [who, who, `${who}@examples.invalid`]);
    const cash: OfferPart = { id: "p-cash", kind: "cash", years: 1, amountMinor: 12_000, instalments: TWELVE.map((i) => ({ dueOn: `2027-03-${String(i + 1).padStart(2, "0")}`, amountMinor: 1_000 })) };
    const body: OfferBody = { seatKind: "person", holders: [{ ref: "h1", userId: who, name: null }], place: { kind: "seat" }, parts: [{ id: "p-role", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 1, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null }, cash] };
    const id = (await insertOffer(pool, { campaignId, userId: who, emailKey: `${who}@examples.invalid`, body }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = ? WHERE `id` = ?", [new Date("2027-02-20T12:00:00Z"), id]);
    expect(await scheduleOffer(pool, id, { timeZone: () => "UTC", now })).toMatchObject({ ok: true });
    const [rows] = (await q("SELECT `id` FROM `crowdpool_deliveries` WHERE `offer_id` = ? AND `part_id` = 'p-cash' ORDER BY `due_on`", [id])) as any;
    return (rows as any[]).map((r) => String(r.id));
  }

  /** Each delivery's money_in record, by delivery id: the rows come back in key order, never the schedule's. */
  const moneyInIdsOf = async (ids: string[]) => {
    const [rows] = (await q(`SELECT \`id\`, \`money_in_id\` FROM \`crowdpool_deliveries\` WHERE \`id\` IN (${ids.map(() => "?").join(",")})`, ids)) as any;
    return Object.fromEntries((rows as any[]).map((r) => [String(r.id), r.money_in_id]));
  };
  const recordedFor = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, `mi-${id}`]));

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the app's own pool size, on the S5 scratch schema
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
    campaignId = await insertCampaign(pool, { slug: "freeze", title: "Freeze", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: 1 }, null);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("F1: twelve first keys on cash at once all settle, and each delivery holds its money_in record", async () => {
    const ids = await twelveInstalments("fz-cash");
    const got = await within(Promise.all(ids.map((id) => pressDeliveryKey(deps(seam), { deliveryId: id, by: "st-1", receivedOn: "2027-03-05", channel: "bank", holders: ["st-1", "st-2"] }))));
    expect(got).not.toBe("frozen");
    expect((got as Array<{ ok: boolean }>).every((r) => r.ok)).toBe(true);
    expect(await moneyInIdsOf(ids)).toEqual(recordedFor(ids));
  }, 60_000);

  it("F1b: twelve issue presses at once, on cash confirmed while money_in was unwired, all settle and record", async () => {
    const ids = await twelveInstalments("fz-later");
    for (const id of ids) expect(await pressDeliveryKey(deps(null), { deliveryId: id, by: "st-1", receivedOn: "2027-03-05", channel: "bank", holders: ["st-1", "st-2"] })).toMatchObject({ ok: true, outcome: { holds: ["money-in-unbuilt"] } });
    const got = await within(Promise.all(ids.map((id) => issueConfirmedDelivery(deps(seam), id, { channel: "bank" }))));
    expect(got).not.toBe("frozen");
    expect(await moneyInIdsOf(ids)).toEqual(recordedFor(ids));
  }, 60_000);

  it("K44 d (ADV round 8, finding 1), K58 point 2: twelve first keys at once on a declined delivery: it is recorded again once, and no press throws", async () => {
    const [id] = await twelveInstalments("fz-again");
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = NOW(3), `confirmed_by` = 'st-0', `received_on` = '2027-03-01', `money_in_id` = 'mi-declined', `holds_json` = ? WHERE `id` = ?", [JSON.stringify(["awaiting-money-in"]), id]);
    let recorded = 0;
    const again: MoneyInSeam = {
      ...seam,
      async status({ moneyInId }) { return moneyInId === "mi-declined" ? "declined" : "awaiting_holder_yes"; },
      async record() { recorded += 1; return { ok: true, moneyInId: "mi-recorded-again" }; },
    };
    const got = await within(Promise.all(TWELVE.map(() => pressDeliveryKey(deps(again), { deliveryId: id as string, by: "st-1", receivedOn: "2027-03-05", channel: "bank", holders: ["st-1", "st-2"] }).catch((err) => ({ threw: String(err?.code ?? err) })))));
    expect(got).not.toBe("frozen");
    const answers = got as Array<{ ok?: boolean; code?: string; threw?: string }>;
    expect(answers.filter((a) => a.threw)).toEqual([]);
    // K58 point 2: a press that lands while the winner's record is still being written finds the delivery confirmed with
    // no record id, and asks money_in for it at once. money_in keys a record by its delivery, so it answers the same one
    // (as this stand-in does): every such press is ok on that record, and any later one gets the plain answer.
    expect(answers.filter((a) => a.ok === true).length).toBeGreaterThanOrEqual(1);
    expect(answers.filter((a) => a.ok === false).every((a) => a.code === "ALREADY_CONFIRMED")).toBe(true);
    expect(await moneyInIdsOf([id as string])).toEqual({ [id as string]: "mi-recorded-again" });
    expect(recorded).toBe(answers.filter((a) => a.ok === true).length);
  }, 60_000);

  describe("the lease", () => {
    let lotsCampaign = "";
    let offers: string[] = [];
    const locks: string[] = [];
    const lockUnits: LockUnits = async (i) => {
      await pool.query("SELECT 1"); // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
      locks.push(i.lockRef);
      return { ok: true, duplicate: false };
    };
    const released: string[] = [];
    const releaseUnits: ReleaseUnits = async (i) => {
      await pool.query("SELECT 1"); // module-review-ok: a stand-in for an ECON door, taking a connection from the same pool; no table read or written
      released.push(i.lockRef);
      return { ok: true, duplicate: false };
    };

    beforeAll(async () => {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('fz-lessee', 'fz-lessee', 'fz-lessee@examples.invalid', 'x')");
      const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "lots" as const, currency: "USD", valuePerSeatMinor: 0, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
      const lots = (lotsCampaign = await insertCampaign(pool, { slug: "freeze-lots", title: "Freeze lots", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: 1 }, null));
      await replaceLotTable(pool, lots, [{ id: "cat", label: "Lots", minimumMinor: 10_000 }], TWELVE.map((i) => ({ id: `fz-lot-${i}`, label: `F${i}`, categoryId: "cat", minimumMinor: null, placeRef: null, source: "hand" as const, confirmed: true })), "st-1");
      offers = [];
      for (const i of TWELVE) {
        const id = (await insertOffer(pool, {
          campaignId: lots, userId: "fz-lessee", emailKey: "fz-lessee@examples.invalid",
          body: { seatKind: "person", holders: [{ ref: "h1", userId: "fz-lessee", name: null }], place: { kind: "lot", categoryId: "cat", preferredLotIds: [`fz-lot-${i}`], assignedLotId: `fz-lot-${i}` }, parts: [] },
        }))!;
        await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3), `assigned_lot_id` = ? WHERE `id` = ?", [`fz-lot-${i}`, id]);
        offers.push(id);
      }
    });

    it("LR: twelve leases recorded at once all settle, each with its lock and its row", async () => {
      const got = await within(Promise.all(offers.map((offerId, i) => recordLotLease(pool, {
        campaignId: lotsCampaign, lotId: `fz-lot-${i}`, lotLabel: `F${i}`, offerId, userId: "fz-lessee", placeRef: null, lotMinimumMinor: 10_000, currency: "USD", tokensPerUnit: 1, heldWholeUnits: 1_000_000, recordedBy: "the village",
      }, { lockUnits, releaseUnits, earnedEquityDecimals: 0, account: (u) => `mem:${u}`, token: "earned-equity", now }))));
      expect(got).not.toBe("frozen");
      expect((got as Array<{ ok: boolean }>).every((r) => r.ok)).toBe(true);
      expect(new Set(locks).size).toBe(12);
      // Every lock stands behind a row: none was given back.
      expect(released).toEqual([]);
      const [[n]] = (await q("SELECT COUNT(*) AS n FROM `crowdpool_lot_leases` WHERE `user_id` = 'fz-lessee' AND `holds` = 1")) as any;
      expect(Number(n.n)).toBe(12);
    }, 60_000);

    it("LF: twelve leases ended at once all settle, each lock released and each row ended", async () => {
      // Every release waits until all twelve are asking, then takes a connection: a release asked while its caller holds
      // one would leave eight holders on a pool of eight waiting for a ninth, every time (K30 c), never by chance.
      let asking = 0;
      let allAsking: () => void = () => {};
      const twelveAsking = new Promise<void>((r) => (allAsking = r));
      const releaseTogether: ReleaseUnits = async (i) => {
        asking += 1;
        if (asking === TWELVE.length) allAsking();
        await twelveAsking;
        return releaseUnits(i);
      };
      const got = await within(Promise.all(offers.map((offerId) => endLotLease(pool, { leaseId: leaseIdFor(offerId, 0), endedBy: "the village" }, { releaseUnits: releaseTogether, now }))));
      expect(got).not.toBe("frozen");
      expect(got).toEqual(TWELVE.map(() => ({ ok: true, ended: true, released: true })));
      expect(new Set(released).size).toBe(12);
      const [[n]] = (await q("SELECT COUNT(*) AS n FROM `crowdpool_lot_leases` WHERE `user_id` = 'fz-lessee' AND `ended_at` IS NOT NULL")) as any;
      expect(Number(n.n)).toBe(12);
    }, 60_000);
  });
});
