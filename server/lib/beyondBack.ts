/**
 * BEYOND THE ROLE, OFFERED BACK AT THE SEASON'S END (the lead, 1 Dec 2026: "yes").
 *
 * For one member and one season: each of their applications adopted for that season, with the roles it held and
 * the Beyond the role answers they wrote for it, as written (from the member door's answers, or from the role
 * proposal it came from). Only answered sections come back. It reads the member's OWN applications only, so it is
 * theirs to read and nobody else's; the season summary route asks it for the signed-in asker alone.
 */
import type { Pool } from "mysql2/promise";
import { beyondForReader, type BeyondAnswers } from "../../shared/beyondTheRole";
import { applicationsOfCandidates } from "../repos/seatApplications";
import { proposalsForApplications } from "../repos/roleProposals";
import { listOrgRoles } from "./orgChart";

export async function beyondOfSeason(pool: Pool, userId: string, seasonId: string): Promise<Array<{ roles: string[]; answers: BeyondAnswers }>> {
  const mine = (await applicationsOfCandidates(pool, [userId])).filter((a) => a.status === "adopted" && a.termSeasonId === seasonId);
  if (!mine.length) return [];
  const proposals = await proposalsForApplications(pool, mine.map((a) => a.id));
  const names = new Map((await listOrgRoles(pool)).map((r) => [r.id, r.name]));
  const out: Array<{ roles: string[]; answers: BeyondAnswers }> = [];
  for (const a of mine) {
    const answers = beyondForReader(a.answers?.beyond ?? proposals.get(a.id)?.body.season.beyond);
    if (answers) out.push({ roles: a.seatIds.map((id) => names.get(id) ?? id), answers });
  }
  return out;
}
