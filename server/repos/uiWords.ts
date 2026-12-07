/**
 * THE VILLAGE'S CHANGES TO THE APP'S OWN WORDS: their rows and statements (docs/EDIT_WORDS_SPEC.md section 5.1;
 * migration 0458_ui_word_changes, numbered by the integrator).
 *
 *   ui_word_changes   one row for each change to one message in one language
 *
 * Raw SQL for this table lives here and nowhere else. Three rules shape every statement:
 *
 *  - At most one `waiting` and one `live` row for each (msg_id, locale). There is no unique index, because the
 *    previous release must be able to ignore the table, so the code keeps it: a write locks the pair's rows inside a
 *    transaction (`SELECT ... FOR UPDATE`) before it changes them.
 *  - No UPDATE or DELETE reads its own table in a subquery. Production's database refuses that form. Every change of
 *    state is a SELECT followed by a guarded statement (`WHERE id = ? AND state = 'waiting'`), and a guard that
 *    matched nothing means somebody else got there first.
 *  - Times are written by the database (`NOW()`) and read back with `UNIX_TIMESTAMP(column)`, never through the
 *    driver's own conversion, which shifts by the database host's offset.
 */
import { randomBytes } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Compiled } from "../../shared/uiWords";

type Db = Pool | PoolConnection;

export type ChangeState = "waiting" | "live" | "withdrawn" | "replaced" | "lost" | "dismissed";

export interface ChangeRow {
  id: string;
  msgId: string;
  locale: string;
  state: ChangeState;
  /** The compiled override; null means "put back the platform's words". */
  wordsJson: Compiled | null;
  wordsText: string | null;
  sourceJson: Compiled;
  sourceText: string;
  /** The files that used the message when this was written; null for a row written without them. */
  sourceFiles: string[] | null;
  pagePath: string;
  drafted: boolean;
  madeBy: string | null;
  madeAt: number;
  liveAt: number | null;
  endedAt: number | null;
  publishRun: string | null;
}

const COLUMNS =
  "`id`, `msg_id`, `locale`, `state`, `words_json`, `words_text`, `source_json`, `source_text`, `source_files`, `page_path`, `drafted`, `made_by`, " +
  "UNIX_TIMESTAMP(`made_at`) AS `made_ts`, UNIX_TIMESTAMP(`live_at`) AS `live_ts`, UNIX_TIMESTAMP(`ended_at`) AS `ended_ts`, `publish_run`";

const num = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

function json<T>(v: unknown): T | null {
  if (v == null) return null;
  try {
    return JSON.parse(String(v)) as T;
  } catch {
    return null;
  }
}

function toRow(r: RowDataPacket): ChangeRow {
  const files = json<unknown>(r.source_files);
  return {
    id: String(r.id),
    msgId: String(r.msg_id),
    locale: String(r.locale),
    state: String(r.state) as ChangeState,
    wordsJson: json<Compiled>(r.words_json),
    wordsText: r.words_text == null ? null : String(r.words_text),
    sourceJson: json<Compiled>(r.source_json) ?? [],
    sourceText: String(r.source_text ?? ""),
    sourceFiles: Array.isArray(files) ? files.map(String) : null,
    pagePath: String(r.page_path ?? ""),
    drafted: Number(r.drafted) === 1,
    madeBy: r.made_by == null ? null : String(r.made_by),
    madeAt: num(r.made_ts) ?? 0,
    liveAt: num(r.live_ts),
    endedAt: num(r.ended_ts),
    publishRun: r.publish_run == null ? null : String(r.publish_run),
  };
}

/** "uw-<ms>-<8 hex>" */
export function newChangeId(): string {
  return `uw-${Date.now()}-${randomBytes(4).toString("hex")}`;
}

/** Retry a transaction the database asked to be restarted (a deadlock, a lock wait, or MariaDB's snapshot refusal). */
async function restartable<T>(pool: Pool, work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const out = await work(conn);
      await conn.commit();
      return out;
    } catch (e) {
      try {
        await conn.rollback();
      } catch {
        // The connection is already gone; the next attempt takes a new one.
      }
      last = e;
      const code = (e as { errno?: number }).errno;
      if (code !== 1213 && code !== 1205 && code !== 1020) throw e;
    } finally {
      conn.release();
    }
  }
  throw last;
}

