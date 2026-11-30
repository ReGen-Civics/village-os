/**
 * WHO HOLDS A POWER RIGHT NOW, for the doors that have to know whether this
 * village has anybody in the chair (Rye, 2026-09-15 for redemption, and again
 * 2026-09-23 for a raised hand).
 *
 * The counting rule is `liveHoldersOfCapability` in ./roleGrants, which walks
 * the gate's own planes and deliberately leaves out the admin short-circuit.
 * This file is only the wire: the caller's two caches, plus one read of the
 * badge rows for the whole village.
 *
 * The badge half honours the SAME dormancy rule the gate does. A seasonally
 * dormant badge grants nothing while its season is not running, and a deny is
 * never dormant (0050), so a sleeping badge cannot make somebody a steward and
 * a warning badge still takes it away.
 *
 * ── WHY IT TAKES THE CAPABILITY, AND WHY IT LEFT server/index.ts ───────────
 *
 * It answered `redemption.confirm` alone until 2026-09-23, when a raised hand
 * became a second caller and the alternative was a second copy of the badge
 * read. `liveHoldersOfCapability`'s own header says why two spellings of one
 * counting rule is the thing to avoid.
 *
 * It moved out of `server/index.ts` on 2026-09-24. Nothing about the counting
 * changed in the move: the caller still owns the caches and the pool, and hands
 * them in as `HolderReads`.
 *
 * NOT TO BE CONFUSED WITH `server/liveHolders.test.ts`, which is the suite for
 * `liveHoldersOfCapability` in ./roleGrants, the rule this file feeds.
 *
 * ── AN AGENT IS NEVER COUNTED (docs/POWER_SOURCES.md, 2.9; the lead, 28 Nov 2026) ──
 *
 * The gate gives an agent account nothing from a role or a badge (`capabilityCtx`
 * in server/index.ts, 0321), and until this mask the count did not know that: an
 * agent seated directly in a power group, or holding a badge, was counted as a
 * holder the gate then refused. Nothing ever acted on the count alone, since every
 * door asks the gate first, but the doors that list holders, notify them, or say
 * "nobody holds this, so the village decides" read it. So both entry points here
 * leave agents out of every plane before the rule counts. The seat bridge already
 * left them out (server/lib/seatGrants.ts); this does the same for direct rows and
 * badges. A failed read of the agent list counts as before, with a loud log, since
 * a count is never permission on its own.
 */
import { STAGE_UNLOCKS, isVillageHeld, type Capability } from "../../shared/capabilities";
import { isVoteAward } from "./badges";
import { ACCOUNT_TITLE_POWERS, grantMayCarry, type GrantRow } from "./powerSources";
import { leftEmptyByRemoval, liveHoldersOfCapability } from "./roleGrants";

/** What the caller knows and this file does not: the caches, and the badge rows. */
export interface HolderReads {
  /** Is the badges module live here. An off module's planes are not read at all. */
  badgesLive(): boolean;
  /** The badge ids asleep for this season. A deny is never dormant (0050). */
  dormantBadgeIds(): Promise<string[]>;
  /** One read of the badge capability rows for the whole village. */
  badgeRows(): Promise<unknown[]>;
  /** Who sits where, live. */
  roleHolders(): ReadonlyArray<any>;
  /** Every role this village defines, live. */
  roles(): ReadonlyArray<any>;
  /**
   * What the village holds, live. On a held key the gate counts only an award
   * a vote made (R157), so the counter does too. Absent reads as nothing held.
   */
  villageHeld?(): Promise<readonly string[]>;
  /**
   * The accounts a software agent holds (`users.is_agent`, 0321). Required, so a
   * new caller cannot forget the mask: an agent holds no power from a role or a
   * badge, and the count leaves it out the same way.
   */
  agentIds(): Promise<readonly string[]>;
  /**
   * Every live title and direct grant (`power_grants`, 0446_titles_and_direct_grants). Required for
   * the reason `agentIds` is: a count that left these out would say nobody holds a power
   * a steward holds by title.
   */
  grantRows(): Promise<readonly GrantRow[]>;
  /** The founder accounts, who hold `role.pay` by name (`ACCOUNT_TITLE_POWERS`, Q29). Required for the same reason. */
  founderIds(): Promise<readonly string[]>;
}

/** The group id a person's grants are counted under. Never a real group, and never reported as one. */
const GRANT_GROUP = (userId: string) => `grant:${userId}`;
const isGrantGroup = (id: string) => id.startsWith("grant:");

/**
 * A person's live grants, as one stand-in group each, so the counting rule
 * (`liveHoldersOfCapability`) counts them by the same planes in the same order as a
 * role: carried keys, a deny beating it, and the grant's own end date as its term.
 * `grantMayCarry` (server/lib/powerSources.ts) decides which rows may carry power, the
 * rule the gate's context asks; the end date is left to the counting rule, as a term is. Each grant is its own holding, so one that has
 * ended on its own date stops counting while the person's others go on.
 */
