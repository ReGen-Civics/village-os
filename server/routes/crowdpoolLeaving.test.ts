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
import { loadFrame, moonOf } from "../lib/moonRecap";
import { writeConfigDocument } from "../repos/appConfigDocs";
import { loadModuleSettings } from "../lib/modules";
import { crowdpoolLeaseDeps, crowdpoolLeaseLedger } from "../lib/crowdpoolLeaseLedger";
import { askLeaseForOffer, endLeasesOfOffer, endLotLease } from "../lib/crowdpoolLots";
import { runLeaseSweep, type CrowdpoolJobDeps } from "../lib/crowdpoolJobs";
import { crowdpoolLetterHandler, type LetterLanguage } from "../lib/crowdpoolMail";
import { scheduleOffer } from "../lib/crowdpoolSchedule";
import { insertCampaign, leavingKey, removeTestCampaign, replaceLotTable, setPartWorked, setTestMark, updateCampaignSettings, withCampaignWrite, campaignById, leftOf, type CampaignWrite } from "../repos/crowdpool";
import { appendOfferEvent, insertOffer, offerById, type OfferBody } from "../repos/crowdpoolOffers";
import { jobStore } from "../repos/flowStore";
import { defaultCampaignSettings, deliveryKey, type OfferPart, type PartWorkedRule } from "../../shared/crowdpool";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { linesFromTerms } from "../../shared/moonRecap";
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
/** How the lease's door behaves after a leaving's commit: as it is, refusing, or throwing. */
let leaseDoor: "works" | "refuses" | "throws" = "works";
const freed = { releaseUnits: (i: any) => crowdpoolLeaseLedger(pool)!.releaseUnits(i), now: () => NOW };
/** The village's calendar as the server hands it: a season under way since 13 June, and one long begun. */
const SEASONS: Record<string, string> = { "s-june": "2027-06-13", "s-past": "2027-01-01", "s-july": "2027-07-01", "s-edge": "2027-06-11" };
/** What money_in says became of each record, while a test has it wired; null: it is not. Each ask needs a connection of its own. */
let moneyInSays: Record<string, string> | null = null;
let moneyInAsked: string[] = [];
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
    await replaceLotTable(pool, id, [{ id: "homes", label: "Homes", minimumMinor: 2_000_00 }], [lot("a1"), lot("a2"), lot("a3")], STEWARD);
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
      seasonStart: (id) => SEASONS[id] ?? null,
      moneyIn: () =>
        moneyInSays && {
          async status({ moneyInId }) {
            await (routePool ?? pool).query("SELECT 1");
            moneyInAsked.push(moneyInId);
            return moneyInSays![moneyInId] ?? null;
          },
        },
      endLotLease: async (leaseId, endedBy) => {
        if (leaseDoor === "throws") throw new Error("the ledger is out of reach");
        return leaseDoor === "refuses" ? { ok: false } : endLotLease(pool, { leaseId, endedBy }, freed).then((r) => ({ ok: r.ok }));
      },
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
    expect(shown.body.plan.running).toEqual([{ deliveryId: before[2].id, partId: "r1", startOn: "2027-06-11", dueOn: "2027-07-11", workedFrom: "2027-06-11", periodMinor: PERIOD, daysWorked: 5, daysInPeriod: 30, partMinor: 250_00, countedMinor: 250_00, paused: false, waits: [] }]);
    expect(shown.body.told).toEqual([{ name: "Name maker", email: "maker@examples.invalid" }]);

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
    expect(leftOf((await campaignById(pool, c.id))!, id)?.notDone).toEqual([{ deliveryId: first.id, partId: "r1", kind: "role", dueOn: "2027-05-11", valueMinor: PERIOD }]);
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
    const theirs = holderViewOf(camp, rec, ["h2"], []).left!;
    expect(theirs).toMatchObject({ lastDay: TODAY, running: [{ partId: "r2", countedMinor: 500_00 }] });
    expect(theirs.notDone.map((n) => [n.partId, n.dueOn])).toEqual([["r2", "2027-05-11"], ["r2", "2027-06-11"]]);
    expect(leftOf(camp, id)!.running.map((p) => p.partId).sort()).toEqual(["r1", "r2"]);
  }, 60_000);

  it("a payment money in already holds is named, and is not touched", async () => {
    const c = await campaign();
    const id = await confirmed(c, { parts: [role(), cash] });
    const [payment] = await rowsOf(id, "c1");
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = ?, `confirmed_by` = ?, `received_on` = '2027-06-01', `money_in_id` = 'mi-waits', `holds_json` = '[\"awaiting-money-in\"]' WHERE `id` = ?", [NOW, STEWARD, payment.id]);
    const recorded = await rowsOf(id, "c1");
    expect((await dryRun(id)).body.plan.payments).toEqual([{ deliveryId: payment.id, partId: "c1", kind: "cash", dueOn: payment.due, valueMinor: 500_00 }]);
    expect((await leave(id)).status).toBe(200);
    expect(await rowsOf(id, "c1")).toEqual(recorded);
  }, 60_000);

  it("K65.1: a lease whose ending failed after the leaving ends with the daily sweep, once, and the next person on the lot gets theirs; a lease whose offer stands is never touched", async () => {
    const c = await campaign({ mode: "lots" });
    const earn = async (offerId: string) => {
      for (const r of (await rowsOf(offerId)).slice(0, 2)) expect((await confirmPeriod(r.id)).status).toBe(200);
    };
    const holding = async () => (await q("SELECT `offer_id` FROM `crowdpool_lot_leases` WHERE `campaign_id` = ? AND `holds` = 1 AND `ended_at` IS NULL ORDER BY `offer_id`", [c.id])).map((r) => r.offer_id);
    const units = () => lockedUnits(pool, memberAccount(PERSON), EARNED_EQUITY);
    const before = await units();
    const [leaves, leavesToo, stays] = [await confirmed(c, {}, "a1"), await confirmed(c, {}, "a3"), await confirmed(c, {}, "a2")];
    for (const offerId of [leaves, leavesToo, stays]) await earn(offerId);
    const all = [leaves, leavesToo, stays].sort();
    expect([await holding(), (await units()) - before]).toEqual([all, 6000]);
    // The door throws, or answers no, once the leaving has committed: the leaving stands, and its lease outlives it.
    for (const [door, offerId] of [["throws", leaves], ["refuses", leavesToo]] as const) {
      leaseDoor = door;
      try {
        expect((await leave(offerId)).status, door).toBe(200);
      } finally {
        leaseDoor = "works";
      }
    }
    expect([await holding(), (await units()) - before]).toEqual([all, 6000]);
    // Somebody else takes the lot and earns enough for it, and cannot have its lease while the old one holds.
    const next = await confirmed(c, { holders: [{ ref: "self", userId: PARTNER, name: null }] as any }, "a1");
    await q("UPDATE `crowdpool_offers` SET `user_id` = ?, `email_key` = NULL WHERE `id` = ?", [PARTNER, next]);
    await earn(next);
    expect(await holding()).toEqual(all);
    const store = jobStore(pool);
    const asked: string[] = [];
    const sweep = {
      store, moduleOn: () => true,
      endLeasesOf: (offerId: string) => (asked.push(offerId), endLeasesOfOffer(pool, { offerId, endedBy: "the village" }, freed)),
      leaseDue: (offerId: string) => askLeaseForOffer(pool, { offerId, recordedBy: "the village" }, crowdpoolLeaseDeps(pool, () => NOW)),
    } as unknown as CrowdpoolJobDeps;
    const gone = [leaves, leavesToo].sort();
    expect(await store.offersOutlivedByLease!()).toEqual(gone);
    expect(await runLeaseSweep(sweep)).toMatch(/^1 lease\(s\) recorded, .*; 2 ended offer\(s\) freed of their lease, 0 still holding$/);
    expect([asked, await holding(), (await units()) - before]).toEqual([gone, [stays, next].sort(), 2000]);
    // Again the next night: nothing is left to end, and nothing is asked.
    expect(await runLeaseSweep(sweep)).not.toContain("freed");
    expect([asked, await holding(), (await units()) - before]).toEqual([gone, [stays, next].sort(), 2000]);
    // By state: only an offer that ended, never one that stands, whatever else is true of it.
    for (const [state, listed] of [["confirmed", false], ["delivering", false], ["accepted", false], ["withdrawn", true], ["lapsed", true], ["complete", false]] as const) {
      await q("UPDATE `crowdpool_offers` SET `state` = ? WHERE `id` = ?", [state, stays]);
      expect((await store.offersOutlivedByLease!()).includes(stays), state).toBe(listed);
    }
    // K66 point 3: a complete offer's lease, recorded again by a steward, stands that night and holds its units.
    expect(await runLeaseSweep(sweep)).not.toContain("freed");
    expect([asked, (await holding()).includes(stays), (await units()) - before]).toEqual([gone, true, 2000]);
  }, 90_000);

  it("K65.2: a payment or a thing that was due, or that its person says they delivered, is answered before they leave; one still to come and unsaid ends without a question", async () => {
    const c = await campaign();
    const id = await confirmed(c, {
      parts: [
        role(),
        { id: "c1", kind: "cash", amountMinor: 900_00, years: 1, instalments: [{ dueOn: "2027-05-20", amountMinor: 300_00 }, { dueOn: "2027-09-01", amountMinor: 200_00 }, { dueOn: "2027-12-01", amountMinor: 400_00 }] },
        { id: "k1", kind: "knowledge", unit: "well digging", quantity: 1, statedValueMinor: 100_00, agreedValueMinor: 100_00, years: 1 },
      ] as any,
    });
    await q("UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = 10000, `agreed_by` = ? WHERE `offer_id` = ? AND `id` = 'k1'", [OTHER, id]);
    expect(await scheduleOffer(pool, id, { timeZone: () => ZONE, now: () => NOW })).toMatchObject({ ok: true });
    const [due, said, future] = await rowsOf(id, "c1");
    const [help] = await rowsOf(id, "k1");
    await q("UPDATE `crowdpool_deliveries` SET `said_at` = ? WHERE `id` IN (?)", [NOW, [said.id, help.id]]);
    const shown = (await dryRun(id)).body;
    const asked = shown.plan.open.filter((p: any) => p.kind !== "role").map((p: any) => [p.deliveryId, p.kind, p.dueOn, p.saidDelivered]);
    expect(asked).toEqual([[due.id, "cash", "2027-05-20", false], [said.id, "cash", "2027-09-01", true], [help.id, "knowledge", help.due, true]]);
    const periods = shown.plan.open.filter((p: any) => p.kind === "role").map((p: any) => p.deliveryId);
    const before = await everything(id);
    const r = await leave(id, { notDone: periods });
    expect([r.status, r.body.error, r.body.periods.map((p: any) => p.deliveryId)]).toEqual([409, "LEAVING_PERIODS_OPEN", [due.id, said.id, help.id]]);
    expect(await everything(id)).toBe(before);
    // One turns out to be real: recorded first, it is a payment that goes on, and asks no answer here.
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = ?, `confirmed_by` = ?, `money_in_id` = 'mi-said', `holds_json` = '[\"awaiting-money-in\"]' WHERE `id` = ?", [NOW, STEWARD, said.id]);
    expect((await leave(id)).status).toBe(200);
    const left = leftOf((await campaignById(pool, c.id))!, id)!;
    expect([left.notDone.filter((n) => n.kind !== "role").map((n) => n.deliveryId), left.payments.map((p) => p.deliveryId)]).toEqual([[due.id, help.id], [said.id]]);
    expect((await rowsOf(id, "c1")).find((x) => x.id === future.id)).toEqual(future);
  }, 60_000);

  it("K66.1: a payment whose record ended is asked about, set aside by money_in's own word before the plan is read, and never told as one that goes on", async () => {
    const c = await campaign();
    const pay = (n: string) => ({ ...cash, id: n, amountMinor: 700_00 });
    const kinds = ["declined", "disowned", "reversed", "taken-back", "stands", "healed"];
    const id = await confirmed(c, { parts: [role(), ...kinds.map(pay)] as any });
    const row = async (n: string) => (await rowsOf(id, n))[0];
    for (const n of kinds) await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = ?, `confirmed_by` = ?, `received_on` = '2027-06-01', `money_in_id` = ?, `holds_json` = ? WHERE `id` = ?", [NOW, STEWARD, `mi-${n}`, n === "healed" ? '["declined"]' : '["awaiting-money-in"]', (await row(n)).id]);
    // One issued, and money_in took its units back since.
    await q("UPDATE `crowdpool_deliveries` SET `issued_at` = ?, `holds_json` = '[]' WHERE `id` = ?", [NOW, (await row("taken-back")).id]);
    const parts = (rows: any[]) => rows.filter((p) => p.kind !== "role").map((p) => p.partId).sort();
    // With no money_in to ask, only what the morning's heal set aside is known.
    let shown = (await dryRun(id)).body;
    expect([parts(shown.plan.open), parts(shown.plan.payments)]).toEqual([["healed"], ["declined", "disowned", "reversed", "stands"]]);
    // money_in ended four since: they are set aside and asked about, on a pool of one connection (K30 c). None is due yet.
    const [asked0, one] = [moneyInAsked.length, testPool(db!, { connectionLimit: 1 })];
    moneyInSays = { "mi-declined": "declined", "mi-disowned": "disowned", "mi-reversed": "reversed", "mi-taken-back": "reversed", "mi-stands": "awaiting_person" };
    routePool = one;
    try {
      shown = (await Promise.race([dryRun(id), new Promise<never>((_, no) => setTimeout(() => no(new Error("money_in was asked with a connection held")), 15_000))])).body;
    } finally {
      routePool = null;
      await one.end();
    }
    const ended = ["declined", "disowned", "healed", "reversed", "taken-back"];
    expect([parts(shown.plan.open), parts(shown.plan.payments)]).toEqual([ended, ["stands"]]);
    expect(Object.fromEntries(shown.plan.open.filter((p: any) => p.kind === "cash").map((p: any) => [p.partId, p.ended]))).toEqual({ declined: "declined", disowned: "disowned", healed: "declined", reversed: "reversed", "taken-back": "reversed" });
    expect(shown.plan.open.filter((p: any) => p.kind === "role").map((p: any) => p.ended)).toEqual([null, null]);
    expect((await row("declined")).holds).toEqual(["declined"]);
    expect(moneyInAsked.slice(asked0).sort()).toEqual(["mi-declined", "mi-disowned", "mi-reversed", "mi-stands", "mi-taken-back"]);
    // Each is answered before the leaving: unnamed, it refuses.
    const periods = shown.plan.open.filter((p: any) => p.kind === "role").map((p: any) => p.deliveryId);
    const no = await leave(id, { notDone: periods });
    expect([no.status, no.body.error, parts(no.body.periods)]).toEqual([409, "LEAVING_PERIODS_OPEN", ended]);
    // The last one ends between what the page showed and the press: the press asks too, and shows it again.
    const late = { lastDay: TODAY, reason: "Left.", notDone: shown.plan.open.map((p: any) => p.deliveryId), shown: shown.shown, basedOn: await markOf(id) };
    moneyInSays["mi-stands"] = "disowned";
    expect((await call("POST", door(id), STEWARD, late)).body).toEqual({ error: "OFFER_CHANGED", field: "shown" });
    moneyInSays = null;
    const held = await row("declined");
    expect((await leave(id)).status).toBe(200);
    const left = leftOf((await campaignById(pool, c.id))!, id)!;
    expect([parts(left.notDone), left.payments]).toEqual([[...ended, "stands"].sort(), []]);
    expect(Object.keys(left.notDone[0]).sort()).toEqual(["deliveryId", "dueOn", "kind", "partId", "valueMinor"]);
    expect(await row("declined")).toEqual(held);
    const sent: OutgoingEmail[] = [];
    const handle = crowdpoolLetterHandler({ pool, postEmail: async (e) => (sent.push(e), { status: "sent", messageId: "m" }) as any, languageOf: async () => "en", villageName: () => "A test village", timeZone: () => ZONE, origin: () => "https://village.example.test" });
    await handle(events.find((e) => e.kind === "offer-left" && e.offerId === id) as any);
    expect([(sent[0].text.match(/no arrival recorded/g) ?? []).length, sent[0].text.includes("it goes on"), sent[0].text.includes("not received")]).toEqual([6, false, false]);
  }, 90_000);

  it("K66.2 and K66.6: a confirmed period settles when work began, and a period that ended before it began is not asked about", async () => {
    const c = await campaign();
    const parts = [
      role({ id: "r1", startSeasonId: "s-july" }), // both periods confirmed: 5 of 30 days
      role({ id: "r2", addOn: "accepted" }), // accepted on 14 June, the period to 11 June confirmed all the same
      role({ id: "r3", startSeasonId: "s-july" }), // only the first confirmed: the second was under way too
      role({ id: "r4", addOn: "accepted" }), // accepted on 14 June, nothing confirmed
      role({ id: "r5", startSeasonId: "s-edge" }), // began on the very day the second period ended
      role({ id: "r6", startSeasonId: "s-past" }),
    ];
    const id = await confirmed(c, { parts });
    await q("UPDATE `crowdpool_offer_parts` SET `add_on` = 'accepted' WHERE `offer_id` = ? AND `id` IN ('r2', 'r4')", [id]);
    for (const partId of ["r2", "r4"]) await appendOfferEvent(pool, { offerId: id, partId, kind: "add-on-accepted", actorRole: "steward" }, new Date("2027-06-14T18:00:00.000Z"));
    expect(await scheduleOffer(pool, id, { timeZone: () => ZONE, now: () => NOW })).toMatchObject({ ok: true });
    for (const [partId, n] of [["r1", 0], ["r1", 1], ["r2", 1], ["r3", 0]] as const) expect((await confirmPeriod((await rowsOf(id, partId))[n].id)).status).toBe(200);
    const plan = (await dryRun(id)).body.plan;
    expect(Object.fromEntries(plan.running.map((p: any) => [p.partId, [p.workedFrom, p.daysWorked, p.daysInPeriod, p.countedMinor]]))).toEqual({
      r1: ["2027-06-11", 5, 30, 250_00],
      r2: ["2027-06-11", 5, 30, 250_00],
      r3: ["2027-06-11", 5, 30, 250_00],
      r4: ["2027-06-14", 2, 30, 100_00],
      r5: ["2027-06-11", 5, 30, 250_00],
      r6: ["2027-06-11", 5, 30, 250_00],
    });
    expect(plan.open.map((p: any) => [p.partId, p.dueOn]).sort()).toEqual([["r3", "2027-06-11"], ["r6", "2027-05-11"], ["r6", "2027-06-11"]]);
    const before = await balance();
    expect((await leave(id)).status).toBe(200);
    expect((await balance()) - before).toBe(5 * 250 + 100);
    // And nobody is told that work was not done which there was none of.
    expect(leftOf((await campaignById(pool, c.id))!, id)!.notDone.map((n) => n.partId).sort()).toEqual(["r3", "r6", "r6"]);
  }, 60_000);

  it("K66: a person who still sits in the crowdpool role after leaving gets no pay line for it at the End of Moon", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const paid = JSON.stringify({ v: 1, pay: { kind: "fixed", amountMinor: 100000, currency: "XTS", per: "moon" } });
    const terms = JSON.stringify({ v: 1, campaignId: c.id, offerId: id, partId: "r1", roleId: "role-moon", commitmentPct: 50, years: 1, from: "2027-04-11", startSeasonId: null });
    // The same paid terms on both: only the tag tells the crowdpool role apart.
    for (const [app, roleId, tag] of [["sa-moon-pool", "role-moon", "crowdpooling"], ["sa-moon-plain", "role-plain", null]] as const) {
      await q("INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `settings_json`, `settings_hash`, `term_ends_at`, `status`, `tag`, `tag_terms`) VALUES (?,?,?,?,?,?,?,?,?,?)", [app, PERSON, PERSON, JSON.stringify([roleId]), paid, "0".repeat(64), "2027-12-31 00:00:00", "adopted", tag, tag && terms]);
      await q("INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`, `application_id`, `started_at`) VALUES (?,?,?,?,?,?,?)", [`as-${app}`, roleId, "member", PERSON, PERSON, app, "2027-04-12 00:00:00"]);
    }
    expect((await leave(id)).body.offer.state).toBe("withdrawn");
    const moon = moonOf(LUNAR_CLOCK.boundsFor(NOW), ZONE);
    const frame = await loadFrame(pool, PERSON, moon, { timeZone: ZONE, seasons: [] });
    const lines = linesFromTerms(frame.terms, moon.days).map((l) => l.applicationId);
    expect([lines.includes("sa-moon-plain"), lines.includes("sa-moon-pool")]).toEqual([true, false]);
    await q("DELETE FROM `org_role_assignments` WHERE `id` IN ('as-sa-moon-pool', 'as-sa-moon-plain')");
  }, 60_000);

  it("K65.5: days count from the day the work began: an add-on from its acceptance, a role from the first day of its season, and from the confirmation when no such day can be read", async () => {
    const c = await campaign();
    const parts = [
      role(),
      role({ id: "r2", addOn: "accepted" }),
      role({ id: "r3", startSeasonId: "s-june" }),
      role({ id: "r4", startSeasonId: "s-past" }),
      role({ id: "r5", startSeasonId: "s-gone" }),
      role({ id: "r6", addOn: "accepted", startSeasonId: "s-june" }),
    ];
    const id = await confirmed(c, { parts });
    await q("UPDATE `crowdpool_offer_parts` SET `add_on` = 'accepted' WHERE `offer_id` = ? AND `id` IN ('r2', 'r6')", [id]);
    // Accepted late on 14 June in the village, already the 15th in UTC. Its value was agreed days before, which is no beginning.
    for (const partId of ["r2", "r6"]) await appendOfferEvent(pool, { offerId: id, partId, kind: "add-on-accepted", actorRole: "steward" }, new Date("2027-06-15T04:00:00.000Z"));
    await q("UPDATE `crowdpool_offer_parts` SET `agreed_at` = '2027-06-01 00:00:00' WHERE `offer_id` = ? AND `id` = 'r2'", [id]);
    expect(await scheduleOffer(pool, id, { timeZone: () => ZONE, now: () => NOW })).toMatchObject({ ok: true });
    const counted = (day: any) => Object.fromEntries(day.plan.running.map((p: any) => [p.partId, [p.workedFrom, p.daysWorked, p.daysInPeriod, p.countedMinor]]));
    expect(counted((await dryRun(id)).body)).toEqual({
      r1: ["2027-06-11", 5, 30, 250_00],
      r2: ["2027-06-14", 2, 30, 100_00],
      r3: ["2027-06-13", 3, 30, 150_00],
      r4: ["2027-06-11", 5, 30, 250_00],
      r5: ["2027-06-11", 5, 30, 250_00],
      r6: ["2027-06-14", 2, 30, 100_00],
    });
    // Leaving before the work began counts none of it.
    expect(counted((await dryRun(id, "2027-06-12")).body)).toMatchObject({ r1: ["2027-06-11", 1, 30, 50_00], r2: ["2027-06-14", 0, 30, 0], r3: ["2027-06-13", 0, 30, 0] });
    const before = await balance();
    expect((await leave(id)).status).toBe(200);
    expect((await balance()) - before).toBe(250 + 100 + 150 + 250 + 250 + 100);
  }, 60_000);

  it("K65.6: the plan says whether the part issues now or stays owed, and why; a rate set meanwhile asks for a new look", async () => {
    const c = await campaign({ rate: null });
    const id = await confirmed(c, {
      seatKind: "household",
      holders: [{ ref: "self", userId: PERSON, name: null }, { ref: "h2", userId: null, name: "Newcomer", emailKey: "newcomer@examples.invalid", verifiedAt: "2027-04-01T00:00:00.000Z" }] as any,
      parts: [role(), role({ id: "r2", holderRef: "h2" })],
    });
    const waits = (b: any) => Object.fromEntries(b.plan.running.map((p: any) => [p.partId, p.waits]));
    const first = (await dryRun(id)).body;
    expect(waits(first)).toEqual({ r1: ["rate-unset"], r2: ["rate-unset", "no-account"] });
    const body = { lastDay: TODAY, reason: "Left.", notDone: first.plan.open.map((p: any) => p.deliveryId), shown: first.shown, basedOn: await markOf(id) };
    await updateCampaignSettings(pool, c.id, { ...c.write, tokensPerUnit: 1 });
    expect(await markOf(id)).toBe(body.basedOn);
    expect((await call("POST", door(id), STEWARD, body)).body).toEqual({ error: "OFFER_CHANGED", field: "shown" });
    const again = (await dryRun(id)).body;
    expect(waits(again)).toEqual({ r1: [], r2: ["no-account"] });
    // What the plan said is what happened.
    const before = await balance();
    expect((await call("POST", door(id), STEWARD, { ...body, shown: again.shown })).status).toBe(200);
    expect((await balance()) - before).toBe(250);
    expect((await rowsOf(id, "r2"))[2]).toMatchObject({ due: TODAY, confirmed: true, issued: false, holds: ["no-account"] });
    // A lost part and a TEST campaign wait for nothing: there is nothing to issue.
    for (const o of [{ rate: null, partWorked: "lost" as const }, { rate: null, test: true }]) expect(waits((await dryRun(await confirmed(await campaign(o)))).body)).toEqual({ r1: [] });
  }, 60_000);

  it("K65.7 and K66.7: each person named with a role or anything else in it gets their own letter with their own part alone; the maker reads the whole, each line saying whose; an unconfirmed name, or one with nothing in it, gets none", async () => {
    const c = await campaign();
    const id = await confirmed(c, {
      seatKind: "household",
      holders: [
        { ref: "self", userId: PERSON, name: null },
        { ref: "h2", userId: PARTNER, name: "Pia" },
        { ref: "h3", userId: null, name: "Not yet", emailKey: "notyet@examples.invalid" },
        { ref: "h4", userId: null, name: "Payer", emailKey: "payer@examples.invalid", verifiedAt: "2027-04-01T00:00:00.000Z" },
        // Their cash was still to come and nobody said a word of it, so nothing of theirs is in the leaving.
        { ref: "h5", userId: null, name: "Later", emailKey: "later@examples.invalid", verifiedAt: "2027-04-01T00:00:00.000Z" },
      ] as any,
      parts: [role(), role({ id: "r2", holderRef: "h2", band: { amount: 6000, currency: "USD", per: "month" } }), role({ id: "r3", holderRef: "h3" }), { ...cash, holderRef: "h4" }, { ...cash, id: "c5", holderRef: "h5" }] as any,
    });
    const [payment] = await rowsOf(id, "c1");
    await q("UPDATE `crowdpool_deliveries` SET `confirmed_at` = ?, `confirmed_by` = ?, `money_in_id` = 'mi-h4', `holds_json` = '[\"awaiting-money-in\"]' WHERE `id` = ?", [NOW, STEWARD, payment.id]);
    const shown = (await dryRun(id)).body;
    expect(shown.told).toEqual([{ name: "Name maker", email: "maker@examples.invalid" }, { name: "Name partner", email: "partner@examples.invalid" }, { name: "Payer", email: "payer@examples.invalid" }]);
    expect((await leave(id)).status).toBe(200);
    const sent: OutgoingEmail[] = [];
    const handle = crowdpoolLetterHandler({ pool, postEmail: async (e) => (sent.push(e), { status: "sent", messageId: "m" }) as any, languageOf: async () => "en", villageName: () => "A test village", timeZone: () => ZONE, origin: () => "https://village.example.test" });
    await handle(events.find((e) => e.kind === "offer-left" && e.offerId === id) as any);
    expect(sent.map((e) => [e.to.email, e.idempotencyKey])).toEqual([["maker@examples.invalid", `cp:${id}:left`], ["partner@examples.invalid", `cp:${id}:left:h2`], ["payer@examples.invalid", `cp:${id}:left:h4`]]);
    const [maker, partner, payer] = sent.map((e) => e.text);
    expect(payer).toContain("Your payment of $500: already recorded, and it goes on.");
    for (const words of ["role period", "$250", "Moving home", "Pia"]) expect(payer, words).not.toContain(words);
    for (const words of ["Moving home to be near family.", "The role period (Pia)", "$250", "$500", "From Payer: payment of $500. Already recorded, and it goes on."]) expect(maker, words).toContain(words);
    // The partner: their own $500 for 5 of 30 days of $3,000, and nothing of anybody else's, nor the words written to the maker.
    expect(partner).toContain("That part is counted: $500.");
    for (const words of ["$250", "Moving home", "Payer", "Pia", "Not yet", "payment"]) expect(partner, words).not.toContain(words);
    expect((partner.match(/recorded as not done/g) ?? []).length).toBe(2);
  }, 60_000);

  it("K65.8: the plan names a role whose seat is held now, and the press leaves the seat as it is; one that ended is not named", async () => {
    const c = await campaign();
    const id = await confirmed(c, { parts: [role(), role({ id: "r2" })] });
    for (const [partId, ended] of [["r1", null], ["r2", "2027-06-01 00:00:00"]] as const) {
      const app = `sa-${partId}-${made}`;
      const terms = { v: 1, campaignId: c.id, offerId: id, partId, roleId: "role-a", commitmentPct: 50, years: 1, from: "2027-04-11", startSeasonId: null };
      await q("INSERT INTO `seat_applications` (`id`, `candidate_user_id`, `proposed_by`, `seat_ids`, `settings_json`, `settings_hash`, `term_ends_at`, `status`, `tag`, `tag_terms`) VALUES (?,?,?,?,?,?,?,?,?,?)", [app, PERSON, PERSON, '["role-a"]', "{}", "0".repeat(64), "2027-12-31 00:00:00", "adopted", "crowdpooling", JSON.stringify(terms)]);
      await q("INSERT INTO `org_role_assignments` (`id`, `org_role_id`, `holder_kind`, `user_id`, `holder_key`, `application_id`, `started_at`, `ended_at`) VALUES (?,?,?,?,?,?,?,?)", [`as-${app}`, `role-${partId}`, "member", PERSON, PERSON, app, "2027-04-12 00:00:00", ended]);
    }
    expect((await dryRun(id)).body.plan.seats).toEqual(["r1"]);
    const seats = () => q("SELECT `id`, `ended_at` FROM `org_role_assignments` WHERE `user_id` = ? ORDER BY `id`", [PERSON]);
    const before = await seats();
    expect((await leave(id)).status).toBe(200);
    expect(await seats()).toEqual(before);
  }, 60_000);

  it("a dry run writes nothing, and a failure partway takes the whole leaving back, its posting included", async () => {
    const c = await campaign();
    const id = await confirmed(c);
    const running = (await rowsOf(id))[2];
    const before = await everything(id);
    expect((await dryRun(id)).status).toBe(200);
    expect(await everything(id)).toBe(before);
    // The event is written after the posting: with that one write refused, nothing of the press stands.
    const money = await balance();
    await q("CREATE TRIGGER `no_leaving_event` BEFORE INSERT ON `crowdpool_offer_events` FOR EACH ROW BEGIN IF NEW.`kind` = 'left' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'the event could not be written'; END IF; END");
    try {
      const r = await leave(id);
      expect([r.status, r.body.message]).toEqual([500, "the event could not be written"]);
    } finally {
      await q("DROP TRIGGER `no_leaving_event`");
    }
    expect(await everything(id)).toBe(before);
    expect([(await balance()) - money, await postings(running.id)]).toEqual([0, 0]);
    // And it goes through once the event can be written.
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
    for (const words of ["16 June 2027", "Moving home to be near family.", "5 of its 30 days", "$250", "was recorded as not done", "keeps what it earned"]) expect(en.text, words).toContain(words);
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
