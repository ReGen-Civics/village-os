/**
 * EVERY PERSON'S POWERS, WITH WHERE EACH ONE COMES FROM, AS ONE FILE
 * (docs/POWER_SOURCES.md; the lead, 28 Nov 2026, relayed: "foundational and
 * extreme care in how we migrate and improve how this list is functioning").
 *
 * A proof instrument, and it changes nothing. The power-sources migration that
 * docs/POWER_SOURCES.md designs will move powers between tables. Before it
 * lands it has to show that nobody gains or loses a power the change did not
 * name, and that it has a way back. This is how it shows that:
 *
 *   1. snapshot the village (`readPowerSnapshot`);
 *   2. apply the change;
 *   3. snapshot again, and `diffSnapshots` the two: every gained and lost
 *      power is listed by person, and `checkExpected` holds the list to the
 *      changes the migration names;
 *   4. roll back, snapshot a third time, and the diff against the first must
 *      be empty.
 *
 * ── THE ANSWER IS THE GATE'S, NEVER A SECOND COPY OF ITS ORDER ─────────────
 *
 * `held` is `capabilityDecision` (shared/capabilities.ts) itself, asked with a
 * context built the way `capabilityCtx` in server/index.ts builds one: role
 * holdings that have not lapsed, the seat bridge (server/lib/seatGrants.ts),
 * badge grants and denies with dormant seasonal badges asleep, the account
 * role for the admin short-circuit, what the village holds, and the agent
 * mask. `counted` is `liveHoldersNow` (server/lib/holdersNow.ts), the counter
 * every "who holds this" door reads. `standing` is `holderStanding`
 * (server/lib/holderDoor.ts). Nothing here re-decides any of them.
 *
 * `sources` is the explanation beside the answer: EVERY plane that grants the
 * power on its own, so a person holding it two ways shows both, and losing
 * one of them shows as a source going while the power stays.
 *
 * ── WHAT IT CANNOT SEE, SAID WHERE IT IS SEEN ──────────────────────────────
 *
 *   - THE STAGE LADDER. A member's stage is computed from claims, training,
 *     membership and payments by `stageOf` in server/index.ts, and a copy of
 *     that ladder here would drift from it. So the stage plane is left out of
 *     every person's answer, and the village's rung for each key is recorded
 *     instead (`rungs`). A change to a rung shows in the diff; a member
 *     crossing a rung does not, and is not what a migration of power sources
 *     changes.
 *   - THE CONFIDENTIALITY ALIGNMENT. `records.confidential` reaches nobody
 *     without the agreement as it reads now, and that read lives behind the
 *     confidentiality route's own cache. The tool answers that key as if the
 *     person were aligned and marks it `needsAlignment`.
 *   - THE SEASON is chosen here by the same rule `seasonState` in
 *     server/index.ts uses (`runningSeasonOf` below is its twin, and the doc
 *     names it as debt). The id used is written into the snapshot, and a diff
 *     reports a context that moved, so two snapshots that disagree about the
 *     season cannot pass as a clean proof.
 */
import type { Pool } from "mysql2/promise";
import {
  ALIGNMENT_BOUND,
  ALL_CAPABILITIES,
  BREAK_GLASS_SEAT,
  STAGE_UNLOCKS,
  TRANSFERABLE,
  capabilityDecision,
  carriedBy,
  isBadgeGrantable,
  isDeniable,
  isVillageHeld,
  type Capability,
  type CapabilityCtx,
} from "../../shared/capabilities";
import { GAME_CONFIG } from "../../shared/gameConfig";
import {
  snapshotBadgeAwards,
  snapshotRoleHolders,
  snapshotRoles,
  snapshotUsers,
  type SnapshotAwardRow,
  type SnapshotHoldingRow,
  type SnapshotRoleRow,
  type SnapshotUserRow,
} from "../repos/powerSnapshot";
import { dbDocument } from "../repos/store-db";
import { isVoteAward } from "./badges";
import { capabilityHoldings } from "./capabilityHolding";
import { readGameStart } from "./gameStart";
import { holderStanding } from "./holderDoor";
import { liveHoldersNow, type HolderReads } from "./holdersNow";
import { accountTitlePowers, grantCounts, namedGrantCapabilities, type GrantRow } from "./powerSources";
import { liveGrantRows } from "../repos/powerSources";
import { effectiveLifecycle, loadModuleSettings } from "./modules";
import { launchedByVote } from "./orgDraftDecide";
import type { LapseContext } from "./orgChart";
import { normalizeSeasonConfig } from "./seasonCalendar";
import { seasonallyDormantBadgeIds } from "./seasonPatterns";
import { bridgedHoldings, effectiveHoldings, readSeatGrantSnapshot } from "./seatGrants";
import { holdingHasLapsed, roleCapabilityList } from "./stewardship";
import { loadVariables, stringVar } from "./variables";
import { SNAPSHOT_VERSION, sourceKey, type PersonPower, type PersonSnapshot, type PowerSnapshot, type PowerSource, type SnapshotContext } from "./powerSnapshotDiff";

