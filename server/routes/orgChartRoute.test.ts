/**
 * THE HALL'S ORG CHART (routes/orgChartRoute.ts): the map's own payload at an address no module closes, for an admin or
 * a holder of one of the chart's powers, and a refusal for everyone else that never reaches the map's function.
 */
import { describe, expect, it, vi } from "vitest";
import { ORG_CHART_POWERS, mayReadOrgChart, register } from "./orgChartRoute";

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
