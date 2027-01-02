/**
 * The statements behind the ledger's unit locks (server/lib/ledger.ts,
 * `lockUnits`, `releaseUnits`, and the lock law inside every posting).
 *
 * The sum a posting checks is a LOCKING read, for the reason
 * `server/repos/moneyIn.ts` gives: inside a transaction somebody else opened,
 * a plain read can answer from a snapshot older than the lock it must see.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

export interface UnitLockRow {
  id: string;
  lockRef: string;
  accountId: string;
  tokenType: string;
  units: number;
  reason: string;
  lockedBy: string;
  lockedAt: Date;
  releasedAt: Date | null;
  releasedBy: string | null;
}

const COLUMNS = "id, lock_ref, account_id, token_type, units, reason, locked_by, locked_at, released_at, released_by";

function toRow(r: RowDataPacket): UnitLockRow {
  return {
    id: String(r.id),
    lockRef: String(r.lock_ref),
    accountId: String(r.account_id),
    tokenType: String(r.token_type),
    units: Number(r.units),
    reason: String(r.reason ?? ""),
    lockedBy: String(r.locked_by),
    lockedAt: r.locked_at instanceof Date ? r.locked_at : new Date(String(r.locked_at)),
    releasedAt: r.released_at == null ? null : r.released_at instanceof Date ? r.released_at : new Date(String(r.released_at)),
    releasedBy: r.released_by == null ? null : String(r.released_by),
  };
}

/** The units held in place in one account, for one token, by every lock not yet released. Locking read. */
export async function activeLockedUnits(conn: PoolConnection, accountId: string, tokenType: string): Promise<number> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(units), 0) AS locked FROM unit_locks WHERE account_id = ? AND token_type = ? AND released_at IS NULL LOCK IN SHARE MODE",
    [accountId, tokenType],
  );
  return Number(rows[0]?.locked ?? 0);
}

/** The same sum, outside any transaction, for a reader (the exit sweep, a page). */
export async function lockedUnitsNow(db: Db, accountId: string, tokenType: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(units), 0) AS locked FROM unit_locks WHERE account_id = ? AND token_type = ? AND released_at IS NULL",
    [accountId, tokenType],
  );
  return Number(rows[0]?.locked ?? 0);
}

/** One lock by its caller's reference, locked for this transaction. Compared byte for byte by the caller. */
export async function lockedUnitLockByRef(conn: PoolConnection, lockRef: string): Promise<UnitLockRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM unit_locks WHERE lock_ref = ? FOR UPDATE`, [lockRef]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function unitLockByRef(db: Db, lockRef: string): Promise<UnitLockRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM unit_locks WHERE lock_ref = ?`, [lockRef]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function insertUnitLock(
  conn: PoolConnection,
  r: { id: string; lockRef: string; accountId: string; tokenType: string; units: number; reason: string; lockedBy: string; lockedAt: Date },
): Promise<void> {
  await conn.query(
    "INSERT INTO unit_locks (id, lock_ref, account_id, token_type, units, reason, locked_by, locked_at) VALUES (?,?,?,?,?,?,?,?)",
    [r.id, r.lockRef, r.accountId, r.tokenType, r.units, r.reason, r.lockedBy, r.lockedAt],
  );
}

/** Stamp a lock released, once. Returns whether this call released it. */
export async function markUnitLockReleased(conn: PoolConnection, id: string, by: string, at: Date): Promise<boolean> {
  const [res] = await conn.query<ResultSetHeader>(
    "UPDATE unit_locks SET released_at = ?, released_by = ? WHERE id = ? AND released_at IS NULL",
    [at, by, id],
  );
  return res.affectedRows === 1;
}

/** Every lock on an account, newest first, released ones included. */
export async function unitLocksForAccount(db: Db, accountId: string): Promise<UnitLockRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM unit_locks WHERE account_id = ? ORDER BY locked_at DESC, id`,
    [accountId],
  );
  return rows.map(toRow);
}

/** The standing locks on an account and token that one money-in record backs. Locking read. */
export async function activeLocksBackedBy(
  conn: PoolConnection,
  accountId: string,
  tokenType: string,
  recordId: string,
): Promise<Array<{ id: string; lockRef: string; units: number }>> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT l.id, l.lock_ref, l.units FROM unit_locks l JOIN unit_lock_backing b ON b.lock_id = l.id " +
      "WHERE l.account_id = ? AND l.token_type = ? AND l.released_at IS NULL AND b.record_id = ? ORDER BY l.locked_at, l.id LOCK IN SHARE MODE",
    [accountId, tokenType, recordId],
  );
  return rows.map((r) => ({ id: String(r.id), lockRef: String(r.lock_ref), units: Number(r.units) }));
}

/** Record which money-in records back a lock. */
export async function insertLockBacking(conn: PoolConnection, lockId: string, recordIds: readonly string[]): Promise<void> {
  for (const recordId of recordIds) {
    await conn.query("INSERT IGNORE INTO unit_lock_backing (lock_id, record_id) VALUES (?,?)", [lockId, recordId]);
  }
}

/** The records a lock names as backing it, sorted. */
export async function lockBackingIds(db: Db, lockId: string): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT record_id FROM unit_lock_backing WHERE lock_id = ? ORDER BY record_id", [lockId]);
  return rows.map((r) => String(r.record_id));
}

/** The money-in records, by id, that exist and belong to one person: the ones a lock may name. */
export async function moneyInIdsOfUser(db: Db, userId: string, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id FROM money_in WHERE user_id = ? AND id IN (${ids.map(() => "?").join(",")})`,
    [userId, ...ids],
  );
  return rows.map((r) => String(r.id));
}

