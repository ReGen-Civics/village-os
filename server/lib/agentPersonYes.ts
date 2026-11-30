/**
 * The connector's half of a person's yes, pressed in the app (shared/agentWriteConfirm.ts), shared by `admin_request`
 * (server/lib/agentMcp.ts) and `accept_proposals` (server/lib/agentMcpProposals.ts). Kept apart so neither imports the
 * other at run time.
 */
import { AGENT_CONFIRM_WORDS } from "../../shared/agentWriteConfirm";
import type { PersonYes, ToolContext } from "./agentMcp";
import { echoHash } from "./agentTokens";

/**
 * THE SECOND CALL'S CHECK OF THE PERSON'S YES (shared/agentWriteConfirm.ts). Read before the token is verified, so a
 * call made while the yes is still waiting does not burn the token. Answers the yes to bind the token to, or a refusal.
 */
export async function personYesFor(ctx: ToolContext, tool: string, echo: unknown): Promise<{ ok: true; yes: PersonYes } | { ok: false; error: string; code: string }> {
  if (!ctx.personYes) return { ok: false, error: AGENT_CONFIRM_WORDS.notWired, code: "person_yes_not_wired" };
  const yes = await ctx.personYes.find(tool, echoHash(echo));
  if (!yes) return { ok: false, error: AGENT_CONFIRM_WORDS.notAsked, code: "person_yes_missing" };
  if (yes.status === "declined") return { ok: false, error: AGENT_CONFIRM_WORDS.declined, code: "person_said_no" };
  if (yes.status !== "confirmed") return { ok: false, error: AGENT_CONFIRM_WORDS.stillWaiting, code: "person_yes_waiting" };
  return { ok: true, yes };
}

/** The echo a confirm token is minted and verified on when a person's yes binds it: the row's id rides in it. */
export const boundEcho = (echo: Record<string, unknown>, yesId: string | null): Record<string, unknown> => (yesId ? { ...echo, confirmation: yesId } : echo);

