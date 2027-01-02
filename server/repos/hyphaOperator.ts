/**
 * `hypha_operator_contracts`, `hypha_operator_lanes`, `hypha_operator_sends`,
 * `hypha_operator_tries` and `hypha_operator_refusals` (0484): every statement
 * against the five lives here.
 *
 * Nothing here posts, touches a balance, signs or sends. A row of
 * `hypha_operator_tries` holds a transaction that is already signed, so its
 * bytes never leave this file except to be sent again.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { SendState } from "../../shared/hyphaOperator";

type Db = Pool | PoolConnection;

export interface OperatorContract {
  contract: string;
  slug: string;
  chainId: number;
  state: "ready" | "armed" | "retired";
}

export interface SendRow {
  id: string;
  moveId: string;
  moveNo: number;
  slug: string;
  contract: string;
  chainId: number;
  operator: string;
  nonce: number;
  gasLimit: bigint;
  state: SendState;
  settledBlock: number | null;
  reason: string | null;
}

export interface TryRow {
  txHash: string;
  sendId: string;
  tryNo: number;
  raw: string;
  maxFee: bigint;
  tip: bigint;
  /** It makes nothing. It only uses the number up, because the token was stopped first. */
  empty: boolean;
  /** What the node said the last time it was sent. */
  answer: string;
  /** Seconds since it was signed, by the database's own clock. */
  age: number;
}

const toContract = (r: RowDataPacket): OperatorContract => ({
  contract: String(r.contract_address),
  slug: String(r.token_slug),
  chainId: Number(r.chain_id),
  state: String(r.state) as OperatorContract["state"],
});

const toSend = (r: RowDataPacket): SendRow => ({
  id: String(r.id),
  moveId: String(r.move_id),
  moveNo: Number(r.move_no),
  slug: String(r.token_slug),
  contract: String(r.contract_address),
  chainId: Number(r.chain_id),
  operator: String(r.operator_address),
  nonce: Number(r.nonce),
  gasLimit: BigInt(String(r.gas_limit)),
  state: String(r.state) as SendState,
  settledBlock: r.settled_block == null ? null : Number(r.settled_block),
  reason: r.reason == null ? null : String(r.reason),
});

// ── Contracts ───────────────────────────────────────────────────────────────

export async function allContracts(db: Db): Promise<OperatorContract[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_operator_contracts ORDER BY added_at, contract_address");
  return rows.map(toContract);
}

/** Every contract this token was ever delivered through, retired ones too: what one made must still be read. */
export async function contractsOf(db: Db, slug: string): Promise<OperatorContract[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_operator_contracts WHERE token_slug = ?", [slug]);
  return rows.map(toContract);
}

export async function contractInUse(db: Db, slug: string): Promise<OperatorContract | null> {
  return (await contractsOf(db, slug)).find((c) => c.state !== "retired") ?? null;
}

/** The token's new contract. The one before it stays on the record, retired. Call with the token's link row locked. */
export async function saveContract(conn: PoolConnection, c: { contract: string; slug: string; chainId: number; deployTx: string; by: string }): Promise<void> {
  await conn.query("UPDATE hypha_operator_contracts SET state = 'retired' WHERE token_slug = ? AND contract_address <> ?", [c.slug, c.contract]);
  await conn.query(
    "INSERT INTO hypha_operator_contracts (contract_address, token_slug, chain_id, deploy_tx, state, added_by) VALUES (?,?,?,?,'ready',?) " +
      "ON DUPLICATE KEY UPDATE state = IF(state = 'retired', 'ready', state)",
    [c.contract, c.slug, c.chainId, c.deployTx, c.by],
  );
}

export async function setArmed(conn: PoolConnection, contract: string, by: string, words: string | null): Promise<boolean> {
  const [r] = words
    ? await conn.query<ResultSetHeader>(
        "UPDATE hypha_operator_contracts SET state = 'armed', armed_by = ?, armed_at = CURRENT_TIMESTAMP, armed_words = ? WHERE contract_address = ? AND state <> 'retired'",
        [by, words, contract],
      )
    : await conn.query<ResultSetHeader>("UPDATE hypha_operator_contracts SET state = 'ready' WHERE contract_address = ? AND state = 'armed'", [contract]);
  return r.affectedRows === 1;
}

/** Switch every token off at once. The answer is how many were on. Each needs its words typed again. */
export async function disarmAll(conn: PoolConnection): Promise<number> {
  const [r] = await conn.query<ResultSetHeader>("UPDATE hypha_operator_contracts SET state = 'ready' WHERE state = 'armed'");
  return r.affectedRows;
}

export async function anyArmed(db: Db): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM hypha_operator_contracts WHERE state = 'armed' LIMIT 1");
  return rows.length > 0;
}

// ── The line of transactions ────────────────────────────────────────────────

