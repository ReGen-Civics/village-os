/**
 * ANYONE SEATED IN A ROLE READS THE GATE (the lead, 14 Dec 2026: "Let's leave it open that anyone in a role can see
 * the gate and upvote and downvote a card, see their applications and listen to voice notes, etc, and leave comments.
 * But nothing else for now.").
 *
 * ONE QUESTION, asked at every door the Gate reads through, beside the readers each door already had: is the village's
 * dial on (`gate.role_holders_read`, OFF on the platform; a village turns it on), and is this request a PERSON seated
 * in a live role right now? Every door below asks it through `readsTheGateBySeat`, so none can be missed by a second
 * copy of the rule:
 *
 *   the board's own reads (server/routes/gateCards.ts `reader`): the cards, the votes, the comments, the timeline, the
 *     decided cards and the Questions and Joining form cards (as any board reader sees them: a name, the kind, when it
 *     arrived and its step); never the Investors tab, a form's own page, the archive or a form's move;
 *   the applications desk's list and its recordings and photo (server/routes/openProposals.ts);
 *   an application's page, its answers, its files, its photo and its voice (server/routes/openProposalDecide.ts);
 *   members' applications for a role, their list and their page (server/routes/seatApplications.ts);
 *   the garden's door to the Gate for a member without an admin sign-in (server/routes/myCapabilities.ts).
 *
 * WHAT IT NEVER OPENS: moving a stage, shortlisting, deciding, booking or scoring a conversation, a letter or its
 * draft, a form's move (that stays `intake.moderate`), a form's own page (an admin's), the Investors tab, the export, the desk's settings and links,
 * an applicant's email, and the factual AI note, which keeps the reviewers' own rule. Those doors never ask this.
 *
 * WHO IT NEVER ANSWERS YES FOR:
 *   - anyone while the dial is off;
 *   - an agent ACCOUNT (`users.is_agent = 1`), seated or not;
 *   - a call through the connector or an agent token (`cameThroughAnAgent`): reading applications through this is a
 *     person's own read, and the lead has not said a holder's agent reads the Gate through it (people only);
 *   - a seating that is an example, a documented holder with no account, or a seat in a role that is switched off;
 *   - the applicant: every door still refuses a person their own application, before it asks this.
 */
import type { Pool } from "mysql2/promise";
import { cameThroughAnAgent } from "./adminUncapped";
import { boolVar } from "./variables";
import { isAgentAccount } from "../repos/agentAccounts";
import { seatedInALiveRole } from "../repos/orgAccounts";

/** The village's dial: anyone seated in a live role reads the Gate, votes and comments (shared/gameVariables.ts). */
export const GATE_SEAT_READERS = "gate.role_holders_read";

export interface GateSeatReaderDeps {
  getPool(): Pool;
  authedUser(req: any): Promise<any | null>;
}

/**
 * THE ONE RULE: a person seated in a live role, with the village's dial on. Never an agent account, never through the
 * connector. A read alone: every write that asks it (a vote, a comment) is already a person's act at its own door.
 */
export async function readsTheGateBySeat(req: any, deps: GateSeatReaderDeps): Promise<boolean> {
  if (!boolVar(GATE_SEAT_READERS)) return false;
  if (cameThroughAnAgent(req)) return false;
  const me = await deps.authedUser(req);
  if (me?.id == null) return false;
  const pool = deps.getPool();
  const id = String(me.id);
  if (await isAgentAccount(pool, id)) return false;
  return seatedInALiveRole(pool, id);
}