export interface NewChange {
  msgId: string;
  locale: string;
  wordsJson: Compiled | null;
  wordsText: string | null;
  sourceJson: Compiled;
  sourceText: string;
  sourceFiles: readonly string[] | null;
  pagePath: string;
  drafted: boolean;
  madeBy: string | null;
}

/**
 * Keep a new waiting row. The pair's rows are locked first; a waiting row already there becomes `replaced`, and the
 * new row takes its place. Returns the new row.
 */
export async function insertWaiting(pool: Pool, input: NewChange): Promise<ChangeRow> {
  const id = newChangeId();
  await restartable(pool, async (conn) => {
    // The whole message is locked, every language: an English save also withdraws the other languages' drafts below,
    // and a lock on one language's range alone let eight saves at once deadlock past the retries. Locked this way, the
    // saves of one message take the same locks in the same order and wait their turn.
    await conn.query("SELECT `id` FROM `ui_word_changes` WHERE `msg_id` = ? FOR UPDATE", [input.msgId]);
    await putWaiting(conn, id, input);
    // A person's new English makes every waiting draft in another language a translation of words that are gone. They
    // go in the same transaction, so a restart before the draft hook runs cannot leave one waiting for a yes.
    if (input.locale === "en" && !input.drafted) await withdrawDrafts(conn, input.msgId, "en");
  });
  return (await rowById(pool, id))!;
}

/** The pair's waiting row becomes `replaced` and the new row takes its place. The caller holds the pair's lock. */
async function putWaiting(conn: PoolConnection, id: string, input: NewChange): Promise<void> {
  await conn.query("UPDATE `ui_word_changes` SET `state` = 'replaced', `ended_at` = NOW() WHERE `msg_id` = ? AND `locale` = ? AND `state` = 'waiting'", [input.msgId, input.locale]);
  await conn.query(
    "INSERT INTO `ui_word_changes` (`id`, `msg_id`, `locale`, `state`, `words_json`, `words_text`, `source_json`, `source_text`, `source_files`, `page_path`, `drafted`, `made_by`) " +
      "VALUES (?, ?, ?, 'waiting', ?, ?, ?, ?, ?, ?, ?, ?)",
    [
      id,
      input.msgId,
      input.locale,
      input.wordsJson === null ? null : JSON.stringify(input.wordsJson),
      input.wordsText,
      JSON.stringify(input.sourceJson),
      input.sourceText,
      input.sourceFiles ? JSON.stringify(input.sourceFiles) : null,
      input.pagePath,
      input.drafted ? 1 : 0,
      input.madeBy,
    ],
  );
}

/**
 * Keep a model's draft in another language as a waiting, drafted row (spec 5.5), or nothing. It is kept only while the
 * English change it was made for is still waiting (or went live with nothing newer waiting), and never over a person's own waiting words for that language: a
 * draft that arrives late, after the English was undone, replaced or published, or after somebody wrote the language
 * themselves, is dropped. A drafted row already waiting for the pair is replaced, so the pair never holds two.
 */
export async function insertDraft(pool: Pool, input: NewChange, englishChangeId: string): Promise<ChangeRow | null> {
  const id = newChangeId();
  const kept = await restartable(pool, async (conn) => {
    // The English it was made for is still waiting, or a founder published it while the model was writing and it is
    // live with nothing newer waiting behind it. Anything else means the draft translates words that are gone.
    const [english] = await conn.query<RowDataPacket[]>("SELECT `id`, `state` FROM `ui_word_changes` WHERE `id` = ? AND `state` IN ('waiting', 'live') FOR UPDATE", [englishChangeId]);
    if (english.length === 0) return false;
    if (english[0]!.state === "live") {
      const [newer] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `ui_word_changes` WHERE `msg_id` = ? AND `locale` = 'en' AND `state` = 'waiting' FOR UPDATE", [input.msgId]);
      if (newer.length > 0) return false;
    }
    const [pair] = await conn.query<RowDataPacket[]>("SELECT `state`, `drafted` FROM `ui_word_changes` WHERE `msg_id` = ? AND `locale` = ? AND `state` IN ('waiting', 'live') FOR UPDATE", [input.msgId, input.locale]);
    if (pair.some((r) => r.state === "waiting" && Number(r.drafted) !== 1)) return false;
    await putWaiting(conn, id, { ...input, drafted: true, madeBy: null });
    return true;
  });
  return kept ? rowById(pool, id) : null;
}

