/**
 * THE DOORS TO PEOPLE'S HYPHA ACCOUNTS (0482), and the guide onto Hypha. The
 * rules are in server/lib/hypha/people.ts, connect.ts and launch.ts; this file
 * says who may open which door.
 *
 * A member's doors:
 *   GET  /api/hypha/people/me                          their own account, and what they asked
 *   POST /api/hypha/people/ask                         ask for an account to be linked
 *   POST /api/hypha/people/ask/take-back               take that back
 *   POST /api/hypha/people/mine                        say that the wallet a steward linked is theirs
 *   POST /api/hypha/people/unlink                      stop using the linked wallet
 *   POST /api/hypha/people/connect                     begin a sign-in to Hypha
 *   GET  /api/hypha/people/connected                   Hypha sends the browser back here
 * The stewards':
 *   GET  /api/admin/hypha/people                       who asked, who is linked, and who is in the space
 *   POST /api/admin/hypha/people/asks/:id/confirm      yes, that is theirs
 *   POST /api/admin/hypha/people/asks/:id/refuse       no, with a reason
 *   GET  /api/admin/hypha/launch                       the way onto Hypha, step by step
 *   GET  /api/admin/hypha/launch/number                ask Hypha for the space's number
 *
 * ABOVE THE MODULE'S GATE, like the bridge's (routes/hyphaBridge.ts): a member
 * can see and unlink their own account whatever the module says.
 *
 * WRITING NEEDS `token.mint`, the same power the bridge's wallets need, because
 * whose wallet is whose decides where tokens go.
 */
import { createHash } from "node:crypto";
import type { Express, Request, Response } from "express";
import type { ConnectResult } from "../../shared/hyphaPeople";
import { spaceSlugOf } from "../../shared/hyphaPeople";
import type { AppDeps } from "../lib/appDeps";
import { loopbackRpcAllowed } from "../lib/base-reads";
import { recordEvent } from "../lib/events";
import type { BridgeCtx } from "../lib/hypha/bridge";
import { CONNECT_COOKIE, CONNECT_TTL_MS, beginConnect, connectSettings, finishConnect, type Fetch } from "../lib/hypha/connect";
import { findSpaceNumber, hyphaLaunch } from "../lib/hypha/launch";
import { adminPeople, askToLink, confirmAsk, linkSignedIn, myHypha, refuseAsk, sayMine, takeBackAsk, unlinkMine, walletTeller } from "../lib/hypha/people";
import { createSpaceChain, type SpaceChain } from "../lib/hypha/spaceChain";
import { everybodyWhoMay, type StewardDeps } from "../lib/hypha/stewards";
import { hostCookieName, readCookieValue } from "../lib/identityConfirm";
import { effectiveLifecycle } from "../lib/modules";
import { isTombstone } from "../lib/oauthAccounts";
import { refuse, refuseWith } from "../lib/refuse";
import { guardedFetch, guardedFetchJson } from "../lib/toolcheck";
import { stringVar } from "../lib/variables";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "guardCapability" | "isAdmin" | "mayStillSee" | "members" | "notify" | "notifyAdmins" | "overLimit"> & StewardDeps & {
  /** The village's own name, and what it says it is for. */
  village(): { name: string; purpose: string };
  /** A test hands in a space and a wire of its own. The server reads Base and dials Hypha. */
  space?: SpaceChain;
  fetchOut?: Fetch;
};

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/** On for this person: preview is the admins' own look at a module. */
const moduleOnFor = (user: { role?: unknown } | null): boolean => {
  const at = effectiveLifecycle("hypha");
  if (at === "off") return false;
  return at !== "preview" || user?.role === "admin" || user?.role === "founder";
};

