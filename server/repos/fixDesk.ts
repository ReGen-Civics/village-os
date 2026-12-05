/**
 * THE FIX DESK'S ROWS (docs/FIX_DESK_SPEC.md section 4; migration 0455_the_fix_desk).
 *
 *   feedback_items   a report. The fix desk adds the page's state, the read-back, the guide's answers, the repeat it
 *                    is of, the judge's lane, who accepted it and how far the work is.
 *   feedback_notes   what the reporter and the desk say to each other about one report.
 *
 * Every write here names its columns, so the `dbCollection` default trap never applies (CLAUDE.md).
 *
 * WHO READS WHAT. A reporter reads their own rows and the notes between them and the desk, never another person's
 * words or name (`myReports`, `notesForReporter`). The desk reads everything (`notesFor`, `repeatCounts`). The relay
 * reads none of this: relayFeedback in server/lib/feedback.ts selects its own named columns.
 */
import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { AcceptedHow, JudgeLane, NoteAuthor, ReporterVerdict } from "../../shared/fixDesk";
import { showNameOf } from "./fixDeskChanges";

type Db = Pool | PoolConnection;

export interface FeedbackRowInput {
  id: string;
  kind: string;
  title: string;
  detail: string;
  pageUrl: string | null;
  submittedBy: string | null;
  fingerprint: string;
  mayRelay: boolean;
  screenshotFile: string | null;
  contextJson: string | null;
  understood: string | null;
  answersJson: string | null;
  /** The promise the form made about the picture, computed by the server at capture (never the client's word). */
  pictureToBuilders: boolean;
}

/**
 * THE ONE INSERT into feedback_items, every column named (recordFeedback, server/lib/feedback.ts, calls it).
 *
 * `show_name` is the reporter's own standing choice ("Show my name beside fixes I reported", docs/FIX_DESK_SPEC.md
 * section 7d), read from their newest report before the insert, never from the request: a report sent after they turned
 * it on is on, after they turned it off is off, and a report nobody signed is off. Read first in its own statement, never
 * an INSERT that reads its own table.
 */
export async function insertFeedbackItem(db: Db, r: FeedbackRowInput): Promise<void> {
  const showName = r.submittedBy ? await showNameOf(db, r.submittedBy) : false;
  await db.query(
    "INSERT INTO feedback_items (id, kind, title, detail, page_url, submitted_by, fingerprint, may_relay, screenshot_file, context_json, understood, answers_json, picture_to_builders, show_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    [r.id, r.kind, r.title, r.detail, r.pageUrl, r.submittedBy, r.fingerprint, r.mayRelay ? 1 : 0, r.screenshotFile, r.contextJson, r.understood, r.answersJson, r.pictureToBuilders ? 1 : 0, showName ? 1 : 0],
  );
}

/** One report as the desk's acts read it. */
export interface DeskRow {
  id: string;
  kind: string;
  title: string;
  status: string;
  submittedBy: string | null;
  duplicateOf: string | null;
  judgeLane: string | null;
  workState: string | null;
  pageUrl: string | null;
  contextJson: string | null;
  /** How many times a reporter said "Not yet" to it going live. */
  reopenCount: number;
  /** Whether the judge has sorted it (`judged_at` is set). A report it never read has no lane of the judge's. */
  judged: boolean;
}

const DESK_COLUMNS = "`id`, `kind`, `title`, `status`, `submitted_by`, `duplicate_of`, `judge_lane`, `work_state`, `page_url`, `context_json`, `reopen_count`, `judged_at`";

function deskRow(r: RowDataPacket): DeskRow {
  return {
    id: String(r.id),
    kind: String(r.kind ?? "bug"),
    title: String(r.title ?? ""),
    status: String(r.status ?? "new"),
    submittedBy: r.submitted_by == null ? null : String(r.submitted_by),
    duplicateOf: r.duplicate_of == null ? null : String(r.duplicate_of),
    judgeLane: r.judge_lane == null ? null : String(r.judge_lane),
    workState: r.work_state == null ? null : String(r.work_state),
    pageUrl: r.page_url == null ? null : String(r.page_url),
    contextJson: r.context_json == null ? null : String(r.context_json),
    reopenCount: Number(r.reopen_count ?? 0) || 0,
    judged: r.judged_at != null,
  };
}

export async function deskRowById(db: Db, id: string): Promise<DeskRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${DESK_COLUMNS} FROM \`feedback_items\` WHERE \`id\` = ? LIMIT 1`, [id]);
  return rows[0] ? deskRow(rows[0]) : null;
}

