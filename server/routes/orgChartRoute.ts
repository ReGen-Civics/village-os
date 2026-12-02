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

/**
 * THE ACTS A READER MAY TAKE ON THE CHART'S ROLE CARDS, asked of the one capability gate the routes behind them ask:
 * seating and unseating (`POST /api/admin/org/roles/:id/holders`, `DELETE /api/admin/org/seatings/:id`, `org.seat`) and
 * a role's power groups (`PUT /api/admin/org-roles/:id/power-groups`, `power.assign`). The card draws an act only when
 * this says yes, and the route asks again on every write. Absent reads as no.
 */
export interface ChartActs {
  maySeat: boolean;
  mayAssignPower: boolean;
  /**
   * The village's roster and the seating ids, which seating and unseating from the card need. NO NEW READ OF PEOPLE
   * (the coordinator, 2 Dec 2026): a reader gets them only where they can already read both today, and today both are
   * an admin's alone (`GET /api/admin/players` and `/api/org`'s editing tier ask `isAdmin`). So a seater who is not an
   * admin keeps exactly today's reads; widening that is the lead's decision, not this file's.
   */
  seesRoster: boolean;
}

export async function chartActs(req: express.Request, deps: Pick<OrgChartRouteDeps, "mayAct" | "isAdmin">): Promise<ChartActs> {
  const [seat, assign, admin] = await Promise.all([deps.mayAct(req, "org.seat"), deps.mayAct(req, "power.assign"), deps.isAdmin(req)]);
  return { maySeat: seat.ok, mayAssignPower: assign.ok, seesRoster: seat.ok && admin };
}

/** The people a seater may pick from, by id and name, only for a reader who already reads the roster. Never an email. */
export function seatCandidates(acts: ChartActs, members: ReadonlyArray<{ id: unknown; name?: unknown; status?: unknown }>): Array<{ id: string; name: string }> | undefined {
  if (!acts.seesRoster) return undefined;
  return members
    .filter((m) => m && m.id != null && String(m.status ?? "active") !== "left")
    .map((m) => ({ id: String(m.id), name: String(m.name ?? "").trim() || "Member" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