/** The shape and the comparison live in ./powerSnapshotDiff, which loads nothing that reads a database. */
export * from "./powerSnapshotDiff";


/**
 * THE KEYS AN AGENT ACCOUNT NEVER USES, a twin of `AGENT_NEVER_KEYS` in
 * server/index.ts. That one is not exported, and exporting it would touch the
 * server's busiest file in a change that may not alter behaviour. The test
 * reads the server's own list and fails when the two differ.
 */
export const AGENT_NEVER_KEYS_TWIN = ["cash.pay", "role.pay", "token.mint", "moon.approve", "moon.approve_alone", "moon.approve_own", "steward.veto"] as const;

/** Everything the pure builder decides from, as plain rows. */
export interface SnapshotInput {
  /**
   * The present. It has to be: `liveHoldersNow` reads the real clock itself, so a "now" anywhere else would
   * have the counter and the gate judging terms at two different instants.
   */
  now: Date;
  users: readonly SnapshotUserRow[];
  roles: readonly SnapshotRoleRow[];
  /** `role_holders` rows, lapsed included. */
  holdings: readonly SnapshotHoldingRow[];
  /** What the org chart's seats grant (`bridgedHoldings`), already decided. */
  bridged: ReadonlyArray<{ id: string; roleId: string; userId: string; grantedAt: string; termEndsAt: string | null; viaOrgRoleId: string }>;
  awards: readonly SnapshotAwardRow[];
  /** Live title and direct grants (`power_grants`), as server/repos/powerSources.ts reads them. */
  grants: readonly GrantRow[];
  village: ReadonlyArray<{ capability: string; holderRoleId: string; movedByBallotId: string | null; movedByUserId: string | null; movedAt: string }>;
  rungs: Record<string, string>;
  context: Omit<SnapshotContext, "stewardSeatHolders">;
}

export const SNAPSHOT_LIMITS = [
  "The stage ladder is left out of every person's powers; the village's rung for each key is in `rungs`.",
  "records.confidential is answered as if the person held the confidentiality agreement; it is marked needsAlignment.",
  "The season is chosen by the rule seasonState uses, on the village's own date; its id is in `context`.",
] as const;

const isAccountAdmin = (role: string) => role === "admin" || role === "founder";