/** The next number as the books have it. A key that never sent anything from here is at 0. */
export async function laneNext(db: Db, chainId: number, operator: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT next_nonce FROM hypha_operator_lanes WHERE chain_id = ? AND operator_address = ?", [chainId, operator]);
  return Number(rows[0]?.next_nonce ?? 0);
}

/** The next number this key's transactions take, locked until the caller's transaction ends. */
export async function laneLocked(conn: PoolConnection, chainId: number, operator: string): Promise<number> {
  await conn.query("INSERT IGNORE INTO hypha_operator_lanes (chain_id, operator_address) VALUES (?,?)", [chainId, operator]);
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT next_nonce FROM hypha_operator_lanes WHERE chain_id = ? AND operator_address = ? FOR UPDATE",
    [chainId, operator],
  );
  return Number(rows[0].next_nonce);
}

/** How many of the numbers from `first` up to, and without, `end` were given to a move here. */
export async function numbersWrittenHere(db: Db, chainId: number, operator: string, first: number, end: number): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM hypha_operator_sends WHERE chain_id = ? AND operator_address = ? AND nonce >= ? AND nonce < ?",
    [chainId, operator, first, end],
  );
  return Number(rows[0]?.n ?? 0);
}

/** The moves this contract was given from here and can have made. One that came back was proved not made. */
export async function movesGivenTo(db: Db, contract: string): Promise<Set<bigint>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT move_no FROM hypha_operator_sends WHERE contract_address = ? AND state <> 'failed'", [contract]);
  return new Set(rows.map((r) => BigInt(String(r.move_no))));
}

export async function laneMovesOn(conn: PoolConnection, chainId: number, operator: string, next: number): Promise<void> {
  await conn.query("UPDATE hypha_operator_lanes SET next_nonce = ? WHERE chain_id = ? AND operator_address = ?", [next, chainId, operator]);
}

// ── Sends ───────────────────────────────────────────────────────────────────

/** A transaction of this key that no block holds yet. While there is one, no other is signed. */
export async function openSendOf(conn: PoolConnection, chainId: number, operator: string): Promise<SendRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT * FROM hypha_operator_sends WHERE chain_id = ? AND operator_address = ? AND state = 'open' LIMIT 1 FOR UPDATE",
    [chainId, operator],
  );
  return rows[0] ? toSend(rows[0]) : null;
}

export async function unsettledSends(db: Db, slug?: string): Promise<SendRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM hypha_operator_sends WHERE state IN ('open','mined')" + (slug ? " AND token_slug = ?" : "") + " ORDER BY created_at, nonce",
    slug ? [slug] : [],
  );
  return rows.map(toSend);
}

/** Made by the contract's own record, and the move has still not been matched here. */
export async function doneButWaiting(db: Db): Promise<SendRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT s.* FROM hypha_operator_sends s JOIN hypha_moves m ON m.id = s.move_id WHERE s.state = 'done' AND m.state = 'listed' AND m.batch_id IS NULL ORDER BY s.created_at",
  );
  return rows.map(toSend);
}

export async function sendLocked(conn: PoolConnection, id: string): Promise<SendRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_operator_sends WHERE id = ? FOR UPDATE", [id]);
  return rows[0] ? toSend(rows[0]) : null;
}

export async function insertSend(conn: PoolConnection, s: Omit<SendRow, "state" | "settledBlock" | "reason">): Promise<void> {
  await conn.query(
    "INSERT INTO hypha_operator_sends (id, move_id, move_no, token_slug, contract_address, chain_id, operator_address, nonce, gas_limit) VALUES (?,?,?,?,?,?,?,?,?)",
    [s.id, s.moveId, s.moveNo, s.slug, s.contract, s.chainId, s.operator, s.nonce, s.gasLimit.toString()],
  );
}

/** Move a send on, once. A settled one drops its signed bytes: they hold a member's address and can never land again. */
export async function claimSend(conn: PoolConnection, id: string, from: SendState, to: SendState, set: { block?: number; reason?: string } = {}): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE hypha_operator_sends SET state = ?, settled_block = COALESCE(?, settled_block), reason = COALESCE(?, reason) WHERE id = ? AND state = ?",
    [to, set.block ?? null, set.reason?.slice(0, 300) ?? null, id, from],
  );
  if (r.affectedRows === 1 && (to === "done" || to === "failed")) await conn.query("UPDATE hypha_operator_tries SET raw = '' WHERE send_id = ?", [id]);
  return r.affectedRows === 1;
}

/**
 * The moves waiting for anybody that were never given to the contract. Whoever it
 * never refused comes first, oldest first, then the ones it refused longest ago.
 * One that it had and that came back is for a list: a move has one transaction number.
 */
