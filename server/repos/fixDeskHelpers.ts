/**
 * WHO HELPED (docs/FIX_DESK_SPEC.md section 7a, "Tracking"). Rye, 4 Dec 2026: "Also we want to track who's giving
 * fixes/feature requests and which ones are accepted so that we can give them tokens for helping evolve it."
 *
 * It reads; it writes nothing, and it moves no value. Thanks in tokens are sent from the Store (server/lib/fixThanks.ts),
 * and this view shows what each person has been sent.
 *
 * One plain aggregate SELECT over EVERY report (never only the newest 300 the board reads), one row per person who
 * signed a report and one for the reports nobody signed:
 *   sent          reports they sent
 *   accepted      of those, roots that were accepted (status planned or done)
 *   live          of those, roots that are live (status done)
 *   confirmed     their own reports, roots or repeats, they answered "fixed"
 *   alsoReported  their reports that repeat a root that was accepted or is live: they said what someone said first
 *   declined      their reports that were declined
 *   lastAt        when they last sent one
 *   thanked       what they have been sent in thanks for fixes, per token (feedback_thanks, status sent), by token name
 * The name is the users table's, as the admin list shows it: an erased member's row keeps its id with the departed
 * name (server/lib/erasure.ts), so they read "A departed member", exactly as on the board.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

export interface HelperRow {
  /** The person's id, or null for the reports nobody signed. */
  userId: string | null;
  name: string | null;
  sent: number;
  accepted: number;
  live: number;
  confirmed: number;
  alsoReported: number;
  declined: number;
  lastAt: string | null;
  thanked: Array<{ token: string; amount: number }>;
}

const n = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));

/** Every helper, sorted by live, then accepted, then also reported, then name; the unsigned reports last. */
export async function fixDeskHelpers(db: Db): Promise<HelperRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT f.`submitted_by` AS who, MAX(u.`name`) AS name, COUNT(*) AS sent, " +
      "COALESCE(SUM(f.`duplicate_of` IS NULL AND f.`status` IN ('planned','done')), 0) AS accepted, " +
      "COALESCE(SUM(f.`duplicate_of` IS NULL AND f.`status` = 'done'), 0) AS live, " +
      "COALESCE(SUM(f.`reporter_verdict` = 'fixed'), 0) AS confirmed, " +
      "COALESCE(SUM(r.`id` IS NOT NULL AND r.`status` IN ('planned','done')), 0) AS also_reported, " +
      "COALESCE(SUM(f.`status` = 'declined'), 0) AS declined, " +
      "MAX(f.`created_at`) AS last_at " +
      "FROM `feedback_items` f " +
      "LEFT JOIN `feedback_items` r ON r.`id` = f.`duplicate_of` " +
      "LEFT JOIN `users` u ON u.`id` = f.`submitted_by` " +
      "GROUP BY f.`submitted_by`",
  );
  const out: HelperRow[] = rows.map((r) => ({
    userId: r.who == null ? null : String(r.who),
    name: r.who == null || r.name == null ? null : String(r.name),
    sent: n(r.sent),
    accepted: n(r.accepted),
    live: n(r.live),
    confirmed: n(r.confirmed),
    alsoReported: n(r.also_reported),
    declined: n(r.declined),
    lastAt: iso(r.last_at),
    thanked: [],
  }));
  // What each has been sent in thanks (server/lib/fixThanks.ts): one more plain aggregate over every sent row.
  const [sent] = await db.query<RowDataPacket[]>(
    "SELECT t.`user_id` AS who, COALESCE(MAX(k.`name`), t.`token_slug`) AS token, COALESCE(SUM(t.`amount`), 0) AS total " +
      "FROM `feedback_thanks` t LEFT JOIN `tokens` k ON k.`slug` = t.`token_slug` WHERE t.`status` = 'sent' GROUP BY t.`user_id`, t.`token_slug`",
  );
  for (const s of sent) {
    const row = out.find((h) => h.userId === String(s.who));
    if (row) row.thanked.push({ token: String(s.token), amount: n(s.total) });
  }
  return out.sort(
    (a, b) =>
      Number(a.userId === null) - Number(b.userId === null) ||
      b.live - a.live ||
      b.accepted - a.accepted ||
      b.alsoReported - a.alsoReported ||
      (a.name ?? "").localeCompare(b.name ?? "") ||
      String(a.userId).localeCompare(String(b.userId)),
  );
}
