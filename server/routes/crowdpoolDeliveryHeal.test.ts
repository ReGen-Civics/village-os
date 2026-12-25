/**
 * K58 (D1, adv-report-locks-9db0520f): a delivery left without its money_in record id, healed, with the REAL money_in,
 * the real ledger and the real delivery store on a scratch schema.
 *
 * money_in makes a first key's record for goods or cash, then the delivery's row is not granted within 5 s (or money_in
 * could not be reached at that moment), and the row never gets the record's id. Nothing finished such a delivery. Now the
 * daily heal does (points 1 and 4), and so does the first key pressed again (point 2):
 *
 *   - the heal reads the person's money_in records for the delivery's receipt first. One standing: its id is written and
 *     nothing is asked. Only ended ones: the newest one's id is written and the delivery is set aside by that ending. None
 *     ever: money_in is asked, the only road on which the heal makes a record;
 *   - each is carried to the end: the person's yes, the second key, the units issued, paid once.
 *
 * The orders are forced: a money_in whose `record` holds the delivery's row from another transaction once it has
 * answered, or throws; and one whose read lets a record end before the heal writes. Never a sleep.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type mysql from "mysql2/promise";

/** money_in's legal switch for campaign cash (R5): on here, so cash issues once signed off. */
const flags = vi.hoisted(() => ({ cashOn: true }));
vi.mock("../lib/variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/variables")>();
  return { ...real, boolVar: (key: string) => (key === "crowdpool.cash_tokens_on" ? flags.cashOn : real.boolVar(key)) };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { balanceOf, loadTokenRegistry, memberAccount } from "../lib/ledger";
import { seedEconomy } from "../lib/economySeed";
import { EARNED_EQUITY, villageId } from "../lib/economy";
import { writeConfigDocument } from "../repos/appConfigDocs";
import {
  confirmMoneyIn,
  declinedMoneyInAmong,
  declineMoneyIn,
  disownedMoneyInAmong,
  disownMoneyIn,
  issuedMoneyInAmong,
  issueMoneyIn,
  moneyInFor,
  moneyInRecord,
  recordMoneyIn,
  reversedMoneyInAmong,
  reverseMoneyIn,
  signOffMoneyIn,
} from "../lib/moneyIn";
import { healDeliveryRecord, healMoneyInIssued, moneyInSeamFrom, personSaysYes, pressDeliveryKey, signOffDelivery, type DeliveryDeps, type MoneyInSeam } from "../lib/crowdpoolDelivery";
import { runIssuedSweep, runRecordSweep, type CrowdpoolJobDeps } from "../lib/crowdpoolJobs";
import { campaignRate, deliveryStore, jobStore, moneyInOfFrom } from "../repos/flowStore";
import { insertCampaign } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import { defaultCampaignSettings } from "../../shared/crowdpool";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
let campaignId = "";
let offerId = "";

const PERSON = "maker";
const RECORDER = "st-1";
const SIGNER = "st-2";
const HOLDERS = [RECORDER, SIGNER];
/** Days by the server's clock: a cash arrival day is never later than today. */
const day = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);
const ARRIVED = day(-2);

const body: OfferBody = {
  seatKind: "person",
  holders: [{ ref: "self", userId: PERSON, name: null }],
  place: { kind: "seat" },
  // A role, so cash is a co-founder's contribution through money_in (K7: cash on an offer with no role is refused).
  parts: [
    { id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null },
    { id: "c1", kind: "cash", amountMinor: 500_00, years: 1 },
    { id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 600_00, years: 1 },
  ],
} as unknown as OfferBody;

