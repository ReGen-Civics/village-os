/**
 * K46 on ENGINE's real tables: a TEST campaign's press posts and carries nothing, the share source never lists it, the
 * job store carries the mark, and the removal seam takes its deliveries and refuses anything that reached a ledger.
 *
 * ENGINE does not store the mark yet, so this file marks chosen campaigns by wrapping ENGINE's own campaign reads, the
 * one place FLOW's gates read it (`isTestCampaign`): the wrap adds exactly the settings field SPEC names, `test: true`,
 * and passes every other campaign through untouched.
 */
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { MARKED } = vi.hoisted(() => ({ MARKED: new Set<string>() }));

vi.mock("./crowdpool", async (importOriginal) => {
  const real = await importOriginal<typeof import("./crowdpool")>();
  const mark = <T extends { id: string; settings: object } | null>(c: T): T => (c && MARKED.has(c.id) ? ({ ...c, settings: { ...c.settings, test: true } } as T) : c);
  return {
    ...real,
    campaignById: async (db: Parameters<typeof real.campaignById>[0], id: string) => mark(await real.campaignById(db, id)),
    campaignBySlug: async (db: Parameters<typeof real.campaignBySlug>[0], slug: string) => mark(await real.campaignBySlug(db, slug)),
    listCampaigns: async (db: Parameters<typeof real.listCampaigns>[0]) => (await real.listCampaigns(db)).map(mark),
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { loadTokenRegistry } from "../lib/ledger";
import { villageId } from "../lib/economy";
import { seedEconomy } from "../lib/economySeed";
import { pressDeliveryKey, type DeliveryDeps } from "../lib/crowdpoolDelivery";
import { TEST_REFUSAL } from "../lib/crowdpoolTestMark";
import { shareDocFor } from "../routes/crowdpoolShare";
import { insertCampaign, setCampaignShared } from "./crowdpool";
import { insertOffer, type OfferBody } from "./crowdpoolOffers";
import { campaignRate, deliveryStore, flowTraceOfTestCampaign, jobStore, removeFlowOfTestCampaign, shareSource } from "./flowStore";
import { defaultCampaignSettings, deliveryKey, type CampaignSettings } from "../../shared/crowdpool";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

async function member(id: string): Promise<string> {
  await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)", [id, `${id} Person`, `${id}@examples.invalid`]);
  return id;
}

function seats(): Omit<CampaignSettings, "categories" | "lots" | "approvals"> {
  const { categories: _c, lots: _l, approvals: _a, ...s } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 }, confirmWindowDays: 14 };
  return s;
}

async function campaign(slug: string, opts: { test: boolean; shared?: boolean }): Promise<string> {
  const id = await insertCampaign(pool, {
    slug, title: `Campaign ${slug}`, summary: "Test data", status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null,
    settings: seats(), tokensPerUnit: 1,
  }, null);
  if (opts.shared) await setCampaignShared(pool, id, true);
  if (opts.test) MARKED.add(id);
  return id;
}

const roleBody = (holderUserId: string): OfferBody => ({
  seatKind: "person",
  holders: [{ ref: "h1", userId: holderUserId, name: null }],
  place: { kind: "seat" },
  parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null }],
});

async function confirmedOffer(campaignId: string, holder: string): Promise<string> {
  const offerId = await insertOffer(pool, { campaignId, userId: "k46-maker", emailKey: null, body: roleBody(holder) });
  await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
  return offerId;
}

async function delivery(id: string, offerId: string, dueOn: string): Promise<void> {
  await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offerId, "p1", dueOn, 100_000]);
}

async function deliveriesOf(offerId: string): Promise<string[]> {
  const [rows] = await q("SELECT `id` FROM `crowdpool_deliveries` WHERE `offer_id` = ? ORDER BY `id`", [offerId]) as any;
  return rows.map((r: { id: string }) => String(r.id));
}

/** ENGINE's removal, in small: one transaction, FLOW's seam inside it. */
async function removeOnATransaction(campaignId: string) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await removeFlowOfTestCampaign(conn, campaignId);
    await conn.commit();
    return r;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

