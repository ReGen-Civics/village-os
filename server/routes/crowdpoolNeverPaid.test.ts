/**
 * K60 (adv-report-delivery-4112f8bf, G1 to G5): deliveries that are never paid, with the REAL money_in, the real ledger,
 * the real delivery store and the real delivery routes on a scratch schema.
 *
 *   G1 confirmed work (a role period) that issued nothing, because the campaign had no token rate or the village had not
 *      launched, is paid by its first key pressed again, once, and the read says when nothing it waited for is missing;
 *   G2 cash confirmed before the rate waits for the rate, and the record heal's line counts what waits for a press;
 *   G3 cash in a currency money_in does not take is refused before anything is confirmed, in money_in's own words;
 *   G4 the heal never writes back an ended record the delivery already lists as an earlier one;
 *   G5 the second press keeps the day the delivery holds.
 *
 * Every press is the room's own request (`deliveryBody`) through the real routes. Never a sleep.
 */
import http from "node:http";
import express from "express";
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
import { issuanceRefusal, recordGameStart } from "../lib/gameStart";
import { writeConfigDocument } from "../repos/appConfigDocs";
import {
  cashCurrencyRefusal,
  confirmMoneyIn,
  declinedMoneyInAmong,
  declineMoneyIn,
  disownedMoneyInAmong,
  issuedMoneyInAmong,
  issueMoneyIn,
  moneyInFor,
  moneyInRecord,
  recordMoneyIn,
  reversedMoneyInAmong,
  signOffMoneyIn,
} from "../lib/moneyIn";
import { healDeliveryRecord, healMoneyInIssued, moneyInSeamFrom, pressWaits, pressWaitingCount, type DeliveryDeps, type MoneyInSeam } from "../lib/crowdpoolDelivery";
import { runIssuedSweep, runRecordSweep, type CrowdpoolJobDeps } from "../lib/crowdpoolJobs";
import { campaignRate, deliveryStore, jobStore, moneyInOfFrom } from "../repos/flowStore";
import { insertCampaign, updateCampaignSettings, type CampaignWrite } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import { defaultCampaignSettings } from "../../shared/crowdpool";
import { loadModuleSettings } from "../lib/modules";
import { register as registerDeliveryRoutes } from "./crowdpoolDeliveries";
import { deliveryBody, type DeliveryPress } from "../../client/src/components/admin/store/CrowdpoolApi";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
let server: http.Server | undefined;
let base = "";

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
  // A role, so cash is a co-founder's contribution through money_in (K7), and the role's periods are work.
  parts: [
    { id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null },
    { id: "c1", kind: "cash", amountMinor: 500_00, years: 1 },
    { id: "g1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 600_00, years: 1 },
  ],
} as unknown as OfferBody;

/** The real money_in, through FLOW's seam, its records reader and its currency answer included. */
const realSeam = (): MoneyInSeam => moneyInSeamFrom(pool, { recordMoneyIn, confirmMoneyIn, signOffMoneyIn, issueMoneyIn, moneyInRecord, moneyInFor, cashCurrencyRefusal });
let seam: MoneyInSeam;
const deps = (): DeliveryDeps => ({ pool, store: deliveryStore, context: campaignRate, moneyIn: seam, now: () => new Date(), today: () => TODAY });
const jobDeps = (): CrowdpoolJobDeps =>
  ({
    store: jobStore(pool),
    moduleOn: () => true,
    recordDue: (id: string) => healDeliveryRecord(deps(), id),
    pressWaiting: () => pressWaitingCount(deps()),
    issuedDue: (moneyInId: string) => healMoneyInIssued({ pool, store: deliveryStore, now: () => new Date(), moneyInOf: moneyInOfFrom(pool, moneyInRecord) }, moneyInId),
    issuedAmong: (ids: string[]) => issuedMoneyInAmong(pool, ids),
    reversedAmong: (ids: string[]) => reversedMoneyInAmong(pool, ids),
    declinedAmong: (ids: string[]) => declinedMoneyInAmong(pool, ids),
    disownedAmong: (ids: string[]) => disownedMoneyInAmong(pool, ids),
  }) as unknown as CrowdpoolJobDeps;

