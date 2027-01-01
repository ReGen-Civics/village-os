/**
 * The delivery routes (K15), through a real HTTP server on a scratch schema with ENGINE's real tables, the real ledger
 * and the real module gate. The capability gate and the session are stand-ins keyed on a header; what they decide is
 * the server's own business and is tested where it lives.
 */
import http from "node:http";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { loadTokenRegistry, memberAccount, tokenDef } from "../lib/ledger";
import { villageId } from "../lib/economy";
import { seedEconomy } from "../lib/economySeed";
import { loadModuleSettings } from "../lib/modules";
import { insertCampaign, replaceLotTable } from "../repos/crowdpool";
import { insertOffer, offerEvents, type OfferBody } from "../repos/crowdpoolOffers";
import { healMoneyInIssued, pressDeliveryKey, type MoneyInSeam } from "../lib/crowdpoolDelivery";
import { askLeaseForOffer, endLeasesOfOffer, leaseIdFor, leaseLockRef, placeLockName, type LeaseLedger, type LockUnits } from "../lib/crowdpoolLots";
import { crowdpoolLeaseDeps } from "../lib/crowdpoolLeaseLedger";
import { crowdpoolScheduleListener } from "../lib/crowdpoolSchedule";
import { runIssuedSweep, runLeaseSweep, type CrowdpoolJobDeps } from "../lib/crowdpoolJobs";
import { campaignRate, deliveryStore, jobStore } from "../repos/flowStore";
import { EARNED_EQUITY_TOKEN, defaultCampaignSettings } from "../../shared/crowdpool";
import { register } from "./crowdpoolDeliveries";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
/** K56 point 5: the pool the routes use while a test points them at another (one connection, a shorter lock wait). */
let routePool: mysql.Pool | null = null;
let server: http.Server;
let base = "";
let holders: string[] = ["st-1", "st-2"];
let moneyIn: MoneyInSeam | null = null;
/** money_in's own records as the read sees them (K43 a), by id: set per test. */
const glimpses = new Map<string, { status: string; fingerprint: string; userId?: string; recordedBy?: string; amountMinor?: number; currency?: string; receivedOn?: string }>();
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

/** ECON's two lease doors as one stand-in: one lock per reference, and a release that frees exactly a lock it holds. */
const lease = (() => {
  const locks: Array<Parameters<LockUnits>[0]> = [];
  const released: string[] = [];
  const ledger: LeaseLedger = {
    async lockUnits(i) {
      const duplicate = locks.some((l) => l.lockRef === i.lockRef);
      if (!duplicate) locks.push(i);
      return { ok: true, duplicate };
    },
    async releaseUnits(i) {
      if (!locks.some((l) => l.lockRef === i.lockRef)) return { ok: false, duplicate: false, notFound: true, error: `no lock stands under ${i.lockRef}` };
      const duplicate = released.includes(i.lockRef);
      if (!duplicate) released.push(i.lockRef);
      return { ok: true, duplicate };
    },
  };
  return { locks, released, ledger };
})();

const STEWARDS = new Set(["st-1", "st-2", "maker", "st-maker-alias", "st-only"]);
/** Holders of money_in's sign-off power, cash.pay (E2E phase 2: Tess holds it and is no steward; st-only is the reverse). */
const SIGNERS = new Set(["st-1", "st-2", "maker", "st-maker-alias", "tess"]);
const body = (holderUserId: string | null): OfferBody => ({
  seatKind: "person",
  holders: [{ ref: "h1", userId: holderUserId, name: null }],
  place: { kind: "seat" },
  parts: [
    { id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null },
    { id: "p2", kind: "cash", amountMinor: 50_000, years: 1 },
  ],
});

