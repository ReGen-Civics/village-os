/**
 * THE FIX DESK'S THANKS: its rows and statements (docs/FIX_DESK_SPEC.md section 7a; migration 0457_fix_thanks).
 *
 *   feedback_items     the reports, read here and written only for a report's size and a founder's "Confirm it works"
 *   feedback_thanks    one row per (report, person) once a person pressed Send or Skip; no row means still owed
 *   gratitude_log      written here ONLY for the Game Builder's thanks in Gratitude (`insertGameBuilderNote`)
 *
 * Every read here is a plain SELECT over EVERY row it needs, never the newest few hundred. Every write names its
 * columns, and every status change is one guarded statement that never reads its own table through a subquery.
 */
import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { FixSize, ThanksRole, ThanksStatus } from "../../shared/fixThanks";
import { GAME_BUILDER, GAME_BUILDER_ID } from "../../shared/fixThanks";

type Db = Pool | PoolConnection;

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));
const str = (v: unknown): string | null => (v == null ? null : String(v));
const int = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Math.floor(Number(v)));

/** One report as the thanks read it: a live root or one of its repeats. */
export interface ThanksReportRow {
  id: string;
  rootId: string;
  kind: string;
  submittedBy: string | null;
  verdict: string | null;
  createdAt: string | null;
  pageUrl: string | null;
  contextJson: string | null;
}

/** A live root with what decides its size and whether it is confirmed. */
export interface LiveRootRow extends ThanksReportRow {
  workBrief: string | null;
  size: string | null;
  sizeBy: string | null;
  fixFiles: number | null;
  fixLines: number | null;
  fixMigration: boolean | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  liveAt: string | null;
}

const REPORT_COLUMNS = "`id`, `duplicate_of`, `kind`, `submitted_by`, `reporter_verdict`, `created_at`, `page_url`, `context_json`";

function reportRow(r: RowDataPacket, rootId: string): ThanksReportRow {
  return {
    id: String(r.id),
    rootId,
    kind: String(r.kind ?? "bug"),
    submittedBy: str(r.submitted_by),
    verdict: str(r.reporter_verdict),
    createdAt: iso(r.created_at),
    pageUrl: str(r.page_url),
    contextJson: str(r.context_json),
  };
}

/** Every root that is live (`done`) and asks for a change: how something felt is never thanked as a fix. */
export async function liveRoots(db: Db): Promise<LiveRootRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${REPORT_COLUMNS}, \`work_brief\`, \`size\`, \`size_by\`, \`fix_files\`, \`fix_lines\`, \`fix_migration\`, \`confirmed_by\`, \`confirmed_at\`, \`live_at\` ` +
      "FROM `feedback_items` WHERE `status` = 'done' AND `duplicate_of` IS NULL AND `kind` <> 'feedback' ORDER BY `live_at` ASC, `id` ASC",
  );
  return rows.map((r) => ({
    ...reportRow(r, String(r.id)),
    workBrief: str(r.work_brief),
    size: str(r.size),
    sizeBy: str(r.size_by),
    fixFiles: int(r.fix_files),
    fixLines: int(r.fix_lines),
    fixMigration: r.fix_migration == null ? null : Number(r.fix_migration) === 1,
    confirmedBy: str(r.confirmed_by),
    confirmedAt: iso(r.confirmed_at),
    liveAt: iso(r.live_at),
  }));
}

/** Every report that repeats one of these roots. */
export async function repeatsOf(db: Db, rootIds: readonly string[]): Promise<ThanksReportRow[]> {
  const ids = Array.from(new Set(rootIds.filter(Boolean)));
  if (!ids.length) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${REPORT_COLUMNS} FROM \`feedback_items\` WHERE \`duplicate_of\` IN (?) ORDER BY \`created_at\` ASC, \`id\` ASC`,
    [ids],
  );
  return rows.map((r) => reportRow(r, String(r.duplicate_of)));
}

/** A person as the thanks weigh them: departed, an agent's account, or a standing example are never thanked. */
export interface ThanksPerson {
  id: string;
  name: string;
  email: string;
  isAgent: boolean;
  isExample: boolean;
}