describe.skipIf(!configured)("K46 on ENGINE's tables: a TEST campaign", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 10 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("c: a role's first key posts nothing to the ledger and writes no carry; an ordinary campaign's posts", async () => {
    const u = await member("k46-holder");
    const testCamp = await campaign("k46-test", { test: true });
    const realCamp = await campaign("k46-real", { test: false });
    const testOffer = await confirmedOffer(testCamp, u);
    const realOffer = await confirmedOffer(realCamp, u);
    await delivery("k46-d1", testOffer, "2027-01-31");
    await delivery("k46-d2", realOffer, "2027-01-31");
    const conn = await pool.getConnection();
    try {
      expect((await campaignRate(conn, testCamp)).test).toBe(true);
      expect((await campaignRate(conn, realCamp)).test).toBe(false);
    } finally {
      conn.release();
    }
    const deps: DeliveryDeps = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T15:00:00Z"), today: () => "2027-02-10" };
    const t = await pressDeliveryKey(deps, { deliveryId: "k46-d1", by: "k46-steward" });
    expect(t).toMatchObject({ ok: true, outcome: { holds: ["refused"], refusal: TEST_REFUSAL, issuedAt: null, postingKey: null } });
    const [[led]] = await q("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `idempotency_key` = ?", [deliveryKey(testOffer, "p1", "k46-d1")]) as any;
    expect(Number(led.n)).toBe(0);
    const [[carry]] = await q("SELECT COUNT(*) AS n FROM `crowdpool_token_carry` WHERE `campaign_id` = ?", [testCamp]) as any;
    expect(Number(carry.n)).toBe(0);
    const [[row]] = await q("SELECT `confirmed_by`, `issued_at`, `posting_key` FROM `crowdpool_deliveries` WHERE `id` = 'k46-d1'") as any;
    expect(row).toMatchObject({ confirmed_by: "k46-steward", issued_at: null, posting_key: null });
    // The control: the ordinary campaign's same press posts once.
    await pressDeliveryKey(deps, { deliveryId: "k46-d2", by: "k46-steward" });
    const [[real]] = await q("SELECT COUNT(*) AS n FROM `token_ledger` WHERE `idempotency_key` = ?", [deliveryKey(realOffer, "p1", "k46-d2")]) as any;
    expect(Number(real.n)).toBe(1);
  });

  it("d: the share source never lists a TEST campaign and serves it only as withdrawn; b: the job store carries the mark", async () => {
    const testCamp = await campaign("k46-shared-test", { test: true, shared: true });
    const realCamp = await campaign("k46-shared-real", { test: false, shared: true });
    const source = shareSource(pool);
    const slugs = await source.sharedSlugs();
    expect(slugs).toContain("k46-shared-real");
    expect(slugs).not.toContain("k46-shared-test");
    const c = await source.campaignBySlug("k46-shared-test");
    expect(c).toMatchObject({ test: true, shared: true });
    const doc = shareDocFor(c!, { instanceId: "inst-1", villageName: "Test Village", origin: "https://village.example" }, "2027-01-01T00:00:00.000Z");
    expect(doc).toMatchObject({ shared: false, campaign: { slug: "k46-shared-test" } });
    expect(JSON.stringify(doc)).not.toContain("Campaign k46-shared-test");
    const jobs = await jobStore(pool).campaigns();
    expect(jobs.find((j) => j.id === testCamp)?.test).toBe(true);
    expect(jobs.find((j) => j.id === realCamp)?.test).toBe(false);
  });

  it("e: removal takes a TEST campaign's deliveries and nothing else, and refuses a campaign not marked TEST", async () => {
    const u = await member("k46-remove");
    const testCamp = await campaign("k46-remove-test", { test: true });
    const realCamp = await campaign("k46-remove-real", { test: false });
    const testOffer = await confirmedOffer(testCamp, u);
    const realOffer = await confirmedOffer(realCamp, u);
    await delivery("k46-r1", testOffer, "2027-01-31");
    await delivery("k46-r2", testOffer, "2027-02-28");
    await delivery("k46-r3", realOffer, "2027-01-31");
    expect(await flowTraceOfTestCampaign(pool, testCamp)).toEqual({ deliveries: 2, carried: 0, leases: 0, reachedLedger: [] });
    expect(await removeOnATransaction(realCamp)).toEqual({ ok: false, code: "NOT_A_TEST_CAMPAIGN" });
    expect(await deliveriesOf(realOffer)).toEqual(["k46-r3"]);
    expect(await removeOnATransaction(testCamp)).toEqual({ ok: true, deliveries: 2 });
    expect(await deliveriesOf(testOffer)).toEqual([]);
    expect(await deliveriesOf(realOffer)).toEqual(["k46-r3"]);
  });

  it("e: removal refuses a TEST campaign where anything of FLOW's reached a ledger, and removes nothing", async () => {
    const u = await member("k46-reached");
    const camp = await campaign("k46-reached", { test: true });
    const offerId = await confirmedOffer(camp, u);
    await delivery("k46-x1", offerId, "2027-01-31");
    await delivery("k46-x2", offerId, "2027-02-28");
    await q("UPDATE `crowdpool_deliveries` SET `issued_at` = NOW(3), `posting_key` = 'k46-key' WHERE `id` = 'k46-x1'");
    await q("INSERT INTO `crowdpool_token_carry` (`campaign_id`, `user_id`, `rate_key`, `paid_minor`, `issued_units`) VALUES (?,?,?,?,?)", [camp, u, "1", 50, 0]);
    await q("INSERT INTO `crowdpool_lot_leases` (`id`, `campaign_id`, `lot_id`, `offer_id`, `user_id`, `units`, `holds`) VALUES (?,?,?,?,?,?,1)", ["k46-lease", camp, "lot-1", offerId, u, 10]);
    const trace = await flowTraceOfTestCampaign(pool, camp);
    expect(trace).toEqual({ deliveries: 2, carried: 1, leases: 1, reachedLedger: ["issued", "posted", "carried", "leased"] });
    expect(await removeOnATransaction(camp)).toEqual({ ok: false, code: "REACHED_LEDGER", reachedLedger: ["issued", "posted", "carried", "leased"] });
    expect(await deliveriesOf(offerId)).toEqual(["k46-x1", "k46-x2"]);
    // Each one alone refuses it.
    await q("DELETE FROM `crowdpool_lot_leases` WHERE `id` = 'k46-lease'");
    await q("DELETE FROM `crowdpool_token_carry` WHERE `campaign_id` = ?", [camp]);
    await q("UPDATE `crowdpool_deliveries` SET `posting_key` = NULL WHERE `id` = 'k46-x1'");
    expect((await flowTraceOfTestCampaign(pool, camp)).reachedLedger).toEqual(["issued"]);
    await q("UPDATE `crowdpool_deliveries` SET `issued_at` = NULL WHERE `id` = 'k46-x1'");
    expect(await removeOnATransaction(camp)).toEqual({ ok: true, deliveries: 2 });
  });
});
