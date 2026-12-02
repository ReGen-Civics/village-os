/**
 * THE HALL'S ORG CHART READS THE MAP'S PICTURE (the lead, 2 Dec 2026: one org chart for the Hall and the Map, "as good
 * or better than the one in the Map (and they should be the same)").
 *
 *   GET /api/org/chart   the very payload GET /api/map serves, from the very same function
 *
 * WHY A SECOND ADDRESS FOR ONE PAYLOAD. `/api/map` sits behind `requireModule("map")`, so a village that does not run
 * the map would have a Hall with no org chart. This address is outside that prefix, and it asks for more than the map
 * does in return: a signed-in admin, or a person the one capability gate lets decide the structure, seat people or give
 * powers (`org.decide`, `org.seat`, `power.assign`), which are the people the Hall's chart is for. What the payload then
 * shows is the map's own decision, tier for tier, because it is the map's own function: this file adds no field.
 */
import type express from "express";
import type { Capability } from "../../shared/capabilities";

/** The powers the Hall's chart is for, beside the admin. */
export const ORG_CHART_POWERS: readonly Capability[] = ["org.decide", "org.seat", "power.assign"];

export interface OrgChartRouteDeps {
  /** The map's own handler (server/index.ts), served unchanged. */
  powerChart: (req: express.Request, res: express.Response) => Promise<unknown>;
  isAdmin: (req: express.Request) => Promise<boolean>;
  /** The one capability gate's verdict for this caller (server/index.ts `mayAct`). */
  mayAct: (req: express.Request, cap: Capability) => Promise<{ ok: boolean }>;
}

/** Whether this caller may read the Hall's chart: an admin, or a holder of one of its powers. */
export async function mayReadOrgChart(req: express.Request, deps: Pick<OrgChartRouteDeps, "isAdmin" | "mayAct">): Promise<boolean> {
  if (await deps.isAdmin(req)) return true;
  for (const cap of ORG_CHART_POWERS) if ((await deps.mayAct(req, cap)).ok) return true;
  return false;
}

export function register(app: express.Express, deps: OrgChartRouteDeps): void {
  app.get("/api/org/chart", async (req, res) => {
    if (!(await mayReadOrgChart(req, deps))) return res.status(401).json({ error: "auth_required", message: "The org chart is for the people who keep the village's structure" });
    return deps.powerChart(req, res);
  });
}
