/**
 * Onboarding routes: `/api/onboarding/**`, the onboarding path in the village's own phases.
 *
 *   GET   /api/onboarding/me                         the paths the member is part of
 *   POST  /api/onboarding/paths/:id/items/:key/done   tick a step they may tick
 *   POST  /api/onboarding/paths/:id/checkins/:day     the holder files a check-in on a day the village set
 *   GET   /api/admin/onboarding-path                  the village's own list (an admin reads)
 *   PUT   /api/admin/onboarding-path                  save it (the power to fill roles)
 *
 * Every door needs a signed-in member. A check-in is served only to the holder,
 * the buddy and the holder of the village's onboarding role (server/lib/onboarding.ts);
 * anybody else, an admin included, is answered as if the path did not exist.
 */
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { AppDeps } from "../lib/appDeps";
import { readVillageDoc, standingStep } from "../../shared/onboardingPath";
import type { FirstDaysStep } from "../../shared/yourPath";
import { readConfigDocument, writeConfigDocument } from "../repos/appConfigDocs";
import { VILLAGE_DOC_KEY, hasOpenOnboardingItems, dayIn, fileCheckin, servePaths, tick, type OnboardingEnv, type ServedPath } from "../lib/onboarding";
import { roleHasCompanion } from "../lib/companions";
import { stringVar } from "../lib/variables";
import { providePathFacts } from "../lib/pathFacts";
import { refuse, refuseWith } from "../lib/refuse";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "overLimit" | "isAdmin" | "guardCapability"> & { village: () => { timeZone: string } };

const consentedBy = () => {
  const scope = stringVar("companions.role_ids");
  return (orgRoleId: string) => roleHasCompanion(scope, orgRoleId);
};

/** For the Trail: re-exported so server/index.ts reaches it on its one exempt import line for this module. */
export async function onboardingOpenFor(pool: Pool, userId: string): Promise<boolean> {
  return hasOpenOnboardingItems(pool, userId, consentedBy());
}

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, overLimit, village, isAdmin, guardCapability } = deps;
  const env = (): OnboardingEnv => ({ db: getPool(), today: dayIn(new Date(), village().timeZone || "UTC"), consented: consentedBy() });

  // The path's "first days" step (server/lib/pathFacts.ts): the one the days stand on, whoever walks it (`standingStep`),
  // and under a step of ours the holder's own next one.
  type Item = ServedPath["items"][number];
  const theirs = (i: Item) => i.mayTick;
  providePathFacts("onboarding", async (userId) => {
    const mine = (await servePaths(env(), userId)).filter((p) => p.mine).sort((a, b) => a.openedOn.localeCompare(b.openedOn));
    const open = mine.find((p) => standingStep(p.items, p.day, theirs)) ?? mine[mine.length - 1];
    if (!open) return { onboarding: null };
    const dayOn = (n: number) => new Date(Date.parse(`${open.openedOn.slice(0, 10)}T00:00:00Z`) + Math.max(0, n - 1) * 86_400_000).toISOString().slice(0, 10);
    const said = (i: Item | null): FirstDaysStep | null => (i ? { title: i.title, dueOn: dayOn(i.dueDay), day: i.dueDay, ...(theirs(i) ? {} : { with: i.ownerName }) } : null);
    const next = standingStep(open.items, open.day, theirs);
    const then = next && !theirs(next) ? standingStep(open.items.filter(theirs), open.day, theirs) : null;
    return { onboarding: { title: open.title, dueOn: open.dueOn, next: said(next), then: said(then) } };
  });

  const member = async (req: Request, res: Response): Promise<string | null> => {
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required", message: "Sign in first" });
      return null;
    }
    return String(user.id);
  };

  app.get("/api/onboarding/me", async (req, res) => {
    const me = await member(req, res);
    if (!me) return;
    res.json({ paths: await servePaths(env(), me) });
  });

  app.post("/api/onboarding/paths/:id/items/:key/done", async (req, res) => {
    const me = await member(req, res);
    if (!me) return;
    if (await overLimit(`onboarding-tick:${me}`, 60, 60 * 60 * 1000)) return void refuse(res, 429, "onboarding.slowDownLittleTryAgain", "Slow down a little and try again.");
    const r = await tick(env(), me, String(req.params.id), String(req.params.key));
    if (!r.ok) return void refuseWith(res, r.status, r);
    res.json({ ok: true, paths: await servePaths(env(), me) });
  });

  app.post("/api/onboarding/paths/:id/checkins/:day", async (req, res) => {
    const me = await member(req, res);
    if (!me) return;
    if (await overLimit(`onboarding-checkin:${me}`, 20, 60 * 60 * 1000)) return void refuse(res, 429, "onboarding.slowDownLittleTryAgain", "Slow down a little and try again.");
    const r = await fileCheckin(env(), me, String(req.params.id), Number(req.params.day), req.body);
    if (!r.ok) return void refuseWith(res, r.status, r);
    res.json({ ok: true, paths: await servePaths(env(), me) });
  });

  // The village's own path text lives in one document; this is the door an admin edits it through.
  app.get("/api/admin/onboarding-path", async (req, res) => {
    if (!(await isAdmin(req))) return void res.status(401).json({ error: "auth_required", message: "Sign in as an admin to see the onboarding path." });
    res.json({ doc: (await readConfigDocument(getPool(), VILLAGE_DOC_KEY)) ?? { items: [], circles: {}, owners: {} } });
  });

  app.put("/api/admin/onboarding-path", async (req, res) => {
    if (!(await guardCapability(req, res, "org.seat"))) return;
    const read = readVillageDoc(req.body?.doc);
    if (!read.ok) return void res.status(400).json({ error: read.error });
    await writeConfigDocument(getPool(), VILLAGE_DOC_KEY, read.doc);
    res.json({ success: true, doc: read.doc });
  });
}