/** The real money_in, through FLOW's seam, its records reader included. */
const realSeam = (): MoneyInSeam => moneyInSeamFrom(pool, { recordMoneyIn, confirmMoneyIn, signOffMoneyIn, issueMoneyIn, moneyInRecord, moneyInFor });
let seam: MoneyInSeam;
const deps = (): DeliveryDeps => ({ pool, store: deliveryStore, context: campaignRate, moneyIn: seam, now: () => new Date(), today: () => TODAY });
const jobDeps = (): CrowdpoolJobDeps =>
  ({
    store: jobStore(pool),
    moduleOn: () => true,
    recordDue: (id: string) => healDeliveryRecord(deps(), id),
    issuedDue: (moneyInId: string) => healMoneyInIssued({ pool, store: deliveryStore, now: () => new Date(), moneyInOf: moneyInOfFrom(pool, moneyInRecord) }, moneyInId),
    issuedAmong: (ids: string[]) => issuedMoneyInAmong(pool, ids),
    reversedAmong: (ids: string[]) => reversedMoneyInAmong(pool, ids),
    declinedAmong: (ids: string[]) => declinedMoneyInAmong(pool, ids),
    disownedAmong: (ids: string[]) => disownedMoneyInAmong(pool, ids),
  }) as unknown as CrowdpoolJobDeps;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
let made = 0;
/** A delivery of the offer's cash or goods, scheduled and not yet confirmed. */
async function delivery(part: "c1" | "g1", valueMinor: number): Promise<string> {
  const id = `dv-${part}-${++made}`;
  await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offerId, part, day(30 + made), valueMinor]);
  return id;
}
const rowOf = async (id: string) => ((await q("SELECT `money_in_id`, `issued_at`, `holds_json` FROM `crowdpool_deliveries` WHERE `id` = ?", [id])) as any)[0][0]; // module-review-ok: fixture SQL, the delivery as stored
const holdsOf = async (id: string): Promise<string[]> => {
  const raw = (await rowOf(id)).holds_json;
  const v = typeof raw === "string" ? JSON.parse(raw) : raw;
  return (Array.isArray(v) ? v : (v?.holds ?? [])).filter((h: unknown) => typeof h === "string");
};
/** Every record money_in holds for one delivery, standing or ended. */
const recordsFor = async (id: string) => (await moneyInFor(pool, PERSON)).filter((r) => r.receiptRef === `crowdpool:delivery:${id}`);
const balance = () => balanceOf(pool, memberAccount(PERSON), EARNED_EQUITY);

/** Another transaction takes the delivery's row and keeps it past a press's 5 s, until `letGo`. */
let holder: mysql.PoolConnection | null = null;
async function holdRow(id: string) {
  holder = await pool.getConnection();
  await holder.beginTransaction();
  await holder.query("SELECT `id` FROM `crowdpool_deliveries` WHERE `id` = ? FOR UPDATE", [id]); // module-review-ok: fixture SQL, a row held past the press's 5 s
}
async function letGo() {
  if (!holder) return;
  await holder.rollback();
  holder.release();
  holder = null;
}

/**
 * D1, by either road: the first key, with money_in answering and the row then held past 5 s ("busy"), or with money_in
 * out of reach ("unreachable"). The press answers ok; the row holds no record id.
 */
async function leftWithoutItsId(id: string, road: "busy" | "unreachable", kind: "cash" | "goods") {
  const real = realSeam();
  let answered: unknown = null;
  seam = {
    ...real,
    async record(input) {
      if (road === "unreachable") throw new Error("money_in could not be reached");
      const r = await real.record(input);
      answered = r;
      await holdRow(id);
      return r;
    },
  };
  try {
    const r = await pressDeliveryKey(deps(), { deliveryId: id, by: RECORDER, receivedOn: kind === "cash" ? ARRIVED : null, channel: kind === "cash" ? "bank" : null, holders: HOLDERS });
    expect(r.ok, `${road}, ${kind}: ${JSON.stringify(r)}`).toBe(true);
  } finally {
    await letGo();
    seam = realSeam();
  }
  expect((await rowOf(id)).money_in_id, `${road}, ${kind}`).toBeNull();
  expect((await recordsFor(id)).length, `${road}, ${kind}: what money_in holds; it answered ${JSON.stringify(answered)}`).toBe(road === "busy" ? 1 : 0);
}

/** The person's yes and the second key, to the end: the units issue once, and the delivery says so. */
async function toTheEnd(id: string) {
  const moneyInId = (await rowOf(id)).money_in_id as string;
  const rec = await moneyInRecord(pool, moneyInId);
  expect(await personSaysYes(deps(), { deliveryId: id, userId: PERSON, fingerprint: String(rec?.fingerprint) })).toEqual({ ok: true });
  const signed = await signOffDelivery(deps(), { deliveryId: id, by: SIGNER, signoffHolders: HOLDERS });
  expect(signed, JSON.stringify(signed)).toEqual({ ok: true, issued: true });
  expect((await rowOf(id)).issued_at).not.toBeNull();
}