export async function peopleByIds(db: Db, ids: readonly string[]): Promise<Map<string, ThanksPerson>> {
  const list = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, ThanksPerson>();
  if (!list.length) return out;
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id`, `name`, `email`, `is_agent`, `is_example` FROM `users` WHERE `id` IN (?)", [list]);
  for (const r of rows) {
    out.set(String(r.id), {
      id: String(r.id),
      name: String(r.name ?? ""),
      email: String(r.email ?? ""),
      isAgent: Number(r.is_agent ?? 0) === 1,
      isExample: Number(r.is_example ?? 0) === 1,
    });
  }
  return out;
}

/** One thanks row. */
export interface ThanksRow {
  id: string;
  feedbackId: string;
  userId: string;
  rootId: string;
  role: ThanksRole;
  size: string;
  amount: number;
  tokenSlug: string;
  status: ThanksStatus;
  mintRequestId: string | null;
  byUserId: string;
  at: string | null;
  note: string | null;
}

const THANKS_COLUMNS = "`id`, `feedback_id`, `user_id`, `root_id`, `role`, `size`, `amount`, `token_slug`, `status`, `mint_request_id`, `by_user_id`, `at`, `note`";

function thanksRow(r: RowDataPacket): ThanksRow {
  return {
    id: String(r.id),
    feedbackId: String(r.feedback_id),
    userId: String(r.user_id),
    rootId: String(r.root_id),
    role: r.role === "also_reported" ? "also_reported" : "reported",
    size: String(r.size),
    amount: Number(r.amount ?? 0),
    tokenSlug: String(r.token_slug),
    status: String(r.status) as ThanksStatus,
    mintRequestId: str(r.mint_request_id),
    byUserId: String(r.by_user_id),
    at: iso(r.at),
    note: str(r.note),
  };
}

/** Every thanks row there is. */
export async function allThanks(db: Db): Promise<ThanksRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${THANKS_COLUMNS} FROM \`feedback_thanks\` ORDER BY \`at\` ASC, \`id\` ASC`);
  return rows.map(thanksRow);
}

export async function thanksFor(db: Db, feedbackId: string, userId: string): Promise<ThanksRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${THANKS_COLUMNS} FROM \`feedback_thanks\` WHERE \`feedback_id\` = ? AND \`user_id\` = ? LIMIT 1`, [feedbackId, userId]);
  return rows[0] ? thanksRow(rows[0]) : null;
}

export interface NewThanks {
  feedbackId: string;
  userId: string;
  rootId: string;
  role: ThanksRole;
  size: FixSize;
  amount: number;
  tokenSlug: string;
  status: "sending" | "skipped";
  byUserId: string;
  note: string | null;
}

/**
 * TAKE THE THANKS: one INSERT, and the unique key on (feedback_id, user_id) lets exactly one press win. Returns the
 * row's id, or null when another press holds it already.
 */
export async function claimThanks(db: Db, t: NewThanks): Promise<string | null> {
  const id = `fth-${Date.now()}-${randomUUID().slice(0, 8)}`;
  try {
    await db.query(
      "INSERT INTO `feedback_thanks` (`id`, `feedback_id`, `user_id`, `root_id`, `role`, `size`, `amount`, `token_slug`, `status`, `mint_request_id`, `by_user_id`, `note`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      [id, t.feedbackId, t.userId, t.rootId, t.role, t.size, t.amount, t.tokenSlug, t.status, null, t.byUserId, t.note],
    );
    return id;
  } catch (e: any) {
    if (e?.code === "ER_DUP_ENTRY") return null;
    throw e;
  }
}

/** A claim ends: sent, or waiting for a second signer. Only a row still `sending` moves. */
export async function finishThanks(
  db: Db,
  id: string,
  f: { status: "sent" | "pending"; amount: number; tokenSlug: string; mintRequestId: string | null; note: string | null },
): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_thanks` SET `status` = ?, `amount` = ?, `token_slug` = ?, `mint_request_id` = ?, `note` = ? WHERE `id` = ? AND `status` = 'sending'",
    [f.status, f.amount, f.tokenSlug, f.mintRequestId, f.note, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** A claim whose thanks did not move is let go, so the thanks is owed again. Only a row still `sending`. */
export async function releaseClaim(db: Db, id: string): Promise<void> {
  await db.query("DELETE FROM `feedback_thanks` WHERE `id` = ? AND `status` = 'sending'", [id]);
}

/** Whether this `sending` claim is older than `minutes`, on the database's own clock (never a JS clock against a stored time). */
export async function sendingIsStale(db: Db, id: string, minutes: number): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id` FROM `feedback_thanks` WHERE `id` = ? AND `status` = 'sending' AND `at` < NOW() - INTERVAL ? MINUTE LIMIT 1",
    [id, Math.max(1, Math.floor(minutes))],
  );
  return rows.length > 0;
}

/** A thanks that waited for a second signer, now signed: sent. Only a row still `pending`. */
export async function markPendingSent(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>("UPDATE `feedback_thanks` SET `status` = 'sent' WHERE `id` = ? AND `status` = 'pending'", [id]);
  return Number(res.affectedRows ?? 0) > 0;
}

/** A thanks whose second signer said no: owed again. Only a row still `pending`. */
export async function dropDeclinedPending(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>("DELETE FROM `feedback_thanks` WHERE `id` = ? AND `status` = 'pending'", [id]);
  return Number(res.affectedRows ?? 0) > 0;
}

/** Un-skip: a skipped thanks is owed again. Only a row that is `skipped`. */
export async function unskipThanks(db: Db, feedbackId: string, userId: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>("DELETE FROM `feedback_thanks` WHERE `feedback_id` = ? AND `user_id` = ? AND `status` = 'skipped'", [feedbackId, userId]);
  return Number(res.affectedRows ?? 0) > 0;
}

