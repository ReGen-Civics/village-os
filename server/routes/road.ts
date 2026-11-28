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
import type { Express } from "express";
import { MODULES } from "../../shared/modules";
import { carryLangFrom, type CarryLang } from "../lib/launchCarryChanges";
import { readLaunchFacts } from "../lib/launchFacts";
import { launchPreflight } from "../lib/launchPreflight";
import { effectiveLifecycle } from "../lib/modules";
import { cosignPhase } from "../lib/plantingRequests";
import { roadView, type RoadView } from "../lib/roadView";
import { preflightFacts, type PreflightDeps } from "./launchPreflight";
import { liveHandleReader, setupGameMap } from "./setupGame";

/** The whole view, read now. */
export async function readRoad(deps: PreflightDeps, lang: CarryLang = "en"): Promise<RoadView> {
  const pool = deps.getPool();
  const [facts, status, phase] = await Promise.all([readLaunchFacts(pool), deps.launchStatus(), cosignPhase(pool)]);
  const pre = await preflightFacts(deps, status);
  return roadView(
    {
      facts,
      rows: status.items,
      map: setupGameMap("", phase, liveHandleReader, (id) => effectiveLifecycle(id)),
      modules: MODULES.map((m) => ({ id: m.id, name: m.name, lifecycle: effectiveLifecycle(m.id), setupNeeds: m.setupNeeds })),
      preflight: launchPreflight(pre, lang),
    },
    lang,
  );
}

export function register(app: Express, deps: PreflightDeps): void {
  app.get("/api/admin/road", async (req, res) => {
    if (!(await deps.isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    res.json(await readRoad(deps, carryLangFrom(req.query.lang)));
  });
}
