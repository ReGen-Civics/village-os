/**
 * THE STORE'S CAPITAL PLANS, OVER REAL HTTP: the real `register()` on a real Express, the document held in memory, so no
 * database is needed. Every link here is an invented example address. What it holds:
 *
 *   - who reads: an admin, anybody the Store opens for; nobody else, and never an agent account, token or connector;
 *   - each row by its audience: an "admins only" row reaches no one but an admin;
 *   - who changes: an admin, or the holder of role pay; a reader without either is refused;
 *   - a save never drops a row the writer cannot see, never lands on a newer list, takes https only;
 *   - the admin record names a plan by its title and never its link;
 *   - a failed read says so.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { register } from "./storeCapitalPlans";
import { CAPITAL_PLANS_ROUTE, cleanPlans, isHttps, mayRead, readPlans, type CapitalPlan, type CapitalPlansDoc } from "../../shared/storeCapitalPlans";

type Who = { id: string; name: string; admin: boolean; store: boolean; rolePay: boolean; agent: boolean } | null;
let who: Who = null;
let stored: unknown = null;
let failRead = false;
let records: unknown[][] = [];
let server: http.Server;
let base = "";

const plan = (id: string, audience: "store" | "admins", title = id): CapitalPlan => ({
  id, title, note: "", url: `https://docs.example.org/${id}`, audience, updatedAt: "2026-11-28T10:00:00.000Z", updatedBy: "A founder",
});

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  register(app, {
    authedUser: async () => (who ? { id: who.id, name: who.name, role: who.admin ? "admin" : "member" } : null),
    getPool: () => ({ query: async (_sql: string, params: unknown[]) => { records.push(params); return [[], []]; } }) as any,
    isAdmin: async () => !!who?.admin,
    mayAct: async () => ({ ok: !!who?.rolePay, reachedPast: false, villageHolds: false, source: "test", message: "" }) as any,
    capabilityCtx: async () => ({}) as any,
    overLimit: async () => false,
    isAgent: async () => !!who?.agent,
    storeOpens: async () => !!who?.store,
    doc: {
      read: async () => {
        if (failRead) throw new Error("down");
        return stored;
      },
      write: async (d: CapitalPlansDoc) => {
        stored = JSON.parse(JSON.stringify(d));
      },
    },
    now: () => "2026-11-30T12:00:00.000Z",
  });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  who = null;
  stored = { plans: [plan("p1", "store", "Build and carrying costs"), plan("p2", "admins", "Team pay")], revision: 3 };
  failRead = false;
  records = [];
});

const ADMIN: Who = { id: "a1", name: "Ada", admin: true, store: true, rolePay: false, agent: false };
const TREASURER: Who = { id: "t1", name: "Tam", admin: false, store: true, rolePay: true, agent: false };
const STEWARD: Who = { id: "s1", name: "Sol", admin: false, store: true, rolePay: false, agent: false };
const MEMBER: Who = { id: "m1", name: "Mo", admin: false, store: false, rolePay: false, agent: false };

const get = (headers: Record<string, string> = {}) => fetch(`${base}${CAPITAL_PLANS_ROUTE}`, { headers }); // module-review-ok: a test asks its own local server
const put = (body: unknown) =>
  fetch(`${base}${CAPITAL_PLANS_ROUTE}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: a test asks its own local server

describe("who reads", () => {
  it("refuses a signed-out request", async () => {
    expect((await get()).status).toBe(401);
  });
  it("refuses a member the Store does not open for", async () => {
    who = MEMBER;
    const r = await get();
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("store_closed");
  });
  it("refuses an agent account, even an admin one", async () => {
    who = { ...ADMIN!, agent: true };
    expect((await get()).status).toBe(403);
  });
  it("refuses the connector, even for an admin", async () => {
    who = ADMIN;
    expect((await get({ "x-village-connector": "1" })).status).toBe(403);
  });
  it("an admin reads every row", async () => {
    who = ADMIN;
    const body = await (await get()).json();
    expect(body.plans.map((p: CapitalPlan) => p.id)).toEqual(["p1", "p2"]);
    expect(body.mayChange).toBe(true);
  });
  it("someone the Store opens for reads the Store's rows and no admins-only row", async () => {
    who = STEWARD;
    const body = await (await get()).json();
    expect(body.plans.map((p: CapitalPlan) => p.id)).toEqual(["p1"]);
    expect(body.mayChange).toBe(false);
  });
  it("a failed read says so", async () => {
    who = ADMIN;
    failRead = true;
    const r = await get();
    expect(r.status).toBe(500);
    expect((await r.json()).error).toBe("read_failed");
  });
});

describe("who changes, and how a save behaves", () => {
  it("refuses someone the Store opens for who holds neither admin nor role pay, and writes nothing", async () => {
    who = STEWARD;
    const before = JSON.stringify(stored);
    const r = await put({ revision: 3, plans: [] });
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("role_pay_required");
    expect(JSON.stringify(stored)).toBe(before);
  });
  it("the role pay holder saves, and the admins-only row they cannot see stays", async () => {
    who = TREASURER;
    const r = await put({ revision: 3, plans: [{ title: "Carrying costs, version 3", url: "https://docs.example.org/v3", audience: "store", note: "" }] });
    expect(r.status).toBe(200);
    const doc = readPlans(stored);
    expect(doc.revision).toBe(4);
    expect(doc.plans.map((p) => p.title)).toEqual(["Carrying costs, version 3", "Team pay"]);
    expect(doc.plans[0].updatedBy).toBe("Tam");
  });
  it("an unchanged row keeps its stamp; a changed row is stamped now", async () => {
    who = ADMIN;
    await put({ revision: 3, plans: [plan("p1", "store", "Build and carrying costs"), { ...plan("p2", "admins", "Team pay"), note: "Twelve months" }] });
    const doc = readPlans(stored);
    expect(doc.plans[0].updatedAt).toBe("2026-11-28T10:00:00.000Z");
    expect(doc.plans[1].updatedAt).toBe("2026-11-30T12:00:00.000Z");
    expect(doc.plans[1].updatedBy).toBe("Ada");
  });
  it("refuses a save on a list somebody changed since", async () => {
    who = ADMIN;
    expect((await put({ revision: 2, plans: [] })).status).toBe(409);
  });
  it("refuses a link that is not https, and writes nothing", async () => {
    who = ADMIN;
    for (const url of ["http://docs.example.org/x", "javascript:alert(1)", "https://", "ftp://example.org"]) {
      const r = await put({ revision: 3, plans: [{ title: "X", url, audience: "store", note: "" }] });
      expect(r.status).toBe(400);
    }
    expect(readPlans(stored).revision).toBe(3);
  });
  it("refuses an audience that does not exist, so no investor audience can be sent", async () => {
    who = ADMIN;
    expect((await put({ revision: 3, plans: [{ title: "X", url: "https://docs.example.org/x", audience: "investors", note: "" }] })).status).toBe(400);
  });
  it("the admin record names the plan by title and never its link", async () => {
    who = ADMIN;
    await put({ revision: 3, plans: [{ title: "Permit tracker", url: "https://docs.example.org/secret-path", audience: "store", note: "" }] });
    const said = JSON.stringify(records);
    expect(said).toContain("added: Permit tracker");
    expect(said).toContain("taken out: Build and carrying costs");
    expect(said).not.toContain("docs.example.org");
  });
});

describe("the contract", () => {
  it("an investor-shaped reader (the Store closed, not an admin) sees no row of any audience", () => {
    for (const a of ["store", "admins"] as const) expect(mayRead(a, { isAdmin: false, storeOpens: false })).toBe(false);
  });
  it("https only", () => {
    expect(isHttps("https://docs.example.org/d/abc?x=1")).toBe(true);
    expect(isHttps("https://localhost")).toBe(false);
    expect(isHttps("https://a.b c")).toBe(false);
  });
  it("a stored row out of shape is left out, never guessed", () => {
    expect(readPlans({ plans: [{ id: "x" }, plan("ok", "store")], revision: 1 }).plans.map((p) => p.id)).toEqual(["ok"]);
    expect(readPlans(null)).toEqual({ plans: [], revision: 0 });
  });
  it("the same row twice is refused", () => {
    const r = cleanPlans([plan("p1", "store"), plan("p1", "store")], [plan("p1", "store")], { name: "A", now: "t", newId: () => "n" });
    expect(r.ok).toBe(false);
  });
});
