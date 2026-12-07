/**
 * THE FIX DESK'S WATCH, its SQL (docs/FIX_DESK_SPEC.md section 7c; the rules are server/lib/fixDeskWatch.ts).
 *
 * Reads `feedback_items` (the fixes that went live) and `client_crash_sightings` (what people's browsers recorded), and
 * writes only `watch_note` and `watch_at`, each by one guarded statement that reads no other row: the production engine
 * is stricter than CI's MySQL 8 about an UPDATE that reads its own table, so nothing here does.
 *
 * TIMES. `live_at` is written by the database's own NOW() (markLive), so it is read back as `UNIX_TIMESTAMP(live_at)`,
 * which no session zone can shift, and compared against seconds the application hands in. A sighting's `at` was written
 * as an application time (recordSighting), so its windows are application times too. No comparison here mixes NOW()
 * with a time from the application.
 */
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";

/** A fix the watch may look at: a live root report, not yet watched. */
export interface WatchCandidate {
  id: string;
  /** When it went live, in milliseconds. */
  liveAtMs: number;
  pageUrl: string | null;
  contextJson: string | null;
}

/** The most fixes one run looks at. A village lands far fewer than this in a week. */
export const WATCH_BATCH = 200;

/** Every live root report that went live at or after `sinceMs` and has never been watched, oldest first. */
export async function watchCandidates(pool: Pool, sinceMs: number): Promise<WatchCandidate[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT `id`, UNIX_TIMESTAMP(`live_at`) AS live_s, `page_url`, `context_json` FROM `feedback_items` " +
      "WHERE `status` = 'done' AND `work_state` = 'live' AND `duplicate_of` IS NULL AND `watch_at` IS NULL AND `live_at` IS NOT NULL " +
      "AND UNIX_TIMESTAMP(`live_at`) >= ? ORDER BY `live_at` ASC, `id` ASC LIMIT ?",
    [Math.floor(sinceMs / 1000), WATCH_BATCH],
  );
  return rows.map((r) => ({
    id: String(r.id),
    liveAtMs: Math.round(Number(r.live_s) * 1000),
    pageUrl: r.page_url == null ? null : String(r.page_url),
    contextJson: r.context_json == null ? null : String(r.context_json),
  }));
}

/**
 * How many crashes people's browsers recorded on exactly this page, from `fromMs` (included) to `toMs` (not).
 *
 * EXACTLY means byte for byte. The column's collation compares without case (and, on some engines, without trailing
 * spaces), so a plain `route = ?` counted `/W3` as `/w3`; this file's test caught it. Both sides are cast to binary,
 * which every engine this repository meets reads the same way.
 */
export async function crashesOnPage(pool: Pool, route: string, fromMs: number, toMs: number): Promise<number> {
  if (toMs <= fromMs) return 0;
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM `client_crash_sightings` WHERE `route` = ? AND CAST(`route` AS BINARY) = CAST(? AS BINARY) AND `at` >= ? AND `at` < ?",
    [route, route, new Date(fromMs), new Date(toMs)],
  );
  return Number(rows[0]?.n ?? 0) || 0;
}

/**
 * The watch's one write: the note and when it was made, only while the report is still a live root nobody has watched.
 * Returns whether it landed. A second run, or a row that moved meanwhile, writes nothing.
 */
export async function writeWatch(pool: Pool, id: string, note: string, at: Date): Promise<boolean> {
  const [res] = await pool.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `watch_note` = ?, `watch_at` = ? " +
      "WHERE `id` = ? AND `watch_at` IS NULL AND `status` = 'done' AND `work_state` = 'live' AND `duplicate_of` IS NULL",
    [note, at, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/**
 * "SEEN": a person read the warning. The note goes and `watch_at` stays, so the watch never raises this fix again.
 * Returns whether a note was there to clear.
 */
export async function clearWatchNote(pool: Pool, id: string): Promise<boolean> {
  const [res] = await pool.query<ResultSetHeader>("UPDATE `feedback_items` SET `watch_note` = NULL WHERE `id` = ? AND `watch_note` IS NOT NULL", [id]);
  return Number(res.affectedRows ?? 0) > 0;
}

/** Whether a report with this id exists, for the Seen press's answer. */
export async function reportExists(pool: Pool, id: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT 1 AS ok FROM `feedback_items` WHERE `id` = ? LIMIT 1", [id]);
  return rows.length > 0;
}
