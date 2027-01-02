/**
 * THE SEALED BOOKS' TABLES (0483): what a finished moon's ledger rows were, and the code that closes them.
 * The rules are in server/lib/hypha/seal.ts and shared/hyphaSeal.ts.
 *
 * It reads `token_ledger` and never writes it.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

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
}

export interface FrozenRow {
  place: number;
  ledgerId: string;
  line: string;
  salt: string;
  leaf: string;
  keySalt: string | null;
}

const LEDGER = "l.id, UNIX_TIMESTAMP(l.at) AS seconds, l.from_account, l.to_account, l.token_type, CAST(l.amount AS CHAR) AS amount, l.idempotency_key";
const toLedger = (r: RowDataPacket): BooksLedgerRow => ({
  id: String(r.id),
  seconds: Math.floor(Number(r.seconds)),
  from: String(r.from_account),
  to: String(r.to_account),
  token: String(r.token_type),
  amount: String(r.amount),
  key: String(r.idempotency_key),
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
  keySalt: r.key_salt == null ? null : String(r.key_salt),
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

export async function insertSeal(conn: PoolConnection, s: Pick<SealRow, "id" | "moon" | "until" | "rows" | "header" | "seal" | "previous">): Promise<void> {
  await conn.query("INSERT INTO hypha_seals (id, moon_id, until_at, row_count, header, seal, previous) VALUES (?,?,?,?,?,?,?)", [
    s.id, s.moon, s.until, s.rows, s.header, s.seal, s.previous,
  ]);
}

const AT_ONCE = 500;

export async function insertFrozen(conn: PoolConnection, sealId: string, rows: readonly FrozenRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    await conn.query("INSERT INTO hypha_seal_rows (seal_id, place, ledger_id, line, salt, leaf, key_salt) VALUES ?", [
      rows.slice(i, i + AT_ONCE).map((r) => [sealId, r.place, r.ledgerId, r.line, r.salt, r.leaf, r.keySalt]),
    ]);
  }
}

export async function insertCodes(conn: PoolConnection, sealId: string, codes: ReadonlyArray<{ account: string; code: string; salt: string }>): Promise<void> {
  for (let i = 0; i < codes.length; i += AT_ONCE) {
    await conn.query("INSERT INTO hypha_seal_codes (seal_id, account_id, code, salt) VALUES ?", [codes.slice(i, i + AT_ONCE).map((c) => [sealId, c.account, c.code, c.salt])]);
  }
}

export async function frozenRows(db: Db, sealId: string): Promise<FrozenRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT place, ledger_id, line, salt, leaf, key_salt FROM hypha_seal_rows WHERE seal_id = ? ORDER BY place", [sealId]);
  return rows.map(toFrozen);
}

/** The ledger as it stands now, for the rows one seal holds. A row that is gone is simply not here. */
export async function ledgerRowsOfSeal(db: Db, sealId: string): Promise<BooksLedgerRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${LEDGER} FROM hypha_seal_rows r JOIN token_ledger l ON l.id = r.ledger_id WHERE r.seal_id = ?`, [sealId]);
  return rows.map(toLedger);
}

export async function codesOfSeal(db: Db, sealId: string): Promise<Map<string, string>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT account_id, code FROM hypha_seal_codes WHERE seal_id = ?", [sealId]);
  return new Map(rows.map((r) => [String(r.account_id), String(r.code)]));
}

/** One account's codes, newest moon first. */
export async function codesOfAccount(db: Db, account: string, limit = 60): Promise<Array<{ sealId: string; moon: string; code: string; salt: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT c.seal_id, c.code, c.salt, s.moon_id FROM hypha_seal_codes c JOIN hypha_seals s ON s.id = c.seal_id WHERE c.account_id = ? ORDER BY s.seal_no DESC LIMIT ?",
    [account, limit],
  );
  return rows.map((r) => ({ sealId: String(r.seal_id), moon: String(r.moon_id), code: String(r.code), salt: String(r.salt) }));
}

/** Which agreement on Hypha carries a seal. Blank takes it back. */
export async function setPublished(db: Db, id: string, ref: string | null): Promise<void> {
  await db.query("UPDATE hypha_seals SET published_ref = ?, published_at = IF(? IS NULL, NULL, CURRENT_TIMESTAMP) WHERE id = ?", [ref, ref, id]);
}

/** One member's codes go, and the salts of the key codes on the rows they are part of. The frozen lines stay as they are. */
export async function forgetCodesOf(db: Db, account: string): Promise<void> {
  await db.query("UPDATE hypha_seal_rows r JOIN token_ledger l ON l.id = r.ledger_id SET r.key_salt = NULL WHERE l.from_account = ?", [account]);
  await db.query("UPDATE hypha_seal_rows r JOIN token_ledger l ON l.id = r.ledger_id SET r.key_salt = NULL WHERE l.to_account = ?", [account]);
  await db.query("DELETE FROM hypha_seal_codes WHERE account_id = ?", [account]);
}
