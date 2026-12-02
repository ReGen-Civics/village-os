/**
 * `member_joining_words` (0453): a person's own words from their proposal, kept in their own profile
 * (shared/joiningWords.ts says what and why). One row per person. Every reader here is the person's own, or the
 * public profile's for the parts they chose to show.
 */
import type { Pool, PoolConnection, ResultSetHeader } from "mysql2/promise";
import {
  ALL_PRIVATE,
  fillEmpty,
  hasJoiningWords,
  joiningShownOf,
  joiningWordsOf,
  publicJoiningWords,
  type JoiningShown,
  type JoiningWords,
} from "../../shared/joiningWords";

type Db = Pool | PoolConnection;

const json = (v: unknown): unknown => (typeof v === "string" ? JSON.parse(v) : v);

export interface KeptWords {
  words: JoiningWords;
  shown: JoiningShown;
  fromRef: string | null;
}

export async function readJoiningWords(db: Db, userId: string): Promise<KeptWords | null> {
  const [rows]: any = await db.query("SELECT words_json, shown_json, from_ref FROM member_joining_words WHERE user_id = ?", [userId]);
  const r = rows?.[0];
  if (!r) return null;
  return { words: joiningWordsOf(json(r.words_json)), shown: r.shown_json == null ? { ...ALL_PRIVATE } : joiningShownOf(json(r.shown_json)), fromRef: r.from_ref ?? null };
}

/**
 * On acceptance: copy the person's own words in. A first copy makes the row, every part private. A later one fills
 * only what is still empty, so an edit is never overwritten. Nothing written when there are no words to keep.
 * Answers what it did, so the backfill can count.
 */
export async function keepJoiningWords(db: Db, userId: string, incoming: JoiningWords, fromRef: string): Promise<"made" | "filled" | "unchanged" | "nothing"> {
  if (!userId || !hasJoiningWords(incoming)) return "nothing";
  const [made] = await db.query<ResultSetHeader>(
    "INSERT IGNORE INTO member_joining_words (user_id, words_json, shown_json, from_ref, kept_at, updated_at) VALUES (?, ?, NULL, ?, UTC_TIMESTAMP(3), NULL)",
    [userId, JSON.stringify(incoming), fromRef.slice(0, 40)],
  );
  if (Number(made.affectedRows ?? 0) === 1) return "made";
  const current = await readJoiningWords(db, userId);
  if (!current) return "nothing";
  const next = fillEmpty(current.words, incoming);
  if (JSON.stringify(next) === JSON.stringify(current.words)) return "unchanged";
  await db.query("UPDATE member_joining_words SET words_json = ? WHERE user_id = ?", [JSON.stringify(next), userId]);
  return "filled";
}

/** The person's own edit, and what they show. Only a person who has kept words edits them. */
export async function saveJoiningEdit(db: Db, userId: string, words: JoiningWords, shown: JoiningShown): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE member_joining_words SET words_json = ?, shown_json = ?, updated_at = UTC_TIMESTAMP(3) WHERE user_id = ?", [
    JSON.stringify(words),
    JSON.stringify(shown),
    userId,
  ]);
  return Number(r.affectedRows ?? 0) === 1;
}

/** The public profile's share: the parts the person chose to show, and nothing else. */
export async function publicJoiningWordsOf(db: Db, userId: string): Promise<Partial<JoiningWords>> {
  const kept = await readJoiningWords(db, userId);
  return kept ? publicJoiningWords(kept.words, kept.shown) : {};
}

/** Erasure: the row goes with the person. */
export async function forgetJoiningWords(db: Db, userId: string): Promise<number> {
  const [r] = await db.query<ResultSetHeader>("DELETE FROM member_joining_words WHERE user_id = ?", [userId]);
  return Number(r.affectedRows ?? 0);
}

/**
 * For the backfill: every application the village adopted (or adopted with every place full), for a candidate who
 * is still a person here (a tombstone's address ends in @anonymized.invalid). Read only.
 */
export async function adoptedApplicationsForJoining(db: Db): Promise<Array<{ id: string; candidateUserId: string; answers: unknown }>> {
  const [rows]: any = await db.query(
    "SELECT sa.id, sa.candidate_user_id, sa.answers FROM seat_applications sa JOIN users u ON u.id = sa.candidate_user_id " +
      "WHERE sa.status IN ('adopted', 'held-full') AND LOWER(u.email) NOT LIKE '%@anonymized.invalid' ORDER BY sa.decided_at, sa.id",
  );
  return (rows ?? []).map((r: any) => ({ id: String(r.id), candidateUserId: String(r.candidate_user_id), answers: json(r.answers) }));
}
