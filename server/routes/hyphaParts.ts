/**
 * WHAT HYPHA DOES FOR THIS VILLAGE, on one line each.
 *
 *   GET /api/admin/hypha/parts    every part's choice, and what it still waits for
 *
 * Registered above the module's own gate: a village chooses its parts before it
 * switches the module on. It reads settings and the village's own tables, never Base.
 */
import type { Express } from "express";
import { spaceSlugOf } from "../../shared/hyphaPeople";
import type { HyphaParts } from "../../shared/hyphaParts";
import type { AppDeps } from "../lib/appDeps";
import { hyphaParts } from "../lib/hypha/parts";
import { effectiveLifecycle } from "../lib/modules";
import { stringVar } from "../lib/variables";

type Deps = Pick<AppDeps, "getPool" | "isAdmin" | "mayStillSee">;

export function register(app: Express, deps: Deps): void {
  const { getPool, isAdmin, mayStillSee } = deps;
  app.get("/api/admin/hypha/parts", async (req, res) => {
    if (!(await isAdmin(req)) && !(await mayStillSee(req, "token.mint"))) return res.status(401).json({ error: "auth_required" });
    const at = effectiveLifecycle("hypha");
    const view: HyphaParts = {
      moduleOn: at !== "off",
      open: at === "members" || at === "public",
      spaceSlug: spaceSlugOf(stringVar("hypha.org_url").trim()),
      parts: await hyphaParts(getPool()),
    };
    res.json(view);
  });
}