const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

/** One campaign with its own confirmed offer, so each test reads only its own deliveries. */
interface Camp {
  id: string;
  offerId: string;
  write: CampaignWrite;
}
async function campaign(slug: string, currency: string, rate: number | null): Promise<Camp> {
  const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "seats" as const, currency, valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
  const write: CampaignWrite = { slug, title: slug, summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: rate };
  const id = await insertCampaign(pool, write, null);
  const offerId = (await insertOffer(pool, { campaignId: id, userId: PERSON, emailKey: `${PERSON}@examples.invalid`, body }))!;
  await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
  return { id, offerId, write };
}
/** The steward sets the campaign's token rate, by the store's own write (the settings page's save). */
const setRate = (c: Camp, rate: number) => updateCampaignSettings(pool, c.id, { ...c.write, tokensPerUnit: rate });

let made = 0;
/** A delivery of one of the offer's parts, scheduled and not yet confirmed: due already, unless a test says when. */
async function delivery(c: Camp, part: "r1" | "c1" | "g1", valueMinor: number, dueOn?: string): Promise<string> {
  const id = `dv-${part}-${++made}`;
  await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, c.offerId, part, dueOn ?? day(-made), valueMinor]);
  return id;
}
const rowOf = async (id: string) => ((await q("SELECT `confirmed_at`, `received_on`, `money_in_id`, `issued_at`, `holds_json` FROM `crowdpool_deliveries` WHERE `id` = ?", [id])) as any)[0][0]; // module-review-ok: fixture SQL, the delivery as stored
const holdsOf = async (id: string): Promise<string[]> => {
  const raw = (await rowOf(id)).holds_json;
  const v = typeof raw === "string" ? JSON.parse(raw) : raw;
  return (Array.isArray(v) ? v : (v?.holds ?? [])).filter((h: unknown) => typeof h === "string");
};
/** Every record money_in holds for one delivery, standing or ended. */
const recordsFor = async (id: string) => (await moneyInFor(pool, PERSON)).filter((r) => r.receiptRef === `crowdpool:delivery:${id}`);
const balance = () => balanceOf(pool, memberAccount(PERSON), EARNED_EQUITY);
/** How many postings carry one delivery's key (`crowdpool:delivery:<offer>:<part>:<id>`): one is paid once. */
const postingsFor = async (id: string) =>
  Number((((await q("SELECT COUNT(DISTINCT `idempotency_key`) AS n FROM `token_ledger` WHERE `idempotency_key` LIKE ?", [`%:${id}`])) as any)[0][0]).n); // module-review-ok: fixture SQL, reads the ledger's own keys

