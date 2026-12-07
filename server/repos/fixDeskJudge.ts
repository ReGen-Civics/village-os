/**
 * THE JUDGE'S ROWS (docs/FIX_DESK_SPEC.md section 6; the fix-desk-judge job, server/lib/fixDeskJudge.ts).
 *
 * The spine's repository (server/repos/fixDesk.ts) holds every write a person makes at the desk. This file holds the
 * judge's own reads and writes, beside it, so the spine's file is not edited by this piece. Every write names its
 * columns, and no UPDATE here reads its own table.
 *
 * HOW A RETRY IS BOUNDED WITHOUT A NEW COLUMN. A model answer that cannot be read leaves the row unjudged, to be tried
 * on a later run. Each such try writes one `judge` note on the report whose id starts `fbj-` (the spine's own notes
 * start `fbn-`), saying the answer could not be read. A row with JUDGE_ATTEMPTS_MAX of those is no longer picked: it
 * waits for a person, and the desk reads why in its notes. A run that never reached the model (no key, a spent
 * budget, a timeout) writes nothing and counts nothing, because the row was never tried.
 */
import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { JudgeLane } from "../../shared/fixDesk";

type Db = Pool | PoolConnection;

/** How many unreadable answers a report may cost before the judge stops trying it. */
export const JUDGE_ATTEMPTS_MAX = 3;
/** The id prefix of a note that records one unreadable try. */
export const JUDGE_ATTEMPT_PREFIX = "fbj-";

/** One report as the judge reads it. */
export interface JudgeRow {
  id: string;
  kind: string;
  title: string;
  detail: string;
  pageUrl: string | null;
  contextJson: string | null;
  understood: string | null;
  answersJson: string | null;
  submittedBy: string | null;
  hasPicture: boolean;
  /** The reporter's display name, only so code can refuse a work order that names them. Never sent to a model. */
  reporterName: string | null;
}

const str = (v: unknown): string | null => (v == null ? null : String(v));

/**
 * Up to `limit` reports waiting for the judge, oldest first: still waiting on the desk (`new`, or `seen` because a
 * person read it before the judge ran), no repeat, never judged, and tried fewer than JUDGE_ATTEMPTS_MAX times. A
 * `seen` report is sorted too (the security review, 4 Dec 2026): otherwise moving a report to `seen` kept it from the
 * judge for good, and an unsorted report can be accepted into the queue only by a founder.
 */
export async function rowsToJudge(db: Db, limit: number): Promise<JudgeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT f.`id`, f.`kind`, f.`title`, f.`detail`, f.`page_url`, f.`context_json`, f.`understood`, f.`answers_json`, f.`submitted_by`, f.`screenshot_file`, u.`name` AS reporter_name " +
      "FROM `feedback_items` f LEFT JOIN `users` u ON u.`id` = f.`submitted_by` " +
      "WHERE f.`status` IN ('new','seen') AND f.`duplicate_of` IS NULL AND f.`judged_at` IS NULL " +
      "AND (SELECT COUNT(*) FROM `feedback_notes` n WHERE n.`feedback_id` = f.`id` AND n.`author_kind` = 'judge' AND n.`id` LIKE ?) < ? " +
      "ORDER BY f.`created_at` ASC, f.`id` ASC LIMIT ?",
    [`${JUDGE_ATTEMPT_PREFIX}%`, JUDGE_ATTEMPTS_MAX, Math.max(1, Math.min(50, Math.floor(limit)))],
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind ?? "bug"),
    title: String(r.title ?? ""),
    detail: String(r.detail ?? ""),
    pageUrl: str(r.page_url),
    contextJson: str(r.context_json),
    understood: str(r.understood),
    answersJson: str(r.answers_json),
    submittedBy: str(r.submitted_by),
    hasPicture: !!r.screenshot_file,
    reporterName: str(r.reporter_name),
  }));
}

/** An open root report: one a repeat may be linked to. */
export interface OpenRoot {
  id: string;
  title: string;
  pageUrl: string | null;
  contextJson: string | null;
}

/**
 * The newest open root reports other than `exceptId` (waiting, or accepted and not yet live), for the caller to keep
 * the ones on the same page. Paths are compared in code, because a stored address carries its query and the page's
 * path lives in the context.
 */
export async function openRoots(db: Db, exceptId: string, limit = 300): Promise<OpenRoot[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `title`, `page_url`, `context_json` FROM `feedback_items` " +
      "WHERE `status` IN ('new','seen','planned') AND `duplicate_of` IS NULL AND `id` <> ? ORDER BY `created_at` DESC, `id` DESC LIMIT ?",
    [exceptId, Math.max(1, Math.min(500, Math.floor(limit)))],
  );
  return rows.map((r) => ({ id: String(r.id), title: String(r.title ?? ""), pageUrl: str(r.page_url), contextJson: str(r.context_json) }));
}

