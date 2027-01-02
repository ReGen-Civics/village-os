/**
 * WHERE EACH TOKEN LIVES, and the daily look at Hypha (0480). The rules are in
 * server/lib/hypha/homeMoves.ts and watch.ts; this file says who may open which door.
 *
 *   POST /api/hypha/bridge/tokens/:slug/send-on                a member stops keeping theirs here
 *   GET  /api/admin/hypha/homes                                every token's home, and what the last look found
 *   GET  /api/admin/hypha/homes/:slug/preview?to=              what choosing a home would do, people and amounts
 *   POST /api/admin/hypha/homes/:slug                          choose it, and tell whoever holds the token
 *   POST /api/admin/hypha/homes/:slug/send-on                  send one member's on, for them
 *   POST /api/admin/hypha/watch/run                            look at Hypha now
 *   job  hypha-watch                                           looks once a day while anything is linked
 *
 * Registered above the module's own gate, like the bridge: a token's home can be
 * set back to the village with the module off. Writing needs `token.mint`.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { recordEvent } from "../lib/events";
import { createBridgeChain } from "../lib/hypha/bridgeChain";
import type { BridgeChain } from "../lib/hypha/bridgePort";
import type { BridgeCtx } from "../lib/hypha/bridge";
import { homeTeller, homesView, previewHome, sendOn, setHome, tellHolders } from "../lib/hypha/homeMoves";
import { hyphaServesMembersWhen } from "../lib/hypha/homes";
import { lookAtHypha, type WatchReport } from "../lib/hypha/watch";
import { createWatchChain, type WatchChain } from "../lib/hypha/watchChain";
import { tokenDef } from "../lib/ledger";
import { effectiveLifecycle } from "../lib/modules";
import { refuseWith } from "../lib/refuse";
import { registerJob } from "../lib/scheduler";
import { stringVar } from "../lib/variables";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "guardCapability" | "isAdmin" | "mayStillSee" | "members" | "notify" | "notifyAdmins"> & {
  /** A test hands in chains of its own. The server reads Base. */
  chain?: BridgeChain;
  watchChain?: WatchChain;
};

const DAY = 24 * 60 * 60 * 1000;

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, guardCapability, isAdmin, mayStillSee, members, notify, notifyAdmins } = deps;
  const chain = deps.chain ?? createBridgeChain(() => ({ proposals: stringVar("hypha.proposals_address"), spaceFactory: stringVar("hypha.space_factory_address") }));
  const watchChain = deps.watchChain ?? createWatchChain(() => ({ spaceFactory: stringVar("hypha.space_factory_address") }));
  const slugOf = (raw: unknown) => String(raw ?? "").trim().toLowerCase();

  // Preview is the admins' own look at a module, so it closes no member's door.
  const servesMembers = () => ["members", "public"].includes(effectiveLifecycle("hypha"));
  hyphaServesMembersWhen(servesMembers);
  const ctx = (): BridgeCtx => ({ pool: getPool(), chain, moduleOn: effectiveLifecycle("hypha") !== "off" });

  app.post("/api/hypha/bridge/tokens/:slug/send-on", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const out = await sendOn(ctx(), { slug: slugOf(req.params.slug), userId: String(user.id) });
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json({ success: true });
  });

  const mayLook = async (req: Request, res: Response): Promise<boolean> => {
    if ((await isAdmin(req)) || (await mayStillSee(req, "token.mint"))) return true;
    res.status(401).json({ error: "auth_required" });
    return false;
  };

  app.get("/api/admin/hypha/homes", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    res.json(await homesView(ctx(), async (id) => (await members.byId(id).catch(() => null))?.name ?? null));
  });

  app.get("/api/admin/hypha/homes/:slug/preview", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    const out = await previewHome(ctx(), slugOf(req.params.slug), req.query.to);
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json({ preview: out.preview });
  });

  /** The person behind a write, once the gate has let them through. Null means the answer has gone. */
  async function steward(req: Request, res: Response): Promise<string | null> {
    if (!(await guardCapability(req, res, "token.mint"))) return null;
    const user = await authedUser(req);
    if (user) return String(user.id);
    res.status(401).json({ error: "auth_required" });
    return null;
  }

  const note = (by: string | null, what: string, ref: string, type = "token") =>
    recordEvent(getPool(), { kind: "audit", text: `hypha-bridge:${what}`, actorUserId: by, entityType: type, entityRef: ref, audience: "admin" });

  app.post("/api/admin/hypha/homes/:slug", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const slug = slugOf(req.params.slug);
    const out = await setHome(ctx(), { slug, home: req.body?.home, confirm: req.body?.confirm });
    if (!out.ok) return refuseWith(res, out.status, out);
    await note(who, `home:${out.home}${out.started ? ":started" : ""}`, slug);
    // Whoever this misses is told by the bridge's job, which sends nobody's balance on untold.
    const told = await tellHolders({ pool: getPool(), tell: homeTeller(notify) }, slug);
    res.json({ success: true, home: out.home, started: out.started, startsAt: out.startsAt?.toISOString() ?? null, told });
  });

  app.post("/api/admin/hypha/homes/:slug/send-on", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const userId = String(req.body?.userId ?? "").trim();
    const slug = slugOf(req.params.slug);
    const out = await sendOn(ctx(), { slug, userId: (await members.byId(userId)) ? userId : "" });
    if (!out.ok) return refuseWith(res, out.status, out);
    await note(who, `sent-on:${slug}`, userId, "user");
    res.json({ success: true });
  });

  // ── The daily look ───────────────────────────────────────────────────────

  const look = (): Promise<WatchReport> => lookAtHypha({ pool: getPool(), chain: watchChain, chainId: () => chain.chainId() });

  /** A stopped token and a changed space are told to every admin, once for each time. */
  async function tell(report: WatchReport): Promise<void> {
    for (const s of report.stopped) {
      const name = tokenDef(s.slug)?.name ?? s.slug;
      await note(null, `stopped:${s.reason.slice(0, 400)}`, s.slug);
      await notifyAdmins("payments_alert", `${name} stopped crossing to Hypha, both ways. Someone needs to look`, `hypha-watch:${s.slug}:stopped:${Date.now()}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaTokenStopped", params: { name } } });
    }
    for (const s of report.spaces) {
      await note(null, `space-changed:${s.found.map((f) => `${f.code} ${f.detail}`.trim()).join(", ").slice(0, 400)}`, s.spaceId, "hypha_space");
      await notifyAdmins("payments_alert", "Something about your space on Hypha needs a look. The Hypha module's page says what", `hypha-watch:space:${s.spaceId}:${Date.now()}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaSpaceChanged", params: {} } });
    }
  }

  app.post("/api/admin/hypha/watch/run", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const report = await look();
    await tell(report);
    res.json({ success: true, looked: report.looked, silent: report.silent });
  });

  /** It changes one thing by itself: it stops a token whose contract is not what was linked. Runs whatever the module says. */
  registerJob("hypha-watch", DAY, async () => {
    const report = await look();
    await tell(report);
    if (!report.looked && !report.silent) return undefined;
    return `${report.looked} token(s) looked at, ${report.stopped.length} stopped, ${report.spaces.length} space(s) changed, ${report.silent} not read`;
  });
}