export async function movesToSend(db: Db, slug: string, limit: number): Promise<Array<{ id: string; wei: bigint }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT m.id, m.wei FROM hypha_moves m LEFT JOIN hypha_operator_sends s ON s.move_id = m.id LEFT JOIN hypha_operator_refusals r ON r.move_id = m.id " +
      "WHERE m.token_slug = ? AND m.direction = 'out' AND m.state = 'held' AND s.id IS NULL ORDER BY r.refused_at IS NOT NULL, r.refused_at, m.move_no LIMIT ?",
    [slug, limit],
  );
  return rows.map((r) => ({ id: String(r.id), wei: BigInt(String(r.wei)) }));
}

/** The contract would not take it. It can go on a steward's list, and it is asked about again after the others. */
export async function noteRefusal(db: Db, moveId: string, why: string): Promise<void> {
  await db.query(
    "INSERT INTO hypha_operator_refusals (move_id, why) VALUES (?,?) ON DUPLICATE KEY UPDATE why = VALUES(why), refused_at = CURRENT_TIMESTAMP",
    [moveId, why.slice(0, 120)],
  );
}

export async function wasGiven(db: Db, moveId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM hypha_operator_sends WHERE move_id = ? LIMIT 1", [moveId]);
  return rows.length > 0;
}

/** Of these moves, the ones the contract refused or gave up. They wait for a steward's list. */
export async function notForTheContract(db: Db, moveIds: readonly string[]): Promise<Set<string>> {
  if (!moveIds.length) return new Set();
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT move_id FROM hypha_operator_refusals WHERE move_id IN (?) UNION SELECT move_id FROM hypha_operator_sends WHERE move_id IN (?)",
    [[...moveIds], [...moveIds]],
  );
  return new Set(rows.map((r) => String(r.move_id)));
}

/** The move is with the contract now: no steward's list can take it and nobody can cancel it. */
export async function giveToContract(conn: PoolConnection, moveId: string): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>("UPDATE hypha_moves SET state = 'listed', batch_id = NULL WHERE id = ? AND state = 'held'", [moveId]);
  return r.affectedRows === 1;
}

/** Proved never made and never able to be: it waits for a list again. */
export async function takeBackFromContract(conn: PoolConnection, moveId: string): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>("UPDATE hypha_moves SET state = 'held' WHERE id = ? AND state = 'listed' AND batch_id IS NULL", [moveId]);
  return r.affectedRows === 1;
}

// ── Tries ───────────────────────────────────────────────────────────────────

export async function triesOf(db: Db, sendId: string): Promise<TryRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT *, TIMESTAMPDIFF(SECOND, signed_at, CURRENT_TIMESTAMP) AS age FROM hypha_operator_tries WHERE send_id = ? ORDER BY try_no",
    [sendId],
  );
  return rows.map((r) => ({
    txHash: String(r.tx_hash), sendId: String(r.send_id), tryNo: Number(r.try_no), raw: String(r.raw),
    maxFee: BigInt(String(r.max_fee)), tip: BigInt(String(r.tip)),
    empty: !!r.makes_nothing, answer: String(r.answer ?? ""), age: Number(r.age),
  }));
}

export async function insertTry(conn: PoolConnection, t: Omit<TryRow, "age" | "answer">): Promise<void> {
  await conn.query("INSERT INTO hypha_operator_tries (tx_hash, send_id, try_no, raw, max_fee, tip, makes_nothing) VALUES (?,?,?,?,?,?,?)", [
    t.txHash, t.sendId, t.tryNo, t.raw, t.maxFee.toString(), t.tip.toString(), t.empty ? 1 : 0,
  ]);
}

export async function noteSent(db: Db, txHash: string, answer: string): Promise<void> {
  await db.query("UPDATE hypha_operator_tries SET sent_at = COALESCE(sent_at, CURRENT_TIMESTAMP), answer = ? WHERE tx_hash = ?", [answer.slice(0, 200), txHash]);
}

// ── The screen ──────────────────────────────────────────────────────────────

/** The newest sends, each with its last transaction. */
export async function recentSends(db: Db, limit = 20): Promise<Array<SendRow & { tries: number; txHash: string | null }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT s.*, (SELECT COUNT(*) FROM hypha_operator_tries t WHERE t.send_id = s.id) AS tries, " +
      "(SELECT t.tx_hash FROM hypha_operator_tries t WHERE t.send_id = s.id ORDER BY t.try_no DESC LIMIT 1) AS tx_hash, " +
      "(SELECT m.tx_hash FROM hypha_moves m WHERE m.id = s.move_id) AS landed " +
      "FROM hypha_operator_sends s ORDER BY s.created_at DESC, s.move_no DESC LIMIT ?",
    [limit],
  );
  return rows.map((r) => ({ ...toSend(r), tries: Number(r.tries), txHash: r.landed ? String(r.landed) : r.tx_hash ? String(r.tx_hash) : null }));
}

export async function waitingCounts(db: Db): Promise<Map<string, number>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT token_slug, COUNT(*) AS n FROM hypha_moves WHERE direction = 'out' AND state = 'held' GROUP BY token_slug");
  return new Map(rows.map((r) => [String(r.token_slug), Number(r.n)]));
}