/** What a reporter was thanked on their own reports, for `GET /api/feedback/mine`: sent rows only. */
export async function thanksOfReporter(db: Db, userId: string): Promise<Array<{ feedbackId: string; amount: number; tokenSlug: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `feedback_id`, `amount`, `token_slug` FROM `feedback_thanks` WHERE `user_id` = ? AND `status` = 'sent'",
    [userId],
  );
  return rows.map((r) => ({ feedbackId: String(r.feedback_id), amount: Number(r.amount ?? 0), tokenSlug: String(r.token_slug) }));
}

/** What each person has been sent in thanks, per token, for the Fire's "Who helped". */
export async function thanksSentByPerson(db: Db): Promise<Map<string, Record<string, number>>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `user_id`, `token_slug`, COALESCE(SUM(`amount`), 0) AS total FROM `feedback_thanks` WHERE `status` = 'sent' GROUP BY `user_id`, `token_slug`",
  );
  const out = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const per = out.get(String(r.user_id)) ?? {};
    per[String(r.token_slug)] = Number(r.total ?? 0);
    out.set(String(r.user_id), per);
  }
  return out;
}

// ── The report's own size and confirmation ─────────────────────────────────

/** A person sets a root's size. Final: neither the judge nor a builder's measure overrides it. */
export async function setSizeByPerson(db: Db, rootId: string, size: FixSize): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `size` = ?, `size_by` = 'person' WHERE `id` = ? AND `duplicate_of` IS NULL AND `kind` <> 'feedback'",
    [size, rootId],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** The judge sets a size, never over one a person or a builder set. Null clears only a size the judge itself set. */
export async function setJudgeSize(db: Db, id: string, size: FixSize | null): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `size` = ?, `size_by` = ? WHERE `id` = ? AND (`size_by` IS NULL OR `size_by` = 'judge')",
    [size, size ? "judge" : null, id],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** A founder confirms a live root works. Only a live root nobody confirmed yet. */
export async function confirmRoot(db: Db, rootId: string, byUserId: string): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `confirmed_by` = ?, `confirmed_at` = NOW() WHERE `id` = ? AND `status` = 'done' AND `duplicate_of` IS NULL AND `confirmed_at` IS NULL",
    [byUserId, rootId],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

// ── The Game Builder's thanks in Gratitude ─────────────────────────────────

/**
 * How much Gratitude the Game Builder's thanks issued since `since`, in MINOR units, read from the ledger the way the
 * mint's own cap reads it (server/repos/tokenLedger.ts `cycleIssuanceRows`): postings out of the recognition faucet
 * whose key is a thanks key. Run on the posting's own connection, after the faucet is locked, so two presses at once
 * cannot both read the same room.
 */
export async function gameBuilderIssuedSince(db: Db, faucet: string, token: string, since: Date): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(`amount`), 0) AS issued FROM `token_ledger` WHERE `from_account` = ? AND `token_type` = ? AND `idempotency_key` LIKE 'fix\\_thanks:%' AND `at` >= ?",
    [faucet, token, since],
  );
  return Number(rows[0]?.issued ?? 0);
}

/**
 * The gratitude record of one Game Builder thanks, so it counts as gratitude received wherever gratitude received is
 * read, the moon's split above all (server/lib/gratitude-cycles.ts `settleCycle`). Its giver is `GAME_BUILDER_ID`, no
 * member. `client_nonce` is the thanks key: the log's unique key on (village_id, client_nonce) lets one thanks be
 * recorded once, across the whole village. Returns the note id, or null when it was already recorded.
 */
export async function insertGameBuilderNote(
  conn: PoolConnection,
  n: { villageId: string; toUserId: string; toName: string | null; amount: number; message: string; reportId: string; cycleId: string; cycleNumber: number | null; key: string },
): Promise<string | null> {
  const id = `grat-${Date.now()}-${randomUUID().slice(0, 8)}`;
  try {
    await conn.query(
      "INSERT INTO `gratitude_log` (`id`, `village_id`, `kind`, `from_id`, `from_name`, `to_id`, `to_name`, `amount`, `message`, `context_type`, `context_ref`, `cycle_id`, `cycle_number`, `quiet`, `client_nonce`) " +
        "VALUES (?,?,'gratitude',?,?,?,?,?,?,'fix_thanks',?,?,?,0,?)",
      [id, n.villageId, GAME_BUILDER_ID, GAME_BUILDER, n.toUserId, n.toName, n.amount, n.message, n.reportId, n.cycleId, n.cycleNumber, n.key],
    );
    return id;
  } catch (e: any) {
    if (e?.code === "ER_DUP_ENTRY") return null;
    throw e;
  }
}

/** Whether the Game Builder's thanks for this key is already recorded. */
export async function gameBuilderNoteExists(db: Db, villageId: string, key: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `client_nonce` FROM `gratitude_log` WHERE `village_id` = ? AND `client_nonce` = ? LIMIT 5", [villageId, key]);
  return rows.some((r) => String(r.client_nonce) === key);
}
