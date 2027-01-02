/**
 * THE SEALED BOOKS' TABLES (0483): what a finished moon's ledger rows were, and the code that closes them.
 * The rules are in server/lib/hypha/seal.ts and shared/hyphaSeal.ts.
 *
 * It reads `token_ledger` and never writes it.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import type { Side } from "../../shared/hyphaSeal";

type Db = Pool | PoolConnection;

export interface SealRow {
  id: string;
  no: number;
  moon: string;
  /** Milliseconds, the same clock as JavaScript's. */
  until: number;
  rows: number;
  header: string;
  seal: string;
  previous: string;
  publishedRef: string | null;
  madeAt: string;
}

/** A ledger row as the books read it. */
export interface BooksLedgerRow {
  id: string;
  seconds: number;
  from: string;
  to: string;
  token: string;
  amount: string;
  key: string;
  source: string;
  ref: string | null;
  description: string | null;
}

export interface FrozenRow {
  place: number;
  ledgerId: string;
  line: string;
  salt: string;
  leaf: string;
  /** Opens the code of the row's own words. Null once somebody named in them left and they were rewritten. */
  rowSalt: string | null;
  keySalt: string | null;
}

/** One side of one sealed row: whose it is, and what makes the code written there. */
export interface SideRow {
  place: number;
  side: Side;
  account: string;
  n: number;
  of: number;
  salt: string;
}

const LEDGER = "l.id, UNIX_TIMESTAMP(l.at) AS seconds, l.from_account, l.to_account, l.token_type, CAST(l.amount AS CHAR) AS amount, l.idempotency_key, l.source, l.source_ref, l.description";
const toLedger = (r: RowDataPacket): BooksLedgerRow => ({
  id: String(r.id),
  seconds: Math.floor(Number(r.seconds)),
  from: String(r.from_account),
  to: String(r.to_account),
  token: String(r.token_type),
  amount: String(r.amount),
  key: String(r.idempotency_key),
  source: String(r.source),
  ref: r.source_ref == null ? null : String(r.source_ref),
  description: r.description == null ? null : String(r.description),
});
const toSeal = (r: RowDataPacket): SealRow => ({
  id: String(r.id),
  no: Number(r.seal_no),
  moon: String(r.moon_id),
  until: Number(r.until_at),
  rows: Number(r.row_count),
  header: String(r.header),
  seal: String(r.seal),
  previous: String(r.previous),
  publishedRef: r.published_ref == null ? null : String(r.published_ref),
  madeAt: new Date(r.made_at).toISOString(),
});
const toFrozen = (r: RowDataPacket): FrozenRow => ({
  place: Number(r.place),
  ledgerId: String(r.ledger_id),
  line: String(r.line),
  salt: String(r.salt),
  leaf: String(r.leaf),
  rowSalt: r.row_salt == null ? null : String(r.row_salt),
  keySalt: r.key_salt == null ? null : String(r.key_salt),
});
const toSide = (r: RowDataPacket): SideRow => ({
  place: Number(r.place),
  side: r.side === "from" ? "from" : "to",
  account: String(r.account_id),
  n: Number(r.line_no),
  of: Number(r.line_of),
  salt: String(r.salt),
});

export async function allSeals(db: Db): Promise<SealRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_seals ORDER BY seal_no");
  return rows.map(toSeal);
}

export async function sealById(db: Db, id: string): Promise<SealRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_seals WHERE id = ?", [id]);
  return rows[0] ? toSeal(rows[0]) : null;
}

/** Every ledger row from before a moment that no seal holds yet, oldest first. */
export async function unsealedBefore(db: Db, until: number): Promise<BooksLedgerRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${LEDGER} FROM token_ledger l LEFT JOIN hypha_seal_rows r ON r.ledger_id = l.id ` +
      "WHERE r.ledger_id IS NULL AND l.at < FROM_UNIXTIME(?) ORDER BY l.at, l.id",
    [until / 1000],
  );
  return rows.map(toLedger);
}

/**
 * Which of these members are still here, held so that a departure waits for the seal to finish. The departure
 * clears its codes after the account is emptied, so it always runs after whatever was written here.
 */
export async function membersHeld(conn: PoolConnection, userIds: readonly string[]): Promise<Array<{ id: string; email: string }>> {
  if (!userIds.length) return [];
  const [rows] = await conn.query<RowDataPacket[]>("SELECT id, email FROM users WHERE id IN (?) ORDER BY id LOCK IN SHARE MODE", [[...userIds]]);
  return rows.map((r) => ({ id: String(r.id), email: String(r.email ?? "") }));
}

/** The same question, asked by a check, which holds nobody up. */
export async function membersNow(db: Db, userIds: readonly string[]): Promise<Array<{ id: string; email: string }>> {
  if (!userIds.length) return [];
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, email FROM users WHERE id IN (?)", [[...userIds]]);
  return rows.map((r) => ({ id: String(r.id), email: String(r.email ?? "") }));
}

export async function insertSeal(conn: PoolConnection, s: Pick<SealRow, "id" | "moon" | "until" | "rows" | "header" | "seal" | "previous">): Promise<void> {
  await conn.query("INSERT INTO hypha_seals (id, moon_id, until_at, row_count, header, seal, previous) VALUES (?,?,?,?,?,?,?)", [
    s.id, s.moon, s.until, s.rows, s.header, s.seal, s.previous,
  ]);
}

const AT_ONCE = 500;

export async function insertFrozen(conn: PoolConnection, sealId: string, rows: readonly FrozenRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    await conn.query("INSERT INTO hypha_seal_rows (seal_id, place, ledger_id, line, salt, leaf, row_salt, key_salt) VALUES ?", [
      rows.slice(i, i + AT_ONCE).map((r) => [sealId, r.place, r.ledgerId, r.line, r.salt, r.leaf, r.rowSalt, r.keySalt]),
    ]);
  }
}

export async function insertSides(conn: PoolConnection, sealId: string, sides: readonly SideRow[]): Promise<void> {
  for (let i = 0; i < sides.length; i += AT_ONCE) {
    await conn.query("INSERT INTO hypha_seal_codes (seal_id, place, side, account_id, line_no, line_of, salt) VALUES ?", [
      sides.slice(i, i + AT_ONCE).map((c) => [sealId, c.place, c.side, c.account, c.n, c.of, c.salt]),
    ]);
  }
}

export async function frozenRows(db: Db, sealId: string): Promise<FrozenRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT place, ledger_id, line, salt, leaf, row_salt, key_salt FROM hypha_seal_rows WHERE seal_id = ? ORDER BY place", [sealId]);
  return rows.map(toFrozen);
}

/** The ledger as it stands now, for the rows one seal holds. A row that is gone is simply not here. */
export async function ledgerRowsOfSeal(db: Db, sealId: string): Promise<BooksLedgerRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${LEDGER} FROM hypha_seal_rows r JOIN token_ledger l ON l.id = r.ledger_id WHERE r.seal_id = ?`, [sealId]);
  return rows.map(toLedger);
}