/** Build the snapshot from rows. Pure apart from the async counters it hands its own rows to. */
export async function buildPowerSnapshot(input: SnapshotInput): Promise<PowerSnapshot> {
  const now = input.now;
  const villageHeld = input.village
    .map((v) => v.capability)
    .filter((c) => TRANSFERABLE[c as Capability] === true);
  const roleList = new Map(input.roles.map((r) => [r.id, roleCapabilityList(r.capabilities)]));
  const holdings = effectiveHoldings(input.holdings as SnapshotHoldingRow[], input.bridged as any, now) as Array<
    SnapshotHoldingRow | (typeof input.bridged)[number]
  >;
  const asleep = new Set(input.context.dormantBadgeIds);
  const badgesLive = input.context.badgesLive;

  // The counter's own wire, handed this file's rows: the exact answer every door reads.
  const reads: HolderReads = {
    badgesLive: () => badgesLive,
    dormantBadgeIds: async () => [...input.context.dormantBadgeIds],
    badgeRows: async () =>
      input.awards.map((a) => ({ user_id: a.userId, badge_id: a.badgeId, awarded_by: a.awardedBy, capabilities: a.capabilities, denies: a.denies })),
    roleHolders: () => holdings,
    roles: () => input.roles.map((r) => ({ id: r.id, name: r.name, capabilities: roleCapabilityList(r.capabilities), isExample: r.isExample })),
    villageHeld: async () => villageHeld,
    agentIds: async () => input.users.filter((u) => u.isAgent).map((u) => u.id),
    grantRows: async () => input.grants,
    founderIds: async () => input.users.filter((u) => u.role === "founder").map((u) => u.id),
  };
  const counted = new Map<string, Set<string>>();
  for (const cap of ALL_CAPABILITIES) counted.set(cap, new Set(await liveHoldersNow(reads, cap)));
  const stewardSeatHolders = Array.from(counted.get(BREAK_GLASS_SEAT) ?? []).sort();

  const people: PersonSnapshot[] = [];
  const disagreements: PowerSnapshot["disagreements"] = [];
  const ctxOf = new Map<string, CapabilityCtx>();

  for (const user of [...input.users].sort((a, b) => a.id.localeCompare(b.id))) {
    const agent = user.isAgent;
    const live = holdings.filter((h) => h.userId === user.id && !holdingHasLapsed(h, now));
    const roleCaps = new Set<string>();
    for (const h of live) for (const c of roleList.get(h.roleId) ?? []) roleCaps.add(c);
    const mine = badgesLive ? input.awards.filter((a) => a.userId === user.id) : [];
    const grants = new Set<string>();
    const voteGrants = new Set<string>();
    const denies = new Set<string>();
    for (const a of mine) {
      if (!asleep.has(a.badgeId)) {
        for (const c of roleCapabilityList(a.capabilities)) {
          grants.add(c);
          if (isVoteAward(a.awardedBy)) voteGrants.add(c);
        }
      }
      for (const d of roleCapabilityList(a.denies)) denies.add(d);
    }
    const held = agent ? Array.from(new Set([...villageHeld, ...AGENT_NEVER_KEYS_TWIN])) : villageHeld;
    // The gate's context adds these to the role plane (`capabilityCtx`, server/index.ts), asked of the same rule.
    const grantCtx = { villageHeld, agent, now };
    const myGrants = input.grants.filter((g) => g.userId === user.id);
    for (const c of namedGrantCapabilities(myGrants, grantCtx)) roleCaps.add(c);
    const titleNamed = accountTitlePowers(user.role, grantCtx);
    for (const c of titleNamed) roleCaps.add(c);
    // The stage plane is left out: every key a stage can open reads "none" here.
    const noStage: Partial<Record<Capability, string>> = {};
    for (const k of Object.keys(STAGE_UNLOCKS) as Capability[]) noStage[k] = "none";
    const ctx: CapabilityCtx = {
      stageIndex: 0,
      stageIndexOf: () => -1,
      roleCapabilities: agent ? [] : Array.from(roleCaps),
      badgeCapabilities: agent ? [] : Array.from(grants),
      badgeVoteCapabilities: agent ? [] : Array.from(voteGrants),
      badgeDenies: Array.from(denies),
      stageUnlockOverrides: noStage,
      isAdmin: isAccountAdmin(user.role),
      isFounder: !agent && user.role === "founder",
      villageHeld: held,
      alignedConfidentiality: true,
    };
    ctxOf.set(user.id, ctx);
    const standingDeps = {
      getPool: () => {
        throw new Error("the snapshot answers launch from its own context");
      },
      launchedByVote: async () => input.context.launched,
      liveHoldersOf: async (cap: string) => Array.from(counted.get(cap) ?? []),
      capabilityCtx: async () => ({ villageHeld: ctx.villageHeld, badgeDenies: ctx.badgeDenies }),
    };

    const powers: PersonPower[] = [];
    for (const cap of ALL_CAPABILITIES) {
      const villageHolds = isVillageHeld(cap, ctx.villageHeld);
      const sources: PowerSource[] = [];
      if (ctx.isAdmin && !villageHolds) sources.push({ kind: "title", ref: user.role, since: null, until: null });
      if (!agent) {
        for (const h of live) {
          const list = roleList.get(h.roleId) ?? [];
          const direct = list.includes(cap);
          const carried = !direct && carriedBy(list, cap);
          if (!direct && !carried) continue;
          const via = "viaOrgRoleId" in h ? h.viaOrgRoleId : undefined;
          const carrier = carried ? list.find((k) => carriedBy([k], cap)) : undefined;
          sources.push({
            kind: via ? "seat" : "role",
            ref: h.roleId,
            ...(via ? { via } : {}),
            ...(carrier ? { carriedBy: carrier } : {}),
            since: h.grantedAt ?? null,
            until: h.termEndsAt ?? null,
            ...(!via ? { grantedBy: (h as SnapshotHoldingRow).grantedBy ?? null } : {}),
          });
        }
        if (titleNamed.includes(cap)) sources.push({ kind: "title", ref: user.role, via: "by name", since: null, until: null });
        for (const g of myGrants) {
          if (!grantCounts(g, grantCtx)) continue;
          const direct = g.capability === cap;
          if (!direct && !carriedBy([g.capability], cap)) continue;
          const title = g.sourceKind === "title";
          sources.push({
            kind: title ? "title" : "direct",
            ref: title ? (g.title ?? "title") : g.id,
            ...(title && g.titleId ? { via: g.titleId } : {}),
            ...(!direct ? { carriedBy: g.capability } : {}),
            since: g.startsAt,
            until: g.endsAt,
            grantedBy: g.givenByBallotId ?? g.givenBy,
          });
        }
        if (badgesLive && isBadgeGrantable(cap)) {
          for (const a of mine) {
            if (asleep.has(a.badgeId)) continue;
            if (!roleCapabilityList(a.capabilities).includes(cap)) continue;
            if (villageHolds && !isVoteAward(a.awardedBy)) continue;
            sources.push({ kind: "badge", ref: a.badgeId, since: a.awardedAt, until: a.expiresAt, grantedBy: a.awardedBy });
          }
        }
      }
      const deniedBy =
        badgesLive && isDeniable(cap) ? mine.filter((a) => roleCapabilityList(a.denies).includes(cap)).map((a) => a.badgeId).sort() : [];
      const isHeld = capabilityDecision(cap, ctx).allowed;
      const isCounted = counted.get(cap)?.has(user.id) ?? false;
      const standing = await holderStanding(standingDeps, { id: user.id, isAdmin: ctx.isAdmin }, cap);
      if (!isHeld && sources.length === 0 && deniedBy.length === 0 && !isCounted && standing === null) continue;
      sources.sort((a, b) => sourceKey(a).localeCompare(sourceKey(b)));
      powers.push({
        capability: cap,
        held: isHeld,
        sources,
        deniedBy,
        counted: isCounted,
        standing,
        ...(ALIGNMENT_BOUND.includes(cap) ? { needsAlignment: true as const } : {}),
      });
      // The counter leaves the admin short-circuit out by design, so it is held to the gate's answer with the
      // title left out too. What remains is a real disagreement: one says this person holds it, the other no.
      const heldByName = capabilityDecision(cap, { ...ctx, isAdmin: false }).allowed;
      if (isCounted !== heldByName) disagreements.push({ userId: user.id, capability: cap, held: heldByName, counted: isCounted });
    }
    if (powers.length === 0) continue;
    people.push({ userId: user.id, account: user.role, agent, example: user.isExample, powers });
  }

  return {
    version: SNAPSHOT_VERSION,
    takenAt: now.toISOString(),
    context: { ...input.context, dormantBadgeIds: [...input.context.dormantBadgeIds].sort(), stewardSeatHolders },
    roles: input.roles
      .map((r) => ({ id: r.id, name: r.name, capabilities: [...roleCapabilityList(r.capabilities)].sort() }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    village: input.village
      .map((v) => ({ ...v, counts: TRANSFERABLE[v.capability as Capability] === true }))
      .sort((a, b) => a.capability.localeCompare(b.capability)),
    rungs: Object.fromEntries(Object.entries(input.rungs).sort(([a], [b]) => a.localeCompare(b))),
    people,
    disagreements,
    limits: [...SNAPSHOT_LIMITS],
  };
}

// ── The season, as seasonState chooses it ─────────────────────────────────

/** Today's date in the village's zone, as YYYY-MM-DD; an unknown zone falls back to UTC (`todayInTz`'s rule). */
export function villageDate(tz: string, at: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/**
 * The running season: the latest one that has begun and not ended. A twin of
 * the choice inside `seasonState` in server/index.ts, which is not exported.
 */
export function runningSeasonOf(
  seasons: ReadonlyArray<{ id?: unknown; startsOn?: unknown; endsOn?: unknown; patternId?: unknown }>,
  today: string,
): { id: string; patternId: string | null } | null {
  const dated = seasons.filter((s) => !!s.startsOn).sort((a, b) => String(a.startsOn).localeCompare(String(b.startsOn)));
  const running = dated.filter((s) => String(s.startsOn) <= today && (!s.endsOn || today < String(s.endsOn)));
  const current = running.length ? running[running.length - 1] : null;
  if (!current) return null;
  return { id: String(current.id ?? ""), patternId: current.patternId ? String(current.patternId) : null };
}

// ── The read ───────────────────────────────────────────────────────────────

export interface ReadOptions {
  /** Use this season id for the seat bridge's lapse, instead of the one the calendar gives today. */
  seasonId?: string | null;
}

/**
 * Read a village and build its snapshot. Every statement under it is a read;
 * the CLI runs it inside `runReadOnly` so the pool refuses anything else.
 *
 * It loads the variables and module settings into this process's caches,
 * which is what a script run wants and what the server already holds.
 */
export async function readPowerSnapshot(pool: Pool, opts: ReadOptions = {}): Promise<PowerSnapshot> {
  const now = new Date();
  await loadVariables(pool);
  await loadModuleSettings(pool);
  const seasonDoc = dbDocument(pool, "season", GAME_CONFIG.season as any);
  await seasonDoc.load();
  const cfg = normalizeSeasonConfig(seasonDoc.get(), now);
  const running = runningSeasonOf(cfg.seasons, villageDate(cfg.timezone, now));
  const currentSeasonId = opts.seasonId !== undefined ? opts.seasonId : running?.id ?? null;
  const lapse: LapseContext = { currentSeasonId, cadence: stringVar("org.reassignment_cadence"), now };

  const users = await snapshotUsers(pool);
  const byId = new Map(users.map((u) => [u.id, u]));
  const seatSnap = await readSeatGrantSnapshot(pool, async (id) => {
    const u = byId.get(id);
    return u ? { id: u.id, email: u.email, membershipGranted: u.membershipGranted, stageGranted: u.stageGranted } : null;
  });
  const rungs: Record<string, string> = {};
  for (const cap of Object.keys(STAGE_UNLOCKS)) rungs[cap] = stringVar(`progression.unlock.${cap}`);

  return buildPowerSnapshot({
    now,
    users,
    roles: await snapshotRoles(pool),
    holdings: await snapshotRoleHolders(pool),
    bridged: bridgedHoldings(seatSnap, lapse),
    awards: await snapshotBadgeAwards(pool),
    grants: await liveGrantRows(pool),
    village: (await capabilityHoldings(pool)).map((h) => ({
      capability: h.capability,
      holderRoleId: h.holderRoleId,
      movedByBallotId: h.movedByBallotId,
      movedByUserId: h.movedByUserId,
      movedAt: h.movedAt,
    })),
    rungs,
    context: {
      launched: await launchedByVote(pool),
      gameStarted: (await readGameStart(pool)).started,
      badgesLive: effectiveLifecycle("badges") !== "off",
      currentSeasonId,
      cadence: lapse.cadence,
      dormantBadgeIds: await seasonallyDormantBadgeIds(pool, running?.patternId ?? null),
    },
  });
}
