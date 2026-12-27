/**
 * `notifications`: which of these notices went out, by their dedupe keys. One key stands for one event and one person
 * (server/lib/notify.ts), so a producer that words an event in two ways can ask whether the person has read the other one.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

export async function noticesSent(pool: Pool, keys: readonly string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT dedupe_key FROM notifications WHERE dedupe_key IN (?)", [[...keys]]);
  return new Set(rows.map((r) => String(r.dedupe_key)));
}
