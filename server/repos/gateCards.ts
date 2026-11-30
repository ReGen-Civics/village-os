/**
 * `gate_card_votes` and `gate_card_comments` (0447): people's votes and notes on the Gate's
 * cards. Every statement the two tables run lives here. The rules are shared/gateCards.ts; the door is
 * server/routes/gateCards.ts. Raw SQL only.
 *
 * NOTHING HERE IS READ BY A MODEL OR BY ANY STEP OF THE PROCESS: a vote sorts the board and does nothing else.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { StoredVote } from "../../shared/gateCards";

type Db = Pool | PoolConnection;

/** One person's vote on one card: set, replaced (the unique key keeps one), or removed. */
export async function setVote(db: Db, i: { ref: string; userId: string; vote: StoredVote | null; at: Date }): Promise<void> {
  if (i.vote === null) {
    await db.query("DELETE FROM gate_card_votes WHERE application_ref = ? AND user_id = ?", [i.ref, i.userId]);
    return;
  }
  await db.query(
    "INSERT INTO gate_card_votes (application_ref, user_id, vote, updated_at) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE vote = VALUES(vote), updated_at = VALUES(updated_at)",
    [i.ref, i.userId, i.vote, i.at],
  );
}

export interface VoteTally {
  up: number;
  down: number;
}

/** Every card's ups and downs. */
export async function tallies(db: Db): Promise<Map<string, VoteTally>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT application_ref, SUM(CASE WHEN vote > 0 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN vote < 0 THEN 1 ELSE 0 END) AS down FROM gate_card_votes GROUP BY application_ref",
  );
  return new Map(rows.map((r) => [String(r.application_ref), { up: Number(r.up), down: Number(r.down) }]));
}

/** This person's own votes, by card. */
export async function votesBy(db: Db, userId: string): Promise<Map<string, StoredVote>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT application_ref, vote FROM gate_card_votes WHERE user_id = ?", [userId]);
  return new Map(rows.map((r) => [String(r.application_ref), (Number(r.vote) > 0 ? 1 : -1) as StoredVote]));
}

/** How many comments each card has. */
export async function commentCounts(db: Db): Promise<Map<string, number>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT application_ref, COUNT(*) AS n FROM gate_card_comments GROUP BY application_ref");
  return new Map(rows.map((r) => [String(r.application_ref), Number(r.n)]));
}

/** When each application's review last took a step: its ref and the time. Only times; no step's kind or detail. */
export async function lastStepTimes(db: Db): Promise<Map<string, Date>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT application_ref, MAX(stamped_at) AS at FROM application_steps GROUP BY application_ref");
  return new Map(rows.map((r) => [String(r.application_ref), new Date(r.at)]));
}

export interface StoredComment {
  id: number;
  authorUserId: string;
  body: string;
  createdAt: Date;
}

export async function commentsOf(db: Db, ref: string): Promise<StoredComment[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, author_user_id, body, created_at FROM gate_card_comments WHERE application_ref = ? ORDER BY id", [ref]);
  return rows.map((r) => ({ id: Number(r.id), authorUserId: String(r.author_user_id), body: String(r.body), createdAt: new Date(r.created_at) }));
}

export async function addComment(db: Db, i: { ref: string; userId: string; body: string; at: Date }): Promise<number> {
  const [r] = await db.query<any>("INSERT INTO gate_card_comments (application_ref, author_user_id, body, created_at) VALUES (?,?,?,?)", [i.ref, i.userId, i.body, i.at]);
  return Number(r.insertId);
}

/** A comment removed by the person who wrote it. True when one went. */
export async function removeOwnComment(db: Db, i: { ref: string; id: number; userId: string }): Promise<boolean> {
  const [r] = await db.query<any>("DELETE FROM gate_card_comments WHERE id = ? AND application_ref = ? AND author_user_id = ?", [i.id, i.ref, i.userId]);
  return Number(r.affectedRows) > 0;
}

/** Every vote and comment on these applications, deleted with their review. */
export async function deleteGateCardsOf(db: Db, refs: readonly string[]): Promise<void> {
  if (!refs.length) return;
  await db.query("DELETE FROM gate_card_votes WHERE application_ref IN (?)", [[...refs]]);
  await db.query("DELETE FROM gate_card_comments WHERE application_ref IN (?)", [[...refs]]);
}

/** The votes and comments a member made, deleted when they are erased. */
export async function forgetGateCardsBy(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM gate_card_votes WHERE user_id = ?", [userId]);
  await db.query("DELETE FROM gate_card_comments WHERE author_user_id = ?", [userId]);
}
