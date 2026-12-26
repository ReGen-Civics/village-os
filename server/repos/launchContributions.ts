/**
 * The `launch_contributions` table (drizzle/0476), and the one row that serializes writes to it.
 *
 * THE GATE. Every write, and the stamping that opens a launch vote, locks `app_config`
 * `launch-contributions` first. Two founders therefore take turns, and a vote that is opening sees
 * every write that committed before it (server/lib/launchContributions.ts says what it then does).
 * The same row holds the founders' "nobody gave anything before".
 */
import { LAUNCH_CONTRIBUTION_SOURCES } from "../../shared/launchContributions";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

const GATE = "launch-contributions";

export interface ContributionRow {
  id: string;
  userId: string;
  tokenSlug: string;
  kind: "cash" | "other";
  totalUnits: number;
  givenUnits: number;
  decimals: number;
  reason: string;
  enteredBy: string;
  changedBy: string | null;
  ballotId: string | null;
  revision: number;
  stampedRevision: number | null;
}

type Fields = Omit<ContributionRow, "ballotId" | "revision" | "stampedRevision" | "enteredBy" | "changedBy">;

export interface NoneAnswer {
  by: string;
  at: string;
}

const COLUMNS = "`id`, `to_user_id`, `token_slug`, `kind`, `total_units`, `given_units`, `decimals`, `reason`, `entered_by`, `changed_by`, `ballot_id`, `revision`, `stamped_revision`";

const toRow = (r: RowDataPacket): ContributionRow => ({
  id: String(r.id),
  userId: String(r.to_user_id),
  tokenSlug: String(r.token_slug),
  kind: r.kind === "cash" ? "cash" : "other",
  totalUnits: Number(r.total_units),
  givenUnits: Number(r.given_units),
  decimals: Number(r.decimals),
  reason: String(r.reason),
  enteredBy: String(r.entered_by),
  changedBy: r.changed_by == null ? null : String(r.changed_by),
  ballotId: r.ballot_id == null ? null : String(r.ballot_id),
  revision: Number(r.revision),
  stampedRevision: r.stamped_revision == null ? null : Number(r.stamped_revision),
});

export async function contributionRows(db: Pool | PoolConnection, lock = false): Promise<ContributionRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`launch_contributions\` ORDER BY \`id\`${lock ? " FOR UPDATE" : ""}`);
  return rows.map(toRow);
}

export async function contributionRowsOfBallot(db: Pool | PoolConnection, ballotId: string): Promise<ContributionRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`launch_contributions\` WHERE \`ballot_id\` = ? ORDER BY \`id\``, [ballotId]);
  return rows.map(toRow);
}

export async function contributionRowsOfMember(db: Pool, userId: string): Promise<ContributionRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`launch_contributions\` WHERE \`to_user_id\` = ? ORDER BY \`id\``, [userId]);
  return rows.map(toRow);
}

/** Make the gate row if it is not there, outside any transaction of the caller's. */
export async function ensureGate(pool: Pool): Promise<void> {
  await pool.query("INSERT IGNORE INTO `app_config` (`config_key`, `value`) VALUES (?, ?)", [GATE, JSON.stringify({ none: null })]);
}

/** Lock the gate on the caller's transaction and read the "nobody" answer under it. */
export async function lockGate(conn: PoolConnection): Promise<NoneAnswer | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT `value` FROM `app_config` WHERE `config_key` = ? FOR UPDATE", [GATE]);
  return noneOf(rows[0]?.value);
}

export async function readNone(db: Pool | PoolConnection): Promise<NoneAnswer | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `value` FROM `app_config` WHERE `config_key` = ?", [GATE]);
  return noneOf(rows[0]?.value);
}

function noneOf(value: unknown): NoneAnswer | null {
  if (value == null) return null;
  const doc = typeof value === "string" ? JSON.parse(value) : (value as { none?: NoneAnswer | null });
  return doc?.none ?? null;
}

export async function writeNone(conn: PoolConnection, none: NoneAnswer | null): Promise<void> {
  await conn.query("UPDATE `app_config` SET `value` = ? WHERE `config_key` = ?", [JSON.stringify({ none }), GATE]);
}

export async function insertContribution(conn: PoolConnection, r: Fields & { enteredBy: string }): Promise<void> {
  await conn.query(
    "INSERT INTO `launch_contributions` (`id`, `to_user_id`, `token_slug`, `kind`, `total_units`, `given_units`, `decimals`, `reason`, `entered_by`) VALUES (?,?,?,?,?,?,?,?,?)",
    [r.id, r.userId, r.tokenSlug, r.kind, r.totalUnits, r.givenUnits, r.decimals, r.reason, r.enteredBy],
  );
}

