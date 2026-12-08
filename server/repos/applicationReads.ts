/**
 * WHEN EACH READER LAST READ AN APPLICATION (migration 0463), so the team's walkthrough marks what the applicant changed
 * since (shared/proposalEdits.ts `changedSince`). It holds a reference and a reader's id, never the applicant's words.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

/** When this reader last read this application, or null when they never have. */
export async function lastReadOf(db: Db, ref: string, userId: string): Promise<Date | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT read_at FROM application_reads WHERE ref = ? AND user_id = ? LIMIT 1", [ref, userId]);
  const at = rows[0]?.read_at;
  return at ? new Date(at) : null;
}

/** This reader has read the application now. */
export async function markRead(db: Db, ref: string, userId: string, at: Date): Promise<void> {
  await db.query("INSERT INTO application_reads (ref, user_id, read_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE read_at = VALUES(read_at)", [ref, userId, at]);
}