/** Guarded and pinned for the world. A test's own machine only where the village may read one at all. */
const dialHypha: Fetch = (url, init) => (url.startsWith("http://") && loopbackRpcAllowed() ? fetch(url, init) : guardedFetch(url, init));

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, guardCapability, isAdmin, mayStillSee, members, notify, notifyAdmins, overLimit } = deps;
  const space = deps.space ?? createSpaceChain(() => ({ spaceFactory: stringVar("hypha.space_factory_address") }));
  const dial = deps.fetchOut ?? dialHypha;
  const ctxFor = (user: { role?: unknown } | null): Pick<BridgeCtx, "pool" | "moduleOn" | "stewards"> => ({ pool: getPool(), moduleOn: moduleOnFor(user), stewards: () => everybodyWhoMay(deps, "token.mint") });
  const tellWallet = walletTeller(notify);
  const nameOf = async (id: string) => (await members.byId(id).catch(() => null))?.name ?? null;

  /** Who did what, on the admins' trail. No address goes in it. */
  const note = (by: string, what: string, about: string) =>
    recordEvent(getPool(), { kind: "audit", text: `hypha-people:${what}`, actorUserId: by, entityType: "user", entityRef: about, audience: "admin" });

  // ── A member's ───────────────────────────────────────────────────────────

  app.get("/api/hypha/people/me", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    res.json(await myHypha(ctxFor(user), String(user.id), connectSettings().shown.ready));
  });

  app.post("/api/hypha/people/ask", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`hypha-ask:${user.id}`, 10, DAY)) return refuse(res, 429, "hypha.manyAsks", "You have asked many times today. Try again tomorrow");
    const out = await askToLink(ctxFor(user), { userId: String(user.id), address: req.body?.address, profile: req.body?.profile });
    if (!out.ok) return refuseWith(res, out.status, out);
    const name = String(user.name ?? "").trim() || "A member";
    await notifyAdmins("wallet", `${name} asked to link their Hypha account`, `hypha-ask:${out.id}`, "/modules/hypha", undefined, { actorUserId: String(user.id), words: { key: "wallet.hyphaAsked", params: { name } } });
    res.status(201).json({ success: true });
  });

  app.post("/api/hypha/people/ask/take-back", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const out = await takeBackAsk(ctxFor(user), String(user.id));
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json({ success: true });
  });

  app.post("/api/hypha/people/mine", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const out = await sayMine(ctxFor(user), { userId: String(user.id), address: req.body?.address });
    if (!out.ok) return refuseWith(res, out.status, out);
    await note(String(user.id), "said-mine", String(user.id));
    res.json({ success: true });
  });

  app.post("/api/hypha/people/unlink", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const out = await unlinkMine(ctxFor(user), String(user.id));
    if (!out.ok) return refuseWith(res, out.status, out);
    await note(String(user.id), "unlinked", String(user.id));
    await tellWallet(String(user.id));
    res.json({ success: true });
  });

  // ── Signing in to Hypha ──────────────────────────────────────────────────

  const cookieFor = (redirectUri: string) => {
    const secure = redirectUri.startsWith("https://");
    return { name: hostCookieName(CONNECT_COOKIE, secure), flags: { httpOnly: true, sameSite: "lax" as const, secure, path: "/" } };
  };

  app.post("/api/hypha/people/connect", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const ctx = ctxFor(user);
    const { config } = connectSettings();
    if (!config || !(await myHypha(ctx, String(user.id), true)).signIn) {
      return refuse(res, 409, "hypha.signInClosed", "Connecting through Hypha is not open in this village yet");
    }
    if (await overLimit(`hypha-connect:${user.id}`, 20, HOUR)) return refuse(res, 429, "hypha.manyAsks", "You have asked many times today. Try again tomorrow");
    const begun = await beginConnect(getPool(), config, dial, String(user.id));
    if (!begun.ok) return refuse(res, 503, "hypha.signInSilent", "Hypha did not answer. Try again in a few minutes");
    const cookie = cookieFor(config.redirectUri);
    res.cookie(cookie.name, begun.browser, { ...cookie.flags, maxAge: CONNECT_TTL_MS });
    res.json({ url: begun.url });
  });

  /*
   * A browser arriving from Hypha carries no session of ours, so the member is
   * the one the sign-in was begun by, and only the browser that began it gets
   * past `finishConnect`. Nothing here is told to the page but one word. The path
   * is CONNECT_CALLBACK, written as text so the rules over every read can name it.
   */
  app.get("/api/hypha/people/connected", async (req: Request, res: Response) => {
    const end = (result: ConnectResult) => res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer").redirect(302, `/profile?hypha=${result}#hypha`);
    const { config } = connectSettings();
    if (!config) return end("closed");
    const cookie = cookieFor(config.redirectUri);
    const browser = readCookieValue(req.headers.cookie, cookie.name);
    res.clearCookie(cookie.name, cookie.flags);
    const done = await finishConnect(getPool(), config, dial, { query: req.query as Record<string, unknown>, browser });
    if (!done.ok) return end(done.result);
    const member = await members.byId(done.person.userId).catch(() => null);
    if (!member || isTombstone({ email: String(member.email ?? "") })) return end("expired");
    const linked = await linkSignedIn(ctxFor({ role: (member as { role?: unknown }).role }), done.person);
    if (!linked.ok) return end(linked.result);
    await note(done.person.userId, "linked-by-hypha", done.person.userId);
    if (linked.freed) {
      await note(done.person.userId, "freed-by-hypha", linked.freed);
      await tellWallet(linked.freed);
    }
    // Told here as well, so a link they did not expect is one they hear about. One sign-in, one notice.
    const once = createHash("sha256").update(String(req.query.state ?? "")).digest("hex").slice(0, 32);
    await notify({ userId: done.person.userId, type: "wallet", title: "Your Hypha account is linked", link: "/profile#hypha", dedupeKey: `hypha-signin:${once}`, words: { key: "wallet.hyphaLinked", params: {} } });
    end("linked");
  });

  // ── The stewards' ────────────────────────────────────────────────────────

  async function mayLook(req: Request, res: Response): Promise<boolean> {
    if ((await isAdmin(req)) || (await mayStillSee(req, "token.mint"))) return true;
    res.status(401).json({ error: "auth_required" });
    return false;
  }

  /** The person behind a write, once the gate has let them through. Null means the answer has gone. */
  async function steward(req: Request, res: Response) {
    if (!(await guardCapability(req, res, "token.mint"))) return null;
    const user = await authedUser(req);
    if (user) return { id: String(user.id), ctx: ctxFor(user) };
    res.status(401).json({ error: "auth_required" });
    return null;
  }

  app.get("/api/admin/hypha/people", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    res.json(await adminPeople(ctxFor(await authedUser(req)), space, nameOf, connectSettings().shown));
  });

  app.post("/api/admin/hypha/people/asks/:id/confirm", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const id = String(req.params.id);
    const out = await confirmAsk(who.ctx, { id, address: req.body?.address, by: who.id });
    if (!out.ok) return refuseWith(res, out.status, out);
    await note(who.id, out.alone ? "ask-confirmed:alone" : "ask-confirmed", out.userId);
    await notify({ userId: out.userId, type: "wallet", title: "Your Hypha account is linked", link: "/profile#hypha", dedupeKey: `hypha-ask:${id}:answered`, words: { key: "wallet.hyphaLinked", params: {} } });
    res.json({ success: true });
  });

  app.post("/api/admin/hypha/people/asks/:id/refuse", async (req, res) => {
    const who = await steward(req, res);
    if (!who) return;
    const id = String(req.params.id);
    const out = await refuseAsk(who.ctx, { id, reason: req.body?.reason, by: who.id });
    if (!out.ok) return refuseWith(res, out.status, out);
    await note(who.id, "ask-refused", out.userId);
    await notify({ userId: out.userId, type: "wallet", title: "Your Hypha account is not linked yet", body: "A steward left you a note. Open your profile to read it", link: "/profile#hypha", dedupeKey: `hypha-ask:${id}:answered`, words: { key: "wallet.hyphaNotLinked", params: {} } });
    res.json({ success: true });
  });

  app.get("/api/admin/hypha/launch", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    res.json(await hyphaLaunch(getPool(), space, deps.village()));
  });

  app.get("/api/admin/hypha/launch/number", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    const slug = spaceSlugOf(stringVar("hypha.org_url"));
    if (!slug) return refuse(res, 409, "hypha.spaceAddressFirst", "Save your space's address on Hypha first");
    const found = await findSpaceNumber(slug, guardedFetchJson);
    if (!found) return refuse(res, 503, "hypha.signInSilent", "Hypha did not answer. Try again in a few minutes");
    if (!found.spaceId) return refuse(res, 404, "hypha.noSuchSpace", "Hypha knows no space at that address, or it is not on the chain yet");
    res.json(found);
  });
}
