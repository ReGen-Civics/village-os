/**
 * THE DOORS TO THE HYPHA BRIDGE (0479). The rules are in server/lib/hypha/bridge.ts
 * and bridgeVerify.ts; this file says who may open which door.
 *
 * A member's doors:
 *   GET  /api/hypha/bridge/me                            their wallet, tokens in both places, and moves
 *   POST /api/hypha/bridge/move                          move some to Hypha
 *   POST /api/hypha/bridge/moves/:id/cancel              take a move back while no steward has listed it
 * The stewards':
 *   GET  /api/admin/hypha/bridge                         everything, for an admin or whoever may mint
 *   POST /api/admin/hypha/bridge/links                   tie a token to its contract on Hypha
 *   POST /api/admin/hypha/bridge/links/:slug/can-move    open or close members' moves of it
 *   POST /api/admin/hypha/bridge/links/:slug/release     start a stopped token again, with a reason
 *   POST /api/admin/hypha/bridge/wallets                 record the wallet of somebody who has none
 *   POST /api/admin/hypha/bridge/batches                 put the waiting moves on a list
 *   POST /api/admin/hypha/bridge/batches/:id/check       is the proposal on Hypha exactly this list?
 *   POST /api/admin/hypha/bridge/batches/:id/close       close a list nobody published
 *   POST /api/admin/hypha/bridge/run                     read the chain now
 *   POST /api/admin/hypha/bridge/unclaimed/:id/assign    say whose an arrival is
 *   job  hypha-bridge                                    reads the chain every five minutes
 *
 * ABOVE THE MODULE'S GATE, ON PURPOSE. server/index.ts mounts `/api/hypha` behind
 * `requireModule` further down, and Express answers in registration order, so
 * these answer first. With the module off a member can still see what they have
 * on Hypha, cancel, and bring it home, and the job still finishes what started.
 * Only the doors that send more out are closed, and the engine closes those.
 *
 * WRITING NEEDS `token.mint`, the village's own minting power, through the one
 * gate. These doors decide what exists on Hypha in the village's name. They do
 * not decide where a member's tokens go: a steward fills an empty place, the
 * member is told, and from then on only the member changes it, on their profile.
 * Nobody fills their own, or takes an arrival for themselves, while another
 * steward could do it.
 */
import type { Express, Request, Response } from "express";
import { MODULES_BY_ID } from "../../shared/modules";
import type { AppDeps } from "../lib/appDeps";
import { recordEvent } from "../lib/events";
import {
  allowMoves,
  cancelMove,
  checkList,
  closeList,
  hyphaBridgeOpenState,
  linkToken,
  linkWallet,
  makeList,
  requestMove,
  type BridgeCtx,
  type Outcome,
} from "../lib/hypha/bridge";
import { hyphaAddresses } from "../lib/hypha/addresses";
import { createBridgeChain } from "../lib/hypha/bridgeChain";
import { homeTeller, sendOnWhatLivesThere } from "../lib/hypha/homeMoves";
import { everybodyWhoMay, type StewardDeps } from "../lib/hypha/stewards";
import { walletTeller } from "../lib/hypha/people";
import { acceptWhatWasSeen } from "../lib/hypha/watch";
import type { BridgeChain } from "../lib/hypha/bridgePort";
import { assignUnclaimed, releaseToken, runBridge, type RunReport } from "../lib/hypha/bridgeVerify";
import { adminBridge, myBridge } from "../lib/hypha/bridgeViews";
import { effectiveLifecycle } from "../lib/modules";
import { tokenDef } from "../lib/ledger";
import { isTombstone } from "../lib/oauthAccounts";
import { refuse, refuseWith } from "../lib/refuse";
import { registerJob } from "../lib/scheduler";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "guardCapability" | "isAdmin" | "mayStillSee" | "members" | "notify" | "notifyAdmins" | "overLimit"> & StewardDeps & {
  /** A test hands in a chain of its own. The server reads Base. */
  chain?: BridgeChain;
};

const DAY = 24 * 60 * 60 * 1000;

