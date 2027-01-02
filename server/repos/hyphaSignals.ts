/** The outbox of signals to Hypha (0483), and the facts it is filled from. The rules are in server/lib/hypha/signals.ts. */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { SignalKind, SignalState } from "../../shared/hyphaSignals";

type Db = Pool | PoolConnection;

export interface SignalRow {
  id: string;
  sourceKey: string;
  kind: SignalKind;
  state: SignalState;
  words: string | null;
  attempts: number;
  lastError: string | null;
  url: string | null;
  createdAt: string;
}

/** Something that happened: our own id for it, and its title when it has one. */
export interface Fact {
  ref: string;
  title: string | null;
}

const text = (v: unknown): string | null => (v == null ? null : String(v));
const toSignal = (r: RowDataPacket): SignalRow => ({
  id: String(r.id),
  sourceKey: String(r.source_key),
  kind: String(r.kind) as SignalKind,
  state: String(r.state) as SignalState,
  words: text(r.words),
  attempts: Number(r.attempts),
  lastError: text(r.last_error),
  url: text(r.url),
  createdAt: new Date(r.created_at).toISOString(),
});
const toFact = (r: RowDataPacket): Fact => ({ ref: String(r.ref), title: text(r.title) });

/**
 * Decisions that passed, of the kinds named, whose time for a veto is over. `settled: false`
 * also counts the ones still inside it, which is what "already happened" means when a kind is switched on.
 */
export async function passedDecisions(db: Db, subjects: readonly string[], settled: boolean): Promise<Fact[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id AS ref, title FROM ballots WHERE status = 'passed' AND vetoed_at IS NULL AND subject_type IN (?)" +
      (settled ? " AND (veto_closes_at IS NULL OR veto_closes_at <= ?)" : ""),
    settled ? [[...subjects], new Date()] : [[...subjects]],
  );
  return rows.map(toFact);
}

export async function closedMoons(db: Db): Promise<Fact[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id AS ref, NULL AS title FROM gratitude_cycles WHERE status = 'closed'");
  return rows.map(toFact);
}

export async function openQuests(db: Db): Promise<Fact[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id AS ref, title FROM quests WHERE status = 'open' AND is_example = 0");
  return rows.map(toFact);
}

export async function knownKeys(db: Db, kind: SignalKind): Promise<Set<string>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT source_key FROM hypha_signals WHERE kind = ?", [kind]);
  return new Set(rows.map((r) => String(r.source_key)));
}

/** A row that is already there stays as it is. */
export async function insertSignals(db: Db, rows: ReadonlyArray<{ id: string; sourceKey: string; kind: SignalKind; state: SignalState; words: string | null }>): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    await db.query("INSERT IGNORE INTO hypha_signals (id, source_key, kind, state, words) VALUES ?", [
      rows.slice(i, i + 500).map((r) => [r.id, r.sourceKey, r.kind, r.state, r.words]),
    ]);
  }
}

/** A kind that is off forgets where it started, so switching it on again starts from then. */
export async function dropStart(db: Db, kind: SignalKind, startKey: string): Promise<void> {
  await db.query("DELETE FROM hypha_signals WHERE kind = ? AND source_key = ?", [kind, startKey]);
}

/** What waits under a kind that is now off is never sent. */
export async function holdWaiting(db: Db, kind: SignalKind): Promise<void> {
  await db.query("UPDATE hypha_signals SET state = 'before' WHERE kind = ? AND state = 'waiting'", [kind]);
}

export async function dueSignals(db: Db, now: number, limit: number): Promise<SignalRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_signals WHERE state = 'waiting' AND next_try_at <= ? ORDER BY created_at, id LIMIT ?", [now, limit]);
  return rows.map(toSignal);
}

export async function markSent(db: Db, id: string, url: string | null): Promise<void> {
  await db.query("UPDATE hypha_signals SET state = 'sent', url = ?, last_error = NULL, attempts = attempts + 1, sent_at = CURRENT_TIMESTAMP WHERE id = ?", [url, id]);
}

export async function markFailed(db: Db, id: string, error: string, next: number | null): Promise<void> {
  await db.query("UPDATE hypha_signals SET state = ?, last_error = ?, attempts = attempts + 1, next_try_at = ? WHERE id = ?", [next === null ? "gave_up" : "waiting", error.slice(0, 300), next ?? 0, id]);
}

/** A note that gave up, or that waits while Hypha refuses the key or the space. Somebody has to look. */
export async function anyRefused(db: Db): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM hypha_signals WHERE state = 'gave_up' OR (state = 'waiting' AND last_error IN ('status:401','status:403','status:404')) LIMIT 1",
  );
  return rows.length > 0;
}

/** One press of Try again: a signal that gave up starts over. False when it is not one that did. */
export async function tryAgain(db: Db, id: string): Promise<boolean> {
  const [done]: any = await db.query("UPDATE hypha_signals SET state = 'waiting', attempts = 0, next_try_at = 0 WHERE id = ? AND state = 'gave_up'", [id]);
  return done.affectedRows === 1;
}

export async function recentSignals(db: Db, limit: number): Promise<SignalRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_signals WHERE state <> 'before' ORDER BY FIELD(state, 'gave_up', 'waiting', 'sent'), created_at DESC, id LIMIT ?", [limit]);
  return rows.map(toSignal);
}