export async function sidesOfSeal(db: Db, sealId: string, account?: string): Promise<SideRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT place, side, account_id, line_no, line_of, salt FROM hypha_seal_codes WHERE seal_id = ?" + (account ? " AND account_id = ?" : "") + " ORDER BY place, side",
    account ? [sealId, account] : [sealId],
  );
  return rows.map(toSide);
}

/** The seals that hold a line of one account's, newest first. */
export async function sealsOfAccount(db: Db, account: string): Promise<SealRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT s.* FROM hypha_seals s WHERE s.id IN (SELECT c.seal_id FROM hypha_seal_codes c WHERE c.account_id = ?) ORDER BY s.seal_no DESC",
    [account],
  );
  return rows.map(toSeal);
}

/** One account's ledger rows that no seal holds: from before a moment, and from then on. */
export async function unsealedOfAccount(db: Db, account: string, until: number): Promise<{ late: number; since: number }> {
  const [[row]] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(l.at < FROM_UNIXTIME(?)), 0) AS late, COUNT(*) AS n FROM token_ledger l LEFT JOIN hypha_seal_rows r ON r.ledger_id = l.id " +
      "WHERE r.ledger_id IS NULL AND (l.from_account = ? OR l.to_account = ?)",
    [until / 1000, account, account],
  );
  return { late: Number(row.late), since: Number(row.n) - Number(row.late) };
}

/** One account's own sides, for their own download, newest moon first. */
export async function exportSidesOf(db: Db, account: string): Promise<Array<{ moon: string; line: string; side: Side; n: number; of: number; salt: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT s.moon_id, r.line, c.* FROM hypha_seal_codes c JOIN hypha_seals s ON s.id = c.seal_id JOIN hypha_seal_rows r ON r.seal_id = c.seal_id AND r.place = c.place " +
      "WHERE c.account_id = ? ORDER BY s.seal_no DESC, c.place, c.side",
    [account],
  );
  return rows.map((r) => ({ moon: String(r.moon_id), line: String(r.line), ...(({ side, n, of, salt }) => ({ side, n, of, salt }))(toSide(r)) }));
}

/** Which agreement on Hypha carries a seal. Blank takes it back. */
export async function setPublished(db: Db, id: string, ref: string | null): Promise<void> {
  await db.query("UPDATE hypha_seals SET published_ref = ?, published_at = IF(? IS NULL, NULL, CURRENT_TIMESTAMP) WHERE id = ?", [ref, ref, id]);
}

/**
 * One member's codes go, and the salts of the key codes on the rows they are part of. Where their name was in the words
 * of somebody else's row, the departure rewrote those words (server/lib/erasure.ts, `ledger-descriptions`), so that
 * row's own code can no longer be compared. The frozen lines stay as they are.
 */
export async function forgetCodesOf(db: Db, account: string, userId: string): Promise<void> {
  await db.query("UPDATE hypha_seal_rows r JOIN hypha_seal_codes c ON c.seal_id = r.seal_id AND c.place = r.place SET r.key_salt = NULL WHERE c.account_id = ?", [account]);
  await db.query(
    "UPDATE hypha_seal_rows r JOIN token_ledger l ON l.id = r.ledger_id JOIN gratitude_log g ON g.id = l.source_ref SET r.row_salt = NULL " +
      "WHERE g.from_id = ? AND l.source IN ('gratitude_received','heart_received')",
    [userId],
  );
  await db.query("DELETE FROM hypha_seal_codes WHERE account_id = ?", [account]);
}
