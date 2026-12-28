/**
 * K63 (R56): a confirmed co-founder leaves, through the real routes, the real schedule, the real ledger and the real lease
 * doors on a scratch schema. Every press here is the room's own request, and every figure is read back from the tables.
 *
 * The clock is fixed: the village (America/Costa_Rica) is on 16 June 2027. Every offer was confirmed on 11 April there,
 * which is already 12 April in UTC, so a period counted from the wrong day is one day out. A role at $3,000 a month and
 * half a commitment is worth $1,500 a period; its periods end on 11 May, 11 June and 11 July. Leaving on 16 June is 5 of
 * the 30 days of the one running: $250.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { balanceOf, loadTokenRegistry, lockedUnits, memberAccount } from "../lib/ledger";
import { seedEconomy } from "../lib/economySeed";
import { EARNED_EQUITY, villageId } from "../lib/economy";
import { recordGameStart } from "../lib/gameStart";
import { writeConfigDocument } from "../repos/appConfigDocs";
import { loadModuleSettings } from "../lib/modules";
import { crowdpoolLeaseLedger } from "../lib/crowdpoolLeaseLedger";
import { endLotLease } from "../lib/crowdpoolLots";
import { crowdpoolLetterHandler, type LetterLanguage } from "../lib/crowdpoolMail";
import { scheduleOffer } from "../lib/crowdpoolSchedule";
import { insertCampaign, leavingKey, removeTestCampaign, replaceLotTable, setPartWorked, setTestMark, updateCampaignSettings, withCampaignWrite, campaignById, leftOf, type CampaignWrite } from "../repos/crowdpool";
import { insertOffer, offerById, type OfferBody } from "../repos/crowdpoolOffers";
import { jobStore } from "../repos/flowStore";
import { defaultCampaignSettings, deliveryKey, type OfferPart, type PartWorkedRule } from "../../shared/crowdpool";
import type { OutgoingEmail } from "../../shared/comms/contracts";
import { onCrowdpoolEvent, type CrowdpoolEvent } from "./crowdpoolEvents";
import { register as registerAdmin } from "./crowdpoolAdmin";
import { register as registerDeliveryRoutes } from "./crowdpoolDeliveries";
import { holderViewOf } from "./crowdpoolVillage";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
/** The pool the routes use while a test hands them another. */
let routePool: mysql.Pool | null = null;
let server: http.Server | undefined;
let base = "";

const PERSON = "maker";
const PARTNER = "partner";
const STEWARD = "st-1";
const OTHER = "st-2";
const NOW = new Date("2027-06-16T18:00:00.000Z");
const TODAY = "2027-06-16";
const CONFIRMED_AT = new Date("2027-04-12T03:00:00.000Z");
const ZONE = "America/Costa_Rica";
const PERIOD = 1500_00;
/** The address a presser's device proved at the entrance, when a test gives one. */
const proved = new Map<string, string>();
const events: CrowdpoolEvent[] = [];

const q = async (sql: string, args: unknown[] = []): Promise<any[]> => (await pool.query(sql, args))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

const role = (over: Record<string, unknown> = {}): OfferPart => ({ id: "r1", kind: "role", roleId: "role-a", holderRef: "self", commitmentPct: 50, years: 1, band: { amount: 3000, currency: "USD", per: "month" }, commitmentMin: null, ...over }) as unknown as OfferPart;
const cash = { id: "c1", kind: "cash", amountMinor: 500_00, years: 1 } as unknown as OfferPart;

