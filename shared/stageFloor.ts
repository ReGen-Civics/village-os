/**
 * THE STAGE FLOOR, SHOWN WHILE HOLDING (Rye, his no. 4 on the Gate's Q24, 28 Nov 2026, as a flag only; and 30 Nov
 * 2026, "Go with the rest of your suggestions").
 *
 * A power group may ask for a stage (`minStage`). The holders route checks it when somebody is ADDED, and nothing
 * checked it again: a holder whose stage was later lowered, or who sits in a group whose floor was raised after they
 * joined, or who holds the group through a seat (a seat linked to the group, `server/lib/seatGrants.ts`, which never
 * passed the holders route at all), held it below the floor with nothing anywhere saying so.
 *
 * This names them. It is a READ: nothing here takes a power away or refuses anything. A person decides whether to
 * raise their stage or take them out of the group.
 *
 * Pure: the caller hands the groups, the live holdings (direct and through a seat) and each person's stage.
 */

export interface FloorGroup {
  id: string;
  name?: string | null;
  minStage?: string | null;
  isExample?: boolean;
}

export interface FloorHolding {
  roleId: string;
  userId: string;
  /** Set when the holding comes through a seat (`BridgedHolding.viaOrgRoleId`). */
  viaOrgRoleId?: string | null;
}

/** One person holding one group below its floor. */
export interface BelowFloor {
  roleId: string;
  roleName: string;
  /** The stage the group asks for. */
  minStage: string;
  /** The stage the person is at now. */
  stage: string;
  /** The seat they hold the group through, or null when they hold it directly. */
  viaOrgRoleId: string | null;
}

/**
 * Every (person, group) pair below the group's floor, in the order the holdings come. A group with no floor, a floor
 * the ladder does not know, an example group, or a person whose stage is unknown is never flagged: the read says
 * only what it can show.
 */
export function belowStageFloor(
  groups: readonly FloorGroup[],
  holdings: readonly FloorHolding[],
  stageOf: (userId: string) => string | null | undefined,
  stageIndex: (stageId: string) => number,
): Array<BelowFloor & { userId: string }> {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const seen = new Set<string>();
  const out: Array<BelowFloor & { userId: string }> = [];
  for (const h of holdings) {
    const g = byId.get(h.roleId);
    if (!g || g.isExample || !g.minStage) continue;
    const needed = stageIndex(g.minStage);
    if (needed < 0) continue;
    const stage = stageOf(h.userId);
    if (!stage) continue;
    const at = stageIndex(stage);
    if (at < 0 || at >= needed) continue;
    const key = `${h.roleId}\u0000${h.userId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ userId: h.userId, roleId: g.id, roleName: String(g.name ?? g.id), minStage: g.minStage, stage, viaOrgRoleId: h.viaOrgRoleId ?? null });
  }
  return out;
}
