/**
 * PUBLISHING AN ORGANISATION DRAFT TAKES A PERSON'S PRESS (the lead, 30 Nov 2026).
 *
 * An agent may draft a change to the chart and propose it; a person publishes it. Both publish doors
 * (`POST /api/admin/org/drafts/:id/publish` and `POST /api/org/drafts/:id/publish-by-power`) and the approval inbox's
 * Approve on an agent's draft ask this first:
 *
 *   - a request that came through an agent (the connector's loopback, or an agent token) is refused `person_only`;
 *   - an agent ACCOUNT is refused `agent_account`, whatever it holds.
 *
 * A person pressing Publish or Approve in the app is neither, so their press is exactly as it was.
 */
import type { Pool } from "mysql2/promise";
import { cameThroughAnAgent } from "./adminUncapped";
import { isAgentAccount } from "../repos/agentAccounts";

export const PUBLISH_WORDS = {
  personOnly: "Publishing a draft of the roles chart is a person's press. An agent drafts it; a person publishes it in the app.",
  agentAccount: "An agent account never publishes a draft of the roles chart.",
} as const;

export type PublishRefusal = { status: 403; body: { error: "person_only" | "agent_account"; message: string } };

/** Why this request may not publish, or null when it is a person's own press. Unreadable reads as an agent. */
export async function publishRefusal(req: unknown, pool: Pool, userId: string | null): Promise<PublishRefusal | null> {
  if (cameThroughAnAgent(req)) return { status: 403, body: { error: "person_only", message: PUBLISH_WORDS.personOnly } };
  if (userId == null) return null;
  const agent = await isAgentAccount(pool, userId).catch(() => true);
  return agent ? { status: 403, body: { error: "agent_account", message: PUBLISH_WORDS.agentAccount } } : null;
}
