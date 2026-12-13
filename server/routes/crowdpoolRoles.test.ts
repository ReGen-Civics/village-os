/**
 * The steward's doors into the one role system for the crowdpool (server/routes/crowdpoolRoles.ts), held to their
 * rules: the module, the gate, the body, and what each door hands back. The reads and the write are handed in, so
 * this file needs no database; the real ones are tested over a scratch schema in server/lib/crowdpoolRoles.test.ts.
 * Every name is fake.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CrowdpoolRoleMark, CrowdpoolRoleSeat } from "../lib/crowdpoolRoles";
import { MANAGE, registerCrowdpoolRoleRoutes, ROLE_MARK_ROUTES } from "./crowdpoolRoles";

const POOL = { fake: "pool" } as any;

function harness() {
  const state = {
    moduleOn: true,
    steward: true,
    asked: [] as string[],
    marked: [] as Array<[string, boolean]>,
    roles: [] as CrowdpoolRoleMark[],
    seats: [] as CrowdpoolRoleSeat[],
    seatsAskedFor: [] as string[],
  };
  const app = express();
  app.use(express.json());
  registerCrowdpoolRoleRoutes(app, {
    getPool: () => POOL,
    moduleOn: () => state.moduleOn,
    guardCapability: async (_req, res, cap) => {
      state.asked.push(String(cap));
      if (state.steward) return true;
      res.status(403).json({ error: "forbidden" });
      return false;
    },
    marks: async () => state.roles,
    mark: async (pool, roleId, on) => {
      expect(pool).toBe(POOL);
      state.marked.push([roleId, on]);
      const r = state.roles.find((x) => x.roleId === roleId);
      if (!r) return false;
      r.listed = on;
      r.inLibrary = on && r.roleListed;
      return true;
    },
    seatsOfOffer: async (_pool, offerId) => {
      state.seatsAskedFor.push(offerId);
      return state.seats;
    },
  });
  let server: http.Server;
  let base = "";
  const start = async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const a = server.address();
    if (!a || typeof a === "string") throw new Error("no port");
    base = `http://127.0.0.1:${a.port}`;
  };
  const stop = () => new Promise<void>((resolve) => server?.close(() => resolve()));
  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`${base}${url}`, { // module-review-ok: this suite's own loopback server, not an outbound call
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
  };
  return { state, start, stop, call };
}

const role = (roleId: string, over: Partial<CrowdpoolRoleMark> = {}): CrowdpoolRoleMark => ({
  roleId,
  name: roleId,
  circleId: null,
  listed: false,
  roleListed: true,
  comingSoon: false,
  inLibrary: false,
  ...over,
});

describe("the steward's role mark and seats read (server/routes/crowdpoolRoles.ts)", () => {
  const h = harness();
  beforeAll(h.start);
  afterAll(h.stop);
  beforeEach(() => {
    h.state.moduleOn = true;
    h.state.steward = true;
    h.state.asked = [];
    h.state.marked = [];
    h.state.roles = [role("role-water"), role("role-hidden", { roleListed: false })];
    h.state.seats = [];
    h.state.seatsAskedFor = [];
  });

  it("asks the one gate for crowdpool.manage, the power the crowdpool's other steward doors ask", async () => {
    expect(MANAGE).toBe("crowdpool.manage");
    await h.call("GET", ROLE_MARK_ROUTES.list);
    await h.call("PUT", "/api/admin/crowdpool/roles/role-water", { listed: true });
    await h.call("GET", "/api/admin/crowdpool/offers/offer-1/role-seats");
    expect(h.state.asked).toEqual(["crowdpool.manage", "crowdpool.manage", "crowdpool.manage"]);
  });

  it("refuses anyone the gate refuses, and marks nothing", async () => {
    h.state.steward = false;
    expect((await h.call("GET", ROLE_MARK_ROUTES.list)).status).toBe(403);
    expect((await h.call("PUT", "/api/admin/crowdpool/roles/role-water", { listed: true })).status).toBe(403);
    expect((await h.call("GET", "/api/admin/crowdpool/offers/offer-1/role-seats")).status).toBe(403);
    expect(h.state.marked).toEqual([]);
    expect(h.state.seatsAskedFor).toEqual([]);
  });

  it("answers 404 on every door while the module is off, before the gate is asked", async () => {
    h.state.moduleOn = false;
    for (const [method, url] of [["GET", ROLE_MARK_ROUTES.list], ["PUT", "/api/admin/crowdpool/roles/role-water"], ["GET", "/api/admin/crowdpool/offers/offer-1/role-seats"]] as const) {
      const r = await h.call(method, url, method === "PUT" ? { listed: true } : undefined);
      expect(r.status, url).toBe(404);
      expect(r.body.error).toBe("module_off");
    }
    expect(h.state.asked).toEqual([]);
    expect(h.state.marked).toEqual([]);
  });

  it("marks and unmarks a role with { listed }, the shape E2E's stand-up calls, and says whether the library serves it", async () => {
    const on = await h.call("PUT", "/api/admin/crowdpool/roles/role-water", { listed: true });
    expect(on).toMatchObject({ status: 200, body: { roleId: "role-water", listed: true, inLibrary: true } });
    // Marked but unlisted: the library still leaves it out, and the answer says so.
    const hidden = await h.call("PUT", "/api/admin/crowdpool/roles/role-hidden", { listed: true });
    expect(hidden).toMatchObject({ status: 200, body: { listed: true, inLibrary: false } });
    const off = await h.call("PUT", "/api/admin/crowdpool/roles/role-water", { listed: false });
    expect(off).toMatchObject({ status: 200, body: { listed: false, inLibrary: false } });
    expect(h.state.marked).toEqual([["role-water", true], ["role-hidden", true], ["role-water", false]]);
  });

  it("takes only a true or false, and writes nothing on anything else", async () => {
    // The old word is refused too: there is one shape, `listed`.
    for (const body of [{}, { listed: "true" }, { listed: 1 }, { listed: null }, { crowdpooling: true }]) {
      const r = await h.call("PUT", "/api/admin/crowdpool/roles/role-water", body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.error).toBe("listed_boolean");
    }
    expect(h.state.marked).toEqual([]);
  });

  it("answers 404 for a role the village does not have, and 400 for an id no role could have", async () => {
    expect((await h.call("PUT", "/api/admin/crowdpool/roles/role-nowhere", { listed: true })).body).toMatchObject({ error: "no_such_role" });
    expect((await h.call("PUT", `/api/admin/crowdpool/roles/${"x".repeat(200)}`, { listed: true })).status).toBe(400);
    expect((await h.call("GET", `/api/admin/crowdpool/offers/${"x".repeat(200)}/role-seats`)).status).toBe(400);
  });

  it("lists the roles to mark as the lib reads them, and an offer's seats for the offer asked about", async () => {
    const list = await h.call("GET", ROLE_MARK_ROUTES.list);
    expect(list.body.roles.map((r: CrowdpoolRoleMark) => r.roleId)).toEqual(["role-water", "role-hidden"]);
    h.state.seats = [{ partId: "p1", roleId: "role-water", candidateUserId: "u-ana", applications: [{ id: "sa-1", status: "adopted", termEndsAt: null }], refusedRenewal: false }];
    const seats = await h.call("GET", "/api/admin/crowdpool/offers/offer-7/role-seats");
    expect(seats.body.seats).toEqual(h.state.seats);
    expect(h.state.seatsAskedFor).toEqual(["offer-7"]);
  });
});
