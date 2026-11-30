/**
 * The Treasury's two reads (server/routes/treasury.ts), against fake deps: the
 * doors answer what the gate says for each power, and the mint options open
 * only to a `token.mint` holder and carry a name and a token, never an email.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { register } from "./treasury";

const held = new Set<string>();
/** How the fake gate says each held key is held: its `source`, and whether the village holds the key. */
let verdictOf: (cap: string) => { source?: string; villageHolds?: boolean } = () => ({});
let signedIn = true;
let server: http.Server;
let base = "";

beforeAll(async () => {
  const app = express();
  register(app, {
    authedUser: (async () => (signedIn ? { id: "u-t" } : null)) as any,
    mayAct: (async (_req: any, cap: string) => ({ ok: held.has(cap), ...(held.has(cap) ? verdictOf(cap) : {}) })) as any,
    guardCapability: (async (_req: any, res: any, cap: string) => {
      if (held.has(cap)) return true;
      res.status(401).json({ error: "auth_required" });
      return false;
    }) as any,
    members: {
      all: async () => [
        { id: "u-zed", name: "Zed Example", email: "zed@example.test", handle: "zed", role: "member" },
        { id: "u-ana", name: "Ana Example", email: "ana@example.test", handle: null, role: "admin" },
        { id: "x-1", name: "Standing Example", isExample: true },
        { id: "u-bot", name: "Ledger Bot", email: "bot@example.test", handle: null, role: "admin" },
      ],
    } as any,
    // users.is_agent, as `agentIdsAmong` reads it: only u-bot is an agent account.
    getPool: (() => ({ query: async (_sql: string, args: any[]) => [(args[0] as string[]).filter((id) => id === "u-bot").map((id) => ({ id }))] })) as any,
    tokens: () => [
      { slug: "village-voice", name: "Village Voice", decimals: 3, governance: "platform" },
      { slug: "gratitude", name: "Gratitude", governance: "platform" },
      { slug: "hypha", name: "Hypha", governance: "hypha" },
      { slug: "demo", name: "Demo", governance: "platform", isExample: true },
    ],
    mintCap: () => 500,
  });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("no port");
  base = `http://127.0.0.1:${addr.port}`;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { held.clear(); signedIn = true; verdictOf = () => ({}); });

const get = async (path: string) => {
  const r = await fetch(base + path); // module-review-ok: the test client dialling its own server on localhost
  return { status: r.status, json: await r.json() };
};

describe("GET /api/treasury/doors", () => {
  it("refuses a visitor", async () => {
    signedIn = false;
    expect((await get("/api/treasury/doors")).status).toBe(401);
  });

  it("answers each door from the gate", async () => {
    expect((await get("/api/treasury/doors")).json).toMatchObject({ mint: false, cashPay: false, pay: false });
    held.add("token.mint");
    expect((await get("/api/treasury/doors")).json).toMatchObject({ mint: true, cashPay: false, pay: false });
    held.clear();
    held.add("moon.approve_alone");
    expect((await get("/api/treasury/doors")).json).toMatchObject({ mint: false, cashPay: false, pay: true });
    held.add("cash.pay");
    expect((await get("/api/treasury/doors")).json).toMatchObject({ mint: false, cashPay: true, pay: true });
  });

  it("says how each open door is held, from the gate's own answer: an admin before the village holds the key, the village's vote after", async () => {
    // A founder before launch: every key by the admin short-circuit. The page used to call this the village's vote.
    for (const k of ["token.mint", "cash.pay", "moon.approve_alone", "role.pay"]) held.add(k);
    verdictOf = () => ({ source: "admin", villageHolds: false });
    expect((await get("/api/treasury/doors")).json.how).toEqual({ mint: "admin", cashPay: "admin", pay: "admin", prices: "admin" });
    // A treasurer seated after the handover: the village holds the keys, so the seat is the village's gift.
    verdictOf = (cap) => (cap === "moon.approve_alone" ? { source: "admin", villageHolds: false } : { source: "role", villageHolds: true });
    expect((await get("/api/treasury/doors")).json.how).toEqual({ mint: "vote", cashPay: "vote", pay: "vote", prices: "vote" });
    // A seat or a badge on a key the village does not hold yet is neither.
    verdictOf = (cap) => (cap === "cash.pay" ? { source: "badge", villageHolds: false } : { source: "role", villageHolds: false });
    expect((await get("/api/treasury/doors")).json.how).toEqual({ mint: "seat", cashPay: "badge", pay: "badge", prices: "seat" });
    // A shut door says nothing about how.
    held.clear();
    expect((await get("/api/treasury/doors")).json.how).toEqual({ mint: null, cashPay: null, pay: null, prices: null });
  });
});

describe("GET /api/treasury/mint-options", () => {
  it("refuses a member without token.mint, cash.pay alone included", async () => {
    held.add("cash.pay");
    expect((await get("/api/treasury/mint-options")).status).toBe(401);
  });

  it("answers a token.mint holder the mintable tokens and a name for each member, and no email", async () => {
    held.add("token.mint");
    const r = await get("/api/treasury/mint-options");
    expect(r.status).toBe(200);
    expect(r.json.tokens).toEqual([{ slug: "village-voice", name: "Village Voice", decimals: 3 }]);
    // An agent account stays on the roster (who may receive a mint is unchanged), marked so a person picker leaves it out.
    expect(r.json.members).toEqual([
      { id: "u-ana", name: "Ana Example", handle: null },
      { id: "u-bot", name: "Ledger Bot", handle: null, agent: true },
      { id: "u-zed", name: "Zed Example", handle: "zed" },
    ]);
    expect(r.json.mintCapPerCycle).toBe(500);
    expect(JSON.stringify(r.json)).not.toContain("@example.test");
  });
});
