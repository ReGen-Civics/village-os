/**
 * THE DESK'S ORDERS, IN SQL (docs/FIX_DESK_SPEC.md sections 8.1 and 8.4).
 *
 * WHAT IS AN ORDER, said once, in `ORDER_WHERE`, and every read and every write below carries it: a root report
 * (never a repeat), kind `bug` or `idea`, status `planned`, work state queued, claimed or in review, the judge's lane
 * green or yellow (or none, when a person accepted it), a work order, and a known way it was accepted. A red row is
 * never an order, whatever its work state says. A brief with no words in it is never an order either, because nobody
 * can build from nothing; that last test is TypeScript's (`hasBrief`), so every reader here goes through
 * server/lib/fixDeskOrders.ts.
 *
 * WHAT IS NEVER READ HERE: who reported (`submitted_by`), the reporter's words (`title`, `detail`, `understood`,
 * `answers_json`), who accepted (`accepted_by`), and the notes. `ORDER_COLUMNS` names exactly what an order is built
 * from, so a column added to the table later never reaches a builder by accident.
 *
 * No UPDATE here reads its own table through a subquery: the production engine is stricter than the MySQL 8 that CI
 * runs, so every move is a plain guarded UPDATE, after a plain SELECT where one is needed.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { CLAIM_LAPSE_HOURS, ORDER_READ_MAX, type OrderState } from "../../shared/fixDeskOrders";

type Db = Pool | PoolConnection;

const ORDER_WHERE =
  "`duplicate_of` IS NULL AND `kind` IN ('bug','idea') AND `status` = 'planned' " +
  "AND `work_state` IN ('queued','claimed','in_review') " +
  // The judge's green or yellow; or no lane at all when a PERSON accepted it (the judge never ran: no key, a spent
  // budget), which a builder reads as yellow. A lane-less row accepted any other way, and a red row, never are.
  "AND (`judge_lane` IN ('green','yellow') OR (`judge_lane` IS NULL AND `accepted_how` = 'person')) " +
  // SQL asks only that a brief is there. Whether it has words to build from is decided in TypeScript
  // (`hasBrief`, server/lib/fixDeskOrders.ts): pattern matching in SQL is where the three engines this code meets differ.
  "AND `work_brief` IS NOT NULL AND `work_brief` <> '' AND `accepted_how` IN ('person','founder','green')";

const ORDER_COLUMNS =
  "`id`, `kind`, `judge_lane`, `work_state`, `work_brief`, `claimed_by`, `page_url`, `context_json`, `picture_to_builders`, `screenshot_file`, `accepted_how`, `created_at`";

/** One order's row, as the columns above give it. */
export interface OrderRow {
  id: string;
  kind: string;
  lane: string;
  state: OrderState;
  brief: string;
  claimedBy: string | null;
  pageUrl: string | null;
  contextJson: string | null;
  pictureToBuilders: boolean;
  screenshotFile: string | null;
  acceptedHow: string;
  createdAt: string;
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v ?? ""));

function orderRow(r: RowDataPacket): OrderRow {
  return {
    id: String(r.id),
    kind: String(r.kind),
    lane: String(r.judge_lane),
    state: String(r.work_state) as OrderState,
    brief: String(r.work_brief ?? ""),
    claimedBy: r.claimed_by == null ? null : String(r.claimed_by),
    pageUrl: r.page_url == null ? null : String(r.page_url),
    contextJson: r.context_json == null ? null : String(r.context_json),
    pictureToBuilders: Number(r.picture_to_builders ?? 0) === 1,
    screenshotFile: r.screenshot_file == null ? null : String(r.screenshot_file),
    acceptedHow: String(r.accepted_how),
    createdAt: iso(r.created_at),
  };
}

/**
 * The queued rows, oldest first, at most `ORDER_READ_MAX`: a bounded surplus over the `ORDER_LIST_MAX` a list answers,
 * so rows whose brief turns out blank (dropped in TypeScript) never eat the page.
 */
