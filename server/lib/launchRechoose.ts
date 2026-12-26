/**
 * How many org-chart roles read "ready to be re-chosen" once another season runs.
 *
 * A launch that turns the season keeps every role's end date and still reopens seats, where the
 * village re-chooses them at each season (`org.reassignment_cadence`, server/lib/orgChart.ts
 * `isLapsed`). The launch document and the list of what the vote changes say how many, so the
 * same rule that will mark them is the one that counts them. Reads, and writes nothing.
 */
import type { Pool } from "mysql2/promise";
import { seasonTurnAtLaunch, type TurnSeason } from "./launchSeasonTurn";
import { isLapsed, listOrgAssignments, listOrgRoles } from "./orgChart";

export async function rolesToRechoose(
  pool: Pool,
  cadence: string,
  from: string | null,
  to: string,
  now: Date = new Date(),
): Promise<number> {
  const [roles, seats] = await Promise.all([listOrgRoles(pool), listOrgAssignments(pool)]);
  const real = new Map(roles.filter((r) => r.active && !r.isExample).map((r) => [r.id, r]));
  const out = new Set<string>();
  for (const seat of seats) {
    const role = real.get(seat.orgRoleId);
    if (!role || (seat as { isExample?: boolean }).isExample) continue;
    const lapsed = (currentSeasonId: string | null) => isLapsed(seat, role, { cadence, currentSeasonId, now }).lapsed;
    if (!lapsed(from) && lapsed(to)) out.add(role.id);
  }
  return out.size;
}

/** The same count for a launch on `day`, and nothing when the launch turns no season. */
export async function rolesReChosenAtLaunch(pool: Pool, cadence: string, seasons: readonly TurnSeason[], day: string): Promise<number> {
  const turn = seasonTurnAtLaunch(seasons, day);
  return turn.turned ? rolesToRechoose(pool, cadence, turn.from?.id ?? null, turn.to.id) : 0;
}