/** A report and every report that repeats it, the root first: whoever is told about the root is told about these. */
export async function rootAndRepeats(db: Db, rootId: string): Promise<DeskRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${DESK_COLUMNS} FROM \`feedback_items\` WHERE \`id\` = ? OR \`duplicate_of\` = ? ORDER BY (\`id\` = ?) DESC, \`created_at\` ASC, \`id\` ASC LIMIT 500`,
    [rootId, rootId, rootId],
  );
  return rows.map(deskRow);
}

/** How many reports repeat each of these roots. A root nobody repeats is absent. */
export async function repeatCounts(db: Db, rootIds: readonly string[]): Promise<Map<string, number>> {
  const ids = Array.from(new Set(rootIds.filter(Boolean)));
  if (ids.length === 0) return new Map();
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `duplicate_of` AS root, COUNT(*) AS n FROM `feedback_items` WHERE `duplicate_of` IN (?) GROUP BY `duplicate_of`",
    [ids],
  );
  return new Map(rows.map((r) => [String(r.root), Number(r.n ?? 0)]));
}

export interface NoteRow {
  id: string;
  feedbackId: string;
  authorKind: NoteAuthor;
  authorId: string | null;
  body: string;
  createdAt: string;
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v ?? ""));

/** Every note on these reports, oldest first, for the desk. */
export async function notesFor(db: Db, feedbackIds: readonly string[]): Promise<NoteRow[]> {
  const ids = Array.from(new Set(feedbackIds.filter(Boolean)));
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `feedback_id`, `author_kind`, `author_id`, `body`, `created_at` FROM `feedback_notes` WHERE `feedback_id` IN (?) ORDER BY `created_at` ASC, `id` ASC",
    [ids],
  );
  return rows.map((r) => ({
    id: String(r.id),
    feedbackId: String(r.feedback_id),
    authorKind: String(r.author_kind) as NoteAuthor,
    authorId: r.author_id == null ? null : String(r.author_id),
    body: String(r.body ?? ""),
    createdAt: iso(r.created_at),
  }));
}

/** Write one note. Returns its id. */
export async function insertNote(db: Db, n: { feedbackId: string; authorKind: NoteAuthor; authorId: string | null; body: string }): Promise<string> {
  const id = `fbn-${Date.now()}-${randomUUID().slice(0, 8)}`;
  await db.query("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`) VALUES (?,?,?,?,?)", [
    id,
    n.feedbackId,
    n.authorKind,
    n.authorId,
    n.body,
  ]);
  return id;
}

/** One of a reporter's own reports, as `GET /api/feedback/mine` reads it. */
export interface MyReportRow {
  id: string;
  kind: string;
  title: string;
  /** The reporter's own words and confirmed read-back: theirs to read back on their own card. */
  detail: string;
  understood: string | null;
  status: string;
  workState: string | null;
  pageUrl: string | null;
  contextJson: string | null;
  duplicateOf: string | null;
  verdict: string | null;
  createdAt: string;
  /** The root's status and work state, when this report repeats another (the desk acts on the root). */
  rootStatus: string | null;
  rootWorkState: string | null;
}

/** A person's own reports, newest first. Never a column that names anybody else. */
export async function myReports(db: Db, userId: string, limit = 50): Promise<MyReportRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT f.`id`, f.`kind`, f.`title`, f.`detail`, f.`understood`, f.`status`, f.`work_state`, f.`page_url`, f.`context_json`, f.`duplicate_of`, f.`reporter_verdict`, f.`created_at`, " +
      "r.`status` AS root_status, r.`work_state` AS root_work_state " +
      "FROM `feedback_items` f LEFT JOIN `feedback_items` r ON r.`id` = f.`duplicate_of` " +
      "WHERE f.`submitted_by` = ? ORDER BY f.`created_at` DESC, f.`id` DESC LIMIT ?",
    [userId, Math.max(1, Math.min(200, Math.floor(limit)))],
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind ?? "bug"),
    title: String(r.title ?? ""),
    detail: String(r.detail ?? ""),
    understood: r.understood == null ? null : String(r.understood),
    status: String(r.status ?? "new"),
    workState: r.work_state == null ? null : String(r.work_state),
    pageUrl: r.page_url == null ? null : String(r.page_url),
    contextJson: r.context_json == null ? null : String(r.context_json),
    duplicateOf: r.duplicate_of == null ? null : String(r.duplicate_of),
    verdict: r.reporter_verdict == null ? null : String(r.reporter_verdict),
    createdAt: iso(r.created_at),
    rootStatus: r.root_status == null ? null : String(r.root_status),
    rootWorkState: r.root_work_state == null ? null : String(r.root_work_state),
  }));
}