interface Camp { id: string; write: CampaignWrite }
let made = 0;
async function campaign(o: { mode?: "seats" | "lots"; rate?: number | null; partWorked?: PartWorkedRule; test?: boolean; status?: "draft" | "open" } = {}): Promise<Camp> {
  const slug = `leaving-${++made}`;
  const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: o.mode ?? ("seats" as const), currency: "USD", valuePerSeatMinor: 10_000_00, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
  const write: CampaignWrite = { slug, title: `Campaign ${slug}`, summary: null, status: o.status ?? "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: o.rate === undefined ? 1 : o.rate };
  const id = await insertCampaign(pool, write, null);
  if (o.mode === "lots") {
    const lot = (lotId: string) => ({ id: lotId, label: `Lot ${lotId}`, categoryId: "homes", minimumMinor: null, placeRef: null, source: "hand" as const, confirmed: true });
    await replaceLotTable(pool, id, [{ id: "homes", label: "Homes", minimumMinor: 2_000_00 }], [lot("a1"), lot("a2")], STEWARD);
  }
  if (o.test) expect(await setTestMark(pool, id, true, STEWARD)).toBe("set");
  if (o.partWorked) await withCampaignWrite(pool, id, (conn) => setPartWorked(conn, id, o.partWorked!));
  return { id, write };
}

/** A confirmed offer with its real schedule, as the person's yes leaves it. */
async function confirmed(c: Camp, body: Partial<OfferBody> = {}, lotId: string | null = null): Promise<string> {
  const whole = { seatKind: "person", holders: [{ ref: "self", userId: PERSON, name: null }], place: lotId ? { kind: "lot", categoryId: "homes", preferredLotIds: [lotId], assignedLotId: null } : { kind: "seat" }, parts: [role()], ...body } as unknown as OfferBody;
  const id = (await insertOffer(pool, { campaignId: c.id, userId: PERSON, emailKey: `${PERSON}@examples.invalid`, body: whole }))!;
  await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = ?, `assigned_lot_id` = ? WHERE `id` = ?", [CONFIRMED_AT, lotId, id]);
  expect(await scheduleOffer(pool, id, { timeZone: () => ZONE, now: () => NOW })).toMatchObject({ ok: true });
  return id;
}

interface Row { id: string; part_id: string; due: string; value: number; confirmed: boolean; issued: boolean; units: number | null; holds: string[] }
async function rowsOf(offerId: string, partId = "r1"): Promise<Row[]> {
  const rows = await q("SELECT `id`, `part_id`, DATE_FORMAT(`due_on`, '%Y-%m-%d') AS due, `value_minor`, `confirmed_at`, `issued_at`, `token_units`, `holds_json` FROM `crowdpool_deliveries` WHERE `offer_id` = ? AND `part_id` = ? ORDER BY `due_on`", [offerId, partId]);
  return rows.map((r) => ({ id: r.id, part_id: r.part_id, due: r.due, value: Number(r.value_minor), confirmed: r.confirmed_at !== null, issued: r.issued_at !== null, units: r.token_units === null ? null : Number(r.token_units), holds: typeof r.holds_json === "string" ? JSON.parse(r.holds_json) : (r.holds_json ?? []) }));
}
const balance = (who = PERSON) => balanceOf(pool, memberAccount(who), EARNED_EQUITY);
const postings = async (deliveryId: string) => Number((await q("SELECT COUNT(DISTINCT `idempotency_key`) AS n FROM `token_ledger` WHERE `idempotency_key` LIKE ?", [`crowdpool:delivery:%:${deliveryId}`]))[0].n);
const stateOf = async (offerId: string) => (await offerById(pool, offerId))!.offer.state;

async function call(method: string, path: string, who: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", "x-user": who }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); // module-review-ok: a test calling its own local server, never an outside host
  return { status: res.status, body: await res.json().catch(() => null) };
}
const door = (offerId: string) => `/api/admin/crowdpool/offers/${offerId}/leaving`;
const markOf = async (offerId: string) => (await call("GET", `/api/admin/crowdpool/offers/${offerId}`, STEWARD)).body.mark as string;
const dryRun = async (offerId: string, lastDay = TODAY, who = STEWARD) => call("POST", door(offerId), who, { dryRun: true, lastDay, basedOn: await markOf(offerId) });
/** The room's two steps: the dry run, then the press that carries its answer. `over` changes the press. */
async function leave(offerId: string, over: Record<string, unknown> = {}, who = STEWARD): Promise<{ status: number; body: any }> {
  const lastDay = (over.lastDay as string) ?? TODAY;
  const shown = await dryRun(offerId, lastDay, who);
  expect(shown.status, JSON.stringify(shown.body)).toBe(200);
  return call("POST", door(offerId), who, { lastDay, reason: "Moving home to be near family.", notDone: shown.body.plan.open.map((p: any) => p.deliveryId), shown: shown.body.shown, basedOn: await markOf(offerId), ...over });
}
const confirmPeriod = (deliveryId: string) => call("POST", `/api/admin/crowdpool/deliveries/${deliveryId}/confirm`, STEWARD, { receivedOn: null, channel: null });
/** Everything a leaving could write, to see that a refusal and a dry run wrote nothing. */
async function everything(offerId: string): Promise<string> {
  const one = async (sql: string, args: unknown[] = []) => JSON.stringify(await q(sql, args));
  return [
    await one("SELECT * FROM `crowdpool_offers` WHERE `id` = ?", [offerId]),
    await one("SELECT * FROM `crowdpool_deliveries` WHERE `offer_id` = ? ORDER BY `id`", [offerId]),
    await one("SELECT * FROM `crowdpool_offer_events` WHERE `offer_id` = ? ORDER BY `id`", [offerId]),
    await one("SELECT * FROM `crowdpool_token_carry` ORDER BY `campaign_id`, `user_id`, `rate_key`"),
    await one("SELECT * FROM `app_config` WHERE `config_key` LIKE 'crowdpool-leaving:%' ORDER BY `config_key`"),
    await one("SELECT COUNT(*) AS n FROM `token_ledger`"),
  ].join("\n");
}

describe.skipIf(!configured)("K63: a confirmed co-founder leaves", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    await writeConfigDocument(pool, "brand", { project: { fiatCurrency: "USD" } });
    for (const id of [PERSON, PARTNER, STEWARD, OTHER]) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, `Name ${id}`, `${id}@examples.invalid`]);
      await q("INSERT IGNORE INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES (?,?,?,?,0)", [memberAccount(id), "member", id, id]);
    }
    await q("INSERT INTO `module_settings` (`module_id`, `lifecycle`) VALUES ('crowdpool', 'public')"); // module-review-ok: turns the crowdpool module on in this scratch schema
    await loadModuleSettings(pool);
    await recordGameStart(pool, { ballotId: "ballot-launch", startedBy: OTHER, note: "launched" });
    const app = express();
    app.use(express.json());
    const common = {
      getPool: () => routePool ?? pool,
      async guardCapability(req: any, res: any) {
        if (req.headers["x-user"]) return true;
        res.status(401).json({ error: "auth_required" });
        return false;
      },
      async authedUser(req: any) {
        const who = String(req.headers["x-user"] ?? "");
        return who ? { id: who, email: `${who}@examples.invalid` } : null;
      },
      async liveHoldersOf() { return [STEWARD, OTHER]; },
      async verifiedAddress(req: any) { return proved.get(String(req.headers["x-user"] ?? "")) ?? null; },
      today: () => TODAY,
      now: () => NOW,
    };
    registerAdmin(app, {
      ...common,
      timezone: () => ZONE,
      userById: async (id) => (await q("SELECT `id`, `name`, `email` FROM `users` WHERE `id` = ?", [id]))[0] ?? null,
      endLotLease: (leaseId, endedBy) => endLotLease(pool, { leaseId, endedBy }, { releaseUnits: crowdpoolLeaseLedger(pool)?.releaseUnits ?? null, now: () => NOW }).then((r) => ({ ok: r.ok })),
    });
    registerDeliveryRoutes(app, { ...common, async signoffHolders() { return [STEWARD, OTHER]; }, moneyIn: () => null, leaseLedger: crowdpoolLeaseLedger(pool) });
    app.use((err: any, _req: any, res: any, _next: any) => res.status(500).json({ error: "INTERNAL", message: String(err?.message ?? err) }));
    server = http.createServer(app);
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    onCrowdpoolEvent((e) => void events.push(e));
  }, 180_000);

  afterAll(async () => {
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    await pool?.end();
    await db?.drop();
  });

  it("on a lot the part worked is kept though the campaign says lost: the row cut and paid once, the lot free, the lease ended and its units released", async () => {
    const c = await campaign({ mode: "lots", partWorked: "lost" });
    const id = await confirmed(c, {}, "a1");
    const before = await rowsOf(id);
    expect(before.slice(0, 3).map((r) => [r.due, r.value])).toEqual([["2027-05-11", PERIOD], ["2027-06-11", PERIOD], ["2027-07-11", PERIOD]]);
    const started = await balance();
    for (const r of before.slice(0, 2)) expect((await confirmPeriod(r.id)).status).toBe(200);
    expect((await balance()) - started).toBe(3000);
    // The lot's lease holds its 2,000 units, as R19 locks them.
    const lease = async () => (await q("SELECT `holds`, `ended_at` FROM `crowdpool_lot_leases` WHERE `offer_id` = ?", [id])).map((l) => [Number(l.holds), l.ended_at !== null]);
    expect([await lease(), await lockedUnits(pool, memberAccount(PERSON), EARNED_EQUITY)]).toEqual([[[1, false]], 2000]);
    // Another offer wants the lot, and cannot have it while it is held.
    const next = (await insertOffer(pool, { campaignId: c.id, userId: PARTNER, emailKey: null, body: { seatKind: "person", holders: [{ ref: "self", userId: PARTNER, name: null }], place: { kind: "lot", categoryId: "homes", preferredLotIds: ["a1"], assignedLotId: null }, parts: [role()] } as unknown as OfferBody }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'submitted' WHERE `id` = ?", [next]);
    expect((await call("POST", `/api/admin/crowdpool/offers/${next}/lot`, STEWARD, { lotId: "a1" })).body.error).toBe("LOT_TAKEN");

    const shown = await dryRun(id);
    expect([shown.status, shown.body.plan.rule, shown.body.plan.lot, shown.body.plan.open]).toEqual([200, "kept", { id: "a1", label: "Lot a1" }, []]);
    expect(shown.body.plan.running).toEqual([{ deliveryId: before[2].id, partId: "r1", startOn: "2027-06-11", dueOn: "2027-07-11", periodMinor: PERIOD, daysWorked: 5, daysInPeriod: 30, partMinor: 250_00, countedMinor: 250_00, paused: false }]);
    expect(shown.body.told).toEqual({ name: "Name maker", email: "maker@examples.invalid" });

    const r = await leave(id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect([r.body.offer.state, r.body.reason, r.body.left.lastDay]).toEqual(["withdrawn", "Moving home to be near family.", TODAY]);
    const after = await rowsOf(id);
    // The same row, by its own id, cut to the last day and the part; the later ones are as they were, and nobody confirmed them.
    expect(after.find((x) => x.id === before[2].id)).toMatchObject({ due: TODAY, value: 250_00, confirmed: true, issued: true, units: 250, holds: [] });
    expect(after.filter((x) => !x.confirmed)).toEqual(before.slice(3));
    expect([(await balance()) - started, await postings(before[2].id)]).toEqual([3250, 1]);
    expect([await lease(), await lockedUnits(pool, memberAccount(PERSON), EARNED_EQUITY)]).toEqual([[[0, true]], 0]);
    expect((await call("POST", `/api/admin/crowdpool/offers/${next}/lot`, STEWARD, { lotId: "a1" })).status).toBe(200);
    expect((await q("SELECT `kind`, `from_state`, `to_state`, `actor_role`, `note` FROM `crowdpool_offer_events` WHERE `offer_id` = ? AND `kind` = 'left'", [id]))).toEqual([{ kind: "left", from_state: "confirmed", to_state: "withdrawn", actor_role: "steward", note: "Moving home to be near family." }]);
  }, 60_000);

  it("on another place the campaign decides: kept counts the days, lost counts none and leaves the row as it was; what was confirmed stays either way", async () => {
    for (const [partWorked, units] of [["kept", 250], ["lost", 0], [undefined, 250]] as const) {
      const c = await campaign({ partWorked });
      const id = await confirmed(c);
      const [first, second, running] = await rowsOf(id);
      for (const r of [first, second]) expect((await confirmPeriod(r.id)).status).toBe(200);
      const before = await balance();
      const r = await leave(id);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await balance()) - before, String(partWorked)).toBe(units);
      const rows = await rowsOf(id);
      expect(rows.slice(0, 2).map((x) => [x.value, x.confirmed, x.issued])).toEqual([[PERIOD, true, true], [PERIOD, true, true]]);
      const cut = rows.find((x) => x.id === running.id)!;
      if (partWorked === "lost") expect([cut, await postings(running.id)]).toEqual([running, 0]);
      else expect([cut.due, cut.value, cut.confirmed]).toEqual([TODAY, 250_00, true]);
      expect(leftOf((await campaignById(pool, c.id))!, id)).toMatchObject({ lastDay: TODAY, rule: partWorked ?? "kept", running: [{ partMinor: 250_00, countedMinor: units * 100 }] });
      expect(await stateOf(id)).toBe("withdrawn");
    }
  }, 60_000);

  it("a blank rate leaves the part owed, and its first key pressed after the leaving pays it once", async () => {
    const c = await campaign({ rate: null });
    const id = await confirmed(c);
    const running = (await rowsOf(id))[2];
    const before = await balance();
    expect((await leave(id)).status).toBe(200);
    expect((await rowsOf(id)).find((r) => r.id === running.id)).toMatchObject({ due: TODAY, value: 250_00, confirmed: true, issued: false, holds: ["rate-unset"] });
    expect((await balance()) - before).toBe(0);
    await updateCampaignSettings(pool, c.id, { ...c.write, tokensPerUnit: 1 });
    expect((await confirmPeriod(running.id)).status).toBe(200);
    expect([(await balance()) - before, await postings(running.id)]).toEqual([250, 1]);
    expect((await confirmPeriod(running.id)).body).toEqual({ error: "ALREADY_CONFIRMED" });
    expect((await balance()) - before).toBe(250);
    // Nothing new is confirmed for somebody who left (K60 H1).
    const later = (await rowsOf(id)).find((r) => !r.confirmed && r.due < TODAY)!;
    expect((await confirmPeriod(later.id)).body).toEqual({ error: "OFFER_NOT_CONFIRMED" });
  }, 60_000);

  it("pressed twice, or by two stewards at once, it is recorded and paid once", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const running = (await rowsOf(id))[2];
    const before = await balance();
    const shown = (await dryRun(id)).body;
    const body = { lastDay: TODAY, reason: "Left.", notDone: shown.plan.open.map((p: any) => p.deliveryId), shown: shown.shown, basedOn: await markOf(id) };
    const both = await Promise.all([call("POST", door(id), STEWARD, body), call("POST", door(id), OTHER, body)]);
    expect(both.map((r) => r.status).sort(), JSON.stringify(both.map((r) => r.body?.error))).toEqual([200, 409]);
    const again = await call("POST", door(id), STEWARD, body);
    expect([again.status, again.body]).toEqual([409, { error: "OFFER_CHANGED", field: "basedOn" }]);
    const fresh = await dryRun(id);
    expect([fresh.status, fresh.body]).toEqual([409, { error: "LEAVING_NOT_CONFIRMED", state: "withdrawn" }]);
    expect([(await balance()) - before, await postings(running.id)]).toEqual([250, 1]);
    expect(events.filter((e) => e.kind === "offer-left" && e.offerId === id)).toHaveLength(1);
    // L1: the cut row posts under the contract's own key for it, the one its whole period would have had. So even with every
    // stamp of its issue lost, the first key pressed again meets that posting and pays nothing more.
    const keys = async () => (await q("SELECT DISTINCT `idempotency_key` AS k FROM `token_ledger` WHERE `idempotency_key` LIKE ?", [`%${running.id}%`])).map((r) => r.k);
    expect(await keys()).toEqual([deliveryKey(id, "r1", running.id)]);
    await q("UPDATE `crowdpool_deliveries` SET `issued_at` = NULL, `posting_key` = NULL WHERE `id` = ?", [running.id]);
    expect((await confirmPeriod(running.id)).status).toBe(200);
    expect([(await balance()) - before, await keys()]).toEqual([250, [deliveryKey(id, "r1", running.id)]]);
  }, 60_000);

  it("J1: ended periods nobody confirmed are listed and refuse the press; confirmed first or named as not done, they let it through", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const [first, second] = await rowsOf(id);
    const shown = (await dryRun(id)).body;
    expect(shown.plan.open.map((p: any) => [p.deliveryId, p.dueOn, p.valueMinor])).toEqual([[first.id, "2027-05-11", PERIOD], [second.id, "2027-06-11", PERIOD]]);
    const before = await everything(id);
    const none = await leave(id, { notDone: [] });
    expect([none.status, none.body.error, none.body.periods.map((p: any) => p.deliveryId)]).toEqual([409, "LEAVING_PERIODS_OPEN", [first.id, second.id]]);
    const one = await leave(id, { notDone: [first.id] });
    expect([one.status, one.body.periods.map((p: any) => p.deliveryId)]).toEqual([409, [second.id]]);
    expect(await everything(id)).toBe(before);
    // One confirmed by its ordinary key, the other named here.
    expect((await confirmPeriod(second.id)).status).toBe(200);
    expect((await leave(id, { notDone: [first.id] })).status).toBe(200);
    const rows = await rowsOf(id);
    expect([rows.find((r) => r.id === first.id), rows.find((r) => r.id === second.id)?.confirmed]).toEqual([first, true]);
    expect(leftOf((await campaignById(pool, c.id))!, id)?.notDone).toEqual([first.id]);
  }, 60_000);

  it("the last day is never before a confirmed period ends, before the confirmation, or after today", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const [first] = await rowsOf(id);
    // Confirmed on 11 April by the village's own calendar, though it was the 12th in UTC.
    expect((await dryRun(id, "2027-04-10")).body).toEqual({ error: "LEAVING_DAY_OUT_OF_RANGE", earliest: "2027-04-11", latest: TODAY });
    expect((await dryRun(id, "2027-04-11")).body.plan.running[0]).toMatchObject({ startOn: "2027-04-11", dueOn: "2027-05-11", daysWorked: 0, daysInPeriod: 30, countedMinor: 0 });
    expect((await confirmPeriod(first.id)).status).toBe(200);
    const before = await everything(id);
    for (const day of ["2027-05-10", "2027-06-17"]) {
      const r = await dryRun(id, day);
      expect([r.status, r.body], day).toEqual([409, { error: "LEAVING_DAY_OUT_OF_RANGE", earliest: "2027-05-11", latest: TODAY }]);
      // The press judges it again under the lock, whatever a page showed.
      const press = await call("POST", door(id), STEWARD, { lastDay: day, reason: "Left.", notDone: [], shown: "0".repeat(32), basedOn: await markOf(id) });
      expect(press.body.error, day).toBe("LEAVING_DAY_OUT_OF_RANGE");
    }
    for (const lastDay of ["2027-06-31", "16 June", null]) expect((await call("POST", door(id), STEWARD, { dryRun: true, lastDay, basedOn: await markOf(id) })).body).toEqual({ error: "BAD_BODY", field: "lastDay" });
    expect(await everything(id)).toBe(before);
    // Leaving on the very day a period began counts no day, and the row is left whole: nothing to post.
    const running = (await rowsOf(id))[1];
    expect((await leave(id, { lastDay: "2027-05-11" })).status).toBe(200);
    expect([(await rowsOf(id)).find((r) => r.id === running.id), await postings(running.id)]).toEqual([running, 0]);
  }, 60_000);

  it("K6, K10: a steward never records it on an offer that names them, by account, by address or by the one their device proved", async () => {
    const c = await campaign();
    const byAccount = await confirmed(c, { holders: [{ ref: "self", userId: PERSON, name: null }, { ref: "h2", userId: STEWARD, name: "S" }] as any });
    const byAddress = await confirmed(c, { holders: [{ ref: "self", userId: PERSON, name: null }, { ref: "h2", userId: null, name: "S", emailKey: "st-1+pool@examples.invalid", verifiedAt: "2027-04-01T00:00:00.000Z" }] as any });
    const byProof = await confirmed(c, { holders: [{ ref: "self", userId: PERSON, name: null }, { ref: "h2", userId: null, name: "S", emailKey: "elsewhere@examples.invalid", verifiedAt: "2027-04-01T00:00:00.000Z" }] as any });
    proved.set(STEWARD, "elsewhere@examples.invalid");
    try {
      for (const id of [byAccount, byAddress, byProof]) {
        const before = await everything(id);
        const body = { lastDay: TODAY, reason: "Left.", notDone: [], shown: "0".repeat(32), basedOn: await markOf(id) };
        for (const b of [body, { ...body, dryRun: true }]) {
          const r = await call("POST", door(id), STEWARD, b);
          expect([r.status, r.body.error]).toEqual([403, "OWN_OFFER"]);
        }
        expect(await everything(id)).toBe(before);
      }
    } finally {
      proved.clear();
    }
    // Another steward may.
    expect((await leave(byProof, {}, OTHER)).status).toBe(200);
  }, 60_000);

  it("only what the page showed is done: an offer or a plan that moved since is refused, and nothing is written", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const running = (await rowsOf(id))[2];
    const shown = (await dryRun(id)).body;
    const body = { lastDay: TODAY, reason: "Left.", notDone: shown.plan.open.map((p: any) => p.deliveryId), shown: shown.shown, basedOn: await markOf(id) };
    const before = await everything(id);
    expect((await call("POST", door(id), STEWARD, { ...body, basedOn: "0".repeat(32) })).body).toEqual({ error: "OFFER_CHANGED", field: "basedOn" });
    expect((await call("POST", door(id), STEWARD, { ...body, basedOn: undefined })).body).toEqual({ error: "BAD_BODY", field: "basedOn" });
    expect((await call("POST", door(id), STEWARD, { ...body, shown: undefined })).body).toEqual({ error: "BAD_BODY", field: "shown" });
    for (const reason of [undefined, "", "   ", "\u200B"]) expect((await call("POST", door(id), STEWARD, { ...body, reason })).body).toEqual({ error: "LEAVING_REASON_NEEDED" });
    expect(await everything(id)).toBe(before);
    // A colleague pauses the running period after the page showed it as worked: the offer's own mark does not move, the plan's does.
    expect((await call("POST", `/api/admin/crowdpool/deliveries/${running.id}/pause`, OTHER, { paused: true })).status).toBe(200);
    expect(await markOf(id)).toBe(body.basedOn);
    expect((await call("POST", door(id), STEWARD, body)).body).toEqual({ error: "OFFER_CHANGED", field: "shown" });
    // Shown again, the paused period counts as not worked, and is left as it was.
    const now = (await dryRun(id)).body;
    expect(now.plan.running).toEqual([expect.objectContaining({ deliveryId: running.id, paused: true, daysWorked: 0, partMinor: 0, countedMinor: 0 })]);
    const money = await balance();
    expect((await leave(id)).status).toBe(200);
    expect([(await rowsOf(id)).find((r) => r.id === running.id), (await balance()) - money, await postings(running.id)]).toEqual([running, 0, 0]);
  }, 60_000);

  it("the bare move to withdrawn is refused and names this door; an offer not confirmed is refused here", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const before = await everything(id);
    const bare = await call("POST", `/api/admin/crowdpool/offers/${id}/move`, STEWARD, { to: "withdrawn", reason: "Left." });
    expect([bare.status, bare.body]).toEqual([409, { error: "WITHDRAW_THROUGH_LEAVING", door: door(id) }]);
    expect(await everything(id)).toBe(before);
    await q("UPDATE `crowdpool_offers` SET `state` = 'accepted' WHERE `id` = ?", [id]);
    expect((await dryRun(id)).body).toEqual({ error: "LEAVING_NOT_CONFIRMED", state: "accepted" });
    await q("UPDATE `crowdpool_offers` SET `state` = 'delivering' WHERE `id` = ?", [id]);
    expect((await dryRun(id)).status).toBe(200);
  }, 60_000);

  it("K46 (c): in a TEST campaign the leaving is recorded and nothing is issued or posted, and its removal takes the record with it", async () => {
    const c = await campaign({ test: true });
    const id = await confirmed(c);
    const running = (await rowsOf(id))[2];
    const [money, ledger] = [await balance(), await q("SELECT COUNT(*) AS n FROM `token_ledger`")];
    expect((await leave(id)).status).toBe(200);
    expect((await rowsOf(id)).find((r) => r.id === running.id)).toMatchObject({ due: TODAY, value: 250_00, confirmed: true, issued: false, units: null, holds: ["refused"] });
    expect([await balance(), await q("SELECT COUNT(*) AS n FROM `token_ledger`"), await postings(running.id)]).toEqual([money, ledger, 0]);
    expect(await q("SELECT 1 FROM `crowdpool_token_carry` WHERE `campaign_id` = ?", [c.id])).toEqual([]);
    const doc = () => q("SELECT `config_key` FROM `app_config` WHERE `config_key` = ?", [leavingKey(c.id)]);
    expect(await doc()).toHaveLength(1);
    expect(await removeTestCampaign(pool, c.id)).toMatchObject({ outcome: "removed", offers: 1 });
    expect(await doc()).toEqual([]);
  }, 60_000);

  it("a household's two roles are each cut and paid to their own person, and cash not confirmed ends as it was", async () => {
    const c = await campaign();
    const id = await confirmed(c, {
      seatKind: "household",
      holders: [{ ref: "self", userId: PERSON, name: null }, { ref: "h2", userId: PARTNER, name: "P" }] as any,
      parts: [role(), role({ id: "r2", holderRef: "h2", band: { amount: 6000, currency: "USD", per: "month" } }), cash],
    });
    const was = [await balance(PERSON), await balance(PARTNER)];
    const [payment] = await rowsOf(id, "c1");
    const r = await leave(id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect([(await balance(PERSON)) - was[0], (await balance(PARTNER)) - was[1]]).toEqual([250, 500]);
    expect(await rowsOf(id, "c1")).toEqual([payment]);
    // The partner reads what was counted of their own role alone; the maker reads both.
    const [camp, rec] = [(await campaignById(pool, c.id))!, (await offerById(pool, id))!];
    expect(holderViewOf(camp, rec, ["h2"], []).left).toMatchObject({ lastDay: TODAY, running: [{ partId: "r2", countedMinor: 500_00 }], notDone: [] });
    expect(leftOf(camp, id)!.running.map((p) => p.partId).sort()).toEqual(["r1", "r2"]);
  }, 60_000);

  it("a payment money in already holds is named, and is not touched", async () => {
    const c = await campaign();
    const id = await confirmed(c, { parts: [role(), cash] });
    const [payment] = await rowsOf(id, "c1");
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = ?, `confirmed_by` = ?, `received_on` = '2027-06-01', `money_in_id` = 'mi-waits', `holds_json` = '[\"awaiting-money-in\"]' WHERE `id` = ?", [NOW, STEWARD, payment.id]);
    const recorded = await rowsOf(id, "c1");
    expect((await dryRun(id)).body.plan.payments).toEqual([{ deliveryId: payment.id, partId: "c1", kind: "cash", valueMinor: 500_00 }]);
    expect((await leave(id)).status).toBe(200);
    expect(await rowsOf(id, "c1")).toEqual(recorded);
  }, 60_000);

  it("a dry run writes nothing, and a failure partway takes the whole leaving back, its posting included", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const running = (await rowsOf(id))[2];
    const before = await everything(id);
    expect((await dryRun(id)).status).toBe(200);
    expect(await everything(id)).toBe(before);
    // The event is written after the posting: with its table out of reach, nothing of the press stands.
    const money = await balance();
    await q("RENAME TABLE `crowdpool_offer_events` TO `crowdpool_offer_events_away`");
    try {
      const shown = await call("POST", door(id), STEWARD, { dryRun: true, lastDay: TODAY, basedOn: (await call("GET", `/api/admin/crowdpool/campaigns/${c.id}/board`, STEWARD)).body.offers[0].mark });
      const r = await call("POST", door(id), STEWARD, { lastDay: TODAY, reason: "Left.", notDone: shown.body.plan.open.map((p: any) => p.deliveryId), shown: shown.body.shown, basedOn: (await call("GET", `/api/admin/crowdpool/campaigns/${c.id}/board`, STEWARD)).body.offers[0].mark });
      expect(r.status).toBe(500);
    } finally {
      await q("RENAME TABLE `crowdpool_offer_events_away` TO `crowdpool_offer_events`");
    }
    expect(await everything(id)).toBe(before);
    expect([(await balance()) - money, await postings(running.id)]).toEqual([0, 0]);
    // And it goes through once the table is back.
    expect((await leave(id)).status).toBe(200);
    expect((await balance()) - money).toBe(250);
  }, 60_000);

  it("a role whose schedule was never written is scheduled first, so the days worked are never lost silently", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    await q("DELETE FROM `crowdpool_deliveries` WHERE `offer_id` = ?", [id]);
    expect((await dryRun(id)).body.plan.running).toEqual([expect.objectContaining({ startOn: "2027-06-11", daysWorked: 5, countedMinor: 250_00 })]);
  }, 60_000);

  it("K57 C1: the dry run and the press answer on a pool of one connection", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const one = testPool(db!, { connectionLimit: 1 });
    routePool = one;
    try {
      const r = await Promise.race([leave(id), new Promise<never>((_, no) => setTimeout(() => no(new Error("the press waited for a second connection")), 15_000))]);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    } finally {
      routePool = null;
      await one.end();
    }
  }, 60_000);

  it("K63 point 2: kept or lost is settled when the campaign opens, and a save that says it again keeps every leaving on record", async () => {
    const c = await campaign({ status: "draft" });
    const { settings, ...rest } = c.write;
    const save = (partWorked?: unknown) => call("PUT", `/api/admin/crowdpool/campaigns/${c.id}`, STEWARD, { ...rest, ...settings, partWorked });
    const says = async () => (await campaignById(pool, c.id))!.settings.partWorked;
    expect((await save("sometimes")).body).toEqual({ error: "BAD_BODY", field: "partWorked" });
    for (const [to, reads] of [["lost", "lost"], ["kept", undefined], ["lost", "lost"], [undefined, "lost"]] as const) {
      const r = await save(to);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(await says()).toBe(reads);
    }
    await q("UPDATE `crowdpool_campaigns` SET `status` = 'open' WHERE `id` = ?", [c.id]);
    expect([(await save("kept")).body, await says()]).toEqual([{ error: "PART_WORKED_SETTLED" }, "lost"]);
    const id = await confirmed(c);
    expect((await leave(id)).status).toBe(200);
    expect((await save("lost")).status).toBe(200);
    expect([await says(), leftOf((await campaignById(pool, c.id))!, id)?.rule]).toEqual(["lost", "lost"]);
    // The same for a campaign that keeps the part, whose rule is written nowhere.
    const k = await campaign();
    const stayed = await confirmed(k);
    expect((await leave(stayed)).status).toBe(200);
    const { settings: same, ...others } = k.write;
    expect((await call("PUT", `/api/admin/crowdpool/campaigns/${k.id}`, STEWARD, { ...others, ...same, partWorked: "kept" })).status).toBe(200);
    expect(leftOf((await campaignById(pool, k.id))!, stayed)?.lastDay).toBe(TODAY);
  }, 60_000);

  it("J4: what a leaver had not confirmed is in no job's list, the chase and the digest among them", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const stays = await confirmed(c);
    const listed = async () => Array.from(new Set((await jobStore(pool).openDeliveries(c.id)).map((d) => d.offerId))).sort();
    expect(await listed()).toEqual([id, stays].sort());
    expect((await leave(id)).status).toBe(200);
    expect(await listed()).toEqual([stays]);
  }, 60_000);

  it("the letter goes to the person in their language, with the day, the reason and what was counted, marked TEST where it is one", async () => {
    const letters = async (o: Parameters<typeof campaign>[0], lang: LetterLanguage): Promise<OutgoingEmail[]> => {
      const c = await campaign(o);
      const id = await confirmed(c);
      expect((await leave(id)).status).toBe(200);
      const sent: OutgoingEmail[] = [];
      const handle = crowdpoolLetterHandler({ pool, postEmail: async (e) => (sent.push(e), { status: "sent", messageId: "m" }) as any, languageOf: async () => lang, villageName: () => "A test village", timeZone: () => ZONE, origin: () => "https://village.example.test" });
      await handle(events.find((e) => e.kind === "offer-left" && e.offerId === id) as any);
      return sent;
    };
    const [en] = await letters({}, "en");
    expect([en.to.email, en.origin, en.kind]).toEqual(["maker@examples.invalid", "crowdpool.left", "essential"]);
    for (const words of ["16 June 2027", "Moving home to be near family.", "5 of the 30 days", "$250", "keeps what it earned"]) expect(en.text, words).toContain(words);
    const [es] = await letters({ partWorked: "lost", test: true }, "es");
    expect(es.subject).toMatch(/^PRUEBA: Su salida quedó registrada/);
    for (const words of ["16 de junio de 2027", "Moving home to be near family.", "no cuenta un período sin terminar", "conserva lo que ganó"]) expect(es.text, words).toContain(words);
    expect(es.text).not.toContain("250");
  }, 60_000);

  it("after all of it village equity still sums to zero, and every balance is what the postings say", async () => {
    const [sum] = await q("SELECT COUNT(*) AS n, COALESCE(SUM(`balance`), 0) AS s FROM `token_balances` WHERE `token_type` = ?", [EARNED_EQUITY]);
    expect([Number(sum.n) > 1, Number(sum.s)]).toEqual([true, 0]);
    const drift = await q(
      "SELECT tb.`account_id` FROM `token_balances` tb LEFT JOIN (SELECT account_id, token_type, SUM(delta) AS actual FROM (" +
        "SELECT `to_account` AS account_id, `token_type`, `amount` AS delta FROM `token_ledger` UNION ALL SELECT `from_account`, `token_type`, -`amount` FROM `token_ledger`" +
        ") m GROUP BY account_id, token_type) x ON x.account_id = tb.`account_id` AND x.token_type = tb.`token_type` WHERE tb.`token_type` = ? AND tb.`balance` <> COALESCE(x.actual, 0)",
      [EARNED_EQUITY],
    );
    expect(drift).toEqual([]);
  });
});
