/**
 * THE HALL'S ORG CHART (routes/orgChartRoute.ts): the map's own payload at an address no module closes, for an admin or
 * a holder of one of the chart's powers, and a refusal for everyone else that never reaches the map's function.
 */
import { describe, expect, it, vi } from "vitest";
import { ORG_CHART_POWERS, chartActs, mayReadOrgChart, register, seatCandidates } from "./orgChartRoute";

const route = (deps: Parameters<typeof register>[1]) => {
  let handler: any = null;
  register({ get: (path: string, h: any) => { expect(path).toBe("/api/org/chart"); handler = h; } } as any, deps);
  return handler as (req: any, res: any) => Promise<unknown>;
};
const res = () => {
  const r: any = { statusCode: 200, body: null };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: unknown) => { r.body = b; return r; };
  return r;
};

describe("who may read the Hall's org chart", () => {
  it("names exactly the powers that decide the structure, seat people and give powers", () => {
    expect([...ORG_CHART_POWERS].sort()).toEqual(["org.decide", "org.seat", "power.assign"]);
  });

  it("lets an admin and a holder of any one of those powers in, and nobody else", async () => {
    const no = { ok: false };
    expect(await mayReadOrgChart({} as any, { isAdmin: async () => true, mayAct: async () => no })).toBe(true);
    for (const cap of ORG_CHART_POWERS) {
      expect(await mayReadOrgChart({} as any, { isAdmin: async () => false, mayAct: async (_r, c) => ({ ok: c === cap }) }), cap).toBe(true);
    }
    expect(await mayReadOrgChart({} as any, { isAdmin: async () => false, mayAct: async () => no })).toBe(false);
  });

  it("serves the map's own function to a reader it lets in, and refuses anyone else before that function runs", async () => {
    const powerChart = vi.fn(async (_req: any, r: any) => r.json({ circles: [] }));
    const open = route({ powerChart, isAdmin: async () => false, mayAct: async (_r, c) => ({ ok: c === "org.seat" }) });
    const ok = res();
    await open({}, ok);
    expect(powerChart).toHaveBeenCalledTimes(1);
    expect(ok.body).toEqual({ circles: [] });

    const shut = route({ powerChart, isAdmin: async () => false, mayAct: async () => ({ ok: false }) });
    const refused = res();
    await shut({}, refused);
    expect(refused.statusCode).toBe(401);
    expect(powerChart).toHaveBeenCalledTimes(1);
  });
});

describe("the role card's acts, by the power each route asks", () => {
  it("asks org.seat for seating and power.assign for power groups, and nothing else", async () => {
    const asked: string[] = [];
    const acts = await chartActs({} as any, { isAdmin: async () => false, mayAct: async (_r, c) => { asked.push(c); return { ok: c === "power.assign" }; } });
    expect(acts).toEqual({ maySeat: false, mayAssignPower: true, seesRoster: false });
    expect(asked.sort()).toEqual(["org.seat", "power.assign"]);
  });

  it("gives the roster only to a seater who reads it today: an admin, as GET /api/admin/players and /api/org's editing tier do", async () => {
    const seat = async (_r: any, c: string) => ({ ok: c === "org.seat" });
    expect((await chartActs({} as any, { isAdmin: async () => false, mayAct: seat })).seesRoster).toBe(false);
    expect((await chartActs({} as any, { isAdmin: async () => true, mayAct: seat })).seesRoster).toBe(true);
    // An admin the gate refuses org.seat (a key the village holds) seats nobody, so reads no roster here either.
    expect((await chartActs({} as any, { isAdmin: async () => true, mayAct: async () => ({ ok: false }) })).seesRoster).toBe(false);
  });

  it("is held to today's reads by the routes that give them: both ask for an admin and nothing else", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const players = fs.readFileSync(path.resolve(__dirname, "./players.ts"), "utf8");
    expect(players).toMatch(/app\.get\("\/api\/admin\/players", async \(req, res\) => \{\s*if \(!\(await isAdmin\(req\)\)\) return res\.status\(401\)/);
    const index = fs.readFileSync(path.resolve(__dirname, "../index.ts"), "utf8");
    expect(index).toMatch(/editing: admin, terms:/);
  });

  it("hands the roster by id and name, sorted, and only with seesRoster", () => {
    const people = [{ id: 2, name: "Ruth", email: "r@example.org" }, { id: 1, name: "Ana" }, { id: 3, name: "" }];
    expect(seatCandidates({ maySeat: true, mayAssignPower: true, seesRoster: false }, people)).toBeUndefined();
    expect(seatCandidates({ maySeat: true, mayAssignPower: false, seesRoster: true }, people)).toEqual([
      { id: "1", name: "Ana" }, { id: "3", name: "Member" }, { id: "2", name: "Ruth" },
    ]);
  });
});

describe("the Hall's chart shows exactly what the map shows, tier for tier", () => {
  // The coordinator, 2 Dec 2026: /api/org/chart applies exactly /api/map's privacy. The proof is that it IS /api/map's
  // function: what a reader gets here is what that same reader gets there, names or no names.
  const mapPayload = async (req: any, res: any) =>
    res.json(req.viewPeople ? { roles: [{ id: "r", holders: [{ name: "Luis" }] }] } : { roles: [{ id: "r", holders: [] }] });
  const read = async (handler: (req: any, res: any) => Promise<unknown>, req: any) => {
    const r = res();
    await handler(req, r);
    return r.body;
  };

  it("gives a seater without map.viewPeople the same payload, names redacted, as /api/map gives them", async () => {
    const chart = route({ powerChart: mapPayload, isAdmin: async () => false, mayAct: async (_r, c) => ({ ok: c === "org.seat" }) });
    const reader = { viewPeople: false };
    expect(await read(chart, reader)).toEqual(await read(mapPayload, reader));
    expect(JSON.stringify(await read(chart, reader))).not.toContain("Luis");
  });

  it("and a reader with map.viewPeople the same names /api/map gives them, no more", async () => {
    const chart = route({ powerChart: mapPayload, isAdmin: async () => true, mayAct: async () => ({ ok: false }) });
    const reader = { viewPeople: true };
    expect(await read(chart, reader)).toEqual(await read(mapPayload, reader));
  });

  it("is mounted on the very function /api/map is mounted on", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(path.resolve(__dirname, "../index.ts"), "utf8");
    expect(src).toMatch(/app\.get\("\/api\/map", powerChart\);/);
    expect(src).toMatch(/registerOrgChartRoute\(app, \{ powerChart,/);
    // And nothing else answers /api/map.
    expect(src.match(/app\.get\("\/api\/map"/g)?.length).toBe(1);
  });
});
