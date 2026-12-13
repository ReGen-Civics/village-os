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
import { loadTokenRegistry } from "../lib/ledger";
import { villageId } from "../lib/economy";
import { seedEconomy } from "../lib/economySeed";
import { loadModuleSettings } from "../lib/modules";
import { insertCampaign } from "../repos/crowdpool";
import { insertOffer, type OfferBody } from "../repos/crowdpoolOffers";
import type { MoneyInSeam } from "../lib/crowdpoolDelivery";
import { defaultCampaignSettings } from "../../shared/crowdpool";
import { register } from "./crowdpoolDeliveries";

const configured = testDbConfigured();
let db: TestDb | undefined;
let pool: mysql.Pool;
let server: http.Server;
let base = "";
let holders: string[] = ["st-1", "st-2"];
let moneyIn: MoneyInSeam | null = null;
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table

const STEWARDS = new Set(["st-1", "st-2", "maker", "st-maker-alias"]);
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
    offerId = await insertOffer(pool, { campaignId, userId: "maker", emailKey: "maker@examples.invalid", body: body("holder") });
    await q("UPDATE `crowdpool_offers` SET `state` = 'confirmed', `confirmed_at` = NOW(3) WHERE `id` = ?", [offerId]);
    for (const [id, part, due] of [["dv-role", "p1", "2027-01-31"], ["dv-role2", "p1", "2027-02-28"], ["dv-cash", "p2", "2027-01-15"]] as const) {
      await q("INSERT INTO `crowdpool_deliveries` (`id`, `offer_id`, `part_id`, `due_on`, `value_minor`) VALUES (?,?,?,?,?)", [id, offerId, part, due, 100_000]);
    }

    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      async guardCapability(req, res) {
        const who = String(req.headers["x-user"] ?? "");
        if (!who) return void res.status(401).json({ error: "auth_required" }), false;
        if (!STEWARDS.has(who)) return void res.status(403).json({ error: "forbidden" }), false;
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
    };
    expect(await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/issue", "maker", {})).toEqual({ status: 403, body: { error: "OWN_DELIVERY" } });
    const r = await call("POST", "/api/admin/crowdpool/deliveries/dv-cash/issue", "st-2", {});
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

  it("with the module off, every delivery route answers 404", async () => {
    await q("UPDATE `module_settings` SET `lifecycle` = 'off' WHERE `module_id` = 'crowdpool'"); // module-review-ok: turns the crowdpool module off in the scratch schema this suite provisioned
    await loadModuleSettings(pool);
    expect((await call("GET", `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`, "st-1")).status).toBe(404);
    expect((await call("POST", "/api/admin/crowdpool/deliveries/dv-role2/confirm", "st-1", {})).status).toBe(404);
    expect((await call("POST", "/api/crowdpool/deliveries/dv-cash/yes", "maker", { fingerprint: "fp-1" })).status).toBe(404);
    expect((await call("POST", "/api/crowdpool/deliveries/dv-role2/said", "holder", {})).status).toBe(404);
  });
});
