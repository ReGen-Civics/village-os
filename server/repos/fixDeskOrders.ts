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
import { CLAIM_LAPSE_HOURS, ORDER_READ_MAX, PICTURES_MAX, type DeskReviewVerdict, type FixMeasure, type OrderState, type PictureWhich } from "../../shared/fixDeskOrders";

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
  "`id`, `kind`, `judge_lane`, `work_state`, `work_brief`, `claimed_by`, `page_url`, `context_json`, `picture_to_builders`, `screenshot_file`, `accepted_how`, `created_at`, " +
  // What a person at the desk said of the builder's pictures (section 7b): the builder reads it back on its order.
  "`desk_review`, `desk_review_note`, `desk_review_at`";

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
  deskReview: string | null;
  deskReviewNote: string | null;
  deskReviewAt: string | null;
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
    deskReview: r.desk_review == null ? null : String(r.desk_review),
    deskReviewNote: r.desk_review_note == null ? null : String(r.desk_review_note),
    deskReviewAt: r.desk_review_at == null ? null : iso(r.desk_review_at),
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

/**
 * A BUILD'S LEFTOVERS, cleared in the same statement that ends or starts a build (decision D, 4 Dec 2026): the desk's
 * word on the last builder's pictures and the last builder's measure never reach the next build. The pictures' rows and
 * files go too, by `removePicturesOf` and the caller (server/lib/fixDeskOrders.ts `dropLeftovers`).
 */
const LEFTOVERS_CLEARED =
  "`desk_review` = NULL, `desk_review_note` = NULL, `desk_review_at` = NULL, `fix_files` = NULL, `fix_lines` = NULL, `fix_migration` = NULL";

/** The desk's word on the pictures, cleared: a picture was added or taken off, so what was said was about other pictures. */
const VERDICT_CLEARED = "`desk_review` = NULL, `desk_review_note` = NULL, `desk_review_at` = NULL";

