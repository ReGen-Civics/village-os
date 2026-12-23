/**
 * A confirmed offer's delivery schedule (ADV at the integration head, finding 1; REC-34). The pure half reads the
 * contract's own values; the database half starts from a CONFIRMED OFFER made through ENGINE's repos and the act's
 * listener, never from delivery rows seeded by hand, which is how no suite saw that nothing wrote them.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { insertCampaign } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import { jobStore } from "../repos/flowStore";
import { defaultCampaignSettings, emptyValueTable, roleValueMinor, type CampaignSettings, type OfferPart } from "../../shared/crowdpool";
import { runScheduleSweep, type CrowdpoolJobDeps } from "./crowdpoolJobs";
import { addMonths, crowdpoolScheduleListener, deliveryIdFor, deliverySchedule, scheduleOffer } from "./crowdpoolSchedule";

const SETTINGS: CampaignSettings = { ...defaultCampaignSettings(), mode: "seats", currency: "USD", valuePerSeatMinor: 100_000 };
const TABLE = emptyValueTable();
const ON = "2027-01-31";
const role = (over: Partial<Extract<OfferPart, { kind: "role" }>> = {}): OfferPart => ({
  id: "p-role", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null, ...over,
});
const sum = (rows: Array<{ valueMinor: number }>) => rows.reduce((t, r) => t + r.valueMinor, 0);

describe("the schedule, part by part (pure)", () => {
  it("a role at the contract's value: one row per month across its years, each the engine's period figure, due at each month's end", () => {
    const { rows, unscheduled } = deliverySchedule("of-1", [role()], SETTINGS, TABLE, ON);
    expect(unscheduled).toEqual([]);
    expect(rows).toHaveLength(24);
    expect(rows.every((r) => r.valueMinor === 5_000)).toBe(true);
    expect(sum(rows)).toBe(roleValueMinor(role() as never, "USD"));
    // Counted from the day it was confirmed, kept inside each month: 31 January, then 28 February, 31 March.
    expect(rows.slice(0, 3).map((r) => r.dueOn)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(rows.at(-1)!.dueOn).toBe("2029-01-31");
  });

  it("a role by the moon over a year and a half: whole moons at the period figure, and what is left of the whole at the end", () => {
    const part = role({ years: 1.5, band: { amount: 100, currency: "USD", per: "moon" } });
    const { rows } = deliverySchedule("of-1", [part], SETTINGS, TABLE, ON);
    const total = roleValueMinor(part as never, "USD") as number;
    expect(sum(rows)).toBe(total);
    expect(rows.slice(0, -1).every((r) => r.valueMinor === 5_000)).toBe(true);
    expect(rows.at(-1)!.valueMinor).toBeLessThan(5_000);
    expect(rows.at(-1)!.dueOn).toBe(addMonths(ON, 18));
    expect(new Set(rows.map((r) => r.dueOn)).size).toBe(rows.length);
  });

  it("a role at a steward's agreed value: that value, split over the same months, the remainder on the last", () => {
    const part = role({ agreedValueMinor: 100_001, agreedBy: "st-1" });
    const { rows } = deliverySchedule("of-1", [part], SETTINGS, TABLE, ON);
    expect(rows).toHaveLength(24);
    expect(sum(rows)).toBe(100_001);
    expect(rows.at(-1)!.valueMinor).toBe(100_001 - 4_166 * 23);
  });

  it("cash on the person's own dates, two on one day as one row; with no dates, the whole by the end of its years", () => {
    const cash: OfferPart = { id: "p-cash", kind: "cash", years: 1, amountMinor: 60_000, instalments: [{ dueOn: "2027-03-01", amountMinor: 20_000 }, { dueOn: "2027-06-01", amountMinor: 30_000 }, { dueOn: "2027-03-01", amountMinor: 10_000 }] };
    expect(deliverySchedule("of-1", [cash], SETTINGS, TABLE, ON).rows.map((r) => [r.dueOn, r.valueMinor])).toEqual([["2027-03-01", 30_000], ["2027-06-01", 30_000]]);
    const once: OfferPart = { id: "p-cash", kind: "cash", years: 1, amountMinor: 60_000 };
    expect(deliverySchedule("of-1", [once], SETTINGS, TABLE, ON).rows.map((r) => [r.dueOn, r.valueMinor])).toEqual([["2028-01-31", 60_000]]);
  });

  it("K19: a thing is scheduled only at a steward's agreed value, by the end of its years; at the person's own figure it waits", () => {
    const tractor: OfferPart = { id: "p-thing", kind: "equipment", years: 2, mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 80_000 };
    expect(deliverySchedule("of-1", [tractor], SETTINGS, TABLE, ON)).toEqual({ rows: [], unscheduled: [{ partId: "p-thing", reason: "AWAITING_VALUATION" }] });
    const agreed = { ...tractor, agreedValueMinor: 70_000, agreedBy: "st-1" } as OfferPart;
    expect(deliverySchedule("of-1", [agreed], SETTINGS, TABLE, ON).rows.map((r) => [r.dueOn, r.valueMinor])).toEqual([["2029-01-31", 70_000]]);
  });

  it("R55: a role at the person's own figure waits for a steward; once agreed, the agreed value falls due month by month", () => {
    const part = role({ band: null, statedValueMinor: 100_000 });
    expect(deliverySchedule("of-1", [part], SETTINGS, TABLE, ON)).toEqual({ rows: [], unscheduled: [{ partId: "p-role", reason: "AWAITING_VALUATION" }] });
    const { rows, unscheduled } = deliverySchedule("of-1", [{ ...part, agreedValueMinor: 90_001, agreedBy: "st-1" } as OfferPart], SETTINGS, TABLE, ON);
    expect(unscheduled).toEqual([]);
    expect(rows).toHaveLength(24);
    expect(sum(rows)).toBe(90_001);
    expect(rows[0]).toMatchObject({ dueOn: "2027-02-28", valueMinor: 3_750 });
    expect(rows.at(-1)).toMatchObject({ dueOn: "2029-01-31", valueMinor: 3_751 });
  });

  it("an add-on not accepted, an unpriced role, or a part with no years is not scheduled, and says why", () => {
    const { rows, unscheduled } = deliverySchedule("of-1", [
      role({ id: "p-pending", addOn: "pending" }),
      role({ id: "p-declined", addOn: "declined" }),
      role({ id: "p-accepted", addOn: "accepted" }),
      role({ id: "p-eur", band: { amount: 100, currency: "EUR", per: "month" } }),
      { id: "p-none", kind: "cash", years: 0, amountMinor: 1_000 },
    ], SETTINGS, TABLE, ON);
    expect(new Set(rows.map((r) => r.partId))).toEqual(new Set(["p-accepted"]));
    expect(unscheduled).toEqual([
      { partId: "p-pending", reason: "ADD_ON_NOT_ACCEPTED" },
      { partId: "p-declined", reason: "ADD_ON_NOT_ACCEPTED" },
      { partId: "p-eur", reason: "UNPRICED" },
      { partId: "p-none", reason: "NO_YEARS" },
    ]);
  });

  it("one id per offer, part and day, the same on every run, inside the column's 40 characters", () => {
    expect(deliveryIdFor("of-1", "p-1", "2027-02-28")).toBe(deliveryIdFor("of-1", "p-1", "2027-02-28"));
    expect(deliveryIdFor("of-1", "p-1", "2027-02-28")).not.toBe(deliveryIdFor("of-1", "p-1", "2027-03-31"));
    expect(deliveryIdFor("of-1", "p-1", "2027-02-28").length).toBeLessThanOrEqual(40);
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
  });
});

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

describe.skipIf(!configured)("a confirmed offer's schedule on ENGINE's tables", () => {
  let campaignId = "";
  const body = (who: string): OfferBody => ({
    seatKind: "person",
    holders: [{ ref: "h1", userId: who, name: null }],
    place: { kind: "seat" },
    parts: [
      { id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 1, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null },
      { id: "p2", kind: "cash", years: 1, amountMinor: 50_000, instalments: [{ dueOn: "2027-03-01", amountMinor: 20_000 }, { dueOn: "2027-06-01", amountMinor: 30_000 }] },
    ],
  });
  const confirm = (id: string) => q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = ? WHERE `id` = ?", [new Date("2027-01-31T15:00:00Z"), id]);
  const rowsOf = async (id: string) => {
    const [rows] = (await q("SELECT `part_id`, DATE_FORMAT(`due_on`, '%Y-%m-%d') AS due, `value_minor` FROM `crowdpool_deliveries` WHERE `offer_id` = ? ORDER BY `part_id`, `due_on`", [id])) as any;
    return (rows as any[]).map((r) => [String(r.part_id), String(r.due), Number(r.value_minor)] as const);
  };
  const deps = { timeZone: () => "UTC", now: () => new Date("2027-02-01T00:00:00Z") };
  const newCampaign = (slug: string) => {
    const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
    return insertCampaign(pool, { slug, title: "Schedule", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: 1 }, null);
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    for (const id of ["sched-a", "sched-b", "sched-t4"]) await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, id, `${id}@examples.invalid`]);
    campaignId = await newCampaign("schedule");
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("ENGINE's offer-confirmed writes every counted part's rows, once however often it is told", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "sched-a", emailKey: "sched-a@examples.invalid", body: body("sched-a") }))!;
    const listen = crowdpoolScheduleListener({ pool, ...deps });
    // Before confirmation nothing is due, whatever the act says.
    await listen({ kind: "offer-confirmed", offerId: id });
    expect(await rowsOf(id)).toEqual([]);
    await confirm(id);
    await listen({ kind: "offer-confirmed", offerId: id });
    await listen({ kind: "offer-confirmed", offerId: id });
    const rows = await rowsOf(id);
    expect(rows.filter((r) => r[0] === "p1")).toHaveLength(12);
    expect(rows.filter((r) => r[0] === "p1").every((r) => r[2] === 5_000)).toBe(true);
    expect(rows.filter((r) => r[0] === "p2")).toEqual([["p2", "2027-03-01", 20_000], ["p2", "2027-06-01", 30_000]]);
    expect(rows[0]).toEqual(["p1", "2027-02-28", 5_000]);
  });

  it("the daily backfill schedules a confirmed offer whose act was missed, once, and then leaves it", async () => {
    const id = (await insertOffer(pool, { campaignId, userId: "sched-b", emailKey: "sched-b@examples.invalid", body: body("sched-b") }))!;
    await confirm(id);
    const store = jobStore(pool);
    expect(await store.offersAwaitingSchedule()).toContain(id);
    const sweep = { store, moduleOn: () => true, scheduleDue: (offerId: string) => scheduleOffer(pool, offerId, deps) } as unknown as CrowdpoolJobDeps;
    expect(await runScheduleSweep(sweep)).toBe("14 delivery row(s) scheduled, 0 skipped");
    expect(await rowsOf(id)).toHaveLength(14);
    expect(await store.offersAwaitingSchedule()).not.toContain(id);
    expect(await runScheduleSweep(sweep)).toBe("0 delivery row(s) scheduled, 0 skipped");
    // Two writers at once (the act and the sweep) write each row once.
    await q("DELETE FROM `crowdpool_deliveries` WHERE `offer_id` = ?", [id]); // module-review-ok: fixture SQL against the S5 scratch schema
    const both = await Promise.all([scheduleOffer(pool, id, deps), scheduleOffer(pool, id, deps)]);
    expect(both.map((r) => (r.ok ? r.written : -1)).reduce((a, b) => a + b, 0)).toBe(14);
    expect(await rowsOf(id)).toHaveLength(14);
  });

  /**
   * K47, ADV's T4 (`3d19e3e`): a removal held open, as ENGINE's takes it (the campaign row exclusively, first, then the
   * offer's children, the offers and the campaign deleted), while the schedule's write for a confirmed offer starts. The
   * write must wait on the campaign's lock, then write nothing once the removal commits, and answer which was gone.
   */
  async function behindAnOpenRemoval(campaign: string, offerId: string, removeCampaign: boolean) {
    const removal = await pool.getConnection();
    let settled = false;
    let write: ReturnType<typeof scheduleOffer> | null = null;
    try {
      await removal.beginTransaction();
      await removal.query("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [campaign]);
      for (const t of ["crowdpool_offer_holders", "crowdpool_offer_parts", "crowdpool_offer_events", "crowdpool_deliveries", "crowdpool_lot_leases"]) {
        await removal.query(`DELETE FROM \`${t}\` WHERE \`offer_id\` = ?`, [offerId]);
      }
      await removal.query("DELETE FROM `crowdpool_offers` WHERE `id` = ?", [offerId]);
      if (removeCampaign) await removal.query("DELETE FROM `crowdpool_campaigns` WHERE `id` = ?", [campaign]);
      write = scheduleOffer(pool, offerId, deps).finally(() => {
        settled = true;
      });
      await new Promise((r) => setTimeout(r, 750));
      const waited = !settled;
      await removal.commit();
      return { waited, outcome: await write };
    } catch (err) {
      await removal.rollback().catch(() => undefined);
      throw err;
    } finally {
      removal.release();
    }
  }

  it("K47 (ADV T4): the schedule's write waits behind a removal held open, then writes nothing and says the campaign is gone", async () => {
    const camp = await newCampaign("schedule-t4");
    const id = (await insertOffer(pool, { campaignId: camp, userId: "sched-t4", emailKey: "sched-t4@examples.invalid", body: body("sched-t4") }))!;
    await confirm(id);
    const { waited, outcome } = await behindAnOpenRemoval(camp, id, true);
    expect(waited).toBe(true);
    expect(outcome).toEqual({ ok: false, code: "CAMPAIGN_GONE" });
    // Nothing of the campaign is left behind: no delivery names the offer the removal took.
    expect(await rowsOf(id)).toEqual([]);
    const [[orphans]] = (await q("SELECT COUNT(*) AS n FROM `crowdpool_deliveries` d LEFT JOIN `crowdpool_offers` o ON o.`id` = d.`offer_id` WHERE o.`id` IS NULL")) as any;
    expect(Number(orphans.n)).toBe(0);
  });

  it("K47: an offer taken from a campaign that stands answers OFFER_GONE, and its write leaves nothing", async () => {
    const camp = await newCampaign("schedule-t4-offer");
    const id = (await insertOffer(pool, { campaignId: camp, userId: "sched-t4", emailKey: "sched-t4@examples.invalid", body: body("sched-t4") }))!;
    await confirm(id);
    const { waited, outcome } = await behindAnOpenRemoval(camp, id, false);
    expect(waited).toBe(true);
    expect(outcome).toEqual({ ok: false, code: "OFFER_GONE" });
    expect(await rowsOf(id)).toEqual([]);
    // The control: an offer of the same campaign with nothing in its way is scheduled as before.
    const other = (await insertOffer(pool, { campaignId: camp, userId: "sched-t4", emailKey: "sched-t4@examples.invalid", body: body("sched-t4") }))!;
    await confirm(other);
    expect(await scheduleOffer(pool, other, deps)).toMatchObject({ ok: true, written: 14 });
  });
});
