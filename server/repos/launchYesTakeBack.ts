/**
 * `ballot_votes` on the village's open launch ballots: taking back the yes of
 * a founder who was stood down (Rye, 2026-11-28: "A founder stood down before
 * the vote carries loses their yes").
 *
 * Only a yes is taken. A no the founder gave stays where it is, so nobody can
 * make the vote carry by standing a founder down. The caller,
 * `takeBackLaunchYes` in server/lib/ballots.ts, owns the rule and the audit
 * line; this file is the enumerable home of the two statements, as the raw SQL
 * burn-down register asks.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

/** The ids of every open ballot of `subjectType` this account said yes on. */
export async function openYesBallotIds(pool: Pool, subjectType: string, userId: string): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT v.ballot_id FROM ballot_votes v JOIN ballots b ON b.id = v.ballot_id " +
      "WHERE b.subject_type = ? AND b.status = 'open' AND v.user_id = ? AND v.choice = 'yes'",
    [subjectType, userId],
  );
  return rows.map((r) => String(r.ballot_id));
}

/** Remove this account's yes from one ballot. A no or an abstention is never touched. */
export async function deleteYesVote(pool: Pool, ballotId: string, userId: string): Promise<void> {
  await pool.query("DELETE FROM ballot_votes WHERE ballot_id = ? AND user_id = ? AND choice = 'yes'", [ballotId, userId]);
}