/** A press through the real delivery routes, as a signed-in steward: the room's own request, by its own body builder. */
async function roomPress(id: string, press: DeliveryPress, who = RECORDER): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}/api/admin/crowdpool/deliveries/${id}/${press.act}`, { // module-review-ok: a test calling its own local server, never an outside host
    method: "POST",
    headers: { "content-type": "application/json", "x-user": who },
    body: JSON.stringify(deliveryBody(press)),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
/** One delivery on the stewards' list, as the room reads it. */
async function listRow(c: Camp, id: string): Promise<{ tokenUnits: number | null; waitsNow?: string[] }> {
  const res = await fetch(`${base}/api/admin/crowdpool/campaigns/${c.id}/deliveries`, { headers: { "x-user": RECORDER } }); // module-review-ok: a test calling its own local server, never an outside host
  return ((await res.json()).deliveries as any[]).find((d) => d.id === id);
}
/** The stewards' list, as the room reads it: what each delivery that waits for a press still waits for. */
async function waitsOf(c: Camp, id: string): Promise<string[] | undefined> {
  const res = await fetch(`${base}/api/admin/crowdpool/campaigns/${c.id}/deliveries`, { headers: { "x-user": RECORDER } }); // module-review-ok: a test calling its own local server, never an outside host
  expect(res.status).toBe(200);
  const row = ((await res.json()).deliveries as Array<{ id: string; waitsNow?: string[] }>).find((d) => d.id === id);
  expect(row, id).toBeTruthy();
  return row!.waitsNow;
}
/** The person's yes through the real route, by the fingerprint money_in gave the record. */
async function personYes(id: string): Promise<number> {
  const moneyInId = (await rowOf(id)).money_in_id as string;
  const fingerprint = String((await moneyInRecord(pool, moneyInId))?.fingerprint);
  const res = await fetch(`${base}/api/crowdpool/deliveries/${id}/yes`, { // module-review-ok: a test calling its own local server, never an outside host
    method: "POST",
    headers: { "content-type": "application/json", "x-user": PERSON },
    body: JSON.stringify({ fingerprint }),
  });
  return res.status;
}
/** The person's yes and the second key, through the room's own requests: the units issue once. */
async function toTheEnd(id: string) {
  expect(await personYes(id)).toBe(200);
  const second = await roomPress(id, { act: "second-key" }, SIGNER);
  expect(second.status, JSON.stringify(second.body)).toBe(200);
  expect((await rowOf(id)).issued_at).not.toBeNull();
}

describe.skipIf(!configured)("K60: deliveries that are never paid, with the real money_in", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    // The village counts in dollars.
    await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
    for (const id of [PERSON, RECORDER, SIGNER]) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, id, `${id}@examples.invalid`]);
      await q("INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES (?,?,?,?,0)", [memberAccount(id), "member", id, id]);
    }
    await q("INSERT INTO `module_settings` (`module_id`, `lifecycle`) VALUES ('crowdpool', 'public')"); // module-review-ok: turns the crowdpool module on in this scratch schema
    await loadModuleSettings(pool);
    const app = express();
    app.use(express.json());
    registerDeliveryRoutes(app, {
      getPool: () => pool,
      async guardCapability(req, res) {
        if (req.headers["x-user"]) return true;
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      async authedUser(req) {
        const who = String(req.headers["x-user"] ?? "");
        return who ? { id: who, email: `${who}@examples.invalid` } : null;
      },
      async liveHoldersOf() { return HOLDERS; },
      async verifiedAddress() { return null; },
      async signoffHolders() { return HOLDERS; },
      moneyIn: () => seam,
      moneyInOf: moneyInOfFrom(pool, moneyInRecord),
      today: () => TODAY,
      now: () => new Date(),
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  }, 180_000);

  afterAll(async () => {
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    flags.cashOn = true;
    seam = realSeam();
    // Every test but the walk runs in a launched village; the walk takes the launch back first and gives it again.
    await recordGameStart(pool, { ballotId: "ballot-launch", startedBy: SIGNER, note: "launched" });
  });

  it("G1, G2 and the walk: a village with no rate, not launched; a role period and cash confirmed; the rate set, then the launch; each paid once by the press the room shows", async () => {
    // The village has not launched: its Game has not started (the seed starts it; this village is taken back before it).
    await q("DELETE FROM `app_config` WHERE `config_key` = 'game-start'"); // module-review-ok: fixture SQL, a village before its launch vote
    expect(await issuanceRefusal(pool)).not.toBeNull();
    const c = await campaign("no-rate", "USD", null);
    const role = await delivery(c, "r1", 1000_00);
    const cash = await delivery(c, "c1", 500_00);
    const before = await balance();

    // Both confirmed by the room's own first key. Nothing issues: the campaign has no rate.
    const r1 = await roomPress(role, { act: "confirm", receivedOn: null, channel: null });
    expect([r1.status, r1.body?.outcome?.holds], JSON.stringify(r1.body)).toEqual([200, ["rate-unset"]]);
    const c1 = await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" });
    expect([c1.status, c1.body?.outcome?.holds], JSON.stringify(c1.body)).toEqual([200, ["rate-unset"]]);
    expect([(await rowOf(cash)).money_in_id, await recordsFor(cash)]).toEqual([null, []]);
    expect([await waitsOf(c, role), await waitsOf(c, cash)]).toEqual([["rate-unset"], ["rate-unset"]]);

    // G2: before the rate, pressing again changes nothing; the heal pays no work, records no cash, and counts nobody.
    expect((await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" })).status).toBe(200);
    expect((await roomPress(role, { act: "confirm", receivedOn: null, channel: null })).body?.outcome?.holds).toEqual(["rate-unset"]);
    expect(await runRecordSweep(jobDeps())).toBe("0 delivery(ies) given their money_in record, 0 wait for a steward's press, 0 skipped");
    expect([await recordsFor(cash), (await rowOf(role)).issued_at, await balance()]).toEqual([[], null, before]);

    // The rate is set. The role period still waits for the launch; the cash waits for nothing but a press.
    await setRate(c, 1);
    expect([await waitsOf(c, role), await waitsOf(c, cash)]).toEqual([["not-launched"], []]);
    expect(await runRecordSweep(jobDeps())).toBe("0 delivery(ies) given their money_in record, 1 wait for a steward's press, 0 skipped");
    // No job releases value: the heal ran, and nothing was recorded or paid.
    expect([await recordsFor(cash), (await rowOf(role)).issued_at, await balance()]).toEqual([[], null, before]);

    // The village launches. Now both wait for a press, cash and work together.
    await recordGameStart(pool, { ballotId: "ballot-launch", startedBy: SIGNER, note: "launched" });
    expect([await waitsOf(c, role), await waitsOf(c, cash)]).toEqual([[], []]);
    expect(await pressWaitingCount(deps())).toBe(2);
    // Still no job releases value: with nothing missing, the heal pays no work and records no cash; it counts them.
    expect(await runRecordSweep(jobDeps())).toBe("0 delivery(ies) given their money_in record, 2 wait for a steward's press, 0 skipped");
    expect([await recordsFor(cash), (await rowOf(role)).issued_at, await balance()]).toEqual([[], null, before]);

    // G1: "Issue it now", the room's own request: the first key again, no day, no channel. Paid once.
    const issued = await roomPress(role, { act: "confirm", receivedOn: null, channel: null });
    expect(issued.status, JSON.stringify(issued.body)).toBe(200);
    expect((await rowOf(role)).issued_at).not.toBeNull();
    expect((await balance()) - before).toBe(1000);
    // Pressed again, it is already confirmed and paid: nothing more.
    expect((await roomPress(role, { act: "confirm", receivedOn: null, channel: null })).body?.error).toBe("ALREADY_CONFIRMED");
    expect([(await balance()) - before, await postingsFor(role)]).toEqual([1000, 1]);
    expect(await waitsOf(c, role)).toBeUndefined();

    // G2: "Record it again", the room's own request with how it arrived; the day it keeps (G5); to the end, paid once.
    const again = await roomPress(cash, { act: "confirm", receivedOn: TODAY, channel: "bank" });
    expect([again.status, again.body?.outcome?.holds], JSON.stringify(again.body)).toEqual([200, ["awaiting-money-in"]]);
    const [record] = await recordsFor(cash);
    expect([(await rowOf(cash)).money_in_id, record?.channel, (await moneyInRecord(pool, record!.id))?.receivedOn]).toEqual([record!.id, "bank", ARRIVED]);
    await toTheEnd(cash);
    expect((await balance()) - before).toBe(1500);
    expect(await recordsFor(cash)).toHaveLength(1);
    expect(await pressWaitingCount(deps())).toBe(0);
  }, 120_000);

  it("K61: a role period still running is refused and leaves nothing; from its due day it is confirmed and paid once; goods may arrive early", async () => {
    const c = await campaign("still-running", "USD", 1);
    const running = await delivery(c, "r1", 1000_00, day(2));
    const before = await balance();
    const refused = await roomPress(running, { act: "confirm", receivedOn: null, channel: null });
    expect([refused.status, refused.body]).toEqual([409, { error: "NOT_DUE" }]);
    expect([(await rowOf(running)).confirmed_at, (await balance()) - before, await postingsFor(running)]).toEqual([null, 0, 0]);
    await q("UPDATE `crowdpool_deliveries` SET `due_on` = ? WHERE `id` = ?", [TODAY, running]);
    expect((await roomPress(running, { act: "confirm", receivedOn: null, channel: null })).status).toBe(200);
    expect([(await balance()) - before, await postingsFor(running)]).toEqual([1000, 1]);
    const goods = await delivery(c, "g1", 200_00, day(60));
    expect((await roomPress(goods, { act: "confirm", receivedOn: TODAY, channel: null })).status).toBe(200);
  }, 60_000);

  it("G1: two presses of the first key again, together, on confirmed work that issued nothing, pay it once", async () => {
    const c = await campaign("two-presses", "USD", null);
    const role = await delivery(c, "r1", 1000_00);
    expect((await roomPress(role, { act: "confirm", receivedOn: null, channel: null })).status).toBe(200);
    await setRate(c, 1);
    const before = await balance();
    const both = await Promise.all([roomPress(role, { act: "confirm", receivedOn: null, channel: null }), roomPress(role, { act: "confirm", receivedOn: null, channel: null })]);
    expect(both.map((b) => b.status).sort(), JSON.stringify(both.map((b) => b.body))).toEqual([200, 409]);
    expect([(await balance()) - before, await postingsFor(role)]).toEqual([1000, 1]);
  }, 60_000);

  it("H1 (R30): somebody who left keeps what was confirmed before they left, paid by the same press; nothing new is confirmed for them", async () => {
    const c = await campaign("left-us", "USD", null);
    const done = await delivery(c, "r1", 1000_00);
    const after = await delivery(c, "r1", 700_00);
    expect((await roomPress(done, { act: "confirm", receivedOn: null, channel: null })).status).toBe(200);
    await q("UPDATE `crowdpool_offers` SET `state` = 'withdrawn' WHERE `id` = ?", [c.offerId]);
    await setRate(c, 1);
    const before = await balance();
    const late = await roomPress(after, { act: "confirm", receivedOn: null, channel: null });
    expect([late.status, late.body]).toEqual([409, { error: "OFFER_NOT_CONFIRMED" }]);
    expect([(await rowOf(after)).confirmed_at, (await balance()) - before]).toEqual([null, 0]);
    expect(await waitsOf(c, done)).toEqual([]);
    expect((await roomPress(done, { act: "confirm", receivedOn: null, channel: null })).status).toBe(200);
    expect([(await balance()) - before, await postingsFor(done)]).toEqual([1000, 1]);
  }, 60_000);

  it("H2, H4: a press that would be refused is never called ready, and the units said are the ones a press earns now", async () => {
    const c = await campaign("not-ready", "USD", null);
    const cash = await delivery(c, "c1", 500_00);
    const role = await delivery(c, "r1", 1000_00);
    expect((await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" })).status).toBe(200);
    expect((await roomPress(role, { act: "confirm", receivedOn: null, channel: null })).status).toBe(200);
    // H4: an earlier rate's figure still stands on the row; the list says today's rate's, which the press pays.
    await q("UPDATE `crowdpool_deliveries` SET `token_units` = 1000 WHERE `id` = ?", [role]);
    await setRate(c, 2);
    const ready = (await pressWaits(deps(), c.id));
    expect([ready.get(cash), ready.get(role)]).toEqual([{ waits: [], units: 1000 }, { waits: [], units: 2000 }]);
    expect((await listRow(c, role)).tokenUnits).toBe(2000);
    // The village's own currency changes: money_in refuses this cash, so it is not ready, and the role still is.
    const count = await pressWaitingCount(deps());
    await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "EUR" } });
    try {
      expect([await waitsOf(c, cash), await waitsOf(c, role)]).toEqual([["refused"], []]);
      expect(await pressWaitingCount(deps())).toBe(count - 1);
    } finally {
      await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
    }
    expect(await waitsOf(c, cash)).toEqual([]);
    // Money_in cannot be asked: the list still answers, and says nothing of that cash it does not know (J3).
    const asked = seam;
    seam = { ...seam, cashRefusal: async () => Promise.reject(new Error("no answer")) };
    try {
      expect([await waitsOf(c, cash), await waitsOf(c, role)]).toEqual([[], []]);
    } finally {
      seam = asked;
    }
    // Refused by the ledger itself (more units than a record holds): known once pressed, said from then on.
    await setRate(c, 100_000_000);
    expect((await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" })).status).toBe(200);
    expect([await holdsOf(cash), await waitsOf(c, cash)]).toEqual([["refused"], ["refused"]]);
    // Put right, it is pressed again and recorded once.
    await setRate(c, 1);
    expect((await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" })).status).toBe(200);
    expect(await recordsFor(cash)).toHaveLength(1);
  }, 60_000);

  it("H3: thirty waiting deliveries are read in as many questions as one, and money_in is asked with no connection held", async () => {
    const asked = async (n: number) => {
      const c = await campaign(`many-${n}`, "USD", null);
      for (let i = 0; i < n; i++) await roomPress(await delivery(c, i % 2 ? "c1" : "r1", 100_00), { act: "confirm", receivedOn: i % 2 ? ARRIVED : null, channel: i % 2 ? "bank" : null });
      await setRate(c, 1);
      let queries = 0;
      let held = 0;
      const heldWhenAsked: number[] = [];
      const counting = {
        getConnection: async () => {
          const conn = await pool.getConnection();
          held += 1;
          return new Proxy(conn, {
            get(target, key) {
              if (key === "release") return () => ((held -= 1), target.release());
              if (key === "query" || key === "execute") return (...args: unknown[]) => ((queries += 1), (target as any)[key](...args));
              const v = (target as any)[key];
              return typeof v === "function" ? v.bind(target) : v;
            },
          });
        },
      } as unknown as mysql.Pool;
      const asks: MoneyInSeam = { ...seam, cashRefusal: async (currency) => (heldWhenAsked.push(held), seam.cashRefusal!(currency)) };
      const waits = await pressWaits({ ...deps(), pool: counting, moneyIn: asks }, c.id);
      expect([waits.size, held, heldWhenAsked]).toEqual([n, 0, n > 1 ? [0] : []]);
      return queries;
    };
    expect(await asked(30)).toBe(await asked(1));
  }, 120_000);

  it("G3: cash in a currency money_in does not take is refused before anything is confirmed, in money_in's own words", async () => {
    const c = await campaign("in-euros", "EUR", 1);
    const cash = await delivery(c, "c1", 500_00);
    // money_in's own refusal of the same cash, asked directly: the words the press must carry.
    const direct = await recordMoneyIn(pool, { form: "cash", kind: "contribution", userId: PERSON, amountMinor: 500_00, currency: "EUR", channel: "bank", receiptRef: "crowdpool:probe", earmark: `campaign:${c.id}`, recordedBy: RECORDER, receivedOn: ARRIVED, tokensPerUnit: 1 } as any);
    expect(direct.ok).toBe(false);
    const words = (direct as { error: string }).error;
    expect(words).toBe("cash in EUR names its value in USD, the currency the village's Voice is counted in (the amount the bank credited, or the day's rate)");
    expect(await cashCurrencyRefusal(pool, "EUR")).toBe(words);
    expect(await cashCurrencyRefusal(pool, "usd")).toBeNull();

    const refused = await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" });
    expect([refused.status, refused.body]).toEqual([409, { error: "CURRENCY_NOT_TAKEN", message: words }]);
    expect([(await rowOf(cash)).confirmed_at, await recordsFor(cash)]).toEqual([null, []]);

    // A village that names no currency: money_in's other sentence.
    await writeConfigDocument(pool, "brand", { project: {} });
    try {
      const unset = await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" });
      expect(unset.body).toEqual({ error: "CURRENCY_NOT_TAKEN", message: await cashCurrencyRefusal(pool, "EUR") });
      expect(unset.body.message).toContain("the village has not said what currency it counts in");
      expect((await rowOf(cash)).confirmed_at).toBeNull();
    } finally {
      await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
    }
    // Work on the same campaign is no cash: it is confirmed as ever.
    const role = await delivery(c, "r1", 1000_00);
    expect((await roomPress(role, { act: "confirm", receivedOn: null, channel: null })).status).toBe(200);
  }, 60_000);

  it("G3: cash confirmed while money_in took it, then its currency refused: recording it again is refused before anything changes", async () => {
    const c = await campaign("then-euros", "USD", null);
    const cash = await delivery(c, "c1", 500_00);
    expect((await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" })).status).toBe(200);
    await setRate(c, 1);
    await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "CRC" } });
    try {
      const refused = await roomPress(cash, { act: "confirm", receivedOn: ARRIVED, channel: "bank" });
      expect(refused.body).toEqual({ error: "CURRENCY_NOT_TAKEN", message: await cashCurrencyRefusal(pool, "USD") });
      expect([await holdsOf(cash), await recordsFor(cash)]).toEqual([["rate-unset"], []]);
    } finally {
      await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
    }
  }, 60_000);

  it("G4: declined, recorded again while money_in is out of reach: the heal never writes the declined record back; goods get their new record, cash waits for its press", async () => {
    const c = await campaign("declined-again", "USD", 1);
    for (const [part, kind, units] of [["g1", "goods", 600], ["c1", "cash", 500]] as const) {
      const id = await delivery(c, part, units * 100);
      const first = await roomPress(id, kind === "cash" ? { act: "confirm", receivedOn: ARRIVED, channel: "bank" } : { act: "confirm", receivedOn: ARRIVED, channel: null });
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      const declined = (await rowOf(id)).money_in_id as string;
      expect(await confirmMoneyIn(pool, { id: declined, userId: PERSON, fingerprint: String((await moneyInRecord(pool, declined))?.fingerprint) })).toMatchObject({ ok: true });
      expect(await declineMoneyIn(pool, { id: declined, signerId: SIGNER, signoffHolders: HOLDERS, reason: "the wrong one" })).toMatchObject({ ok: true });
      await runIssuedSweep(jobDeps());
      expect(await holdsOf(id), kind).toEqual(["declined"]);
      // The steward records it again; money_in cannot be reached at that moment.
      const real = realSeam();
      seam = { ...real, async record() { throw new Error("money_in could not be reached"); } };
      try {
        expect((await roomPress(id, { act: "confirm", receivedOn: ARRIVED, channel: kind === "cash" ? "bank" : null })).status, kind).toBe(200);
      } finally {
        seam = realSeam();
      }
      expect((await rowOf(id)).money_in_id, kind).toBeNull();
      const before = await balance();
      // Two heals: neither writes the declined record back, nor sets the delivery aside by it.
      await runRecordSweep(jobDeps());
      await runRecordSweep(jobDeps());
      const row = await rowOf(id);
      expect(row.money_in_id, kind).not.toBe(declined);
      expect(await holdsOf(id), kind).not.toContain("declined");
      if (kind === "goods") {
        const fresh = (await recordsFor(id)).filter((r) => r.id !== declined);
        expect([fresh.length, row.money_in_id], kind).toEqual([1, fresh[0]!.id]);
        await toTheEnd(id);
        expect((await balance()) - before, kind).toBe(units);
      } else {
        // Cash waits for a steward's press, which names how it arrived (K58 point 3), and is then carried to the end.
        expect([row.money_in_id, await waitsOf(c, id)], kind).toEqual([null, []]);
        expect((await roomPress(id, { act: "confirm", receivedOn: ARRIVED, channel: "bank" })).status, kind).toBe(200);
        await toTheEnd(id);
        expect((await balance()) - before, kind).toBe(units);
      }
      expect((await recordsFor(id)).filter((r) => r.id !== declined), kind).toHaveLength(1);
    }
  }, 120_000);
});
