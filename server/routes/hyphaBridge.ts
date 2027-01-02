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
 *   POST /api/admin/hypha/bridge/wallets/free            take a wrong link away, while nothing crossed through it
 *   POST /api/admin/hypha/bridge/batches                 put the waiting moves on a list
 *   POST /api/admin/hypha/bridge/batches/:id/check       is the proposal on Hypha exactly this list?
 *   POST /api/admin/hypha/bridge/batches/:id/close       close a list nobody published
 *   POST /api/admin/hypha/bridge/run                     read the chain now
 *   POST /api/admin/hypha/bridge/unclaimed/:id/assign    say whose an arrival is
 *   POST /api/admin/hypha/bridge/unclaimed/:id/close     say it is nobody's, for as much as the treasury is short by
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
 * Until that member says the wallet is theirs, nothing goes to it or comes from it
 * by itself. Every admin hears of a token that is linked and a wallet somebody typed.
 * Nobody fills their own, or takes an arrival for themselves, while another
 * steward could do it. A large arrival takes two stewards, and whoever gets one,
 * and every admin, is told each time.
 *
 * WHO A REQUEST NAMES is looked up once, by `memberNamed`, and from there on only
 * the id on that member's own row is used.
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
  freeWallet,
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
import { everybodyWhoMay, memberNamed, type StewardDeps } from "../lib/hypha/stewards";
import { walletTeller } from "../lib/hypha/people";
import { acceptWhatWasSeen } from "../lib/hypha/watch";
import type { BridgeChain } from "../lib/hypha/bridgePort";
import { assignUnclaimed, closeArrival, releaseToken, runBridge, type RunReport } from "../lib/hypha/bridgeVerify";
import { adminBridge, myBridge } from "../lib/hypha/bridgeViews";
import { effectiveLifecycle } from "../lib/modules";
import { tokenDef } from "../lib/ledger";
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
  const nameOf = async (id: string): Promise<string | null> => (await members.byId(id).catch(() => null))?.name ?? null;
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
    const user = await authedUser(req);
    res.json(await adminBridge(ctxFor(user), nameOf, user ? String(user.id) : null));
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
    await answer(res, out, async () => {
      const contract = String(req.body?.contract ?? "").trim().toLowerCase();
      await note(who.id, `linked:${contract}`, slug);
      const name = tokenDef(slug)?.name ?? slug;
      await notifyAdmins("payments_alert", `${name} was tied to a contract on Hypha. Look whether it is the village's own`, `hypha-bridge:${slug}:linked:${contract}:${Date.now()}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaTokenLinked", params: { name } } });
    });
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
    const userId = await memberNamed(members, req.body?.userId);
    if (!userId) return refuse(res, 404, "common.noSuchMember", "no such member");
    const out = await linkWallet(who.ctx, { userId, address: req.body?.address, confirmAddress: req.body?.confirmAddress, by: who.id });
    if (out.ok && out.changed) {
      await tellWallet(userId);
      const person = (await nameOf(userId)) ?? "A member";
      await notifyAdmins("payments_alert", `A steward linked a Hypha wallet to ${person}`, `hypha-wallet:${userId}:typed:${Date.now()}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaWalletTyped", params: { person } } });
    }
    await answer(res, out, () => note(who.id, out.ok && out.alone ? "wallet-linked:alone" : "wallet-linked", userId, "user"));
  });

  app.post("/api/admin/hypha/bridge/wallets/free", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const out = await freeWallet(who.ctx, { address: req.body?.address, by: who.id });
    if (out.ok) await tellWallet(out.userId);
    await answer(res, out, () => note(who.id, out.ok && out.alone ? "wallet-freed:alone" : "wallet-freed", out.ok ? out.userId : "", "user"));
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
    await tellWhatHappened(report);
    res.json({ success: true, tokens: report.tokens });
  });

  app.post("/api/admin/hypha/bridge/unclaimed/:id/assign", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const userId = (await memberNamed(members, req.body?.userId)) ?? "";
    if (!userId && String(req.body?.userId ?? "").trim()) return refuse(res, 404, "common.noSuchMember", "no such member");
    const out = await assignUnclaimed(who.ctx, { id: String(req.params.id), userId, reason: req.body?.reason, by: who.id });
    if (!out.ok) return refuseWith(res, out.status, out);
    const { move } = out;
    const name = tokenDef(move.slug)?.name ?? move.slug;
    if (out.waits) {
      await note(who.id, `arrival-asked:${move.id}`, userId, "user");
      await notifyAdmins("payments_alert", `A second steward has to agree whose ${name} came home from Hypha`, `hypha-arrival:${move.id}:asked:${who.id}:${userId}`, "/modules/hypha#bridge-unclaimed", undefined, { words: { key: "alert.hyphaArrivalAsked", params: { name } } });
      return res.status(202).json({ success: true, waits: true });
    }
    await note(who.id, `arrival-assigned${out.alone ? "-alone" : ""}:${move.id}`, userId, "user");
    await notify({
      userId, type: "wallet", title: `${name} that came home from Hypha is in your balance now`, body: "A steward said it is yours. If it is not, tell them today",
      link: "/profile#hypha", dedupeKey: `hypha-arrival:${move.id}:given`, words: { key: "wallet.hyphaArrivalGiven", params: { name } },
    });
    const person = (await nameOf(userId)) ?? "A member";
    await notifyAdmins("payments_alert", `${name} from an unknown wallet on Hypha was given to ${person}`, `hypha-arrival:${move.id}:given`, "/modules/hypha#bridge-unclaimed", undefined, { words: { key: "alert.hyphaArrivalGiven", params: { name, person } } });
    res.json({ success: true });
  });

  app.post("/api/admin/hypha/bridge/unclaimed/:id/close", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const out = await closeArrival(who.ctx, { id: String(req.params.id), reason: req.body?.reason, by: who.id });
    if (!out.ok) return refuseWith(res, out.status, out);
    const { move, owner } = out;
    const name = tokenDef(move.slug)?.name ?? move.slug;
    const say = (to: string, key: "alert.hyphaArrivalCloseAsked" | "alert.hyphaArrivalClosed", title: string) =>
      notifyAdmins("payments_alert", title, `hypha-arrival:${move.id}:${to}`, "/modules/hypha#bridge-unclaimed", undefined, { words: { key, params: { name } } });
    if (out.waits) {
      await note(who.id, `arrival-close-asked:${move.id}`, move.slug);
      await say(`close-asked:${who.id}`, "alert.hyphaArrivalCloseAsked", `A second steward has to agree to close ${name} that came home from Hypha and is nobody's`);
      return res.status(202).json({ success: true, waits: true });
    }
    await note(who.id, `arrival-closed${out.alone ? "-alone" : ""}:${move.id}:${String(req.body?.reason).trim().slice(0, 300)}`, move.slug);
    await say(`closed:${Date.now()}`, "alert.hyphaArrivalClosed", `${name} that came home from Hypha was closed as nobody's: made by mistake, or sent back there`);
    if (owner) {
      await notify({
        userId: owner, type: "wallet", title: `${name} from your wallet on Hypha was closed and not paid to you`, body: "A steward said it was made by mistake, or was sent back to you there. If that is wrong, tell them today",
        link: "/profile#hypha", dedupeKey: `hypha-arrival:${move.id}:closed:${Date.now()}`, words: { key: "wallet.hyphaArrivalClosed", params: { name } },
      });
    }
    res.json({ success: true, rest: out.rest });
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

  /** A list that waits for hours on a proposal that has already ended is told once. */
  async function tellStuck(report: RunReport): Promise<void> {
    for (const { slug, proposalId } of report.stuck) {
      const name = tokenDef(slug)?.name ?? slug;
      await notifyAdmins("payments_alert", `Proposal ${proposalId} on Hypha ended, and its list of ${name} still waits, because the village cannot read all of Hypha's proposals. Look at the Base address it reads from`, `hypha-bridge:${slug}:stuck:${proposalId}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaListStuck", params: { id: proposalId, name } } });
    }
  }

  /** What a run could not finish by itself. An arrival is told once, and a reading that breaks off once a day while it does. */
  async function tellUnfinished(report: RunReport): Promise<void> {
    const nameOfToken = (slug: string) => tokenDef(slug)?.name ?? slug;
    for (const { slug, toBlock } of report.unpaid) {
      const name = nameOfToken(slug);
      await notifyAdmins("payments_alert", `${name} came home from Hypha and could not be put in its member's balance. A steward has to give it to them`, `hypha-bridge:${slug}:unpaid:${toBlock}`, "/modules/hypha#bridge-unclaimed", undefined, { words: { key: "alert.hyphaArrivalStuck", params: { name } } });
    }
    for (const slug of report.failed) {
      const name = nameOfToken(slug);
      await notifyAdmins("payments_alert", `The village could not finish reading ${name} from Hypha, so nothing of it crosses. Someone needs to look`, `hypha-bridge:${slug}:failed:${new Date().toISOString().slice(0, 10)}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaReadingFailed", params: { name } } });
    }
  }

  async function tellWhatHappened(report: RunReport): Promise<void> {
    await tellStopped(report);
    await tellAgain(report);
    await tellStuck(report);
    await tellUnfinished(report);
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
    await tellWhatHappened(report);
    const moved = report.tokens.reduce((n, t) => (t.outcome.result === "read" ? n + t.outcome.arrived + t.outcome.home : n), 0);
    const silent = report.tokens.filter((t) => t.outcome.result === "unknown").length;
    if (!moved && !silent && !sentOn && !report.stopped.length) return undefined;
    return `${moved} crossing(s) finished, ${sentOn} balance(s) sent on, ${report.stopped.length} token(s) stopped, ${silent} not read`;
  });
}
