/**
 * THANKS FOR FIXES, the Store's routes (docs/FIX_DESK_SPEC.md section 7a; server/lib/fixThanks.ts does the work).
 *
 * Rye, 4 Dec 2026: "1. Only send tokens when confirmed, token sending is in the store with a list of which accounts did
 * what changes and how many total tokens (so I can confirm a total amount for an account or piecemeal)".
 *
 *   GET  /api/admin/fix-thanks            the list: settings, accounts and what each is owed, what waits to be confirmed
 *   POST /api/admin/fix-thanks/send       THE ONLY ROUTE HERE THAT MOVES VALUE: { userId, reportIds? }
 *   POST /api/admin/fix-thanks/skip       { reportId, userId, why }: recorded, moves nothing
 *   POST /api/admin/fix-thanks/unskip     { reportId, userId }: owed again
 *   POST /api/admin/fix-thanks/resolve    { reportId, userId }: a send that stopped part way, settled from the ledger
 *   POST /api/admin/fix-thanks/size       { rootId, size }: a mint-power holder sets a fix's size, never their own fix's
 *   POST /api/admin/fix-thanks/confirm    { rootId }: a founder's "Confirm it works"
 *
 * EVERY PRESS IS A PERSON'S. The connector and an agent's account are refused at each one before anything is read, and
 * no job calls any of them. Sending, skipping and resolving go through the ONE capability gate with `token.mint`, the
 * power the hand-mint asks: who may mint by hand may thank, and nobody else. A size decides an amount, so it asks the
 * same power, and nobody sizes a fix they reported. Confirming is a founder's (`actsAsFounder`). The send route is closed to every agent setting by
 * the money rule (shared/valueRoutes.ts, CLOSED_NOW).
 *
 * Nothing about an amount, a size or a token is read from a request body: the server computes them at the press.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { actsAsFounder, isAgentAccount } from "../repos/agentAccounts";
import { confirmWorks, resolveSending, sendThanks, setSize, settleWaitingThanks, skipThanks, thanksView, unskip } from "../lib/fixThanks";
import type { HandMintDeps } from "../lib/handMint";
import { refuse } from "../lib/refuse";

type Deps = Pick<AppDeps, "isAdmin" | "authedUser" | "getPool" | "notify" | "overLimit" | "mayAct"> & {
  /** server/index.ts's `guardCapability`: the one gate, with its own refusals. */
  guardCapability(req: Request, res: Response, cap: "token.mint"): Promise<boolean>;
  members: HandMintDeps["members"];
};

const HOUR = 60 * 60 * 1000;
const ID_MAX = 64;
const REPORTS_MAX = 500;

const idOf = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= ID_MAX ? s : null;
};

