/**
 * THE MACAW NEST, FOR EVERY MEMBER (the lead, 7 and 8 Dec 2026): "the macaws nest should be open to everyone to be able
 * to make their agent keys here", and the agent routes in one place "for everyone to easily access".
 *
 *   GET /api/agent/nest/acts      what this member's own agents did, the whole history, newest first, in pages
 *                                 (`agentActsBy`, server/repos/agentNest.ts): ?limit=1..200 (50 by default) and
 *                                 ?before=<the `next` a page returned>. Answers { acts, next }; `next` is null on the
 *                                 last page. Each act: { id, kind, what (plain words), text, at, by }.
 *   GET /api/me/nest/summary      { setUp, connected, liveTokens, waiting, href }: `setUp` is false while the member
 *                                 holds no live token, so the profile and the Nest open on "Get your agent set up"
 *
 * Both read the signed-in member's own rows and nobody else's. Minting, revoking and the yes stay on their own routes
 * (server/index.ts, server/routes/agentConfirmations.ts); the admin's views of every agent stay admin-only
 * (server/routes/agentAccounts.ts). Nothing here changes who may do what.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { ACTS_PAGE_DEFAULT, agentActsBy, parseActsCursor } from "../repos/agentNest";
import { listTokens } from "../lib/agentTokens";
import { waitingConfirmations } from "../repos/agentWriteConfirmations";

type Deps = Pick<AppDeps, "authedUser" | "getPool">;

/** A connector's token is named after it at the exchange (server/routes/agentOAuth.ts `tokenName`). */
export const CONNECTOR_TOKEN_PREFIX = "Connector: ";

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool } = deps;

  async function me(req: Request, res: Response): Promise<string | null> {
    res.set("Cache-Control", "no-store");
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required", message: "Sign in first" });
      return null;
    }
    return String(user.id);
  }

  app.get("/api/agent/nest/acts", async (req, res) => {
    const id = await me(req, res);
    if (!id) return;
    const limit = Number(req.query.limit ?? ACTS_PAGE_DEFAULT);
    const before = req.query.before === undefined ? null : parseActsCursor(req.query.before);
    if (req.query.before !== undefined && !before) return res.status(400).json({ error: "bad_cursor", message: "Send back the next value a page returned." });
    res.json(await agentActsBy(getPool(), id, { limit: Number.isFinite(limit) ? limit : ACTS_PAGE_DEFAULT, before }));
  });

  app.get("/api/me/nest/summary", async (req, res) => {
    const id = await me(req, res);
    if (!id) return;
    const live = (await listTokens(getPool(), id)).filter((t) => t.live);
    const waiting = await waitingConfirmations(getPool(), id);
    res.json({
      // No live token means no agent set up yet: the guide comes first (the lead, 8 Dec 2026).
      setUp: live.length > 0,
      connected: live.some((t) => t.name.startsWith(CONNECTOR_TOKEN_PREFIX)),
      liveTokens: live.length,
      waiting: waiting.length,
      href: "/nest",
    });
  });
}
