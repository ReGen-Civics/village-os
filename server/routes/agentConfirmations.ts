/**
 * A PERSON'S YES, PRESSED IN THE APP (shared/agentWriteConfirm.ts): the holder's own doors.
 *
 *   GET  /api/agent/confirmations              the yeses waiting on the person asking, as their agent asked them
 *   POST /api/agent/confirmations/:id/confirm  the holder presses Yes: the agent's next call may make that one write
 *   POST /api/agent/confirmations/:id/decline  the holder presses No: the agent's next call is refused
 *
 * Only the holder, a person, in their own session: never through the connector or an agent token, never an agent
 * account, and a row of somebody else's answers as if it were not there. The connector cannot reach these paths
 * either (`ALWAYS_A_PERSON`'s `agents` rule refuses `/api/agent/`), so no agent ever presses its own yes.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { recordEvent } from "../lib/events";
import { isAgentAccount } from "../repos/agentAccounts";
import { confirmationById, decideConfirmation, waitingConfirmations } from "../repos/agentWriteConfirmations";
import { AGENT_CONFIRM_WORDS, type AgentConfirmation } from "../../shared/agentWriteConfirm";
import { MOVE_ON_ASK_WORDS } from "../../shared/moveOnAsk";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "overLimit">;

/** What the holder reads of one row: what will be written and what the agent says, never the echo or the key. */
const shown = (r: AgentConfirmation): AgentConfirmation => ({
  id: r.id, kind: r.kind, tool: r.tool, method: r.method, path: r.path, summary: r.summary, platformSays: r.platformSays,
  detail: r.detail, agentSays: r.agentSays, createdAt: r.createdAt, expiresAt: r.expiresAt,
});

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, overLimit } = deps;

  /** The person asking, in their own session, or null after answering. */
  async function person(req: Request, res: Response): Promise<{ id: string } | null> {
    res.set("Cache-Control", "no-store");
    if (cameThroughAnAgent(req)) {
      res.status(403).json({ error: "person_only", message: AGENT_CONFIRM_WORDS.personOnly });
      return null;
    }
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    if (await isAgentAccount(getPool(), String(user.id))) {
      res.status(403).json({ error: "person_only", message: AGENT_CONFIRM_WORDS.personOnly });
      return null;
    }
    return { id: String(user.id) };
  }

  app.get("/api/agent/confirmations", async (req, res) => {
    const me = await person(req, res);
    if (!me) return;
    res.json({ waiting: (await waitingConfirmations(getPool(), me.id)).map(shown) });
  });

  const decide = (decision: "confirmed" | "declined") => async (req: Request, res: Response) => {
    const me = await person(req, res);
    if (!me) return;
    if (await overLimit(`agent-confirm:${me.id}`, 60, 10 * 60_000)) return res.status(429).json({ error: "too_many" });
    const id = String(req.params.id ?? "").slice(0, 40);
    const row = await confirmationById(getPool(), id);
    // Somebody else's row answers exactly as a row that is not there.
    if (!row || row.holderUserId !== me.id) return res.status(404).json({ error: "not_found", message: AGENT_CONFIRM_WORDS.gone });
    // A move on runs from its own card's Yes (shared/moveOnAsk.ts): a plain Yes here would leave nothing to spend it.
    if (decision === "confirmed" && row.kind === "move_on") return res.status(409).json({ error: "press_on_card", message: MOVE_ON_ASK_WORDS.pressHere });
    if (!(await decideConfirmation(getPool(), id, me.id, decision))) return res.status(409).json({ error: "not_waiting", message: AGENT_CONFIRM_WORDS.gone });
    await recordEvent(getPool(), {
      kind: "audit",
      text: `${decision === "confirmed" ? "pressed Yes" : "pressed No"} in the app on a change their agent asked to make: ${row.method ?? ""} ${(row.path ?? row.tool).slice(0, 200)}`.replace(/\s+/g, " "),
      actorUserId: me.id,
      entityType: "agent_write_confirmation",
      entityRef: id,
      audience: "admin",
    });
    res.json({ success: true, id, status: decision });
  };
  app.post("/api/agent/confirmations/:id/confirm", decide("confirmed"));
  app.post("/api/agent/confirmations/:id/decline", decide("declined"));
}