export function register(app: Express, deps: Deps): void {
  const { isAdmin, authedUser, getPool, notify, overLimit, mayAct, guardCapability, members } = deps;
  const libDeps = () => ({ pool: getPool(), members, notify: notify as any });

  /** A signed-in person, never the connector or an agent's account. Null when refused (the answer is sent). */
  async function person(req: Request, res: Response): Promise<{ id: string; name: string | null; role: string | null } | null> {
    if (cameThroughAnAgent(req)) {
      refuse(res, 403, "fix.thanksPressedPersonOpenStore", "Thanks are pressed by a person. Open the Store in your own browser and press it there.", undefined, { reason: "connector" });
      return null;
    }
    const user = await authedUser(req);
    if (!user?.id) {
      res.status(401).json({ error: "auth_required", message: "Sign in, then open the Store again." });
      return null;
    }
    if (await isAgentAccount(getPool(), String(user.id))) {
      refuse(res, 403, "fix.agentsAccountNeverSendsDecides", "An agent's account never sends or decides thanks. Sign in as yourself to do it.", undefined, { reason: "agent_account" });
      return null;
    }
    return { id: String(user.id), name: user.name ? String(user.name) : null, role: user.role ? String(user.role) : null };
  }

  /** A person holding `token.mint`, through the one gate. */
  async function thanker(req: Request, res: Response, cap: "token.mint"): Promise<{ id: string; name: string | null } | null> {
    const me = await person(req, res);
    if (!me) return null;
    if (!(await guardCapability(req, res, cap))) return null;
    if (await overLimit(`fix-thanks:${me.id}`, 120, HOUR)) {
      refuse(res, 429, "fix.pressedManyTimesHourWait", "You have pressed this many times this hour. Wait a little, then press again.");
      return null;
    }
    return me;
  }

  app.get("/api/admin/fix-thanks", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required", message: "Sign in as an admin to see thanks for fixes." });
    const me = await person(req, res);
    if (!me) return;
    // A thanks that waited for a second signer is brought level with the signature first. It moves no value.
    await settleWaitingThanks(libDeps());
    const maySend = (await mayAct(req, "token.mint")).ok;
    const mayConfirm = await actsAsFounder(getPool(), { id: me.id, role: me.role });
    res.json(await thanksView(getPool(), { id: me.id, maySend, mayConfirm }));
  });

  app.post("/api/admin/fix-thanks/send", async (req, res) => {
    const me = await thanker(req, res, "token.mint");
    if (!me) return;
    const userId = idOf(req.body?.userId);
    if (!userId) return refuse(res, 400, "fix.sayWhoseThanksSendPress", "Say whose thanks to send. Press Send beside their name in the list.");
    const raw = req.body?.reportIds;
    let reportIds: string[] | undefined;
    if (raw !== undefined && raw !== null) {
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > REPORTS_MAX || raw.some((r) => !idOf(r))) {
        return refuse(res, 400, "fix.thoseItemsCouldNotRead", "Those items could not be read. Press Send beside an item, or Send all, in the list.");
      }
      reportIds = raw.map((r) => idOf(r)!);
    }
    const out = await sendThanks(libDeps(), { presserId: me.id, presserName: me.name, userId, reportIds });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json(out.answer);
  });

  app.post("/api/admin/fix-thanks/skip", async (req, res) => {
    const me = await thanker(req, res, "token.mint");
    if (!me) return;
    const reportId = idOf(req.body?.reportId);
    const userId = idOf(req.body?.userId);
    if (!reportId || !userId) return refuse(res, 400, "fix.pressSkipBesideItemMean", "Press Skip beside the item you mean.");
    const out = await skipThanks(getPool(), { reportId, userId, byUserId: me.id, why: String(req.body?.why ?? "") });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true });
  });

  app.post("/api/admin/fix-thanks/unskip", async (req, res) => {
    const me = await thanker(req, res, "token.mint");
    if (!me) return;
    const reportId = idOf(req.body?.reportId);
    const userId = idOf(req.body?.userId);
    if (!reportId || !userId) return refuse(res, 400, "fix.pressUnSkipBesideItem", "Press Un-skip beside the item you mean.");
    const out = await unskip(getPool(), { reportId, userId, byUserId: me.id });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true });
  });

  app.post("/api/admin/fix-thanks/resolve", async (req, res) => {
    const me = await thanker(req, res, "token.mint");
    if (!me) return;
    const reportId = idOf(req.body?.reportId);
    const userId = idOf(req.body?.userId);
    if (!reportId || !userId) return refuse(res, 400, "fix.pressCheckBesideItemMean", "Press Check it beside the item you mean.");
    const out = await resolveSending(getPool(), { reportId, userId, byUserId: me.id });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true, now: out.now });
  });

  app.post("/api/admin/fix-thanks/size", async (req, res) => {
    // The size decides an amount, so it is the senders' press (the coordinator's review, 4 Dec 2026).
    const me = await thanker(req, res, "token.mint");
    if (!me) return;
    const rootId = idOf(req.body?.rootId);
    if (!rootId) return refuse(res, 400, "fix.changeSizeBesideFixMean", "Change the size beside the fix you mean.");
    const out = await setSize(getPool(), { rootId, size: req.body?.size, byUserId: me.id });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true });
  });

  app.post("/api/admin/fix-thanks/confirm", async (req, res) => {
    const me = await person(req, res);
    if (!me) return;
    if (me.role !== "founder" || !(await actsAsFounder(getPool(), { id: me.id, role: me.role }))) {
      return refuse(res, 403, "fix.onlyFounderConfirmsFixWorks", "Only a founder confirms that a fix works when nobody who reported it has answered.", undefined, { reason: "not_founder" });
    }
    const rootId = idOf(req.body?.rootId);
    if (!rootId) return refuse(res, 400, "fix.pressConfirmWorksBesideFix", "Press Confirm it works beside the fix you mean.");
    const out = await confirmWorks(getPool(), { rootId, byUserId: me.id });
    if (!out.ok) return res.status(out.status).json({ error: out.error });
    res.json({ success: true });
  });
}
