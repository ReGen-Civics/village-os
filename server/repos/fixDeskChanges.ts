/**
 * WHAT PEOPLE'S REPORTS CHANGED, the rows (docs/FIX_DESK_SPEC.md section 7d; the route is
 * server/routes/fixDeskChanges.ts, the contract shared/fixDeskChanges.ts).
 *
 * THE LIST. A root report (no repeat) of a fix or a feature (`bug` or `idea`) whose fix is live on this village: status
 * `done`, work state `live`, and a `live_at` (`markLive` in server/repos/fixDesk.ts sets all three in one statement).
 * A fix reopened by "Not yet" is `planned` and `reopened` until it goes live again, so it is not here; a declined
 * report is not here; a repeat is never a line of its own, it is counted with its root. Newest `live_at` first, then
 * the id, so a page boundary between two fixes that went live in the same second is still stable.
 *
 * THE NAMES ARE DECIDED IN SQL. The names query returns a row only for a report whose reporter chose to be named
 * (`show_name` = 1) AND is still a person of this village: not an example account, not an agent's account, not erased
 * (a tombstone's address ends in @anonymized.invalid, the platform's one test, server/lib/oauthAccounts.ts
 * `isTombstone`), and still admitted (a member who left has `membership_granted` cleared and no rung,
 * server/lib/exitResolve.ts; a founder is a member). So the name of anybody else is never read out of the database by
 * this code at all, and cannot reach an answer by mistake.
 *
 * THE COUNT is of different people: every distinct reporter who signed the root or a repeat that was not declined,
 * plus each report nobody signed (a visitor cannot be told apart from another visitor, so each counts once).
 *
 * Reads only, and every read is one bounded statement over the page's ids: never a query per fix.
 *
 * THE SWITCH. "Show my name beside fixes I reported" is one choice per person: `setShowName` writes it on every report
 * they sent, and `showNameOf` reads it back from their newest report (a report sent later takes it at insert,
 * `insertFeedbackItem` in server/repos/fixDesk.ts). Off unless they turn it on (the column's default, migration 0455).
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

/** A live root as the list reads it. The work order is read only for its first line, in the route. */
export interface LiveRoot {
  id: string;
  kind: "bug" | "idea";
  judgeLane: string | null;
  workBrief: string | null;
  /** When it went live, in whole seconds since 1970 (UNIX_TIMESTAMP: the same instant whatever the session's zone). */
  liveSeconds: number;
}

/** The rule for "this fix is live, and is a line of its own". */
const LIVE_ROOT =
  "`duplicate_of` IS NULL AND `status` = 'done' AND `work_state` = 'live' AND `live_at` IS NOT NULL AND `kind` IN ('bug','idea')";

/**
 * One page of live roots, newest first, strictly older than `after` when one is given. Reads `limit + 1` rows, so the
 * caller knows whether an older page exists without a second query.
 */
export async function liveRoots(db: Db, a: { after: { liveSeconds: number; id: string } | null; limit: number }): Promise<LiveRoot[]> {
  const take = Math.max(1, Math.min(51, Math.floor(a.limit) + 1));
  const where = a.after ? `${LIVE_ROOT} AND (UNIX_TIMESTAMP(\`live_at\`) < ? OR (UNIX_TIMESTAMP(\`live_at\`) = ? AND \`id\` < ?))` : LIVE_ROOT;
  const params: unknown[] = a.after ? [a.after.liveSeconds, a.after.liveSeconds, a.after.id, take] : [take];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT \`id\`, \`kind\`, \`judge_lane\`, \`work_brief\`, UNIX_TIMESTAMP(\`live_at\`) AS live_s FROM \`feedback_items\` WHERE ${where} ORDER BY \`live_at\` DESC, \`id\` DESC LIMIT ?`,
    params,
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: r.kind === "idea" ? "idea" : "bug",
    judgeLane: r.judge_lane == null ? null : String(r.judge_lane),
    workBrief: r.work_brief == null ? null : String(r.work_brief),
    liveSeconds: Math.floor(Number(r.live_s ?? 0)) || 0,
  }));
}