describe.skipIf(!configured)("K58: a delivery left without its record id, healed with the real money_in", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    // The village counts in dollars, the currency these deliveries arrive in.
    await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
    for (const id of [PERSON, RECORDER, SIGNER]) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, id, `${id}@examples.invalid`]);
      await q("INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES (?,?,?,?,0)", [memberAccount(id), "member", id, id]);
    }
    const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
    campaignId = await insertCampaign(pool, { slug: "heal", title: "Heal", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: 1 }, null);
    offerId = (await insertOffer(pool, { campaignId, userId: PERSON, emailKey: `${PERSON}@examples.invalid`, body }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
  }, 180_000);

  afterAll(async () => {
    await letGo();
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    flags.cashOn = true;
    seam = realSeam();
  });

  it("point 1: goods and cash, by both roads, the heal gives each its record, and each goes to the end through the yes and the second key, paid once", async () => {
    const cases = [
      { part: "g1" as const, kind: "goods" as const, road: "busy" as const, units: 600 },
      { part: "c1" as const, kind: "cash" as const, road: "busy" as const, units: 500 },
      { part: "g1" as const, kind: "goods" as const, road: "unreachable" as const, units: 600 },
    ];
    const ids: string[] = [];
    for (const c of cases) {
      const id = await delivery(c.part, c.units * 100);
      await leftWithoutItsId(id, c.road, c.kind);
      ids.push(id);
    }
    // The second key cannot be given, and nothing but the heal finishes it.
    expect((await signOffDelivery(deps(), { deliveryId: ids[0]!, by: SIGNER, signoffHolders: HOLDERS }))).toMatchObject({ ok: false, code: "NOT_RECORDED_IN_MONEY_IN" });
    const before = await balance();
    await runRecordSweep(jobDeps());
    for (const [i, id] of ids.entries()) {
      const records = await recordsFor(id);
      expect(records.map((r) => r.id), cases[i]!.road).toEqual([(await rowOf(id)).money_in_id]);
    }
    for (const id of ids) await toTheEnd(id);
    const paid = (await balance()) - before;
    expect(paid).toBe(cases.reduce((n, c) => n + c.units, 0));
    // Heals again, and the issued heal: nothing more is asked, made or paid.
    await runRecordSweep(jobDeps());
    await runIssuedSweep(jobDeps());
    expect((await balance()) - before).toBe(paid);
    for (const id of ids) expect(await recordsFor(id)).toHaveLength(1);
  }, 120_000);

  it("point 2: the first key pressed again gives the record at once, where it said ALREADY_CONFIRMED, and goes to the end, paid once", async () => {
    for (const [part, kind, units] of [["g1", "goods", 600], ["c1", "cash", 500]] as const) {
      const id = await delivery(part, units * 100);
      await leftWithoutItsId(id, "busy", kind);
      const before = await balance();
      const again = await pressDeliveryKey(deps(), { deliveryId: id, by: RECORDER, receivedOn: kind === "cash" ? ARRIVED : null, channel: kind === "cash" ? "bank" : null, holders: HOLDERS });
      expect(again, JSON.stringify(again)).toMatchObject({ ok: true, outcome: { moneyInId: (await recordsFor(id))[0]!.id } });
      expect((await rowOf(id)).money_in_id).toBe((await recordsFor(id))[0]!.id);
      expect(await recordsFor(id)).toHaveLength(1);
      await toTheEnd(id);
      expect((await balance()) - before, kind).toBe(units);
    }
  }, 60_000);

  it("points 1 and 2 together: two heals and a first key pressed again, at once, by both roads, make one record each and pay once", async () => {
    for (const road of ["busy", "unreachable"] as const) {
      const id = await delivery("g1", 600_00);
      await leftWithoutItsId(id, road, "goods");
      const before = await balance();
      const all = await Promise.allSettled([runRecordSweep(jobDeps()), runRecordSweep(jobDeps()), pressDeliveryKey(deps(), { deliveryId: id, by: RECORDER, holders: HOLDERS })]);
      expect(all.map((a) => a.status), road).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
      const records = await recordsFor(id);
      expect(records.map((r) => r.id), road).toEqual([(await rowOf(id)).money_in_id]);
      await toTheEnd(id);
      expect((await balance()) - before, road).toBe(600);
    }
  }, 120_000);

  it("point 4: declined, reversed or disowned while the row holds no id, two heals write that record and set the delivery aside once; no new record, nothing paid", async () => {
    const endings: Array<[string, (moneyInId: string) => Promise<unknown>]> = [
      ["declined", async (id) => {
        expect(await confirmMoneyIn(pool, { id, userId: PERSON, fingerprint: String((await moneyInRecord(pool, id))?.fingerprint) })).toMatchObject({ ok: true });
        expect(await declineMoneyIn(pool, { id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "the wrong tractor" })).toMatchObject({ ok: true });
      }],
      ["reversed", async (id) => {
        // A reversal ends a signed-off record: cash held by the legal switch, signed off through money_in itself.
        expect(await confirmMoneyIn(pool, { id, userId: PERSON, fingerprint: String((await moneyInRecord(pool, id))?.fingerprint) })).toMatchObject({ ok: true });
        flags.cashOn = false;
        expect(await signOffMoneyIn(pool, { id, signerId: SIGNER, signoffHolders: HOLDERS })).toMatchObject({ ok: true, issued: false });
        flags.cashOn = true;
        expect(await reverseMoneyIn(pool, { id, by: SIGNER, reason: "it never arrived" })).toMatchObject({ ok: true });
      }],
      ["disowned", async (id) => expect(await disownMoneyIn(pool, { id, userId: PERSON, reason: "it was not mine" })).toMatchObject({ ok: true })],
    ];
    for (const [mark, end] of endings) {
      const kind = mark === "reversed" ? "cash" : "goods";
      const id = await delivery(kind === "cash" ? "c1" : "g1", kind === "cash" ? 500_00 : 600_00);
      await leftWithoutItsId(id, "busy", kind);
      const [record] = await recordsFor(id);
      await end(record!.id);
      const before = await balance();
      // Two heals: the first writes that record and sets the delivery aside, the second finds nothing to do.
      expect(await healDeliveryRecord(deps(), id), mark).toEqual({ recorded: true, setAside: mark });
      expect([(await rowOf(id)).money_in_id, await holdsOf(id)], mark).toEqual([record!.id, [mark]]);
      expect(await healDeliveryRecord(deps(), id), mark).toEqual({ recorded: false });
      // The daily run after them: the record heal and the issued heal leave it as it is.
      await runRecordSweep(jobDeps());
      await runIssuedSweep(jobDeps());
      expect(await holdsOf(id), mark).toEqual([mark]);
      expect((await recordsFor(id)).map((r) => r.id), mark).toEqual([record!.id]);
      expect(await balance(), mark).toBe(before);
    }
  }, 120_000);

  it("point 4: a record that ends between the heal's read and its write is still that record: written, then set aside by the issued heal, never made again", async () => {
    const id = await delivery("g1", 600_00);
    await leftWithoutItsId(id, "busy", "goods");
    const [record] = await recordsFor(id);
    const real = realSeam();
    // money_in's read answers the record standing; it is disowned before the heal writes.
    seam = {
      ...real,
      async recordsOf(input) {
        const read = await real.recordsOf!(input);
        expect(await disownMoneyIn(pool, { id: record!.id, userId: PERSON, reason: "it was not mine" })).toMatchObject({ ok: true });
        return read;
      },
    };
    const before = await balance();
    expect(await healDeliveryRecord(deps(), id)).toEqual({ recorded: true });
    expect([(await rowOf(id)).money_in_id, await holdsOf(id)]).toEqual([record!.id, ["awaiting-money-in"]]);
    seam = realSeam();
    await runIssuedSweep(jobDeps());
    expect(await holdsOf(id)).toEqual(["disowned"]);
    await runRecordSweep(jobDeps());
    expect((await recordsFor(id)).map((r) => r.id)).toEqual([record!.id]);
    expect(await balance()).toBe(before);
  }, 60_000);
});
