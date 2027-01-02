/**
 * `GET /api/admin/road`: the road to launch as one list. READ-ONLY.
 *
 * The view is `roadView` (server/lib/roadView.ts), which is pure. This file is
 * the reading, and each fact comes from where its own page already reads it:
 *
 *   the launch rows     `launchStatus`, the launch page's own read
 *   the seeds           `setupGameMap`, the setup game's own read
 *   the module needs    `MODULES`, with the lifecycle each module has now
 *   the launch facts    `readLaunchFacts`, what the launch label is built from
 *   the stone facts     the pre-flight card, built from the same launch rows
 *
 * The launch rows are read ONCE and handed to the pre-flight card, so the card
 * and the stones cannot disagree about a row within one answer.
 *
 * It writes nothing, takes no lock and opens no ballot. `?lang=es` answers the
 * server's own sentences in Spanish. Whoever `isAdmin` lets read the launch
 * page may read it, which is the same door `/api/admin/launch` has.
 *
 * Registered from server/routes/launchPreflight.ts, whose deps it shares, so
 * server/index.ts does not grow.
 */
import { contributionRows, readNone } from "../repos/launchContributions";
import type { Express, Request } from "express";
import type { AppDeps } from "../lib/appDeps";
import { MODULES } from "../../shared/modules";
import { carryLangFrom, type CarryLang } from "../lib/launchCarryChanges";
import { readLaunchFacts } from "../lib/launchFacts";
import { launchPreflight } from "../lib/launchPreflight";
import { effectiveLifecycle } from "../lib/modules";
import { cosignPhase, trustPhase } from "../lib/plantingRequests";
import { roadView, type RoadView } from "../lib/roadView";
import { measureSetup } from "../../shared/setupMeasure";
import { readStoredBrand } from "./brandPreview";
import { preflightFacts, type PreflightDeps } from "./launchPreflight";
import { liveHandleReader, setupGameMap } from "./setupGame";

/** What the road reads about the person reading it. Optional, so a caller with no request reads the village alone. */
export type RoadPersonDeps = Partial<Pick<AppDeps, "authedUser" | "capabilityCtx">> & { commitmentName?: () => string };

/** The member rung is the test the budgets read with (server/routes/budgets.ts, `member`). */
async function youOf(deps: RoadPersonDeps, req: Request | null): Promise<{ member: boolean; commitment: string } | null> {
  if (!req || !deps.authedUser || !deps.capabilityCtx) return null;
  const user = await deps.authedUser(req);
  if (!user) return null;
  const ctx = await deps.capabilityCtx(user);
  const needed = ctx.stageIndexOf("member");
  return { member: needed >= 0 && ctx.stageIndex >= needed, commitment: deps.commitmentName?.() || "membership agreement" };
}

/** The whole view, read now. */
export async function readRoad(deps: PreflightDeps & RoadPersonDeps, lang: CarryLang = "en", req: Request | null = null): Promise<RoadView> {
  const pool = deps.getPool();
  const [facts, status, phase, trust, stored, listed, none] = await Promise.all([readLaunchFacts(pool), deps.launchStatus(), cosignPhase(pool), trustPhase(pool), readStoredBrand(pool), contributionRows(pool), readNone(pool)]);
  const pre = await preflightFacts(deps, status);
  return roadView(
    {
      facts,
      rows: status.items,
      map: setupGameMap("", phase, liveHandleReader, (id) => effectiveLifecycle(id), trust),
      modules: MODULES.map((m) => ({ id: m.id, name: m.name, lifecycle: effectiveLifecycle(m.id), setupNeeds: m.setupNeeds })),
      preflight: launchPreflight(pre, lang),
      you: await youOf(deps, req),
      // Make this yours, by the wizard's own measure of the stored brand: one progress on the road (item 40).
      wizard: measureSetup(stored.readable ? stored.document : null),
      honour: { lines: listed.length, none: none !== null },
    },
    lang,
  );
}

export function register(app: Express, deps: PreflightDeps & RoadPersonDeps): void {
  app.get("/api/admin/road", async (req, res) => {
    if (!(await deps.isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    res.json(await readRoad(deps, carryLangFrom(req.query.lang), req));
  });
}