/** Withdraw the drafts still waiting for a message in every language but one: the English they were made for is gone. */
export async function withdrawDrafts(db: Db, msgId: string, exceptLocale: string): Promise<number> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `state` = 'withdrawn', `ended_at` = NOW() WHERE `msg_id` = ? AND `locale` <> ? AND `state` = 'waiting' AND `drafted` = 1", [msgId, exceptLocale]);
  return r.affectedRows;
}

export async function rowById(db: Db, id: string): Promise<ChangeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`ui_word_changes\` WHERE \`id\` = ?`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** Every row in these states, oldest first. */
export async function rowsInStates(db: Db, states: readonly ChangeState[]): Promise<ChangeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM \`ui_word_changes\` WHERE \`state\` IN (${states.map(() => "?").join(",")}) ORDER BY \`made_at\` ASC, \`id\` ASC`,
    [...states],
  );
  return rows.map(toRow);
}

/** The live and waiting rows of one message, in every language. */
export async function rowsForMessage(db: Db, msgId: string): Promise<ChangeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`ui_word_changes\` WHERE \`msg_id\` = ? AND \`state\` IN ('waiting', 'live') ORDER BY \`made_at\` ASC, \`id\` ASC`, [msgId]);
  return rows.map(toRow);
}

/** Newest first, every state. */
export async function history(db: Db, limit: number): Promise<ChangeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM \`ui_word_changes\` ORDER BY \`made_at\` DESC, \`id\` DESC LIMIT ?`, [Math.max(1, Math.floor(limit))]);
  return rows.map(toRow);
}

/** Withdraw a waiting row. False when it was not waiting any more. */
export async function withdraw(db: Db, id: string): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `state` = 'withdrawn', `ended_at` = NOW() WHERE `id` = ? AND `state` = 'waiting'", [id]);
  return r.affectedRows === 1;
}

/** A person says yes to a drafted row: it is theirs now, and it may be published. False when it was not a waiting draft. */
export async function acceptDraft(db: Db, id: string, userId: string): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `drafted` = 0, `made_by` = ? WHERE `id` = ? AND `state` = 'waiting' AND `drafted` = 1", [userId, id]);
  return r.affectedRows === 1;
}

/** A lost row is dismissed. False when it was not lost. */
export async function dismissLost(db: Db, id: string): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `state` = 'dismissed', `ended_at` = NOW() WHERE `id` = ? AND `state` = 'lost'", [id]);
  return r.affectedRows === 1;
}

/** Rows that can no longer show: their sentence is gone. Only a live or waiting row can be lost. */
export async function markLost(db: Db, ids: readonly string[]): Promise<number> {
  return endRows(db, ids, "lost");
}

/** Rows the platform's own wording has caught up with: closed without a word. */
export async function markDismissed(db: Db, ids: readonly string[]): Promise<number> {
  return endRows(db, ids, "dismissed");
}

async function endRows(db: Db, ids: readonly string[], to: "lost" | "dismissed"): Promise<number> {
  if (ids.length === 0) return 0;
  const [r] = await db.query<ResultSetHeader>(`UPDATE \`ui_word_changes\` SET \`state\` = '${to}', \`ended_at\` = NOW() WHERE \`id\` IN (${ids.map(() => "?").join(",")}) AND \`state\` IN ('waiting', 'live')`, [...ids]);
  return r.affectedRows;
}

export interface Published {
  id: string;
  msgId: string;
  locale: string;
  madeBy: string | null;
  /** "live": the words are in force now. "put_back": the platform's words are back. */
  kind: "live" | "put_back";
}

export interface PublishOptions {
  runId: string;
  /** What the message is now: in the list and open to change, gone from the list, or on a binding screen. */
  classify(msgId: string): "ok" | "gone" | "protected";
  /** Only rows made before this instant (seconds) are published: the daily publish leaves a change made after the hour for tomorrow. */
  madeBeforeTs?: number;
}

/**
 * Make waiting rows live, in ONE transaction. A drafted row is never published. For each pair the old live row becomes
 * `replaced`; a waiting row that puts the platform's words back ends the live row and is itself `replaced`. A row
 * whose message is gone or has become a binding screen is `lost` instead and is never made live.
 */