/** How many different people reported each of these roots: the root and its repeats that were not declined. */
export async function peopleCounts(db: Db, rootIds: readonly string[]): Promise<Map<string, number>> {
  const ids = Array.from(new Set(rootIds.filter(Boolean)));
  if (ids.length === 0) return new Map();
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(`duplicate_of`, `id`) AS root, COUNT(DISTINCT `submitted_by`) + COALESCE(SUM(`submitted_by` IS NULL), 0) AS people " +
      "FROM `feedback_items` WHERE `id` IN (?) OR (`duplicate_of` IN (?) AND `status` <> 'declined') GROUP BY COALESCE(`duplicate_of`, `id`)",
    [ids, ids],
  );
  return new Map(rows.map((r) => [String(r.root), Math.max(1, Math.floor(Number(r.people ?? 1)) || 1)]));
}

/**
 * THE ONE RULE for whose name may show on the page of fixes, over the `users` row aliased `u`: still a person of this
 * village (not an example account, not an agent's, not erased) and admitted (see the header). The list reads names
 * through it, and `nameCanShow` asks it of one person for the line under their switch, so the two can never disagree.
 */
const NAMEABLE =
  "(COALESCE(u.`is_example`, 0) = 0 AND COALESCE(u.`is_agent`, 0) = 0 " +
  "AND LOWER(u.`email`) NOT LIKE '%@anonymized.invalid' " +
  "AND (u.`membership_granted` = 1 OR (u.`stage_granted` IS NOT NULL AND u.`stage_granted` <> '') OR u.`role` = 'founder'))";

/** Whether this person's name can show on the page of fixes yet, by the list's own rule (`NAMEABLE`). */
export async function nameCanShow(db: Db, userId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT 1 AS ok FROM \`users\` u WHERE u.\`id\` = ? AND ${NAMEABLE} LIMIT 1`, [userId]);
  return rows.length > 0;
}

/** At most this many named reporters are read in one go, across the whole page. */
export const NAMED_READ_MAX = 1000;

/**
 * The reporters of these roots who chose to be named and may be (see the header), oldest report first: one row per
 * report. Nobody else's id or name is selected.
 */
export async function namedReporters(db: Db, rootIds: readonly string[]): Promise<Array<{ root: string; who: string; name: string }>> {
  const ids = Array.from(new Set(rootIds.filter(Boolean)));
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(f.`duplicate_of`, f.`id`) AS root, u.`id` AS who, u.`name` AS name " +
      "FROM `feedback_items` f JOIN `users` u ON u.`id` = f.`submitted_by` " +
      "WHERE (f.`id` IN (?) OR (f.`duplicate_of` IN (?) AND f.`status` <> 'declined')) " +
      "AND f.`show_name` = 1 " +
      `AND ${NAMEABLE} ` +
      "ORDER BY f.`created_at` ASC, f.`id` ASC LIMIT ?",
    [ids, ids, NAMED_READ_MAX],
  );
  return rows.map((r) => ({ root: String(r.root), who: String(r.who), name: String(r.name ?? "") }));
}

/** Turn the choice on or off on every report this person sent, and on nobody else's. */
export async function setShowName(db: Db, userId: string, on: boolean): Promise<void> {
  await db.query("UPDATE `feedback_items` SET `show_name` = ? WHERE `submitted_by` = ?", [on ? 1 : 0, userId]);
}

/** This person's choice, read from their newest report. Off when they have sent none. */
export async function showNameOf(db: Db, userId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `show_name` FROM `feedback_items` WHERE `submitted_by` = ? ORDER BY `created_at` DESC, `id` DESC LIMIT 1",
    [userId],
  );
  return Number(rows[0]?.show_name ?? 0) === 1;
}