export async function updateContribution(conn: PoolConnection, r: Fields & { changedBy: string }): Promise<void> {
  await conn.query(
    "UPDATE `launch_contributions` SET `to_user_id` = ?, `token_slug` = ?, `kind` = ?, `total_units` = ?, `given_units` = ?, `decimals` = ?, " +
      "`reason` = ?, `changed_by` = ?, `revision` = `revision` + 1 WHERE `id` = ?",
    [r.userId, r.tokenSlug, r.kind, r.totalUnits, r.givenUnits, r.decimals, r.reason, r.changedBy, r.id],
  );
}

export async function deleteContribution(conn: PoolConnection, id: string): Promise<void> {
  await conn.query("DELETE FROM `launch_contributions` WHERE `id` = ?", [id]);
}

/** What else is waiting for each member in each token: moon shares not yet posted (minor units) and mint requests (whole). */
export async function waitingByMember(pool: Pool): Promise<{ moon: Map<string, number>; mint: Map<string, number> }> {
  const keyed = (rows: RowDataPacket[]) => new Map(rows.map((r) => [`${r.to_user_id}|${r.token_slug}`, Number(r.n)]));
  const [moon] = await pool.query<RowDataPacket[]>(
    "SELECT `to_user_id`, `token_slug`, SUM(`units`) AS n FROM `quest_owed_postings` WHERE `source` = 'moon_invoice_reward' AND `state` IN ('awaiting', 'owed') GROUP BY `to_user_id`, `token_slug`",
  );
  const [mint] = await pool.query<RowDataPacket[]>(
    "SELECT `to_user_id`, `token_slug`, SUM(`amount`) AS n FROM `admin_mint_requests` WHERE `status` = 'pending' GROUP BY `to_user_id`, `token_slug`",
  );
  return { moon: keyed(moon), mint: keyed(mint) };
}

/** What every member holds of every token now, in minor units, keyed `account|token`: one read for the whole list. */
export async function heldByAccount(pool: Pool): Promise<Map<string, number>> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT `account_id`, `token_type`, `balance` FROM `token_balances` WHERE `account_id` LIKE 'mem:%' AND `balance` <> 0");
  return new Map(rows.map((r) => [`${r.account_id}|${r.token_type}`, Number(r.balance)]));
}

/** A member's own lines as their data export hands them over: what was listed, in the ledger's minor units. */
export async function exportContributionsOf(pool: Pool, userId: string): Promise<Array<Record<string, unknown>>> {
  return (await contributionRowsOfMember(pool, userId)).map((r) => ({
    token: r.tokenSlug,
    kind: r.kind,
    totalUnits: r.totalUnits,
    alreadyGivenUnits: r.givenUnits,
    decimals: r.decimals,
    reason: r.reason,
    stampedByVote: r.ballotId,
  }));
}

/** A line whose person has left, taken off outside any founder's write. */
export async function removeContributionRow(pool: Pool, id: string): Promise<void> {
  await pool.query("DELETE FROM `launch_contributions` WHERE `id` = ?", [id]);
}

/** Stamp every line with the ballot that is opening, on that ballot's own transaction. */
export async function stampContributions(conn: PoolConnection, ballotId: string): Promise<void> {
  await conn.query("UPDATE `launch_contributions` SET `ballot_id` = ?, `stamped_revision` = `revision`", [ballotId]);
}

/** The erasure's writes: their own lines go, and their name comes off lines they entered. Answers the ids of the lines that went. */
export async function forgetContributionsOf(pool: Pool, userId: string): Promise<string[]> {
  // Read before the delete: afterwards nothing says which lines there were.
  const ids = (await contributionRowsOfMember(pool, userId)).map((r) => r.id);
  await pool.query("DELETE FROM `launch_contributions` WHERE `to_user_id` = ?", [userId]);
  await pool.query("UPDATE `launch_contributions` SET `entered_by` = '' WHERE `entered_by` = ?", [userId]);
  await pool.query("UPDATE `launch_contributions` SET `changed_by` = '' WHERE `changed_by` = ?", [userId]);
  // The reason is a founder's words about this person: the copy kept beside the posting goes too.
  await pool.query("UPDATE `quest_owed_postings` SET `description` = '' WHERE `to_user_id` = ? AND `source` IN (?, ?)", [userId, ...LAUNCH_CONTRIBUTION_SOURCES]);
  return ids;
}