export async function publishWaiting(pool: Pool, opts: PublishOptions): Promise<{ went: Published[]; lost: string[] }> {
  return restartable(pool, async (conn) => {
    const [waiting] = await conn.query<RowDataPacket[]>(
      `SELECT ${COLUMNS} FROM \`ui_word_changes\` WHERE \`state\` = 'waiting' AND \`drafted\` = 0 ORDER BY \`made_at\` ASC, \`id\` ASC FOR UPDATE`,
    );
    const went: Published[] = [];
    const lost: string[] = [];
    for (const raw of waiting) {
      const row = toRow(raw);
      if (opts.madeBeforeTs !== undefined && row.madeAt >= opts.madeBeforeTs) continue;
      if (opts.classify(row.msgId) !== "ok") {
        const [r] = await conn.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `state` = 'lost', `ended_at` = NOW() WHERE `id` = ? AND `state` = 'waiting'", [row.id]);
        if (r.affectedRows === 1) lost.push(row.id);
        continue;
      }
      await conn.query("SELECT `id` FROM `ui_word_changes` WHERE `msg_id` = ? AND `locale` = ? AND `state` IN ('waiting', 'live') FOR UPDATE", [row.msgId, row.locale]);
      if (row.wordsJson === null) {
        await conn.query("UPDATE `ui_word_changes` SET `state` = 'replaced', `ended_at` = NOW() WHERE `msg_id` = ? AND `locale` = ? AND `state` = 'live'", [row.msgId, row.locale]);
        // `live_at` says when the platform's words came back, so the history can say the put-back went live; before
        // 7 Dec 2026 it read "Replaced by a newer change" when nothing newer existed.
        const [r] = await conn.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `state` = 'replaced', `live_at` = NOW(), `ended_at` = NOW(), `publish_run` = ? WHERE `id` = ? AND `state` = 'waiting'", [opts.runId, row.id]);
        if (r.affectedRows === 1) went.push({ id: row.id, msgId: row.msgId, locale: row.locale, madeBy: row.madeBy, kind: "put_back" });
        continue;
      }
      const [claimed] = await conn.query<ResultSetHeader>("UPDATE `ui_word_changes` SET `state` = 'live', `live_at` = NOW(), `publish_run` = ? WHERE `id` = ? AND `state` = 'waiting'", [opts.runId, row.id]);
      if (claimed.affectedRows !== 1) continue;
      // Only the other live rows of the pair are ended: this one is live now.
      await conn.query("UPDATE `ui_word_changes` SET `state` = 'replaced', `ended_at` = NOW() WHERE `msg_id` = ? AND `locale` = ? AND `state` = 'live' AND `id` <> ?", [row.msgId, row.locale, row.id]);
      went.push({ id: row.id, msgId: row.msgId, locale: row.locale, madeBy: row.madeBy, kind: "live" });
    }
    return { went, lost };
  });
}

/** Every live row of a language with its words, for what the public reads and for the version. */
export async function liveWordsOf(db: Db, locale: string): Promise<Array<{ msgId: string; words: Compiled }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `msg_id`, `words_json` FROM `ui_word_changes` WHERE `state` = 'live' AND `locale` = ? AND `words_json` IS NOT NULL ORDER BY `msg_id` ASC", [locale]);
  const out: Array<{ msgId: string; words: Compiled }> = [];
  for (const r of rows) {
    const words = json<Compiled>(r.words_json);
    if (words) out.push({ msgId: String(r.msg_id), words });
  }
  return out;
}

/** Names and addresses for these people, so a row can say who made it; an address is only used to tell a departed member. */
export async function peopleNamed(db: Db, ids: readonly string[]): Promise<Map<string, { name: string; email: string }>> {
  const out = new Map<string, { name: string; email: string }>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return out;
  const [rows] = await db.query<RowDataPacket[]>(`SELECT \`id\`, \`name\`, \`email\` FROM \`users\` WHERE \`id\` IN (${unique.map(() => "?").join(",")})`, unique);
  for (const r of rows) out.set(String(r.id), { name: String(r.name ?? ""), email: String(r.email ?? "") });
  return out;
}