async function grantPlane(
  reads: HolderReads,
  agents: ReadonlySet<string>,
): Promise<{ holdings: Array<{ roleId: string; userId: string; termEndsAt: string | null }>; roles: Array<{ id: string; capabilities: string[] }> }> {
  const held = reads.villageHeld ? await reads.villageHeld() : [];
  const holdings: Array<{ roleId: string; userId: string; termEndsAt: string | null }> = [];
  const roles: Array<{ id: string; capabilities: string[] }> = [];
  for (const g of await reads.grantRows()) {
    if (!grantMayCarry(g, { villageHeld: held, agent: agents.has(g.userId) })) continue;
    const id = `${GRANT_GROUP(g.userId)}:${g.id}`;
    holdings.push({ roleId: id, userId: g.userId, termEndsAt: g.endsAt });
    roles.push({ id, capabilities: [g.capability] });
  }
  // What a founder holds by name, with no row and no end date: the same rule, the same stand-in shape.
  for (const userId of await reads.founderIds()) {
    const named = (ACCOUNT_TITLE_POWERS.founder ?? []).filter((capability) => grantMayCarry({ capability }, { villageHeld: held, agent: agents.has(String(userId)) }));
    if (named.length === 0) continue;
    const id = `${GRANT_GROUP(String(userId))}:founder`;
    holdings.push({ roleId: id, userId: String(userId), termEndsAt: null });
    roles.push({ id, capabilities: named });
  }
  return { holdings, roles };
}

/** The agent accounts, as a set. A failed read counts as before, and says so. */
async function agentSet(reads: HolderReads): Promise<ReadonlySet<string>> {
  try {
    return new Set((await reads.agentIds()).map(String));
  } catch (e) {
    console.error("[holdersNow] could not read the agent accounts, so this count may include one", e);
    return new Set();
  }
}

/** Who sits where, with every agent's row left out. */
function personHoldings(reads: HolderReads, agents: ReadonlySet<string>): ReadonlyArray<any> {
  return agents.size === 0 ? reads.roleHolders() : reads.roleHolders().filter((h) => !agents.has(String(h.userId)));
}

/** A stored list that may be an array or the JSON text of one, or neither. */
function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  try {
    const parsed = JSON.parse(String(v ?? "[]"));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Every member's badge grants and denies, read once, with sleeping grants and agents left out. */
async function badgePlanes(reads: HolderReads, agents: ReadonlySet<string>): Promise<Record<string, { grants: string[]; denies: string[] }>> {
  const badges: Record<string, { grants: string[]; denies: string[] }> = {};
  if (reads.badgesLive()) {
    const asleep = new Set(await reads.dormantBadgeIds());
    const held = reads.villageHeld ? await reads.villageHeld() : [];
    for (const r of await reads.badgeRows()) {
      const row = r as any;
      if (agents.has(String(row.user_id))) continue;
      const plane = (badges[String(row.user_id)] ??= { grants: [], denies: [] });
      if (!asleep.has(String(row.badge_id))) {
        // The gate's badge step, R157: a held key counts only from a vote's award.
        const byVote = isVoteAward(row.awarded_by);
        plane.grants.push(...asList(row.capabilities).filter((c) => byVote || !isVillageHeld(c as Capability, held)));
      }
      plane.denies.push(...asList(row.denies));
    }
  }
  return badges;
}

/** Every member who holds `capability` today, counted the way the gate counts. */
export async function liveHoldersNow(reads: HolderReads, capability: string): Promise<string[]> {
  const agents = await agentSet(reads);
  const grants = await grantPlane(reads, agents);
  return liveHoldersOfCapability(
    [...personHoldings(reads, agents), ...grants.holdings],
    [...reads.roles(), ...grants.roles],
    capability,
    new Date(),
    await badgePlanes(reads, agents),
  );
}

/**
 * The powers the village holds that one removal would leave with nobody, for
 * every person in every group (`leftEmptyByRemoval` in ./roleGrants says how).
 *
 * `stageUnlocks` is the village's own rung for each key a stage can open, as
 * the gate reads it. A key with a rung is left out, since every member at that
 * stage still holds it and this count cannot see them.
 */
export async function leftEmptyByRemovalNow(
  reads: HolderReads,
  villageHeld: readonly string[],
  stageUnlocks: Readonly<Record<string, string | undefined>>,
): Promise<Record<string, Record<string, string[]>>> {
  const roleOnly = villageHeld.filter((cap) => {
    const rung = stageUnlocks[cap] || (STAGE_UNLOCKS as Record<string, string | undefined>)[cap];
    return !rung || rung === "none";
  });
  if (!roleOnly.length) return {};
  const agents = await agentSet(reads);
  const grants = await grantPlane(reads, agents);
  const out = leftEmptyByRemoval(
    [...personHoldings(reads, agents), ...grants.holdings],
    [...reads.roles(), ...grants.roles],
    roleOnly,
    new Date(),
    await badgePlanes(reads, agents),
  );
  // A grant counts as somebody holding the power, and is never itself a group anybody removes here.
  for (const id of Object.keys(out)) if (isGrantGroup(id)) delete out[id];
  return out;
}