const LANE_RANK: Record<JudgeLane, number> = { green: 0, yellow: 1, red: 2 };
const asLane = (v: unknown): JudgeLane | null => (v === "green" || v === "yellow" || v === "red" ? v : null);

/**
 * The lane a judgment lands with, given the lane a person set before the judge ran: the STRICTER of the two (green <
 * yellow < red). Neither side lowers the other: the judge cannot lower a person's red, and a person who set green
 * before the judge read the report cannot throw away the judge's red or the money floor (the security review, 4 Dec
 * 2026). A judgment with no lane (how something felt) leaves the person's lane as it is. Pure.
 */
export function stricterLane(person: JudgeLane | null, judge: JudgeLane | null): JudgeLane | null {
  if (!person) return judge;
  if (!judge) return person;
  return LANE_RANK[judge] > LANE_RANK[person] ? judge : person;
}

/**
 * THE JUDGMENT LANDS: the lane, the reason, the work order and the time, only on a row still waiting for the judge.
 * The lane is the stricter of the judge's and any a person set first (`stricterLane`), decided here in TypeScript:
 * the row's lane is read, then written in one statement guarded on the lane still being what was read, so a person's
 * press in between leaves the row for a later run rather than being overwritten. No statement reads the table it
 * writes through a subquery. A work order a person already wrote stays theirs. Returns whether the row moved.
 */
export async function writeJudgment(db: Db, j: { id: string; lane: JudgeLane | null; note: string; brief: string | null }): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `judge_lane` FROM `feedback_items` WHERE `id` = ? LIMIT 1", [j.id]);
  if (!rows[0]) return false;
  const before = rows[0].judge_lane == null ? null : String(rows[0].judge_lane);
  const lane = stricterLane(asLane(before), j.lane);
  const [res] = await db.query<ResultSetHeader>(
    "UPDATE `feedback_items` SET `judge_lane` = ?, `judge_note` = ?, `work_brief` = COALESCE(`work_brief`, ?), `judged_at` = NOW() " +
      "WHERE `id` = ? AND `status` IN ('new','seen') AND `duplicate_of` IS NULL AND `judged_at` IS NULL AND `judge_lane` <=> ?",
    [lane, j.note, j.brief, j.id, before],
  );
  return Number(res.affectedRows ?? 0) > 0;
}

/** How many members the name check reads at most. Past it, the members who joined earliest are not checked. */
export const MEMBER_NAMES_MAX = 5000;

/**
 * Every member's display name and handle, for the name check on a work order (shared/fixDeskJudge.ts
 * `memberNameCheck`): newest members first, at most `cap`, and whether there were more than that. Never sent to a model.
 */
export async function memberNames(db: Db, cap = MEMBER_NAMES_MAX): Promise<{ people: Array<{ name: string | null; handle: string | null }>; more: boolean }> {
  const limit = Math.max(1, Math.min(MEMBER_NAMES_MAX, Math.floor(cap)));
  const [rows] = await db.query<RowDataPacket[]>("SELECT `name`, `handle` FROM `users` ORDER BY `joined_at` DESC, `id` DESC LIMIT ?", [limit + 1]);
  return {
    people: rows.slice(0, limit).map((r) => ({ name: str(r.name), handle: str(r.handle) })),
    more: rows.length > limit,
  };
}

/**
 * Whether this report was sent less than `hours` ago, on the database's own clock: `created_at` and NOW() are read by
 * the same server in the same offset, so no host's clock or zone can move the answer. An unknown id is not fresh.
 */
export async function sentWithinHours(db: Db, id: string, hours: number): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT (`created_at` > NOW() - INTERVAL ? HOUR) AS fresh FROM `feedback_items` WHERE `id` = ? LIMIT 1",
    [Math.max(0, Math.floor(hours)), id],
  );
  return Number(rows[0]?.fresh ?? 0) === 1;
}

/** The judge's reason on a report it linked as a repeat. The lane and the time stay empty: a repeat is never judged. */
export async function writeRepeatNote(db: Db, id: string, note: string): Promise<void> {
  await db.query("UPDATE `feedback_items` SET `judge_note` = ? WHERE `id` = ?", [note, id]);
}

/** Record one unreadable try on a report (see the header). Returns the note's id. */
export async function recordUnreadableTry(db: Db, feedbackId: string, body: string): Promise<string> {
  const id = `${JUDGE_ATTEMPT_PREFIX}${Date.now()}-${randomUUID().slice(0, 8)}`;
  await db.query("INSERT INTO `feedback_notes` (`id`, `feedback_id`, `author_kind`, `author_id`, `body`) VALUES (?,?,?,?,?)", [
    id,
    feedbackId,
    "judge",
    null,
    body,
  ]);
  return id;
}
