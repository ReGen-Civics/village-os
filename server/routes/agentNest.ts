/**
 * THE MACAW NEST, FOR EVERY MEMBER (the lead, 7 and 8 Dec 2026): "the macaws nest should be open to everyone to be able
 * to make their agent keys here", and the agent routes in one place "for everyone to easily access".
 *
 *   GET /api/agent/nest/acts      what this member's own agents did, newest first (`agentActsBy`, server/repos/agentNest.ts)
 *   GET /api/me/nest/summary      connected or not, live tokens, yeses waiting: the profile's door reads it
 *
 * Both read the signed-in member's own rows and nobody else's. Minting, revoking and the yes stay on their own routes
 * (server/index.ts, server/routes/agentConfirmations.ts); the admin's views of every agent stay admin-only
 * (server/routes/agentAccounts.ts). Nothing here changes who may do what.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { agentActsBy } from "../repos/agentNest";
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
    const limit = Number(req.query.limit ?? 50);
    const acts = await agentActsBy(getPool(), id, Number.isFinite(limit) ? limit : 50);
    res.json({ acts });
  });

  app.get("/api/me/nest/summary", async (req, res) => {
    const id = await me(req, res);
    if (!id) return;
    const live = (await listTokens(getPool(), id)).filter((t) => t.live);
    const waiting = await waitingConfirmations(getPool(), id);
    res.json({
      connected: live.some((t) => t.name.startsWith(CONNECTOR_TOKEN_PREFIX)),
      liveTokens: live.length,
      waiting: waiting.length,
      href: "/nest",
    });
  });
}
