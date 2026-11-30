/**
 * THE STORE'S MONEY IN AND OUT THIS MOON, OVER REAL HTTP: the real `register()` on a real Express with a pool that
 * answers from memory, so no database is needed. What it holds:
 *
 *   - who may read: an admin, a `cash.pay` holder; nobody else, and never an agent account, token or the connector;
 *   - the answer is per currency, never summed across currencies, with reversed payments apart from "in";
 *   - the moon's window is what the queries are asked for;
 *   - a failed or out-of-shape read is a 500 that says so, never a zero.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { register } from "./storeMoonFlow";
import { STORE_MOON_FLOW_ROUTE, flowRows, isMoonFlow } from "../../shared/storeMoonFlow";

type Who = { id: string; admin: boolean; cashPay: boolean; agent: boolean } | null;
let who: Who = null;
let charges: any[] = [];
let paid: any[] = [];
let failRead = false;
let asked: unknown[][] = [];
let server: http.Server;
let base = "";

const MOON = { id: "lunar-000999", startsAt: "2026-11-20T06:00:00.000Z", endsAt: "2026-12-20T03:00:00.000Z" };

const pool = {
  query: async (sql: string, params: unknown[]) => {
    asked.push(params);
    if (failRead) throw new Error("down");
    return [sql.includes("fiat_charges") ? charges : paid, []];
  },
};

beforeAll(async () => {
  const app = express();
  register(app, {
    authedUser: async () => (who ? { id: who.id } : null),
    getPool: () => pool as any,
    isAdmin: async () => !!who?.admin,
    mayAct: async () => ({ ok: !!who?.cashPay, reachedPast: false, villageHolds: false, source: "test", message: "" }) as any,
    overLimit: async () => false,
    moon: () => MOON,
    isAgent: async () => !!who?.agent,
  });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const a = server.address() as { port: number };
  base = `http://127.0.0.1:${a.port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  who = null;
  charges = [];
  paid = [];
  failRead = false;
  asked = [];
});

const get = (headers: Record<string, string> = {}) => fetch(`${base}${STORE_MOON_FLOW_ROUTE}`, { headers }); // module-review-ok: a test asks its own local server

describe("who may read the money in and out", () => {
  it("refuses a signed-out request", async () => {
    expect((await get()).status).toBe(401);
  });
  it("refuses a member without cash.pay, and reads nothing", async () => {
    who = { id: "m1", admin: false, cashPay: false, agent: false };
    const r = await get();
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("cash_pay_required");
    expect(asked).toHaveLength(0);
  });
  it("lets an admin read", async () => {
    who = { id: "a1", admin: true, cashPay: false, agent: false };
    expect((await get()).status).toBe(200);
  });
  it("lets a cash.pay holder read", async () => {
    who = { id: "t1", admin: false, cashPay: true, agent: false };
    expect((await get()).status).toBe(200);
  });
  it("refuses an agent account, even an admin one", async () => {
    who = { id: "ag", admin: true, cashPay: true, agent: true };
    const r = await get();
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("people_only");
    expect(asked).toHaveLength(0);
  });
  it("refuses the connector, even for an admin", async () => {
    who = { id: "a1", admin: true, cashPay: true, agent: false };
    expect((await get({ "x-village-connector": "1" })).status).toBe(403);
  });
});

describe("what it answers", () => {
  beforeEach(() => {
    who = { id: "a1", admin: true, cashPay: false, agent: false };
  });
  it("answers per currency, reversed payments apart, never summed across currencies", async () => {
    charges = [
      { status: "paid", currency: "USD", minor: "125000", n: 3 },
      { status: "paid", currency: "EUR", minor: 4000, n: 1 },
      { status: "reversed", currency: "USD", minor: 2000, n: 1 },
    ];
    paid = [{ currency: "USD", minor: 221000, n: 7 }];
    const body = await (await get()).json();
    expect(isMoonFlow(body)).toBe(true);
    expect(body.in).toEqual([
      { currency: "EUR", minor: 4000, count: 1 },
      { currency: "USD", minor: 125000, count: 3 },
    ]);
    expect(body.returned).toEqual([{ currency: "USD", minor: 2000, count: 1 }]);
    expect(body.out).toEqual([{ currency: "USD", minor: 221000, count: 7 }]);
    expect(body.moon).toEqual(MOON);
  });
  it("asks for the moon's window, from its first instant to its last", async () => {
    await get();
    expect(asked).toEqual([
      ["2026-11-20 06:00:00", "2026-12-20 03:00:00"],
      ["2026-11-20 06:00:00", "2026-12-20 03:00:00"],
    ]);
  });
  it("an empty moon is empty lists, which is a true nothing", async () => {
    const body = await (await get()).json();
    expect(body.in).toEqual([]);
    expect(body.out).toEqual([]);
  });
  it("a failed read is a 500 that says so, never zero", async () => {
    failRead = true;
    const r = await get();
    expect(r.status).toBe(500);
    const body = await r.json();
    expect(body.error).toBe("read_failed");
    expect(isMoonFlow(body)).toBe(false);
  });
  it("an out-of-shape row is a failed read, never a figure", async () => {
    paid = [{ currency: "USD", minor: "12.5", n: 1 }];
    expect((await get()).status).toBe(500);
  });
});

describe("flowRows", () => {
  it("folds a currency that arrives twice, in either case", () => {
    expect(flowRows([{ currency: "usd", minor: 100, n: 1 }, { currency: "USD", minor: 50, n: 2 }])).toEqual([{ currency: "USD", minor: 150, count: 3 }]);
  });
  it("refuses a currency that is not three letters", () => {
    expect(() => flowRows([{ currency: "", minor: 1, n: 1 }])).toThrow();
  });
});