export async function queuedOrderRows(db: Db, limit = ORDER_READ_MAX): Promise<OrderRow[]> {
  const n = Math.max(1, Math.min(ORDER_READ_MAX, Math.floor(limit)));
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${ORDER_COLUMNS} FROM \`feedback_items\` WHERE ${ORDER_WHERE} AND \`work_state\` = 'queued' ORDER BY \`created_at\` ASC, \`id\` ASC LIMIT ?`,
    [n],
  );
  return rows.map(orderRow);
}

/** One order's row in any of its three states, or null when SQL already says it is not an order (`readOrder` decides the rest). */
export async function orderById(db: Db, id: string): Promise<OrderRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${ORDER_COLUMNS} FROM \`feedback_items\` WHERE \`id\` = ? AND ${ORDER_WHERE} LIMIT 1`, [id]);
  return rows[0] ? orderRow(rows[0]) : null;
}

/** CLAIM: one statement, so two builders at once cannot both win. True when this call took it. */
export async function claimOrder(db: Db, id: string, by: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`work_state\` = 'claimed', \`claimed_by\` = ?, \`claimed_at\` = NOW() WHERE \`id\` = ? AND \`work_state\` = 'queued' AND ${ORDER_WHERE}`,
    [by, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

const HELD = "`work_state` IN ('claimed','in_review')";

/** A pull request is open for it: `in_review`, with the pull request in `work_ref`. Only from claimed or in review. */
export async function markInReview(db: Db, id: string, ref: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`work_state\` = 'in_review', \`work_ref\` = ? WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE}`,
    [ref, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/**
 * The builder gave up: work state `gave_up`, and the status back to `seen`, so the report waits at the Fire again
 * with the builder's note. Nobody holds it any more. Only from claimed or in review.
 */
export async function markGaveUp(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`work_state\` = 'gave_up', \`status\` = 'seen', \`claimed_by\` = NULL, \`claimed_at\` = NULL WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE}`,
    [id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The builder let it go: back to `queued`, nobody holding it. Only from claimed or in review. */
export async function releaseOrder(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`work_state\` = 'queued', \`claimed_by\` = NULL, \`claimed_at\` = NULL WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE}`,
    [id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The claims older than the lapse, read on the database's own clock (the clock that stamped them). At most 200. */
export async function lapsedClaimIds(db: Db): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id` FROM `feedback_items` WHERE `work_state` = 'claimed' AND `claimed_at` IS NOT NULL AND `claimed_at` < NOW() - INTERVAL ? HOUR ORDER BY `claimed_at` ASC LIMIT 200",
    [CLAIM_LAPSE_HOURS],
  );
  return rows.map((r) => String(r.id));
}

/** One lapsed claim back to the queue, guarded again so a report that landed meanwhile is never undone. */
export async function lapseClaim(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `work_state` = 'queued', `claimed_by` = NULL, `claimed_at` = NULL WHERE `id` = ? AND `work_state` = 'claimed' AND `claimed_at` < NOW() - INTERVAL ? HOUR",
    [id, CLAIM_LAPSE_HOURS],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The accepted roots among these ids, with how many times each was reopened: what the live job may mark. */
export async function plannedRootsAmong(db: Db, ids: readonly string[]): Promise<Array<{ id: string; reopenCount: number }>> {
  const want = Array.from(new Set(ids.filter(Boolean)));
  const out: Array<{ id: string; reopenCount: number }> = [];
  for (let i = 0; i < want.length; i += 500) {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT `id`, `reopen_count` FROM `feedback_items` WHERE `id` IN (?) AND `status` = 'planned' AND `duplicate_of` IS NULL",
      [want.slice(i, i + 500)],
    );
    for (const r of rows) out.push({ id: String(r.id), reopenCount: Number(r.reopen_count ?? 0) || 0 });
  }
  return out;
}