/** One of this person's own reports, or null: anybody else's id reads as no report at all. */
export async function ownDeskRow(db: Db, id: string, userId: string): Promise<DeskRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${DESK_COLUMNS} FROM \`feedback_items\` WHERE \`id\` = ? AND \`submitted_by\` = ? LIMIT 1`, [id, userId]);
  return rows[0] ? deskRow(rows[0]) : null;
}

/**
 * Point `id` at `rootId`, and every report that repeated `id` at `rootId` too, so a repeat never points at a repeat.
 * The caller has already resolved `rootId` to a root that is not `id`.
 */
export async function setDuplicateOf(db: Db, id: string, rootId: string | null): Promise<void> {
  await db.query("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `id` = ?", [rootId, id]);
  if (rootId) await db.query("UPDATE `feedback_items` SET `duplicate_of` = ? WHERE `duplicate_of` = ?", [rootId, id]);
}

/**
 * UNLINK A REPEAT (the desk's PUT with `duplicateOf: null`). A repeat the judge linked, or a person linked before the
 * judge read it, was never sorted: it has no lane of the judge's, and the red rule could not see it. So when it was a
 * repeat, was never judged and still waits (`new` or `seen`), it goes back to `new`, where the judge picks it up and
 * sorts it (server/repos/fixDeskJudge.ts `rowsToJudge`). A repeat that was judged before it was linked keeps its status
 * and its judgment. One guarded statement, which reads no other row. Returns whether the row moved.
 */