/** On for this person: preview is the admins' own look at a module. */
const moduleOnFor = (user: { role?: string } | null): boolean => {
  const at = effectiveLifecycle("hypha");
  if (at === "off") return false;
  return at !== "preview" || user?.role === "admin" || user?.role === "founder";
};

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, guardCapability, isAdmin, mayStillSee, members, notify, notifyAdmins, overLimit } = deps;
  const chain = deps.chain ?? createBridgeChain(hyphaAddresses);
  const ctxFor = (user: { role?: string } | null): BridgeCtx => ({ pool: getPool(), chain, moduleOn: moduleOnFor(user), stewards: () => everybodyWhoMay(deps, "token.mint") });
  const tell = homeTeller(notify);
  const tellWallet = walletTeller(notify);
  const slugOf = (raw: unknown) => String(raw ?? "").trim().toLowerCase();

  // A move between the two places holds the module open. What has arrived on Hypha does not: it can always come home.
  MODULES_BY_ID["hypha"].openStateCheck = () => hyphaBridgeOpenState(getPool());

  // ── A member's ───────────────────────────────────────────────────────────

  app.get("/api/hypha/bridge/me", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    res.json(await myBridge(ctxFor(user), String(user.id)));
  });

  app.post("/api/hypha/bridge/move", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`hypha-move:${user.id}`, 60, DAY)) {
      return refuse(res, 429, "hypha.manyMoves", "You have asked to move tokens many times today. Try again tomorrow");
    }
    const out = await requestMove(ctxFor(user), { userId: String(user.id), slug: slugOf(req.body?.token), units: req.body?.units, nonce: req.body?.nonce });
    if (!out.ok) return refuseWith(res, out.status, out);
    res.status(out.again ? 200 : 201).json({ move: { id: out.move.id, moveNo: out.move.moveNo, state: out.move.state } });
  });

  app.post("/api/hypha/bridge/moves/:id/cancel", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const out = await cancelMove(ctxFor(user), { userId: String(user.id), id: String(req.params.id) });
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json({ move: { id: out.move.id, moveNo: out.move.moveNo, state: out.move.state } });
  });

  // ── The stewards' ────────────────────────────────────────────────────────

  app.get("/api/admin/hypha/bridge", async (req, res) => {
    if (!(await isAdmin(req)) && !(await mayStillSee(req, "token.mint"))) return res.status(401).json({ error: "auth_required" });
    const nameOf = async (id: string) => (await members.byId(id).catch(() => null))?.name ?? null;
    res.json(await adminBridge(ctxFor(await authedUser(req)), nameOf));
  });

  /** The person behind a write, once the gate has let them through. Null means the answer has gone. */
  async function steward(req: Request, res: Response): Promise<{ id: string; ctx: BridgeCtx } | null> {
    if (!(await guardCapability(req, res, "token.mint"))) return null;
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    return { id: String(user.id), ctx: ctxFor(user) };
  }

  /** Who did what, on the admins' trail. No address and no amount of a named person goes in it. */
  const note = (by: string | null, what: string, ref: string, type = "token") =>
    recordEvent(getPool(), { kind: "audit", text: `hypha-bridge:${what}`, actorUserId: by, entityType: type, entityRef: ref, audience: "admin" });

  /** One write: the refusal as the engine said it, or the line on the trail and the answer. */
  async function answer<T extends object>(res: Response, out: Outcome<T>, trail: () => Promise<unknown>, extra: object = {}): Promise<void> {
    if (!out.ok) {
      refuseWith(res, out.status, out);
      return;
    }
    await trail();
    res.json({ success: true, ...extra });
  }

  app.post("/api/admin/hypha/bridge/links", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const slug = slugOf(req.body?.slug);
    const out = await linkToken(who.ctx, { slug, contract: req.body?.contract, spaceId: req.body?.spaceId, by: who.id });
    await answer(res, out, () => note(who.id, `linked:${String(req.body?.contract ?? "").trim().toLowerCase()}`, slug));
  });

  app.post("/api/admin/hypha/bridge/links/:slug/can-move", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const slug = slugOf(req.params.slug);
    const canMove = req.body?.canMove === true;
    const out = await allowMoves(who.ctx, { slug, canMove });
    await answer(res, out, () => note(who.id, canMove ? "moves-opened" : "moves-closed", slug), { canMove });
  });

  app.post("/api/admin/hypha/bridge/links/:slug/release", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const slug = slugOf(req.params.slug);
    const out = await releaseToken(who.ctx, { slug, reason: req.body?.reason });
    // What the daily look last read there is what the village goes by from now on.
    if (out.ok) await acceptWhatWasSeen(getPool(), slug);
    await answer(res, out, () => note(who.id, `started-again:${String(req.body?.reason).trim().slice(0, 300)}`, slug));
  });

  app.post("/api/admin/hypha/bridge/wallets", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const userId = String(req.body?.userId ?? "").trim();
    const member = userId ? await members.byId(userId) : null;
    if (!member || isTombstone({ email: String(member.email ?? "") })) return refuse(res, 404, "common.noSuchMember", "no such member");
    const out = await linkWallet(who.ctx, { userId, address: req.body?.address, confirmAddress: req.body?.confirmAddress, by: who.id });
    if (out.ok && out.changed) await tellWallet(userId);
    await answer(res, out, () => note(who.id, out.ok && out.alone ? "wallet-linked:alone" : "wallet-linked", userId, "user"));
  });

  app.post("/api/admin/hypha/bridge/batches", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const slug = slugOf(req.body?.token);
    const out = await makeList(who.ctx, { slug, by: who.id });
    await answer(res, out, () => note(who.id, "list-made", slug), out.ok ? { id: out.id } : {});
  });

  app.post("/api/admin/hypha/bridge/batches/:id/check", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const out = await checkList(who.ctx, String(req.params.id));
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json({ check: out.check });
  });

  app.post("/api/admin/hypha/bridge/batches/:id/close", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const id = String(req.params.id);
    const out = await closeList(who.ctx, { id, confirm: req.body?.confirm });
    await answer(res, out, () => note(who.id, "list-closed", id, "hypha_batch"), out.ok ? { returned: out.returned } : {});
  });

  app.post("/api/admin/hypha/bridge/run", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const report = await runBridge(who.ctx);
    await sendOnWhatLivesThere({ pool: getPool(), tell });
    await tellStopped(report);
    await tellAgain(report);
    res.json({ success: true, tokens: report.tokens });
  });

  app.post("/api/admin/hypha/bridge/unclaimed/:id/assign", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const userId = String(req.body?.userId ?? "").trim();
    const member = userId ? await members.byId(userId) : null;
    if (userId && (!member || isTombstone({ email: String(member.email ?? "") }))) return refuse(res, 404, "common.noSuchMember", "no such member");
    const out = await assignUnclaimed(who.ctx, { id: String(req.params.id), userId, reason: req.body?.reason, by: who.id });
    await answer(res, out, () => note(who.id, `arrival-assigned${out.ok && out.alone ? "-alone" : ""}:${String(req.params.id)}`, userId, "user"));
  });

  // ── The reader ───────────────────────────────────────────────────────────

  /** A token that stops is told to every admin, once for each time it stops. */
  async function tellStopped(report: RunReport): Promise<void> {
    for (const s of report.stopped) {
      const name = tokenDef(s.slug)?.name ?? s.slug;
      await note(null, `stopped:${s.reason.slice(0, 400)}`, s.slug);
      await notifyAdmins("payments_alert", `${name} stopped crossing to Hypha, both ways. Someone needs to look`, `hypha-bridge:${s.slug}:stopped:${Date.now()}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaTokenStopped", params: { name } } });
    }
  }

  /** A second proposal for a finished list is told to every admin once, and stays on the token until it is gone. */
  async function tellAgain(report: RunReport): Promise<void> {
    for (const { slug, proposalId } of report.again) {
      const name = tokenDef(slug)?.name ?? slug;
      await notifyAdmins("payments_alert", `Proposal ${proposalId} on Hypha would make ${name} a second time. Withdraw it, or vote no`, `hypha-bridge:${slug}:again:${proposalId}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaMadeAgain", params: { id: proposalId, name } } });
    }
  }

  /*
   * It finishes what people decided and decides nothing: a member pressed Move, a
   * steward made the list, the stewards voted on Hypha, a member sent tokens home.
   * It runs whatever the module says, because what has crossed must be able to finish.
   */
  registerJob("hypha-bridge", 5 * 60 * 1000, async () => {
    const report = await runBridge({ pool: getPool(), chain, moduleOn: false });
    // After the reading, so what just came home is kept here and not sent out again.
    const sentOn = await sendOnWhatLivesThere({ pool: getPool(), tell });
    await tellStopped(report);
    await tellAgain(report);
    const moved = report.tokens.reduce((n, t) => (t.outcome.result === "read" ? n + t.outcome.arrived + t.outcome.home : n), 0);
    const silent = report.tokens.filter((t) => t.outcome.result === "unknown").length;
    if (!moved && !silent && !sentOn && !report.stopped.length) return undefined;
    return `${moved} crossing(s) finished, ${sentOn} balance(s) sent on, ${report.stopped.length} token(s) stopped, ${silent} not read`;
  });
}
