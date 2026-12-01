/**
 * POST /api/admin/roles makes a power group, born empty, behind the door that gives a group its powers
 * (server/routes/powerGroupCreate.ts). Over real HTTP with an in-memory roles store and a pool that only records
 * the audit line, so no database is needed.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { groupWordsOf, newGroupOf, register } from "./powerGroupCreate";

describe("newGroupOf", () => {
  it("makes an id from the name and keeps the purpose as the group's own words", () => {
    const out = newGroupOf({ name: "  Comms  and joining ", purpose: "Looks after the village's email and its forms." }, []);
    expect(out).toEqual({ ok: true, group: { id: "comms-and-joining", name: "Comms and joining", purpose: "Looks after the village's email and its forms." } });
  });

  it("asks for a name, a purpose, and a name with letters in it", () => {
    expect(newGroupOf({ name: "x", purpose: "A purpose long enough." }, [])).toMatchObject({ ok: false, status: 400, body: { field: "name" } });
    expect(newGroupOf({ name: "Comms", purpose: "short" }, [])).toMatchObject({ ok: false, status: 400, body: { field: "purpose" } });
    expect(newGroupOf({ name: "!!!", purpose: "A purpose long enough." }, [])).toMatchObject({ ok: false, status: 400, body: { field: "name" } });
  });

  it("refuses the steward seat's name and a name the village already has", () => {
    expect(newGroupOf({ name: "Steward", purpose: "A purpose long enough." }, [])).toMatchObject({ ok: false, status: 409 });
    expect(newGroupOf({ name: "Treasury", purpose: "A purpose long enough." }, ["treasury"])).toMatchObject({ ok: false, status: 409 });
  });
});

describe("groupWordsOf", () => {
  const g = { id: "treasury", name: "Treasury", description: "Keeps the village's money." };
  it("changes only what was sent", () => {
    expect(groupWordsOf({ name: "Money keepers" }, g, [g])).toEqual({ ok: true, name: "Money keepers", purpose: "Keeps the village's money." });
    expect(groupWordsOf({ purpose: "Keeps the budget and the pay." }, g, [g])).toEqual({ ok: true, name: "Treasury", purpose: "Keeps the budget and the pay." });
  });
  it("refuses nothing sent, a short name, and another group's name", () => {
    expect(groupWordsOf({}, g, [g])).toMatchObject({ ok: false, status: 400 });
    expect(groupWordsOf({ name: "x" }, g, [g])).toMatchObject({ ok: false, status: 400, body: { field: "name" } });
    expect(groupWordsOf({ name: "deciders" }, g, [g, { id: "deciders", name: "Deciders" }])).toMatchObject({ ok: false, status: 409 });
  });
});

describe("POST /api/admin/roles", () => {
  let server: http.Server;
  let base = "";
  let rows: any[] = [];
  const audit: string[] = [];
  let who: { id: string; role: string } | null = null;
  let held: string[] = [];
  let holders: string[] = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    register(app, {
      authedUser: async () => who,
      capabilityCtx: async (u: any) => ({ stageIndex: 0, stageIndexOf: () => 0, roleCapabilities: held, isAdmin: u.role === "admin", villageHeld: [] }) as any,
      liveHoldersOf: async () => holders,
      getPool: () => ({ query: async (_sql: string, params: unknown[]) => { audit.push(String(params?.[2] ?? "")); return [[]]; } }) as any,
      rolesRepo: { all: () => rows.map((r) => ({ ...r })), insert: async (r: any) => { rows.push(r); }, replaceAll: async (next: any[]) => { rows = next; } },
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    base = `http://127.0.0.1:${addr.port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });
  beforeEach(() => {
    rows = [{ id: "treasury", name: "Treasury", capabilities: ["cash.pay"] }];
    audit.length = 0;
    who = null;
    held = [];
    holders = [];
  });

  const post = (body: unknown) =>
    fetch(`${base}/api/admin/roles`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: this suite's own loopback server, not an outbound call
  const GROUP = { name: "Comms and joining", purpose: "Looks after the village's email and its forms." };

  it("makes the group for an admin before anybody holds power.assign, empty, and records it", async () => {
    who = { id: "u-admin", role: "admin" };
    const res = await post(GROUP);
    expect(res.status).toBe(201);
    const made = rows.find((r) => r.id === "comms-and-joining");
    expect(made).toMatchObject({ name: "Comms and joining", description: GROUP.purpose, capabilities: [], seats: 1, isExample: false, grantsAdmin: false });
    expect(audit).toContain("role:created:comms-and-joining");
  });

  it("makes it for a holder of power.assign who is no admin", async () => {
    who = { id: "u-holder", role: "member" };
    held = ["power.assign"];
    holders = ["u-holder"];
    expect((await post(GROUP)).status).toBe(201);
  });

  it("control: refuses a signed-out caller, a member without the power, and an admin once somebody holds it", async () => {
    expect((await post(GROUP)).status).toBe(401);
    who = { id: "u-member", role: "member" };
    expect((await post(GROUP)).status).toBe(403);
    who = { id: "u-admin", role: "admin" };
    holders = ["u-holder"];
    expect((await post(GROUP)).status).toBe(403);
    expect(rows.map((r) => r.id)).toEqual(["treasury"]);
    expect(audit).toEqual([]);
  });

  it("refuses a duplicate and writes nothing", async () => {
    who = { id: "u-admin", role: "admin" };
    const res = await post({ name: "Treasury", purpose: "Another treasury, which should not exist." });
    expect(res.status).toBe(409);
    expect(rows).toHaveLength(1);
  });

  const put = (id: string, body: unknown) =>
    fetch(`${base}/api/admin/roles/${id}/words`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: this suite's own loopback server, not an outbound call

  it("renames a group, keeps its id, and records it", async () => {
    who = { id: "u-admin", role: "admin" };
    const res = await put("treasury", { name: "Money keepers" });
    expect(res.status).toBe(200);
    expect(rows.find((r) => r.id === "treasury")?.name).toBe("Money keepers");
    expect(audit).toContain("role:words:treasury:renamed");
  });

  it("control: refuses the Steward seat, a group that does not exist, and a member without the power", async () => {
    rows.push({ id: "steward", name: "Steward", capabilities: ["steward.veto"] });
    who = { id: "u-admin", role: "admin" };
    expect((await put("steward", { name: "Chiefs" })).status).toBe(409);
    expect((await put("nobody", { name: "Ghosts" })).status).toBe(404);
    who = { id: "u-member", role: "member" };
    expect((await put("treasury", { name: "Mine now" })).status).toBe(403);
    expect(rows.find((r) => r.id === "treasury")?.name).toBe("Treasury");
    expect(rows.find((r) => r.id === "steward")?.name).toBe("Steward");
  });
});