export async function unlinkRepeat(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `status` = CASE WHEN `judged_at` IS NULL AND `status` IN ('new','seen') THEN 'new' ELSE `status` END, `duplicate_of` = NULL " +
      "WHERE `id` = ? AND `duplicate_of` IS NOT NULL",
    [id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The work order and the lane a person at the desk wrote or corrected. An absent field is left as it is. */
export async function setDeskFields(db: Db, id: string, f: { workBrief?: string | null; judgeLane?: JudgeLane | null }): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (f.workBrief !== undefined) {
    sets.push("`work_brief` = ?");
    params.push(f.workBrief);
  }
  if (f.judgeLane !== undefined) {
    sets.push("`judge_lane` = ?");
    params.push(f.judgeLane);
  }
  if (sets.length === 0) return;
  await db.query(`UPDATE \`feedback_items\` SET ${sets.join(", ")} WHERE \`id\` = ?`, [...params, id]);
}

/**
 * ACCEPT ONE REPORT. The row moves in one statement, so two presses cannot both win: it lands only while the row
 * still waits (`new` or `seen`) and is no repeat. With `queue` it also becomes a work order, and then only while
 * fewer than `dayCap` reports became work orders in the last 24 hours, counted on the database's own clock (NOW())
 * so no host's offset can move the day. Returns whether the row moved.
 */
export async function acceptRow(
  db: Db,
  a: { id: string; how: AcceptedHow; byUserId: string | null; queue: boolean; dayCap: number },
): Promise<boolean> {
  if (a.queue) {
    // The day's count is read first, in its own statement, never inside the UPDATE: an UPDATE that reads its own
    // table through a subquery is where the production engine and CI's MySQL 8 differ. The price is that two
    // accepts in the same instant can both pass a cap with one place left; the cap is a brake on a day's work,
    // and the judge that accepts on its own is one job on one process (the scheduler's claim).
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM `feedback_items` WHERE `work_state` IS NOT NULL AND `accepted_at` >= NOW() - INTERVAL 1 DAY",
    );
    if (Number(rows[0]?.n ?? 0) >= a.dayCap) return false;
  }
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `status` = 'planned', `accepted_how` = ?, `accepted_by` = ?, `accepted_at` = NOW(), `work_state` = ? " +
      "WHERE `id` = ? AND `status` IN ('new','seen') AND `duplicate_of` IS NULL",
    [a.how, a.byUserId, a.queue ? "queued" : null, a.id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The reporter's word on a live fix, on their own row. */
export async function setVerdict(db: Db, id: string, verdict: ReporterVerdict): Promise<void> {
  await db.query("UPDATE `feedback_items` SET `reporter_verdict` = ? WHERE `id` = ?", [verdict, id]);
}

/**
 * "Not yet": the fix goes back to the desk, accepted and reopened, and the count of reopenings rises, so the next time
 * it goes live the reporter is told again under a new key. Only a row that is live moves.
 */
export async function reopenLive(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `status` = 'planned', `work_state` = 'reopened', `reopen_count` = `reopen_count` + 1 WHERE `id` = ? AND `status` = 'done'",
    [id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/**
 * THE FIX IS LIVE: the root report becomes `done` with work state `live`, in one statement, only while it is accepted
 * (`planned`) or already `done`. When it had been reopened before, the verdicts on the root and its repeats are cleared,
 * so each reporter can answer "Is it fixed?" again. Returns whether the root moved.
 */
export async function markLive(db: Db, rootId: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `status` = 'done', `work_state` = 'live', `live_at` = NOW() WHERE `id` = ? AND `status` IN ('planned','done') AND (`status` <> 'done' OR NOT (`work_state` <=> 'live'))",
    [rootId],
  );
  const moved = Number(res.affectedRows ?? 0) > 0;
  if (moved) {
    // Two plain statements, never an UPDATE that reads its own table: the production engine is stricter than the
    // MySQL 8 that CI runs, and a subquery on the table being written is exactly where engines differ.
    const [rows] = await db.query<RowDataPacket[]>("SELECT `reopen_count` FROM `feedback_items` WHERE `id` = ? LIMIT 1", [rootId]);
    if (Number(rows[0]?.reopen_count ?? 0) > 0) {
      await db.query("UPDATE `feedback_items` SET `reporter_verdict` = NULL WHERE `id` = ? OR `duplicate_of` = ?", [rootId, rootId]);
      // A founder's "Confirm it works" was about the fix that came back, so the second fix is confirmed afresh before
      // anybody new is owed thanks for it (the coordinator's review, 4 Dec 2026). Thanks already sent stay sent.
      await db.query("UPDATE `feedback_items` SET `confirmed_at` = NULL, `confirmed_by` = NULL WHERE `id` = ? AND `confirmed_at` IS NOT NULL", [rootId]);
    }
  }
  return moved;
}

/** A person's role, for the founder check. Null for an unknown id. */
export async function roleOf(db: Db, userId: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `role` FROM `users` WHERE `id` = ? LIMIT 1", [userId]);
  return rows[0] ? String(rows[0].role ?? "") : null;
}

/**
 * ERASURE (server/lib/erasure.ts, the step feedback-screenshots-after-tombstone): the page's state and the guide's
 * answers come off every report this member sent, and their name comes off every note they wrote. The words of the
 * report and of the notes stay, as the report's words always have: they are the village's record of what broke.
 * Idempotent: a second run finds nothing to clear.
 */
export async function forgetFixDeskTracesOf(db: Db, userId: string): Promise<void> {
  await db.query(
    "UPDATE `feedback_items` SET `context_json` = NULL, `answers_json` = NULL WHERE `submitted_by` = ? AND (`context_json` IS NOT NULL OR `answers_json` IS NOT NULL)",
    [userId],
  );
  await db.query("UPDATE `feedback_notes` SET `author_id` = NULL WHERE `author_id` = ?", [userId]);
}

/**
 * BUILD IT AGAIN (the Fire's board, piece 5; the coordinator's review of 4 Dec 2026). A report that came back to the desk
 * becomes a work order again: a root whose status is `planned` with work state `reopened` (its reporter said "Not yet")
 * or `gave_up`, or whose status is `seen` with work state `gave_up` (a builder's give-up moves the status back to `seen`,
 * server/repos/fixDeskOrders.ts `markGaveUp`). It becomes `planned` and `queued`, its old pull request reference is
 * cleared, and it counts against the day's orders exactly as an acceptance does: `accepted_at` is now, so the same
 * 24-hour count reads it. Read first, then ONE guarded write, never an UPDATE that reads its own table. Returns whether
 * the row moved; false is "spent" only when the row still has the shape, which the caller reads again to say which.
 *
 * It also clears any claim a builder still held (`claimed_by`, `claimed_at`): a fix sent back to be built again is
 * free for whoever takes it next.
 */
export const CAME_BACK = "`duplicate_of` IS NULL AND ((`status` = 'planned' AND `work_state` IN ('reopened','gave_up')) OR (`status` = 'seen' AND `work_state` = 'gave_up'))";

export async function requeueRow(db: Db, a: { id: string; byUserId: string | null; dayCap: number }): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM `feedback_items` WHERE `work_state` IS NOT NULL AND `accepted_at` >= NOW() - INTERVAL 1 DAY",
  );
  if (Number(rows[0]?.n ?? 0) >= a.dayCap) return false;
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE \`feedback_items\` SET \`status\` = 'planned', \`work_state\` = 'queued', \`work_ref\` = NULL, \`claimed_by\` = NULL, \`claimed_at\` = NULL, \`accepted_how\` = 'person', \`accepted_by\` = ?, \`accepted_at\` = NOW() WHERE \`id\` = ? AND ${CAME_BACK}`,
    [a.byUserId, a.id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}