async function call(method: "GET" | "POST", path: string, who: string | null, payload?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
    method,
    headers: { "content-type": "application/json", ...(who ? { "x-user": who } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** A press by a steward whose account address is given here, with a separately proved address. */
async function callAs(method: "POST", path: string, who: string, proved: string, payload: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
    method,
    headers: { "content-type": "application/json", "x-user": who, "x-proved": proved },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

let offerId = "";
let campaignId = "";

describe.skipIf(!configured)("the delivery routes (K15)", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    await loadTokenRegistry(pool);
    await seedEconomy(pool, villageId());
    await loadTokenRegistry(pool);
    await q("INSERT INTO `module_settings` (`module_id`, `lifecycle`) VALUES ('crowdpool', 'public')"); // module-review-ok: turns the crowdpool module on in the scratch schema this suite provisioned
    await loadModuleSettings(pool);
    for (const id of ["maker", "st-1", "st-2", "holder"]) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, id, `${id}@examples.invalid`]);
    }
    const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "seats" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
    campaignId = await insertCampaign(pool, { slug: "deliveries", title: "Deliveries", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: 1 }, null);
    offerId = (await insertOffer(pool, { campaignId, userId: "maker", emailKey: "maker@examples.invalid", body: body("holder") }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    for (const [id, part, due] of [["dv-role", "p1", "2027-01-31"], ["dv-role2", "p1", "2027-02-28"], ["dv-cash", "p2", "2027-01-15"]] as const) {
      await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offerId, part, due, 100_000]);
    }

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => routePool ?? pool,
      async guardCapability(req, res, cap) {
        const who = String(req.headers["x-user"] ?? "");
        if (!who) return void res.status(401).json({ error: "auth_required" }), false;
        if (!(cap === "cash.pay" ? SIGNERS : STEWARDS).has(who)) return void res.status(403).json({ error: "forbidden" }), false;
        return true;
      },
      async authedUser(req) {
        const who = String(req.headers["x-user"] ?? "");
        // st-maker-alias is a second account whose own address is the one the offer was made with.
        return who ? { id: who, email: who === "st-maker-alias" ? "maker@examples.invalid" : `${who}@examples.invalid` } : null;
      },
      async liveHoldersOf() { return holders; },
      async verifiedAddress(req) { const p = req.headers["x-proved"]; return typeof p === "string" ? p : null; },
      async signoffHolders() { return ["st-1", "st-2"]; },
      moneyIn: () => moneyIn,
      moneyInOf: async (ids) => new Map(ids.filter((id) => glimpses.has(id)).map((id) => [id, glimpses.get(id)!])),
      leaseLedger: lease.ledger,
      today: () => "2027-02-10",
      now: () => new Date("2027-02-10T15:00:00Z"),
    });
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await pool?.end();
    await db?.drop();
  });

  it("the stewards' list: only behind crowdpool.manage, in the maker's shape with who recorded and who signed", async () => {
    expect((await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, null)).status).toBe(401);
    expect((await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "holder")).status).toBe(403);
    const r = await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-1");
    expect(r.status).toBe(200);
    expect(r.body.deliveries.map((d: any) => d.id)).toEqual(["dv-cash", "dv-role", "dv-role2"]);
    expect(r.body.deliveries[0]).toMatchObject({ offerId, kind: "cash", recordedBy: null, secondKeyBy: null, receivedOn: null, issuedAt: null, held: false });
  });

  it("the first key: nobody the offer names; the notice when every holder is named; a steward otherwise, and it posts", async () => {
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role/confirm", "maker", {})).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    // K10 through every address: a steward whose account address is the offer's own, though their device proved another.
    expect(await callAs("POST", "/api/admin/crowdpool/deliveries/dv-role/confirm", "st-maker-alias", "elsewhere@examples.invalid", {})).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    holders = ["maker"];
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role/confirm", "maker", {})).toEqual({ status: 409, body: { error: "NOTICE_REQUIRED" } });
    holders = ["st-1", "st-2"];
    const ok = await call("POST", "/api/admin/crowdpool/deliveries/dv-role/confirm", "st-1", {});
    expect(ok.status).toBe(200);
    expect(ok.body.outcome).toMatchObject({ holds: [], tokenSlug: "earned-equity" });
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role/confirm", "st-2", {})).body).toEqual({ error: "ALREADY_CONFIRMED" });
    const list = await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-2");
    expect(list.body.deliveries.find((d: any) => d.id === "dv-role")).toMatchObject({ recordedBy: "st-1", confirmed: true, issued: true, issuedAt: "2027-02-10T15:00:00.000Z" });
  });

  it("cash: the day it arrived is required and checked; owed while money_in is not wired, and the second key waits for it", async () => {
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/confirm", "st-1", {})).toEqual({ status: 400, body: { error: "RECEIVED_ON_REQUIRED" } });
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/confirm", "st-1", { receivedOn: "Feb 1" })).status).toBe(400);
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/confirm", "st-1", { receivedOn: "2027-02-01", channel: "carrier-pigeon" })).status).toBe(400);
    const r = await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/confirm", "st-1", { receivedOn: "2027-02-01", channel: "bank" });
    expect(r.body.outcome).toMatchObject({ holds: ["money-in-unbuilt"], countsFrom: "2027-02-01", issuedAt: null });
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/second-key", "st-2", {})).toEqual({ status: 409, body: { error: "NOT_RECORDED_IN_MONEY_IN" } });
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role/second-key", "st-2", {})).toEqual({ status: 409, body: { error: "NOT_THROUGH_MONEY_IN" } });
    const list = await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-2");
    expect(list.body.deliveries.find((d: any) => d.id === "dv-cash")).toMatchObject({ receivedOn: "2027-02-01", recordedBy: "st-1" });
  });

  it("the issue press: wired money_in takes the owed cash; nobody the offer names may press it", async () => {
    const recorded: any[] = [];
    moneyIn = {
      async record(i) { recorded.push(i); return { ok: true, moneyInId: "mi-1" }; },
      async personYes(i) { return i.fingerprint === "fp-1" && i.userId === "maker" ? { ok: true } : { ok: false, code: "fingerprint_mismatch", error: "no" }; },
      async signOff() { return { ok: true, issued: true }; },
      async issue() { return { ok: false, code: "wrong_state", error: "not signed off" }; },
    };
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/issue", "maker", {})).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    // K58 point 5 (F23): cash money_in has no record of is asked for one only on the channel it arrived by.
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/issue", "st-2", {})).toEqual({ status: 400, body: { error: "CHANNEL_INVALID" } });
    const r = await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/issue", "st-2", { channel: "bank" });
    expect(r.body.outcome).toMatchObject({ moneyInId: "mi-1", holds: ["awaiting-money-in"] });
    expect(recorded).toEqual([expect.objectContaining({ kind: "contribution", form: "cash", receivedOn: "2027-02-01", userId: "maker", recordedBy: "st-1" })]);
  });

  it("the person's yes: theirs alone, signed in, and somebody else's delivery answers as a missing one", async () => {
    expect((await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", null, { fingerprint: "fp-1" })).status).toBe(401);
    expect(await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", "st-1", { fingerprint: "fp-1" })).toEqual({ status: 404, body: { error: "NOT_FOUND" } });
    expect(await call("POST", "/api/crowdpool/deliveries/no-such/yes", "maker", { fingerprint: "fp-1" })).toEqual({ status: 404, body: { error: "NOT_FOUND" } });
    expect((await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", "maker", {})).status).toBe(400);
    expect(await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", "maker", { fingerprint: "stale" })).toEqual({ status: 409, body: { error: "MONEY_IN_REFUSED", moneyInCode: "fingerprint_mismatch" } });
    expect(await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", "maker", { fingerprint: "fp-1" })).toEqual({ status: 200, body: { ok: true } });
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/second-key", "st-2", {})).toEqual({ status: 200, body: { ok: true, issued: true } });
  });

  it("\"I've delivered this\": the person the delivery pays, signed in; the maker on a holder's part and a steward meet a missing one (L14)", async () => {
    expect((await call("POST", "/api/crowdpool/deliveries/dv-role2/said", null, {})).status).toBe(401);
    expect(await call("POST", "/api/crowdpool/deliveries/dv-role2/said", "maker", {})).toEqual({ status: 404, body: { error: "NOT_FOUND" } });
    expect(await call("POST", "/api/crowdpool/deliveries/dv-role2/said", "st-1", {})).toEqual({ status: 404, body: { error: "NOT_FOUND" } });
    expect(await call("POST", "/api/crowdpool/deliveries/no-such/said", "holder", {})).toEqual({ status: 404, body: { error: "NOT_FOUND" } });
    expect(await call("POST", "/api/crowdpool/deliveries/dv-role2/said", "holder", {})).toEqual({ status: 200, body: { ok: true, fresh: true } });
    expect(await call("POST", "/api/crowdpool/deliveries/dv-role2/said", "holder", {})).toEqual({ status: 200, body: { ok: true, fresh: false } });
    const list = await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-2");
    expect(list.body.deliveries.find((d: any) => d.id === "dv-role2")).toMatchObject({ saidDelivered: true, confirmed: false });
  });

  it("pause: a boolean, and never on a confirmed delivery", async () => {
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-1", {})).status).toBe(400);
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-1", { paused: true })).toEqual({ status: 200, body: { ok: true } });
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/confirm", "st-1", {})).toEqual({ status: 409, body: { error: "PAUSED" } });
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role/pause", "st-1", { paused: true })).toEqual({ status: 409, body: { error: "ALREADY_CONFIRMED" } });
  });

  it("K26 at the keys: an offer made from any covered spelling of the steward's address is their own (ADV 908e04f)", async () => {
    holders = ["st-1", "st-2"];
    const press = async (offerAddress: string, proved: string) => {
      await q("UPDATE `crowdpool_offers` SET `email_key` = ? WHERE `id` = ?", [offerAddress, offerId]);
      return callAs("POST", "/api/admin/crowdpool/deliveries/dv-role2/confirm", "st-1", proved, {});
    };
    const refused = { status: 403, body: { error: "OWN_DELIVERY" } };
    try {
      expect(await press("sam+cp@examples.invalid", "sam@examples.invalid")).toEqual(refused);
      expect(await press("sam+a+b@examples.invalid", "sam@examples.invalid")).toEqual(refused);
      expect(await press("sam\uFF0Bcp\uFF20examples.invalid", "sam@examples.invalid")).toEqual(refused);
      expect(await press("sam@examples.invalid.", "sam@examples.invalid")).toEqual(refused);
      expect(await press("sam@b\u00fccher.example", "sam@xn--bcher-kva.example")).toEqual(refused);
      // The steward's own proved address carrying the +tag.
      expect(await press("sam@examples.invalid", "sam+cp@examples.invalid")).toEqual(refused);
    } finally {
      await q("UPDATE `crowdpool_offers` SET `email_key` = 'maker@examples.invalid' WHERE `id` = ?", [offerId]);
    }
  });

  // ── R19: the lease on an offer's lot, once its person holds the lot's units ──
  let lotsCampaign = "";
  let lotOffer = "";
  let shortOffer = "";
  const leasesOf = async (id: string) => {
    const [rows] = (await q("SELECT `id`, `user_id`, `units`, `holds` FROM `crowdpool_lot_leases` WHERE `offer_id` = ? ORDER BY `id`", [id])) as any;
    return (rows as any[]).map((r) => ({ id: String(r.id), userId: String(r.user_id), units: Number(r.units), holds: Number(r.holds) }));
  };
  const leaseNotes = async (id: string) => (await offerEvents(pool, id)).filter((e) => e.kind === "lease").map((e) => e.note);

  it("R19: a steward's key that issues units records the offer's lot lease and locks its N once, after the commit; a second issue is a duplicate", async () => {
    for (const id of ["lessee-a", "lessee-b"]) {
      await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?,?,?,'x')", [id, id, `${id}@examples.invalid`]);
    }
    const { categories: _c, lots: _l, approvals: _a, ...settings } = { ...defaultCampaignSettings(), mode: "lots" as const, currency: "USD", valuePerSeatMinor: 100_000, targets: { valueMinor: null, cashMinor: 0, seats: 10 } };
    const lots = (lotsCampaign = await insertCampaign(pool, { slug: "lots-lease", title: "Lots", summary: null, status: "open", shared: false, disclaimer: null, ackText: null, investorUrl: null, answerWithinDays: null, settings, tokensPerUnit: 1 }, null));
    // Lot A1 asks its category's $500, so its lease needs 500 units; B1 asks $5,000, so 5,000.
    await replaceLotTable(pool, lots, [{ id: "cat-a", label: "Garden lots", minimumMinor: 50_000 }], [
      { id: "lot-a", label: "A1", categoryId: "cat-a", minimumMinor: null, placeRef: null, source: "hand", confirmed: true },
      { id: "lot-b", label: "B1", categoryId: "cat-a", minimumMinor: 500_000, placeRef: null, source: "hand", confirmed: true },
    ], "st-1");
    const lotBody = (who: string, lotId: string): OfferBody => ({
      seatKind: "person",
      holders: [{ ref: "h1", userId: who, name: null }],
      place: { kind: "lot", categoryId: "cat-a", preferredLotIds: [lotId], assignedLotId: lotId },
      parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 2, band: { amount: 1000, currency: "USD", per: "month" }, commitmentMin: null }],
    });
    lotOffer = (await insertOffer(pool, { campaignId: lots, userId: "lessee-a", emailKey: "lessee-a@examples.invalid", body: lotBody("lessee-a", "lot-a") }))!;
    shortOffer = (await insertOffer(pool, { campaignId: lots, userId: "lessee-b", emailKey: "lessee-b@examples.invalid", body: lotBody("lessee-b", "lot-b") }))!;
    // A steward assigns each its lot (ENGINE's act, never the offer's insert) and the person confirms.
    for (const [id, lotId] of [[lotOffer, "lot-a"], [shortOffer, "lot-b"]]) {
      await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3), `assigned_lot_id` = ? WHERE `id` = ?", [lotId, id]);
    }
    for (const [id, offer, due] of [["dv-lease-a", lotOffer, "2027-01-31"], ["dv-lease-a2", lotOffer, "2027-02-09"], ["dv-lease-b", shortOffer, "2027-01-31"]] as const) {
      await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offer, "p1", due, 100_000]);
    }
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals as number;
    const leaseId = leaseIdFor(lotOffer, 0);
    expect(lease.locks).toEqual([]);

    // The key issues 1,000 units for the person; the lease needs 500, so it is recorded and its 500 locked.
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-lease-a/confirm", "st-1", {})).status).toBe(200);
    expect(await leasesOf(lotOffer)).toEqual([{ id: leaseId, userId: "lessee-a", units: 500, holds: 1 }]);
    expect(lease.locks).toEqual([{ backedBy: [], account: memberAccount("lessee-a"), tokenType: EARNED_EQUITY_TOKEN, units: 500 * 10 ** dec, lockRef: leaseLockRef(leaseId), reason: "Lease on lot A1", lockedBy: "the village" }]);
    expect(await leaseNotes(lotOffer)).toEqual([`${leaseId}: 500 units, locked`]);

    // A second issue for the same offer: the same lease, never a second lock, never a second line for the stewards.
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-lease-a2/confirm", "st-2", {})).status).toBe(200);
    expect(await leasesOf(lotOffer)).toHaveLength(1);
    expect(lease.locks).toHaveLength(1);
    expect(await leaseNotes(lotOffer)).toHaveLength(1);

    // The steward's retry answers the lease as it stands.
    expect(await call("POST", `/api/admin/crowdpool/offers/${lotOffer}/lease`, "st-1", {})).toEqual({ status: 200, body: { ok: true, leaseId, units: 500, duplicate: true, ledgerLocked: true } });
    expect(lease.locks).toHaveLength(1);
  });

  it("R19: units short of the lot's N leave no lease and no lock, and the state is written once for the stewards, never as an error", async () => {
    // 1,000 units issued against a lot whose lease needs 5,000: the key still succeeds.
    const r = await call("POST", "/api/admin/crowdpool/deliveries/dv-lease-b/confirm", "st-1", {});
    expect(r.status).toBe(200);
    expect(r.body.outcome).toMatchObject({ holds: [], tokenSlug: EARNED_EQUITY_TOKEN });
    expect(await leasesOf(shortOffer)).toEqual([]);
    expect(lease.locks.map((l) => l.lockRef)).toEqual([leaseLockRef(leaseIdFor(lotOffer, 0))]);
    expect(await leaseNotes(shortOffer)).toEqual(["LEASE_UNITS_SHORT"]);
    // The steward asks again: the same answer by its code, and the history does not repeat it.
    expect(await call("POST", `/api/admin/crowdpool/offers/${shortOffer}/lease`, "st-2", {})).toEqual({ status: 409, body: { error: "LEASE_UNITS_SHORT" } });
    expect(await leaseNotes(shortOffer)).toEqual(["LEASE_UNITS_SHORT"]);
    expect(await leasesOf(shortOffer)).toEqual([]);
  });

  it("R19: the retry route is a steward's, answers by the lease's code, and refuses what is not an offer's lot", async () => {
    const path = `/api/admin/crowdpool/offers/${lotOffer}/lease`;
    expect((await call("POST", path, null, {})).status).toBe(401);
    expect((await call("POST", path, "lessee-a", {})).status).toBe(403);
    expect(await call("POST", `/api/admin/crowdpool/offers/${offerId}/lease`, "st-1", {})).toEqual({ status: 409, body: { error: "OFFER_HOLDS_NO_LOT" } });
    expect(await call("POST", "/api/admin/crowdpool/offers/no-such-offer/lease", "st-1", {})).toEqual({ status: 404, body: { error: "OFFER_NOT_FOUND" } });
    expect(await call("POST", path, "st-1", { userId: 7 })).toEqual({ status: 400, body: { error: "USER_ID_INVALID" } });
    // A person the offer does not hold the lot for, named by the steward: no lease is theirs.
    expect(await call("POST", path, "st-1", { userId: "lessee-b" })).toEqual({ status: 409, body: { error: "LOT_NOT_HELD_FOR_PERSON" } });
    expect(lease.locks).toHaveLength(1);
  });

  it("R19: the daily sweep finds lot offers with no holding lease, leaves a still-short one's history alone, and leases on units no FLOW press issued", async () => {
    const store = jobStore(pool);
    const awaiting = await store.offersAwaitingLease();
    expect(awaiting).toContain(shortOffer);
    expect(awaiting).not.toContain(lotOffer); // its lease holds
    expect(awaiting).not.toContain(offerId); // a seat holds no lot
    // A completed offer's lease is ENGINE's to end, so the sweep never asks for it again.
    await q("UPDATE `crowdpool_offers` SET `state` = 'complete' WHERE `id` = ?", [shortOffer]);
    try {
      expect(await store.offersAwaitingLease()).not.toContain(shortOffer);
    } finally {
      await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed' WHERE `id` = ?", [shortOffer]);
    }
    const asked: string[] = [];
    const sweep = {
      store,
      moduleOn: () => true,
      leaseDue: (id: string) => (asked.push(id), askLeaseForOffer(pool, { offerId: id, recordedBy: "the village" }, crowdpoolLeaseDeps(pool, () => new Date("2027-02-11T06:00:00Z"), lease.ledger))),
    } as unknown as CrowdpoolJobDeps;
    const locksBefore = lease.locks.length;
    // Two mornings with lessee-b still 4,000 units short: asked both days, written up once.
    expect(await runLeaseSweep(sweep)).toMatch(/^0 lease\(s\) recorded, \d+ still waiting, 0 skipped$/);
    expect(await runLeaseSweep(sweep)).toMatch(/^0 lease\(s\) recorded/);
    expect(asked.filter((id) => id === shortOffer)).toHaveLength(2);
    expect(await leaseNotes(shortOffer)).toEqual(["LEASE_UNITS_SHORT"]);
    expect(lease.locks).toHaveLength(locksBefore);

    // 4,000 more units arrive by a door that runs no lease step (as money_in's own issue after its notice window does).
    await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", ["dv-lease-b2", shortOffer, "p1", "2027-02-09", 400_000]);
    const quiet = { pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => new Date("2027-02-10T16:00:00Z"), today: () => "2027-02-10" };
    expect(await pressDeliveryKey(quiet, { deliveryId: "dv-lease-b2", by: "st-1", holders: ["st-1", "st-2"] })).toMatchObject({ ok: true, outcome: { holds: [] } });
    expect(await leasesOf(shortOffer)).toEqual([]);

    // The next morning's sweep records the lease and locks its 5,000.
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals as number;
    const leaseId = leaseIdFor(shortOffer, 0);
    expect(await runLeaseSweep(sweep)).toMatch(/^1 lease\(s\) recorded/);
    expect(await leasesOf(shortOffer)).toEqual([{ id: leaseId, userId: "lessee-b", units: 5000, holds: 1 }]);
    expect(lease.locks.at(-1)).toMatchObject({ account: memberAccount("lessee-b"), units: 5000 * 10 ** dec, lockRef: leaseLockRef(leaseId), lockedBy: "the village" });
    expect(await leaseNotes(shortOffer)).toEqual(["LEASE_UNITS_SHORT", `${leaseId}: 5000 units, locked`]);
    expect(await store.offersAwaitingLease()).not.toContain(shortOffer);
  });

  it("R19: while another press holds the lot's place, the retry answers PLACE_BUSY, writes nothing, and gives its lock back", async () => {
    // A lease that stands is answered from the checks alone, with no place lock; so the lease must need recording. Its
    // first lease goes short for the moment, and the next generation is the one asked for.
    const gen0 = leaseIdFor(lotOffer, 0);
    const gen1 = leaseIdFor(lotOffer, 1);
    await q("UPDATE `crowdpool_lot_leases` SET `holds` = 0 WHERE `id` = ?", [gen0]);
    const other = await pool.getConnection();
    // The lot has no place of its own, so its lock is named for the campaign and the lot, as withPlaceLock names it.
    const [[{ d }]] = (await other.query("SELECT DATABASE() AS d")) as any;
    const name = placeLockName(String(d), `lot:${lotsCampaign}:lot-a`);
    try {
      const [[got]] = (await other.query("SELECT GET_LOCK(?, 0) AS g", [name])) as any;
      expect(Number(got.g)).toBe(1);
      const locksBefore = lease.locks.length;
      expect(await call("POST", `/api/admin/crowdpool/offers/${lotOffer}/lease`, "st-1", {})).toEqual({ status: 409, body: { error: "PLACE_BUSY" } });
      // K30 (c): the ledger's lock was taken with nothing held, before the place lock; with no row behind it, it went back.
      expect(lease.locks.slice(locksBefore).map((l) => l.lockRef)).toEqual([leaseLockRef(gen1)]);
      expect(lease.released).toEqual([leaseLockRef(gen1)]);
      expect(await leasesOf(lotOffer)).toEqual([{ id: gen0, userId: "lessee-a", units: 500, holds: 0 }]);
    } finally {
      await other.query("SELECT RELEASE_LOCK(?)", [name]);
      other.release();
      await q("UPDATE `crowdpool_lot_leases` SET `holds` = 1 WHERE `id` = ?", [gen0]);
    }
  }, 30_000);

  it("R19: a lapse ends the offer's lease and frees exactly its lock through the same ledger value, once", async () => {
    const leaseId = leaseIdFor(lotOffer, 0);
    const end = () => endLeasesOfOffer(pool, { offerId: lotOffer, endedBy: "the village" }, { releaseUnits: lease.ledger.releaseUnits, now: () => new Date("2027-03-01T00:00:00Z") });
    const before = lease.released.length;
    expect(await end()).toEqual([{ ok: true, ended: true, released: true }]);
    expect(lease.released.slice(before)).toEqual([leaseLockRef(leaseId)]);
    expect(await leasesOf(lotOffer)).toEqual([{ id: leaseId, userId: "lessee-a", units: 500, holds: 0 }]);
    expect(await end()).toEqual([{ ok: true, ended: false, released: false }]);
    expect(lease.released.slice(before)).toEqual([leaseLockRef(leaseId)]);
  });

  it("from a confirmed offer (ADV, finding 1): ENGINE's act schedules it, the stewards' list shows its rows, and a key on a role period issues it", async () => {
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('sched-person', 'sched-person', 'sched-person@examples.invalid', 'x')");
    const id = (await insertOffer(pool, {
      campaignId, userId: "sched-person", emailKey: "sched-person@examples.invalid",
      body: { seatKind: "person", holders: [{ ref: "h1", userId: "sched-person", name: null }], place: { kind: "seat" }, parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 1, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null }] },
    }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = ? WHERE `id` = ?", [new Date("2026-12-31T15:00:00Z"), id]);
    await crowdpoolScheduleListener({ pool, timeZone: () => "UTC", now: () => new Date("2027-02-10T15:00:00Z") })({ kind: "offer-confirmed", campaignId, offerId: id });
    const list = await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-1");
    const mine = (list.body.deliveries as any[]).filter((d) => d.offerId === id);
    expect(mine).toHaveLength(12);
    expect(mine[0]).toMatchObject({ dueOn: "2027-01-31", kind: "role", confirmed: false, issued: false });
    const dec = tokenDef(EARNED_EQUITY_TOKEN)?.decimals as number;
    const r = await call("POST", `/api/admin/crowdpool/deliveries/${mine[0].id}/confirm`, "st-2", {});
    expect(r.status).toBe(200);
    // One month of a $100 band at 50%, at one token per dollar.
    expect(r.body.outcome).toMatchObject({ tokenUnits: 50 * 10 ** dec, holds: [] });
  });

  it("ADV round 2, L3: a delivery money_in issued while its listener's call was lost is stamped by the next morning's heal, once", async () => {
    // K7: cash rides only on an offer that brings a role, or the contract refuses its route and money_in is never asked.
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('heal-person', 'heal-person', 'heal-person@examples.invalid', 'x')");
    const id = (await insertOffer(pool, {
      campaignId, userId: "heal-person", emailKey: "heal-person@examples.invalid",
      body: { seatKind: "person", holders: [{ ref: "h1", userId: "heal-person", name: null }], place: { kind: "seat" }, parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 1, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null }, { id: "p-cash", kind: "cash", years: 1, amountMinor: 30_000, instalments: [{ dueOn: "2027-01-15", amountMinor: 30_000 }] }] },
    }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = ? WHERE `id` = ?", [new Date("2026-12-31T15:00:00Z"), id]);
    await crowdpoolScheduleListener({ pool, timeZone: () => "UTC", now: () => new Date("2027-02-10T15:00:00Z") })({ kind: "offer-confirmed", campaignId, offerId: id });
    const [[row]] = (await q("SELECT `id` FROM `crowdpool_deliveries` WHERE `offer_id` = ? AND `part_id` = 'p-cash'", [id])) as any;
    // The steward's key records the cash in money_in; the sign-off and the issue happen later, and the listener's call is lost.
    const saved = moneyIn;
    moneyIn = { async record() { return { ok: true, moneyInId: "mi-heal" }; }, async personYes() { return { ok: true }; }, async signOff() { return { ok: true, issued: false }; }, async issue() { return { ok: false, code: "wrong_state", error: "not signed off" }; } };
    try {
      expect((await call("POST", `/api/admin/crowdpool/deliveries/${row.id}/confirm`, "st-1", { receivedOn: "2027-01-15", channel: "bank" })).status).toBe(200);
    } finally {
      moneyIn = saved;
    }
    const store = jobStore(pool);
    expect(await store.moneyInAwaitingIssueStamp()).toContain("mi-heal");
    const steps: string[] = [];
    const sweep = {
      store,
      moduleOn: () => true,
      issuedDue: (moneyInId: string) => healMoneyInIssued({
        pool, store: deliveryStore, now: () => new Date("2027-03-02T09:00:00Z"),
        afterIssue: async (e) => void steps.push(e.offerId),
        moneyInOf: async (ids) => new Map(ids.filter((x) => x === "mi-heal").map((x) => [x, { status: "issued", issuedAt: "2027-03-01T06:00:00.000Z" }])),
      }, moneyInId),
    } as unknown as CrowdpoolJobDeps;
    expect(await runIssuedSweep(sweep)).toBe("1 issued delivery(ies) stamped, 0 skipped");
    const [[after]] = (await q("SELECT `issued_at` FROM `crowdpool_deliveries` WHERE `id` = ?", [row.id])) as any;
    expect(new Date(after.issued_at).toISOString()).toBe("2027-03-01T06:00:00.000Z");
    expect(steps).toEqual([id]);
    expect(await store.moneyInAwaitingIssueStamp()).not.toContain("mi-heal");
    expect(await runIssuedSweep(sweep)).toBe("0 issued delivery(ies) stamped, 0 skipped");
  });

  it("E2E phase 2: the second key's door is the sign-off power: a cash.pay holder who is no steward signs, a steward without it never does", async () => {
    // K7: the offer brings a role, so its cash goes through money_in and reaches the second key.
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('signoff-person', 'signoff-person', 'signoff-person@examples.invalid', 'x'), ('tess', 'Tess', 'tess@examples.invalid', 'x'), ('st-only', 'st-only', 'st-only@examples.invalid', 'x')");
    const id = (await insertOffer(pool, {
      campaignId, userId: "signoff-person", emailKey: "signoff-person@examples.invalid",
      body: { seatKind: "person", holders: [{ ref: "h1", userId: "signoff-person", name: null }], place: { kind: "seat" }, parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 1, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null }, { id: "p-cash", kind: "cash", years: 1, amountMinor: 75_000, instalments: [{ dueOn: "2027-01-20", amountMinor: 75_000 }] }] },
    }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = ? WHERE `id` = ?", [new Date("2026-12-31T15:00:00Z"), id]);
    await crowdpoolScheduleListener({ pool, timeZone: () => "UTC", now: () => new Date("2027-02-10T15:00:00Z") })({ kind: "offer-confirmed", campaignId, offerId: id });
    const [[row]] = (await q("SELECT `id` FROM `crowdpool_deliveries` WHERE `offer_id` = ? AND `part_id` = 'p-cash'", [id])) as any;
    const signed: string[] = [];
    const saved = moneyIn;
    moneyIn = { async record() { return { ok: true, moneyInId: "mi-signoff" }; }, async personYes() { return { ok: true }; }, async signOff(i) { signed.push(i.signerId); return { ok: true, issued: true }; }, async issue() { return { ok: false, code: "wrong_state", error: "not signed off" }; } };
    try {
      // Tess holds cash.pay and is no steward: the first key is not hers, the second is.
      expect((await call("POST", `/api/admin/crowdpool/deliveries/${row.id}/confirm`, "tess", { receivedOn: "2027-01-20", channel: "bank" })).status).toBe(403);
      expect((await call("POST", `/api/admin/crowdpool/deliveries/${row.id}/confirm`, "st-1", { receivedOn: "2027-01-20", channel: "bank" })).status).toBe(200);
      // A steward who does not hold the sign-off power never signs.
      expect(await call("POST", `/api/admin/crowdpool/deliveries/${row.id}/second-key`, "st-only", {})).toEqual({ status: 403, body: { error: "forbidden" } });
      expect(signed).toEqual([]);
      expect(await call("POST", `/api/admin/crowdpool/deliveries/${row.id}/second-key`, "tess", {})).toEqual({ status: 200, body: { ok: true, issued: true } });
      expect(signed).toEqual(["tess"]);
      const [[after]] = (await q("SELECT `second_key_by`, `issued_at` FROM `crowdpool_deliveries` WHERE `id` = ?", [row.id])) as any;
      expect(after.second_key_by).toBe("tess");
      expect(after.issued_at).not.toBeNull();
    } finally {
      moneyIn = saved;
    }
  });

  it("K43 a: a cash key holder who is no steward reads the records waiting for their second key; a steward without cash.pay never does; nobody reads their own", async () => {
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('k43-person', 'Mira K', 'k43-person@examples.invalid', 'x'), ('k43-recorder', 'Sol K', 'k43-recorder@examples.invalid', 'x') ON DUPLICATE KEY UPDATE `name` = VALUES(`name`)");
    const id = (await insertOffer(pool, {
      campaignId, userId: "k43-person", emailKey: "k43-person@examples.invalid",
      body: { seatKind: "person", holders: [{ ref: "h1", userId: "k43-person", name: null }], place: { kind: "seat" }, parts: [{ id: "p1", kind: "role", roleId: "role-a", holderRef: "h1", commitmentPct: 50, years: 1, band: { amount: 100, currency: "USD", per: "month" }, commitmentMin: null }, { id: "p-cash", kind: "cash", years: 1, amountMinor: 75_000 }] },
    }))!;
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [id]);
    for (const [dl, mi, day] of [["k43-a", "mi-k43-a", "2027-01-25"], ["k43-b", "mi-k43-b", "2027-01-20"], ["k43-own", "mi-k43-own", "2027-01-22"]] as const) {
      await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`, `money_in_id`, `confirmed_at`, `confirmed_by`, `received_on`, `holds_json`) VALUES (?,?,?,?,?,?,NOW(3),?,?,?)", [
        dl, id, "p-cash", day, 75_000, mi, dl === "k43-own" ? "tess" : "k43-recorder", day, JSON.stringify(["awaiting-money-in"]),
      ]);
    }
    glimpses.set("mi-k43-a", { status: "awaiting_signoff", fingerprint: "fp-a", userId: "k43-person", recordedBy: "k43-recorder", amountMinor: 75_000, currency: "USD", receivedOn: "2027-01-25" });
    // Still waiting on the person's yes: not the second key's turn.
    glimpses.set("mi-k43-b", { status: "awaiting_holder_yes", fingerprint: "fp-b", userId: "k43-person", recordedBy: "k43-recorder", amountMinor: 75_000, currency: "USD", receivedOn: "2027-01-20" });
    // Recorded by Tess herself: never in her list.
    glimpses.set("mi-k43-own", { status: "awaiting_signoff", fingerprint: "fp-own", userId: "k43-person", recordedBy: "tess", amountMinor: 75_000, currency: "USD", receivedOn: "2027-01-22" });
    try {
      expect((await call("GET", "/api/admin/crowdpool/second-key-waits", null)).status).toBe(401);
      // A steward who does not hold the cash key is refused.
      expect(await call("GET", "/api/admin/crowdpool/second-key-waits", "st-only")).toEqual({ status: 403, body: { error: "forbidden" } });
      // Tess holds cash.pay and is no steward: she reads the one waiting for her second key, and nothing else.
      const tess = await call("GET", "/api/admin/crowdpool/second-key-waits", "tess");
      expect(tess.status).toBe(200);
      const mine = tess.body.waiting.filter((w: any) => w.deliveryId.startsWith("k43-"));
      expect(mine).toEqual([{ deliveryId: "k43-a", moneyInId: "mi-k43-a", campaignId, campaignTitle: "Deliveries", person: "Mira K", kind: "cash", unit: null, amountMinor: 75_000, currency: "USD", receivedOn: "2027-01-25", recordedByName: "Sol K" }]);
      expect(JSON.stringify(tess.body)).not.toContain("fp-");
      // K46: once the campaign is marked TEST, the same record says so, so its signer reads that this key is never
      // given before pressing it. A real campaign's record carries no such key (held by the exact shape above).
      await q("INSERT INTO `app_config` (`config_key`, `value`) VALUES (?, ?)", [`crowdpool-test-campaign:${campaignId}`, "{}"]);
      try {
        const marked = (await call("GET", "/api/admin/crowdpool/second-key-waits", "tess")).body.waiting.filter((w: any) => w.deliveryId.startsWith("k43-"));
        expect(marked).toEqual([{ ...mine[0], test: true }]);
      } finally {
        await q("DELETE FROM `app_config` WHERE `config_key` = ?", [`crowdpool-test-campaign:${campaignId}`]);
      }
      // Another signer reads the one Tess recorded too.
      expect((await call("GET", "/api/admin/crowdpool/second-key-waits", "st-2")).body.waiting.map((w: any) => w.deliveryId).filter((d: string) => d.startsWith("k43-"))).toEqual(["k43-own", "k43-a"]);
      // The recorder and the person paid never read their own (both made cash key holders here for the test). The
      // recorder of k43-a still reads k43-own, which Tess recorded and which pays somebody else (CI at round 8 caught the
      // test asking for none: the read was right).
      SIGNERS.add("k43-recorder");
      SIGNERS.add("k43-person");
      expect((await call("GET", "/api/admin/crowdpool/second-key-waits", "k43-recorder")).body.waiting.map((w: any) => w.deliveryId).filter((d: string) => d.startsWith("k43-"))).toEqual(["k43-own"]);
      expect((await call("GET", "/api/admin/crowdpool/second-key-waits", "k43-person")).body.waiting.filter((w: any) => w.deliveryId.startsWith("k43-"))).toEqual([]);
    } finally {
      SIGNERS.delete("k43-recorder");
      SIGNERS.delete("k43-person");
      for (const mi of ["mi-k43-a", "mi-k43-b", "mi-k43-own"]) glimpses.delete(mi);
    }
  });

  it("K49 point 12 (the review's L3): nobody the offer names pauses its delivery or asks its lease, by account or by address", async () => {
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "maker", { paused: true })).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    // st-maker-alias's own account address is the one the offer was made with.
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-maker-alias", { paused: true })).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    expect(await call("POST", `/api/admin/crowdpool/offers/${offerId}/lease`, "maker", {})).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-1", { paused: true })).status).toBe(200);
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-1", { paused: false })).status).toBe(200);
  });

  /** Until `n` transactions on this schema wait on a lock, read from InnoDB and the live process list (polled at 150 ms). */
  async function untilWaiting(n: number, timeoutMs = 15_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const [rows] = (await pool.query( // module-review-ok: InnoDB's own lock table, read for this scratch schema
        "SELECT COUNT(*) AS n FROM information_schema.innodb_trx t JOIN information_schema.processlist p ON p.id = t.trx_mysql_thread_id WHERE t.trx_state = 'LOCK WAIT' AND p.db = DATABASE() AND p.command = 'Query' AND p.info = t.trx_query",
      )) as any;
      if (Number(rows[0]?.n ?? 0) >= n) return;
      if (Date.now() > deadline) throw new Error(`fewer than ${n} transactions waited on a lock within ${timeoutMs} ms`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  it("K50 finding 3: a delivery's press takes the offer's row before its part's, so it never waits in a ring with the role link", async () => {
    // The role link's order (offer, then part), held by a transaction of the test's own: the offer's row first.
    const link = await pool.getConnection();
    try {
      await link.beginTransaction();
      await link.query("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? FOR UPDATE", [offerId]); // module-review-ok: fixture SQL standing in for the role link's first lock
      const press = call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-1", { paused: true });
      await untilWaiting(1);
      // Then the part's: free, because the press waits on the offer and holds nothing under it. A press that locked the
      // delivery and its part first would hold this row now, and the two would wait on each other until one is killed.
      await link.query("SELECT `id` FROM `crowdpool_offer_parts` WHERE `offer_id` = ? AND `id` = 'p1' FOR UPDATE", [offerId]); // module-review-ok: fixture SQL, the role link's second lock
      await link.commit();
      expect(await press).toEqual({ status: 200, body: { ok: true } });
    } finally {
      await link.rollback().catch(() => undefined);
      link.release();
    }
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/pause", "st-1", { paused: false })).status).toBe(200);
  });

  it("K56 point 5 (the review's A5): a first key whose lock is not granted within 5 s answers busy, once, never ALREADY_CONFIRMED", async () => {
    await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [`dv-busy`, offerId, "p1", "2027-03-31", 100_000]);
    // The review's sessions wait 3 s for a lock, less than a press's own 5 s: a press that waited and was asked again shows.
    const one = testPool(db!, { connectionLimit: 1 });
    await one.query("SET SESSION innodb_lock_wait_timeout = 3"); // module-review-ok: this test pool's one connection
    routePool = one;
    const holder = await pool.getConnection();
    try {
      await holder.beginTransaction();
      await holder.query("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? FOR UPDATE", [offerId]); // module-review-ok: fixture SQL, another transaction holding the offer
      const t0 = Date.now();
      const r = await call("POST", "/api/admin/crowdpool/deliveries/dv-busy/confirm", "st-1", {});
      const waited = Date.now() - t0;
      expect([r.status, r.body]).toEqual([503, { error: "BUSY" }]);
      expect(waited).toBeGreaterThanOrEqual(4_500);
      expect(waited).toBeLessThan(8_000);
      // The connection's own wait is back before the pool hands it on.
      const [[w]] = (await one.query("SELECT @@SESSION.innodb_lock_wait_timeout AS w")) as any; // module-review-ok: the connection's own lock wait
      expect(Number(w.w)).toBe(3);
    } finally {
      await holder.rollback();
      holder.release();
      routePool = null;
      await one.end();
    }
    const [[row]] = (await pool.query("SELECT `confirmed_at` FROM `crowdpool_deliveries` WHERE `id` = 'dv-busy'")) as any; // module-review-ok: fixture SQL, nothing confirmed
    expect(row.confirmed_at).toBeNull();
    await q("DELETE FROM `crowdpool_deliveries` WHERE `id` = 'dv-busy'");
  }, 60_000);

  it("K57 C7: once money_in has answered, a delivery row not granted within 5 s answers what stands, never busy; the delivery catches up, and nothing is paid twice", async () => {
    const saved = moneyIn;
    const rowOf = async (id: string) => ((await pool.query("SELECT `money_in_id`, `second_key_by`, `issued_at` FROM `crowdpool_deliveries` WHERE `id` = ?", [id])) as any)[0][0]; // module-review-ok: fixture SQL, the delivery as stored
    let holder: mysql.PoolConnection | null = null;
    /** Another transaction takes the delivery's row once money_in has answered, and keeps it past the press's 5 s. */
    const holdRow = async (id: string) => {
      holder = await pool.getConnection();
      await holder.beginTransaction();
      await holder.query("SELECT `id` FROM `crowdpool_deliveries` WHERE `id` = ? FOR UPDATE", [id]); // module-review-ok: fixture SQL, a row held past the press's 5 s
    };
    const letGo = async () => {
      if (!holder) return;
      await holder.rollback();
      holder.release();
      holder = null;
    };
    let holdOnRecord = true;
    let paid = 0;
    let signedBy: string | null = null;
    moneyIn = {
      async record() {
        if (holdOnRecord) await holdRow("dv-c7");
        return { ok: true, moneyInId: "mi-c7" };
      },
      async personYes() { return { ok: true }; },
      async signOff(i) {
        if (signedBy) return { ok: false, code: "wrong_state", error: "already signed off" };
        paid++;
        signedBy = i.signerId;
        await holdRow("dv-c7");
        return { ok: true, issued: true, status: "issued", issuedAt: "2027-02-10T15:00:00.000Z" };
      },
      async issue() { return signedBy ? { ok: true, issued: true, issuedAt: "2027-02-10T15:00:00.000Z", signedBy } : { ok: false, code: "wrong_state", error: "not signed off" }; },
    };
    await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", ["dv-c7", offerId, "p2", "2027-03-15", 50_000]);
    try {
      // The first key: money_in made its record, then the row was held. The press answers the record that stands.
      let t0 = Date.now();
      const first = await call("POST", "/api/admin/crowdpool/deliveries/dv-c7/confirm", "st-1", { receivedOn: "2027-02-01", channel: "bank" });
      expect(Date.now() - t0).toBeGreaterThanOrEqual(4_500);
      expect([first.status, first.body?.outcome?.moneyInId], JSON.stringify(first.body)).toEqual([200, "mi-c7"]);
      await letGo();
      expect((await rowOf("dv-c7")).money_in_id).toBeNull();
      // It catches up on the issue press, which names how the cash arrived and asks money_in again (the same record).
      holdOnRecord = false;
      expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-c7/issue", "st-2", { channel: "bank" })).status).toBe(200);
      expect((await rowOf("dv-c7")).money_in_id).toBe("mi-c7");
      // The second key: money_in signed and paid, then the row was held. The press answers issued.
      t0 = Date.now();
      const second = await call("POST", "/api/admin/crowdpool/deliveries/dv-c7/second-key", "st-2", {});
      expect(Date.now() - t0).toBeGreaterThanOrEqual(4_500);
      expect([second.status, second.body], JSON.stringify(second.body)).toEqual([200, { ok: true, issued: true }]);
      await letGo();
      expect((await rowOf("dv-c7")).second_key_by).toBeNull();
      // Pressed again: money_in has it signed, so the delivery mirrors who signed and when it issued. Paid once.
      expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-c7/second-key", "st-2", {})).toEqual({ status: 200, body: { ok: true, issued: true } });
      const row = await rowOf("dv-c7");
      expect([row.second_key_by, row.issued_at !== null, paid]).toEqual(["st-2", true, 1]);
    } finally {
      await letGo();
      moneyIn = saved;
      await q("DELETE FROM `crowdpool_deliveries` WHERE `id` = 'dv-c7'");
    }
  }, 60_000);

  it("K57 C1: every delivery door answers on a pool of one connection", async () => {
    const saved = moneyIn;
    moneyIn = {
      async record() { return { ok: true, moneyInId: "mi-one" }; },
      async personYes() { return { ok: true }; },
      async signOff() { return { ok: true, issued: true, status: "issued", issuedAt: "2027-02-10T15:00:00.000Z" }; },
      async issue() { return { ok: false, code: "wrong_state", error: "not signed off" }; },
    };
    for (const [id, part] of [["dv-one-r", "p1"], ["dv-one-c", "p2"]]) {
      await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offerId, part, "2027-04-30", 50_000]);
    }
    const doors: Array<[string, () => Promise<{ status: number; body: any }>]> = [
      ["the person's \"I delivered this\"", () => call("POST", "/api/crowdpool/deliveries/dv-one-r/said", "holder", {})],
      ["pausing the chase", () => call("POST", "/api/admin/crowdpool/deliveries/dv-one-r/pause", "st-1", { paused: true })],
      ["resuming it", () => call("POST", "/api/admin/crowdpool/deliveries/dv-one-r/pause", "st-1", { paused: false })],
      ["a role's first key", () => call("POST", "/api/admin/crowdpool/deliveries/dv-one-r/confirm", "st-1", {})],
      ["cash's first key", () => call("POST", "/api/admin/crowdpool/deliveries/dv-one-c/confirm", "st-1", { receivedOn: "2027-02-01", channel: "bank" })],
      ["the issue press", () => call("POST", "/api/admin/crowdpool/deliveries/dv-one-c/issue", "st-2", {})],
      ["the person's yes", () => call("POST", "/api/crowdpool/deliveries/dv-one-c/yes", "maker", { fingerprint: "fp-1" })],
      ["the second key", () => call("POST", "/api/admin/crowdpool/deliveries/dv-one-c/second-key", "st-2", {})],
    ];
    try {
      for (const [name, go] of doors) {
        const one = testPool(db!, { connectionLimit: 1 });
        routePool = one;
        try {
          const r = await Promise.race([go(), new Promise<never>((_, no) => setTimeout(() => no(new Error(`${name} did not answer within 10000 ms`)), 10_000))]);
          // Answered: a refusal from inside the door's transaction is an answer too.
          expect(r.status, `${name}: ${JSON.stringify(r.body)}`).toBeLessThan(500);
        } finally {
          routePool = null;
          await Promise.race([one.end(), new Promise((r) => setTimeout(r, 2_000))]);
        }
      }
    } finally {
      moneyIn = saved;
      await q("DELETE FROM `crowdpool_deliveries` WHERE `id` IN ('dv-one-r', 'dv-one-c')");
    }
  }, 120_000);

  it("with the module off, every delivery route answers 404", async () => {
    await q("UPDATE `module_settings` SET `lifecycle` = 'off' WHERE `module_id` = 'crowdpool'"); // module-review-ok: turns the crowdpool module off in the scratch schema this suite provisioned
    await loadModuleSettings(pool);
    expect((await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-1")).status).toBe(404);
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/confirm", "st-1", {})).status).toBe(404);
    expect((await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", "maker", { fingerprint: "fp-1" })).status).toBe(404);
    expect((await call("POST", "/api/crowdpool/deliveries/dv-role2/said", "holder", {})).status).toBe(404);
    expect((await call("GET", "/api/admin/crowdpool/second-key-waits", "tess")).status).toBe(404);
    expect((await call("POST", `/api/admin/crowdpool/offers/${lotOffer}/lease`, "st-1", {})).status).toBe(404);
  });
});
