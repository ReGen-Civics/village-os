/**
 * THE COUNTDOWN, AND THE DRY RUN.
 *
 *   GET  /api/governance/ballots/:id/landing     when it lands, and what it will write
 *   POST /api/game/mechanics/proposals/dry-run   what a change set would do
 *
 * ── WHERE THE VETO ITSELF LIVES ───────────────────────────────────────────
 *
 * `server/routes/governanceVetoes.ts`, and there is exactly one of them. This
 * module shipped a second veto route, written before the steward-veto lane
 * landed, and two routes on one path means the second one never runs and the
 * record it would have written never appears. What survived the merge is the
 * one that keeps the per-steward record, the reason, the redaction and the
 * council count. It asks this file's neighbour `vetoWindowOn` for the instant
 * and calls `recordVeto` to stop the landing, so the arithmetic stays in
 * `server/lib/applyDue.ts` and the record stays in `server/lib/stewardship.ts`.
 *
 * ── THE DRY RUN SHARES THE EXECUTOR'S VALIDATOR ────────────────────────────
 *
 * `dryRunProposal` calls the same phase 1 `applyChangeSet` calls. A preview
 * with its own reading of the rules would let a village vote on a yes and get a
 * no three days later with the vote already spent. Nothing here writes: the
 * ledger writer and the cache reload handed to the validator are no-ops,
 * because phase 1 never calls them and a dry run that could is a way to change
 * the world by asking a question.
 *
 * MOUNTED BEHIND requireModule("governance") for the /api/governance prefix,
 * which server/index.ts installs before this module's register() is called.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { numberVar, boolVar } from "../lib/variables";
import { changeSetOf, isOverride, landingRow, vetoWindowOn, type LandingRow } from "../lib/applyDue";
import { ballotById } from "../lib/ballots";
import { notYetInEffectFor } from "../lib/atCloseLanding";
import { activeClock } from "../lib/gratitude-cycles";
import { dryRunProposal } from "../lib/proposalDryRun";
import { changeSetSnapsToBoundary, elementsFor, type ChangesetDeps } from "../lib/changeset";
import { CHANGE_SET_CAP_KEY, changeSetCapFrom } from "../lib/mechanics";
import { pricePreview } from "../lib/changeSetPriceNow";
import { stewardsSeated, subjectIsVetoable } from "../lib/stewardship";
import { hasCapability } from "../../shared/capabilities";
import { countdownSentence, vetoHoursFrom } from "../../shared/governanceKinds";
import { refuse } from "../lib/refuse";

type Deps = Pick<AppDeps, "authedUser" | "capabilityCtx" | "mayAct" | "getPool" | "members" | "firstName" | "notify">;

export function register(app: Express, deps: Deps): void {
  const { authedUser, capabilityCtx, getPool } = deps;

  /** Phase 1 needs a pool and nothing else. The rest are honestly inert here. */
  const previewDeps = (): ChangesetDeps => ({
    pool: getPool(),
    recordMechanicsChange: async () => {},
    reloadCaches: async () => {},
    sharedPasswordPosture: () => false,
  });

  /** Would this reader's veto stop this decision now? The veto route's own limits, asked before anybody is offered the button. */
  async function mayStop(user: { id: string } | null, seated: ReadonlyArray<{ userId: string }>, row: LandingRow): Promise<boolean> {
    if (!user || row.vetoedAt || row.vetoLocked || !seated.some((h) => h.userId === user.id)) return false;
    const b = await ballotById(getPool(), row.ballotId);
    if (!b || b.status !== "passed" || !hasCapability("steward.veto", await capabilityCtx(user))) return false;
    if (!(await vetoWindowOn(getPool(), b.id)).open || (await isOverride(getPool(), b.subjectType, b.subjectRef))) return false;
    return (await subjectIsVetoable(getPool(), b, (await changeSetOf(getPool(), b)) as Array<{ key?: unknown }>)).vetoable;
  }

  /**
   * The countdown, and the trail. One read, so a page never has to ask four
   * tables what one decision did.
   */
  app.get("/api/governance/ballots/:id/landing", async (req, res) => {
    const row = await landingRow(getPool(), req.params.id);
    if (!row) return refuse(res, 404, "common.notFound", "Not found");
    const seated = (await stewardsSeated(getPool())).filter((h) => !h.lapsed);
    res.json({
      landsAt: row.landsAt ? row.landsAt.toISOString() : null,
      vetoClosesAt: row.landsAt ? row.landsAt.toISOString() : null,
      landingStatus: row.landingStatus,
      timing: row.timing,
      vetoedAt: row.vetoedAt ? row.vetoedAt.toISOString() : null,
      vetoedBy: row.vetoedBy,
      vetoReason: row.vetoReason,
      /** People and weight are shown together everywhere; here it is people. */
      stewardsSeated: seated.length,
      vetoHours: vetoHoursFrom(numberVar("governance.veto_hours")),
      stewardCouncil: boolVar("governance.steward_council"),
      // Rye, 2026-09-14: one countdown, the village's and the stewards' at once.
      vetoLocked: row.vetoLocked,
      lockedByConsent: row.lockedByConsent,
      countdownSentence: countdownSentence(row.lockedByConsent ? 2 : row.vetoLocked ? 1 : 0),
      mayStop: await mayStop((await authedUser(req)) ?? null, seated, row),
      // A carried decision whose landing failed, in plain words, or null.
      notYetInEffect: await notYetInEffectFor(getPool(), row),
      elements: await elementsFor(getPool(), req.params.id),
    });
  });

  app.post("/api/game/mechanics/proposals/dry-run", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const changes = Array.isArray(req.body?.changeSet) ? req.body.changeSet : [];
    if (changes.length === 0) return refuse(res, 400, "governance.dryRunNeedsLeastOne", "A dry run needs at least one change to read");
    const cap = changeSetCapFrom(numberVar(CHANGE_SET_CAP_KEY));
    if (changes.length > cap) {
      return refuse(res, 400, "governance.proposalCarriesMostChangesVillage", "A proposal carries at most {cap} changes in this village", { cap });
    }
    const days = Math.max(1, Math.min(90, Number(numberVar("governance.vote_days")) || 7));
    const closesAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const out = await dryRunProposal(previewDeps(), {
      changes,
      timing: req.body?.timing,
      closesAt,
      vetoHours: vetoHoursFrom(numberVar("governance.veto_hours")),
      nextBoundaryAfter: (after: Date) => activeClock().nextBoundaryAfter(after),
      snapsToBoundary: (set) => changeSetSnapsToBoundary(set as any[]),
    });
    // What it would be voted at now, and which change sets that bar (change
    // requests, Rye 2026-11-06). The same function the open-ballot route
    // prices with, so the preview is the price.
    res.json({ ...out, price: pricePreview(changes), closesAt: closesAt.toISOString(), preview: true });
  });
}
