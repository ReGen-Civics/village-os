/**
 * `gate_card_votes` and `gate_card_comments` (0447): people's votes and notes on the Gate's cards; `gate_card_role_votes`
 * (0464): a vote for one role application; `gate_card_vote_history` and `application_removals` (0451): how the votes changed, and what was taken off. Every statement the two tables run lives here. The rules are shared/gateCards.ts; the door is
 * server/routes/gateCards.ts. Raw SQL only.
 *
 * NOTHING HERE IS READ BY A MODEL OR BY ANY STEP OF THE PROCESS: a vote sorts the board and does nothing else.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { KeptVote, StoredVote } from "../../shared/gateCards";
import { FOLDED_FROM } from "../../shared/wholeCall";

type Db = Pool | PoolConnection;

/**
 * One person's vote on one card: set, replaced (the unique key keeps one), or removed. Each real change also writes one
 * row of history (0451): `cast`, `changed` or `withdrawn`. Pressing the same vote again, or withdrawing none, writes none.
 */
export async function setVote(db: Db, i: { ref: string; roleId: string; userId: string; vote: StoredVote | null; at: Date }): Promise<void> {
  // A VOTE IS FOR ONE ROLE APPLICATION (0464, shared/gateCards.ts): the person's vote on this role, else their vote from
  // before on the whole application, is the vote this change starts from.
  const [onRole] = await db.query<RowDataPacket[]>("SELECT vote FROM gate_card_role_votes WHERE application_ref = ? AND role_id = ? AND user_id = ? LIMIT 1", [i.ref, i.roleId, i.userId]);
  const [old] = await db.query<RowDataPacket[]>("SELECT vote FROM gate_card_votes WHERE application_ref = ? AND user_id = ? LIMIT 1", [i.ref, i.userId]);
  const fromBefore = old[0] ? Number(old[0].vote) : null;
  const was = onRole[0] ? Number(onRole[0].vote) : fromBefore;
  const before = was === null || was === 0 ? null : was;
  if (i.vote === null && fromBefore === null) {
    // Nothing from before to stand in front of: "none" is simply no row.
    await db.query("DELETE FROM gate_card_role_votes WHERE application_ref = ? AND role_id = ? AND user_id = ?", [i.ref, i.roleId, i.userId]);
  } else {
    await db.query(
      "INSERT INTO gate_card_role_votes (application_ref, role_id, user_id, vote, updated_at) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE vote = VALUES(vote), updated_at = VALUES(updated_at)",
      [i.ref, i.roleId, i.userId, i.vote ?? 0, i.at],
    );
  }
  const action = i.vote === null ? (before === null ? null : "withdrawn") : before === null ? "cast" : before === i.vote ? null : "changed";
  if (action) {
    await db.query("INSERT INTO gate_card_vote_history (application_ref, role_id, user_id, action, vote, acted_at) VALUES (?,?,?,?,?,?)", [i.ref, i.roleId, i.userId, action, i.vote, i.at]);
  }
}

export type VoteAction = "cast" | "changed" | "withdrawn";

/** A card's vote history, oldest first: who, what, the vote after it, and when. */
export async function voteHistoryOf(db: Db, ref: string): Promise<Array<{ by: string; action: VoteAction; vote: number | null; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT user_id, action, vote, acted_at FROM gate_card_vote_history WHERE application_ref = ? ORDER BY acted_at, id", [ref]);
  return rows
    .filter((r) => r.action === "cast" || r.action === "changed" || r.action === "withdrawn")
    .map((r) => ({ by: String(r.user_id), action: r.action as VoteAction, vote: r.vote == null ? null : Number(r.vote), at: new Date(r.acted_at) }));
}

export type RemovedKind = "comment" | "note";

/** That a comment or a conversation note was taken off, by whom and when. Never its words or file. */
export async function recordRemoval(db: Db, i: { ref: string; kind: RemovedKind; by: string; at: Date }): Promise<void> {
  await db.query("INSERT INTO application_removals (application_ref, kind, removed_by, removed_at) VALUES (?,?,?,?)", [i.ref, i.kind, i.by, i.at]);
}

/** The removals on one application, oldest first. */
export async function removalsOf(db: Db, ref: string): Promise<Array<{ kind: RemovedKind; by: string; at: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT kind, removed_by, removed_at FROM application_removals WHERE application_ref = ? ORDER BY removed_at, id", [ref]);
  return rows.filter((r) => r.kind === "comment" || r.kind === "note").map((r) => ({ kind: r.kind as RemovedKind, by: String(r.removed_by), at: new Date(r.removed_at) }));
}

export interface VoteTally {
  up: number;
  down: number;
}

/**
 * Every vote as kept: the votes from before (0447, one per person and application) and the votes by role (0464). The
 * board counts them with `wholeVotes` and `roleVotesOf` (shared/gateCards.ts).
 */
export async function keptVotes(db: Db): Promise<{ before: KeptVote[]; byRole: Array<KeptVote & { roleId: string }> }> {
  const [old] = await db.query<RowDataPacket[]>("SELECT application_ref, user_id, vote FROM gate_card_votes");
  const [byRole] = await db.query<RowDataPacket[]>("SELECT application_ref, role_id, user_id, vote FROM gate_card_role_votes");
  return {
    before: old.map((r) => ({ ref: String(r.application_ref), userId: String(r.user_id), vote: Number(r.vote) })),
    byRole: byRole.map((r) => ({ ref: String(r.application_ref), roleId: String(r.role_id ?? ""), userId: String(r.user_id), vote: Number(r.vote) })),
  };
}

