/**
 * THE ONE GATE, FED THE WAY server/index.ts FEEDS IT, for a route suite that gives somebody a badge.
 *
 * A route module asks `mayAct(req, cap)`; in the server that is `capabilityDecision` over `capabilityCtx(user)`. This
 * builds the same verdict from the same rows: the viewer's badge grants read by `badgeGrantsFor` off the scratch
 * schema, an agent account given no role or badge capability (the rule `capabilityCtx` keeps, 0321), and no admin
 * short-circuit (the suites' viewers are members). It decides with the real gate, so a badge on a key
 * `BADGE_GRANTABLE` refuses, or a key it does not carry, is refused here exactly as it is there.
 *
 * What it does not reproduce: roles (none of these suites seat a role carrying the key), stage unlocks, and the
 * badges module's lifecycle (on here). Never used outside tests.
 */
import type { Pool } from "mysql2/promise";
import { capabilityDecision, type Capability } from "../../shared/capabilities";
import type { CapabilityVerdict } from "../lib/appDeps";
import { badgeGrantsFor } from "../lib/badges";
import { isAgentAccount } from "../repos/agentAccounts";

/** `mayAct` for a suite whose viewer is read from its own state. */
export function badgeGate(pool: () => Pool, viewer: () => string | null) {
  return async (_req: unknown, cap: Capability): Promise<CapabilityVerdict> => {
    const id = viewer();
    const refused = (source: string): CapabilityVerdict => ({ ok: false, reachedPast: false, villageHolds: false, source, message: "auth_required", needsOverride: false, overrideAvailable: false, holderName: null });
    if (!id) return refused("not granted");
    const agent = await isAgentAccount(pool(), id);
    const grants = await badgeGrantsFor(pool(), id, []);
    const d = capabilityDecision(cap, {
      stageIndex: 0,
      stageIndexOf: () => -1,
      roleCapabilities: [],
      badgeCapabilities: agent ? [] : grants.capabilities,
      badgeVoteCapabilities: agent ? [] : grants.voteCapabilities,
      badgeDenies: grants.denies,
      isAdmin: false,
    });
    return d.allowed ? { ...refused(d.source), ok: true, message: "" } : refused(d.source);
  };
}

/** A granted badge carrying these keys, awarded to each of these accounts, on the scratch schema. */
export async function giveBadge(pool: Pool, badgeId: string, capabilities: readonly string[], userIds: readonly string[], awardedBy: string): Promise<void> {
  await pool.query("INSERT INTO badges (id, name, kind, capabilities, denies, active) VALUES (?,?,?,?,?,1)", [badgeId, "Welcome guide / interviewer", "granted", JSON.stringify(capabilities), "[]"]); // module-review-ok: fixture SQL on a suite's own scratch schema
  for (const userId of userIds) {
    await pool.query("INSERT INTO badge_awards (id, badge_id, user_id, awarded_by) VALUES (?,?,?,?)", [`award-${badgeId}-${userId}`.slice(0, 64), badgeId, userId, awardedBy]); // module-review-ok: the award half of the same fixture
  }
}