/** The money-in record whose posting a key names, or null. Locking read; compared byte for byte by the caller. */
export async function moneyInIdByPostingKey(conn: PoolConnection, postingKey: string): Promise<{ id: string; postingKey: string } | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT id, posting_key FROM money_in WHERE posting_key = ? LOCK IN SHARE MODE", [postingKey]);
  return rows[0] ? { id: String(rows[0].id), postingKey: String(rows[0].posting_key) } : null;
}

/** Release the given locks, once each, naming who or what released them. */
/** Release every lock still standing on one account (K24: a leaver's leases end with them). Returns their ids. */
export async function releaseActiveLocksOfAccount(db: Db, accountId: string, releasedBy: string, at: Date): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id FROM unit_locks WHERE account_id = ? AND released_at IS NULL ORDER BY locked_at, id", [accountId]);
  const ids = rows.map((r) => String(r.id));
  if (ids.length > 0) {
    await db.query("UPDATE unit_locks SET released_at = ?, released_by = ? WHERE account_id = ? AND released_at IS NULL", [at, releasedBy.slice(0, 200), accountId]);
  }
  return ids;
}

export async function releaseLocksByIds(conn: PoolConnection, ids: readonly string[], releasedBy: string, at: Date): Promise<void> {
  for (const id of ids) {
    await conn.query("UPDATE unit_locks SET released_at = ?, released_by = ? WHERE id = ? AND released_at IS NULL", [at, releasedBy, id]);
  }
}

/** The locks one releaser released (for a reversal, `reversal:<record>`), oldest first. */
export async function locksReleasedBy(db: Db, releasedBy: string): Promise<UnitLockRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM unit_locks WHERE released_by = ? ORDER BY locked_at, id`, [releasedBy]);
  return rows.map(toRow);
}

/** The units standing locks on an account and token hold that one money-in record backs. A reader's plain sum. */
export async function lockedUnitsBackedBy(db: Db, accountId: string, tokenType: string, recordId: string): Promise<{ ids: string[]; units: number }> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT l.id, l.units FROM unit_locks l JOIN unit_lock_backing b ON b.lock_id = l.id " +
      "WHERE l.account_id = ? AND l.token_type = ? AND l.released_at IS NULL AND b.record_id = ?",
    [accountId, tokenType, recordId],
  );
  return { ids: rows.map((r) => String(r.id)), units: rows.reduce((sum, r) => sum + Number(r.units), 0) };
}

// ── K46: the locks a TEST campaign's records back, removed with them ────────

/** Every lock these records back, with whether it still stands. Locking read on both tables' rows. */
export async function lockBackingOfRecords(conn: PoolConnection, recordIds: readonly string[]): Promise<Array<{ lockId: string; recordId: string; releasedAt: Date | null }>> {
  if (recordIds.length === 0) return [];
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT b.lock_id, b.record_id, l.released_at FROM unit_lock_backing b JOIN unit_locks l ON l.id = b.lock_id " +
      `WHERE b.record_id IN (${recordIds.map(() => "?").join(",")}) ORDER BY b.lock_id, b.record_id FOR UPDATE`,
    [...recordIds],
  );
  return rows.map((r) => ({ lockId: String(r.lock_id), recordId: String(r.record_id), releasedAt: r.released_at ? new Date(r.released_at) : null }));
}

/** Every record backing these locks. */
export async function backingRecordsOfLocks(conn: PoolConnection, lockIds: readonly string[]): Promise<Array<{ lockId: string; recordId: string }>> {
  if (lockIds.length === 0) return [];
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT lock_id, record_id FROM unit_lock_backing WHERE lock_id IN (${lockIds.map(() => "?").join(",")}) ORDER BY lock_id, record_id`,
    [...lockIds],
  );
  return rows.map((r) => ({ lockId: String(r.lock_id), recordId: String(r.record_id) }));
}

/** Delete the backing rows that name these records. Returns how many went. */
export async function deleteLockBackingOfRecords(conn: PoolConnection, recordIds: readonly string[]): Promise<number> {
  if (recordIds.length === 0) return 0;
  const [r] = await conn.query<ResultSetHeader>(`DELETE FROM unit_lock_backing WHERE record_id IN (${recordIds.map(() => "?").join(",")})`, [...recordIds]);
  return r.affectedRows;
}

/** Delete these locks, only those already released: a standing lock is never deleted here. Returns how many went. */
export async function deleteReleasedUnitLocks(conn: PoolConnection, lockIds: readonly string[]): Promise<number> {
  if (lockIds.length === 0) return 0;
  const [r] = await conn.query<ResultSetHeader>(
    `DELETE FROM unit_locks WHERE id IN (${lockIds.map(() => "?").join(",")}) AND released_at IS NOT NULL`,
    [...lockIds],
  );
  return r.affectedRows;
}