/** How many comments each card has. */
export async function commentCounts(db: Db): Promise<Map<string, number>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT application_ref, COUNT(*) AS n FROM gate_card_comments GROUP BY application_ref");
  return new Map(rows.map((r) => [String(r.application_ref), Number(r.n)]));
}

/**
 * When each application's review last took a step: its ref and the time. Only times; no step's kind or detail. A form's
 * record of a letter (`sub-`, shared/formLetter.ts) is left out: which forms exist is for each tab's own readers.
 */
export async function lastStepTimes(db: Db): Promise<Map<string, Date>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT application_ref, MAX(stamped_at) AS at FROM application_steps WHERE application_ref NOT LIKE 'sub-%' GROUP BY application_ref");
  return new Map(rows.map((r) => [String(r.application_ref), new Date(r.at)]));
}

/** Each proposal's flagged calendar bookings (server/lib/calendarBookings.ts): the flags only, never a time or an address. */
export async function calendarFlags(db: Db): Promise<Map<string, string[]>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT application_ref, JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.flag')) AS flag FROM application_steps WHERE kind IN ('booked', 'unbooked') AND JSON_UNQUOTE(JSON_EXTRACT(detail_json, '$.via')) = 'calendar' AND JSON_EXTRACT(detail_json, '$.flag') IS NOT NULL",
  );
  const out = new Map<string, string[]>();
  for (const r of rows) {
    const ref = String(r.application_ref);
    const list = out.get(ref) ?? [];
    if (r.flag && !list.includes(String(r.flag))) list.push(String(r.flag));
    out.set(ref, list);
  }
  return out;
}

export interface StoredComment {
  id: number;
  authorUserId: string;
  body: string;
  /** How long the whole body is, in characters; `body` may be only its beginning (`commentsOf`). */
  chars: number;
  createdAt: Date;
}

const commentOf = (r: RowDataPacket): StoredComment => ({ id: Number(r.id), authorUserId: String(r.author_user_id), body: String(r.body), chars: Number(r.chars), createdAt: new Date(r.created_at) });

/**
 * A card's comments, oldest first. A short one comes whole; of a long one only the beginning leaves the database, with
 * the length of the whole (shared/wholeCall.ts), unless the caller asks for every word (`whole`).
 */
export async function commentsOf(db: Db, ref: string, whole = false): Promise<StoredComment[]> {
  const [rows] = whole
    ? await db.query<RowDataPacket[]>("SELECT id, author_user_id, body, CHAR_LENGTH(body) AS chars, created_at FROM gate_card_comments WHERE application_ref = ? ORDER BY id", [ref])
    : await db.query<RowDataPacket[]>("SELECT id, author_user_id, LEFT(body, ?) AS body, CHAR_LENGTH(body) AS chars, created_at FROM gate_card_comments WHERE application_ref = ? ORDER BY id", [FOLDED_FROM, ref]);
  return rows.map(commentOf);
}

/** One comment on one card, whole. */
export async function commentById(db: Db, ref: string, id: number): Promise<StoredComment | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, author_user_id, body, CHAR_LENGTH(body) AS chars, created_at FROM gate_card_comments WHERE application_ref = ? AND id = ?", [ref, id]);
  return rows.length ? commentOf(rows[0]!) : null;
}

export async function addComment(db: Db, i: { ref: string; userId: string; body: string; at: Date }): Promise<number> {
  const [r] = await db.query<any>("INSERT INTO gate_card_comments (application_ref, author_user_id, body, created_at) VALUES (?,?,?,?)", [i.ref, i.userId, i.body, i.at]);
  return Number(r.insertId);
}

/** A comment removed by the person who wrote it. True when one went, and then its removal is recorded (0451). */
export async function removeOwnComment(db: Db, i: { ref: string; id: number; userId: string; at?: Date }): Promise<boolean> {
  const [r] = await db.query<any>("DELETE FROM gate_card_comments WHERE id = ? AND application_ref = ? AND author_user_id = ?", [i.id, i.ref, i.userId]);
  const went = Number(r.affectedRows) > 0;
  if (went) await recordRemoval(db, { ref: i.ref, kind: "comment", by: i.userId, at: i.at ?? new Date() });
  return went;
}

/** Every vote and comment on these applications, deleted with their review. */
export async function deleteGateCardsOf(db: Db, refs: readonly string[]): Promise<void> {
  if (!refs.length) return;
  await db.query("DELETE FROM gate_card_votes WHERE application_ref IN (?)", [[...refs]]);
  await db.query("DELETE FROM gate_card_role_votes WHERE application_ref IN (?)", [[...refs]]);
  await db.query("DELETE FROM gate_card_comments WHERE application_ref IN (?)", [[...refs]]);
  await db.query("DELETE FROM gate_card_vote_history WHERE application_ref IN (?)", [[...refs]]);
  await db.query("DELETE FROM application_removals WHERE application_ref IN (?)", [[...refs]]);
}

/** The votes and comments a member made, deleted when they are erased. */
export async function forgetGateCardsBy(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM gate_card_votes WHERE user_id = ?", [userId]);
  await db.query("DELETE FROM gate_card_role_votes WHERE user_id = ?", [userId]);
  await db.query("DELETE FROM gate_card_comments WHERE author_user_id = ?", [userId]);
  await db.query("DELETE FROM gate_card_vote_history WHERE user_id = ?", [userId]);
  await db.query("DELETE FROM application_removals WHERE removed_by = ?", [userId]);
}
