/**
 * HOW MANY ITEMS THE FEEDBACK QUEUE HOLDS, whatever the admin list sends (polish after train 148, the feedback queue's
 * 300-row stop).
 *
 * `GET /api/admin/feedback` sends the newest 300 items of every status. A village with more than that, or with older
 * items nobody has read behind 300 newer ones, counted its waiting queue short: the page counted what it was sent.
 * The route now says how many each count really is, from the same table, so the Review Hall can say how many wait
 * beyond the rows it was sent and the Feedback tab can say it shows the newest ones.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

export interface FeedbackTotals {
  /** Every item, of any status. */
  all: number;
  /** The items nobody has read yet (`status = 'new'`), which is what the Review Hall counts. */
  waiting: number;
}

export async function feedbackTotals(pool: Pool): Promise<FeedbackTotals> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS `all`, COALESCE(SUM(`status` = 'new'), 0) AS `waiting` FROM `feedback_items`",
  );
  const row = rows[0];
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
  return { all: n(row?.all), waiting: n(row?.waiting) };
}