/** CLAIM: one statement, so two builders at once cannot both win. True when this call took it. A new build starts clean. */
export async function claimOrder(db: Db, id: string, by: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`work_state\` = 'claimed', \`claimed_by\` = ?, \`claimed_at\` = NOW(), ${LEFTOVERS_CLEARED} WHERE \`id\` = ? AND \`work_state\` = 'queued' AND ${ORDER_WHERE}`,
    [by, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

const HELD = "`work_state` IN ('claimed','in_review')";

/**
 * A pull request is open for it: `in_review`, with the pull request in `work_ref`. Only from claimed or in review.
 * With a builder's measure, its three numbers are kept as sent (`fix_files`, `fix_lines`, `fix_migration`); without one,
 * whatever an earlier report measured stays. No size is worked out here: another piece reads these columns.
 *
 * THE MEASURE IS THE BUILDER'S OWN COUNT. Nothing here checks it against the pull request: it is what the builder says,
 * shown to a person on the Fire's card ("The builder says: ...") before anything is decided from it.
 */
export async function markInReview(db: Db, id: string, ref: string, measure: FixMeasure | null = null): Promise<boolean> {
  const [res] = measure
    ? await db.query<ResultSetHeader>(
        `UPDATE \`feedback_items\` SET \`work_state\` = 'in_review', \`work_ref\` = ?, \`fix_files\` = ?, \`fix_lines\` = ?, \`fix_migration\` = ? WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE}`,
        [ref, measure.files, measure.lines, measure.migration ? 1 : 0, id],
      )
    : await db.query<ResultSetHeader>(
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
    `UPDATE \`feedback_items\` SET \`work_state\` = 'gave_up', \`status\` = 'seen', \`claimed_by\` = NULL, \`claimed_at\` = NULL, ${LEFTOVERS_CLEARED} WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE}`,
    [id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The builder let it go: back to `queued`, nobody holding it. Only from claimed or in review. */
export async function releaseOrder(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`work_state\` = 'queued', \`claimed_by\` = NULL, \`claimed_at\` = NULL, ${LEFTOVERS_CLEARED} WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE}`,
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
    `UPDATE \`feedback_items\` SET \`work_state\` = 'queued', \`claimed_by\` = NULL, \`claimed_at\` = NULL, ${LEFTOVERS_CLEARED} WHERE \`id\` = ? AND \`work_state\` = 'claimed' AND \`claimed_at\` < NOW() - INTERVAL ? HOUR`,
    [id, CLAIM_LAPSE_HOURS],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

// ── A builder's before and after pictures (docs/FIX_DESK_SPEC.md 7b; migration 0456_fix_desk_pictures.sql) ──────────

/** One stored picture's row. `fileName` is the stamped name in the private folder, never shown to a builder. */
export interface PictureRow {
  id: string;
  feedbackId: string;
  which: PictureWhich;
  fileName: string;
  caption: string | null;
  attachedBy: string | null;
  createdAt: string;
}

const PICTURE_COLUMNS = "`id`, `feedback_id`, `which`, `file_name`, `caption`, `attached_by`, `created_at`";

function pictureRow(r: RowDataPacket): PictureRow {
  return {
    id: String(r.id),
    feedbackId: String(r.feedback_id),
    which: String(r.which) === "after" ? "after" : "before",
    fileName: String(r.file_name),
    caption: r.caption == null ? null : String(r.caption),
    attachedBy: r.attached_by == null ? null : String(r.attached_by),
    createdAt: iso(r.created_at),
  };
}

/** The pictures on these reports, by report id, oldest first within each. One bounded read per 500 ids. */
export async function picturesFor(db: Db, ids: readonly string[]): Promise<Map<string, PictureRow[]>> {
  const want = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, PictureRow[]>();
  for (let i = 0; i < want.length; i += 500) {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT ${PICTURE_COLUMNS} FROM \`fix_desk_pictures\` WHERE \`feedback_id\` IN (?) ORDER BY \`created_at\` ASC, \`id\` ASC`,
      [want.slice(i, i + 500)],
    );
    for (const r of rows) {
      const p = pictureRow(r);
      out.set(p.feedbackId, [...(out.get(p.feedbackId) ?? []), p]);
    }
  }
  return out;
}

/** One picture on one report, or null. Both ids must match, so a picture is never read through another report. */
export async function pictureOn(db: Db, feedbackId: string, pictureId: string): Promise<PictureRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${PICTURE_COLUMNS} FROM \`fix_desk_pictures\` WHERE \`id\` = ? AND \`feedback_id\` = ? LIMIT 1`, [pictureId, feedbackId]);
  return rows[0] ? pictureRow(rows[0]) : null;
}

export type AttachOutcome = { ok: true; attachedBy: string | null } | { ok: false; reason: "not_held" | "full" };

/**
 * KEEP ONE PICTURE on an order a builder holds (claimed or in review), and never a fifth. One transaction: the order's
 * row is locked first (`FOR UPDATE`), so two uploads at once are counted one after the other and cannot both be the
 * fourth. The builder's label is the order's `claimed_by`, read under the same lock.
 */
export async function attachPictureHeld(pool: Pool, p: { id: string; feedbackId: string; which: PictureWhich; fileName: string; caption: string | null }): Promise<AttachOutcome> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [held] = await conn.query<RowDataPacket[]>(`SELECT \`claimed_by\` FROM \`feedback_items\` WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE} LIMIT 1 FOR UPDATE`, [p.feedbackId]);
    if (!held[0]) {
      await conn.rollback();
      return { ok: false, reason: "not_held" };
    }
    const [[count]] = await conn.query<RowDataPacket[]>("SELECT COUNT(*) AS `n` FROM `fix_desk_pictures` WHERE `feedback_id` = ?", [p.feedbackId]);
    if (Number(count?.n ?? 0) >= PICTURES_MAX) {
      await conn.rollback();
      return { ok: false, reason: "full" };
    }
    const attachedBy = held[0].claimed_by == null ? null : String(held[0].claimed_by);
    await conn.query("INSERT INTO `fix_desk_pictures` (`id`, `feedback_id`, `which`, `file_name`, `caption`, `attached_by`) VALUES (?, ?, ?, ?, ?, ?)", [
      p.id,
      p.feedbackId,
      p.which,
      p.fileName,
      p.caption,
      attachedBy,
    ]);
    // The desk's word was about the pictures it saw; with a new one, it is about pictures that are no longer the set.
    await conn.query(`UPDATE \`feedback_items\` SET ${VERDICT_CLEARED} WHERE \`id\` = ?`, [p.feedbackId]);
    await conn.commit();
    return { ok: true, attachedBy };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

/** Take one picture's row away, by both ids. True when this call removed it. The file is the caller's to unlink. */
export async function removePicture(db: Db, feedbackId: string, pictureId: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>("DELETE FROM `fix_desk_pictures` WHERE `id` = ? AND `feedback_id` = ?", [pictureId, feedbackId]);
  return Number(res.affectedRows ?? 0) > 0;
}

/** Clear the desk's word on one report's pictures, after the set of pictures changed (decision D). */
export async function clearDeskReview(db: Db, feedbackId: string): Promise<void> {
  await db.query(`UPDATE \`feedback_items\` SET ${VERDICT_CLEARED} WHERE \`id\` = ?`, [feedbackId]);
}

/**
 * EVERY PICTURE ON ONE REPORT, taken away (decision D: a build's leftovers never reach the next build). Answers the
 * stored file names of the rows this call removed, for the caller to unlink.
 */
export async function removePicturesOf(db: Db, feedbackId: string): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id`, `file_name` FROM `fix_desk_pictures` WHERE `feedback_id` = ?", [feedbackId]);
  if (!rows.length) return [];
  const [res] = await db.query<ResultSetHeader>("DELETE FROM `fix_desk_pictures` WHERE `feedback_id` = ? AND `id` IN (?)", [feedbackId, rows.map((r) => String(r.id))]);
  return Number(res.affectedRows ?? 0) > 0 ? rows.map((r) => String(r.file_name)) : [];
}

/** Whether an order is held right now (claimed or in review), by SQL's half of what an order is. */
export async function orderIsHeld(db: Db, id: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT \`id\` FROM \`feedback_items\` WHERE \`id\` = ? AND ${HELD} AND ${ORDER_WHERE} LIMIT 1`, [id]);
  return rows.length > 0;
}

// ── A person's word on the pictures (POST /api/admin/feedback/:id/review) ───────────────────────────────────────────

/**
 * KEEP WHAT A PERSON SAID OF THE PICTURES, and nothing else: only the three review columns move, on a root report that
 * is being built (accepted, and claimed or in review) and carries at least one of the builder's pictures (decision E:
 * a word on pictures nobody sent is no word). Its status, work state, pull request, lane and acceptance are never
 * touched by this statement. True when the row was there to take it.
 */
export async function setDeskReview(db: Db, id: string, verdict: DeskReviewVerdict, note: string | null): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `desk_review` = ?, `desk_review_note` = ?, `desk_review_at` = NOW() " +
      "WHERE `id` = ? AND `duplicate_of` IS NULL AND `status` = 'planned' AND `work_state` IN ('claimed','in_review') " +
      "AND EXISTS (SELECT 1 FROM `fix_desk_pictures` WHERE `feedback_id` = ?)",
    [verdict, note, id, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The review on one report, as stored, for the board's own read beside the pictures. Null when nobody said. */
export async function deskReviewOf(db: Db, id: string): Promise<{ verdict: string; note: string | null; at: string } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `desk_review`, `desk_review_note`, `desk_review_at` FROM `feedback_items` WHERE `id` = ? LIMIT 1", [id]);
  const r = rows[0];
  if (!r || r.desk_review == null) return null;
  return { verdict: String(r.desk_review), note: r.desk_review_note == null ? null : String(r.desk_review_note), at: r.desk_review_at == null ? "" : iso(r.desk_review_at) };
}

/**
 * THE BUILD ON ONE REPORT, for the board's card beside the pictures: the builder's measure, or null when none was sent,
 * and the label of the builder who claimed it, or null. The measure is the builder's own count, kept as sent
 * (`markInReview`), and the card shows it as the builder's word. The label is the card's answer to "whose build is
 * this", since every builder a village gives the desk key to can reach every held order.
 */
export async function deskBuildOf(db: Db, id: string): Promise<{ measure: FixMeasure | null; claimedBy: string | null }> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `fix_files`, `fix_lines`, `fix_migration`, `claimed_by` FROM `feedback_items` WHERE `id` = ? LIMIT 1", [id]);
  const r = rows[0];
  if (!r) return { measure: null, claimedBy: null };
  const measure = r.fix_files == null || r.fix_lines == null || r.fix_migration == null ? null : { files: Number(r.fix_files), lines: Number(r.fix_lines), migration: Number(r.fix_migration) === 1 };
  return { measure, claimedBy: r.claimed_by == null ? null : String(r.claimed_by) };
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
