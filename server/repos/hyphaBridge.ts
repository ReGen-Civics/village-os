/**
 * `hypha_links`, `hypha_wallets`, `hypha_moves` and `hypha_batches` (0479):
 * every statement against the four tables lives here, so their readers stay
 * enumerable.
 *
 * Nothing here posts or touches a balance. Each posting is made by
 * server/lib/hypha/bridge.ts through `postTransferOn`, in the same transaction
 * as the row it belongs to.
 *
 * `...Locked` reads take the rows FOR UPDATE, so they are given the caller's
 * own connection and never a pool.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  BridgeBatchState,
  BridgeDirection,
  BridgeLinkState,
  BridgeMoveState,
  PreparedToken,
  ProposalCheck,
  Said,
  WalletProof,
} from "../../shared/hyphaBridge";

import type { TokenHome } from "../../shared/hyphaHomes";
import { lostConcurrencyRace } from "../db/concurrency";
import { homeOf } from "./hyphaHomes";

type Db = Pool | PoolConnection;

export interface LinkRow {
  slug: string;
  contract: string | null;
  chainId: number | null;
  spaceId: string | null;
  bridgeAddress: string | null;
  canMove: boolean;
  state: BridgeLinkState;
  /** What stopped it. Empty while nothing did. */
  reasons: Said[];
  prepared: PreparedToken | null;
  /** Where the token lives (0480). */
  home: TokenHome;
  /** When its balances start going on by themselves (0485). */
  startsAt: Date | null;
  scanBlock: number;
  /** How many there were at `scanBlock`, and how many of those the treasury held, in the chain's count. */
  scanSupply: bigint;
  scanTreasury: bigint;
}

export interface WalletRow {
  id: string;
  userId: string;
  address: string;
  proof: WalletProof;
  active: boolean;
  /** The member themselves said it is theirs. Until they do, only a steward has. */
  spoken: boolean;
  addedBy: string;
}

export interface MoveRow {
  id: string;
  moveNo: number;
  direction: BridgeDirection;
  slug: string;
  userId: string | null;
  address: string;
  units: number;
  wei: bigint;
  state: BridgeMoveState;
  batchId: string | null;
  txHash: string | null;
  logIndex: number | null;
  sourceKey: string;
  note: string | null;
  createdAt: string;
  /** What one steward said about an arrival that a second has to agree to: whose it is, or nobody's, and why. Null when nobody has. */
  asked: { userId: string | null; by: string; why: string } | null;
}

export interface BatchRow {
  id: string;
  slug: string;
  state: BridgeBatchState;
  proposalId: string | null;
  fromBlock: number;
  lineCount: number;
  totalUnits: number;
  lastCheck: ProposalCheck | null;
  /** Proposals still open that would make lines of this finished list again. Null until somebody has looked. */
  alsoOpen: string[] | null;
}

/**
 * The row whose name is exactly what was asked for. The database finds one
 * whatever the case of its letters. Everything that goes by a name afterwards is
 * exact, so a name that is only nearly right finds nothing.
 */
const named = (rows: RowDataPacket[], column: string, asked: string): RowDataPacket | undefined => rows.find((r) => String(r[column]) === asked);

const text = (v: unknown): string | null => (v == null ? null : String(v));
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
/** A JSON column comes back parsed from MySQL and as text from MariaDB. */
function json<T>(v: unknown): T | null {
  if (v == null) return null;
  if (typeof v !== "string") return v as T;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

const toLink = (r: RowDataPacket): LinkRow => ({
  slug: String(r.token_slug),
  contract: text(r.contract_address),
  chainId: r.chain_id == null ? null : Number(r.chain_id),
  spaceId: text(r.space_id),
  bridgeAddress: text(r.bridge_address),
  canMove: !!r.can_move,
  state: String(r.state) as BridgeLinkState,
  reasons: json<Said[]>(r.state_reason) ?? [],
  prepared: json<PreparedToken>(r.prepared),
  home: homeOf(r.home),
  startsAt: r.home_starts_at ? new Date(r.home_starts_at) : null,
  scanBlock: Number(r.scan_block),
  scanSupply: BigInt(String(r.scan_supply)),
  scanTreasury: BigInt(String(r.scan_treasury)),
});

const toWallet = (r: RowDataPacket): WalletRow => ({
  id: String(r.id),
  userId: String(r.user_id),
  address: String(r.address),
  proof: String(r.proof) as WalletProof,
  active: !!r.active,
  spoken: r.spoken_at != null,
  addedBy: String(r.added_by),
});

const toMove = (r: RowDataPacket): MoveRow => ({
  id: String(r.id),
  moveNo: Number(r.move_no),
  direction: String(r.direction) as BridgeDirection,
  slug: String(r.token_slug),
  userId: text(r.user_id),
  address: String(r.address),
  units: Number(r.units),
  wei: BigInt(String(r.wei)),
  state: String(r.state) as BridgeMoveState,
  batchId: text(r.batch_id),
  txHash: text(r.tx_hash),
  logIndex: r.log_index == null ? null : Number(r.log_index),
  sourceKey: String(r.source_key),
  note: text(r.note),
  createdAt: iso(r.created_at),
  asked: r.asked_by ? { userId: text(r.asked_for), by: String(r.asked_by), why: String(r.asked_why ?? "") } : null,
});

const toBatch = (r: RowDataPacket): BatchRow => ({
  id: String(r.id),
  slug: String(r.token_slug),
  state: String(r.state) as BridgeBatchState,
  proposalId: text(r.proposal_id),
  fromBlock: Number(r.from_block),
  lineCount: Number(r.line_count),
  totalUnits: Number(r.total_units),
  lastCheck: json<ProposalCheck>(r.last_check),
  alsoOpen: json<string[]>(r.also_open),
});

// ── Links ───────────────────────────────────────────────────────────────────

export async function allLinks(db: Db): Promise<LinkRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_links ORDER BY token_slug");
  return rows.map(toLink);
}

export async function linkRow(db: Db, slug: string): Promise<LinkRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_links WHERE token_slug = ?", [slug]);
  const row = named(rows, "token_slug", slug);
  return row ? toLink(row) : null;
}

/** The lock every change to one token's crossings waits on. */
export async function linkLocked(conn: PoolConnection, slug: string): Promise<LinkRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_links WHERE token_slug = ? FOR UPDATE", [slug]);
  const row = named(rows, "token_slug", slug);
  return row ? toLink(row) : null;
}

/** A token that is waiting to be made on Hypha. One that already has a contract keeps it. */
export async function savePendingLink(db: Db, slug: string, prepared: PreparedToken, home: TokenHome = "both"): Promise<void> {
  await db.query(
    "INSERT INTO hypha_links (token_slug, state, prepared, home) VALUES (?, 'pending', ?, ?) " +
      "ON DUPLICATE KEY UPDATE prepared = IF(state = 'pending', VALUES(prepared), prepared), home = IF(state = 'pending', VALUES(home), home)",
    [slug, JSON.stringify(prepared), home],
  );
}

export async function ensureLinkRow(db: Db, slug: string): Promise<void> {
  await db.query("INSERT IGNORE INTO hypha_links (token_slug, state) VALUES (?, 'pending')", [slug]);
}

/** A contract nobody holds any of yet, so what was read so far is a count of zero. */
export async function saveLinked(
  conn: PoolConnection,
  l: { slug: string; contract: string; chainId: number; spaceId: string; bridgeAddress: string; decimals: number; scanBlock: number; by: string },
): Promise<void> {
  await conn.query(
    "UPDATE hypha_links SET contract_address = ?, chain_id = ?, space_id = ?, bridge_address = ?, chain_decimals = ?, " +
      "can_move = 0, home_starts_at = NULL, state = 'linked', state_reason = NULL, scan_block = ?, scan_supply = '0', scan_treasury = '0', linked_by = ?, linked_at = CURRENT_TIMESTAMP WHERE token_slug = ?",
    [l.contract, l.chainId, l.spaceId, l.bridgeAddress, l.decimals, l.scanBlock, l.by, l.slug],
  );
}

export async function setCanMove(conn: PoolConnection, slug: string, canMove: boolean): Promise<void> {
  await conn.query("UPDATE hypha_links SET can_move = ? WHERE token_slug = ?", [canMove ? 1 : 0, slug]);
}

export async function setLinkState(conn: PoolConnection, slug: string, state: BridgeLinkState, reasons: readonly Said[]): Promise<void> {
  await conn.query("UPDATE hypha_links SET state = ?, state_reason = ? WHERE token_slug = ?", [state, reasons.length ? JSON.stringify(reasons) : null, slug]);
}

/** The village has read up to here, and this is what there was. */
export async function setScanned(conn: PoolConnection, slug: string, at: { block: number; supply: bigint; treasury: bigint }): Promise<void> {
  await conn.query("UPDATE hypha_links SET scan_block = ?, scan_supply = ?, scan_treasury = ? WHERE token_slug = ?", [at.block, at.supply.toString(), at.treasury.toString(), slug]);
}

// ── Wallets ─────────────────────────────────────────────────────────────────

export async function allWallets(db: Db): Promise<WalletRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_wallets ORDER BY active DESC, added_at, id");
  return rows.map(toWallet);
}

export async function activeWallet(db: Db, userId: string): Promise<WalletRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_wallets WHERE user_id = ? AND active = 1 LIMIT 1", [userId]);
  return rows[0] ? toWallet(rows[0]) : null;
}

/** Every wallet this member ever had here, the one in use first. What is in any of them is theirs. */
export async function walletsOf(db: Db, userId: string): Promise<WalletRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_wallets WHERE user_id = ? ORDER BY active DESC, added_at DESC, id", [userId]);
  return rows.map(toWallet);
}

export async function walletAt(db: Db, address: string): Promise<WalletRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_wallets WHERE address = ?", [address]);
  return rows[0] ? toWallet(rows[0]) : null;
}

export async function retireWallets(conn: PoolConnection, userId: string): Promise<number> {
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE hypha_wallets SET active = 0, retired_at = CURRENT_TIMESTAMP WHERE user_id = ? AND active = 1",
    [userId],
  );
  return r.affectedRows;
}

/** How a wallet comes into use: who set it, whether its owner said so, and how many days before anything goes to it by itself. */
export interface WalletUse { addedBy: string; spoken: boolean; days: number }
const seconds = (days: number): number => Math.round(days * 86_400);

export async function insertWallet(conn: PoolConnection, w: { id: string; userId: string; address: string; proof: WalletProof } & WalletUse): Promise<void> {
  await conn.query(
    "INSERT INTO hypha_wallets (id, user_id, address, proof, active, added_by, spoken_at, goes_from) VALUES (?,?,?,?,1,?, IF(?, CURRENT_TIMESTAMP, NULL), DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? SECOND))",
    [w.id, w.userId, w.address, w.proof, w.addedBy, w.spoken ? 1 : 0, seconds(w.days)],
  );
}

/** The member's own earlier wallet, in use again. What they said of it before they stopped using it does not count now. */
export async function reviveWallet(conn: PoolConnection, id: string, w: WalletUse): Promise<void> {
  await conn.query(
    "UPDATE hypha_wallets SET active = 1, retired_at = NULL, added_by = ?, added_at = CURRENT_TIMESTAMP, spoken_at = IF(?, CURRENT_TIMESTAMP, NULL), goes_from = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? SECOND) WHERE id = ?",
    [w.addedBy, w.spoken ? 1 : 0, seconds(w.days), id],
  );
}

/** The member says the wallet they have here is theirs. Once said, it stands until they stop using it. */
export async function speakForWallet(conn: PoolConnection, id: string): Promise<void> {
  await conn.query("UPDATE hypha_wallets SET spoken_at = CURRENT_TIMESTAMP WHERE id = ? AND spoken_at IS NULL", [id]);
}

/** A link that was wrong goes whole, and its address is nobody's again. Only for one nothing crossed through (`crossedThrough`). */
export async function deleteWallet(conn: PoolConnection, id: string): Promise<void> {
  await conn.query("DELETE FROM hypha_wallets WHERE id = ?", [id]);
}

/** Whether anything ever went to this address from here, is on its way there, or came home from it. */
export async function crossedThrough(db: Db, address: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM hypha_moves WHERE address = ? AND NOT (direction = 'out' AND state = 'refunded') LIMIT 1", [address]);
  return rows.length > 0;
}

/** What came home from an address before anybody linked it: some still waits, or some was given to another member. */
export async function arrivalsFrom(db: Db, address: string, userId: string): Promise<{ waiting: boolean; elsewhere: boolean }> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(state = 'unclaimed'), 0) AS waiting, COALESCE(SUM(state = 'released' AND user_id <> ?), 0) AS elsewhere FROM hypha_moves WHERE direction = 'home' AND address = ?",
    [userId, address],
  );
  return { waiting: Number(rows[0].waiting) > 0, elsewhere: Number(rows[0].elsewhere) > 0 };
}

// ── Moves ───────────────────────────────────────────────────────────────────

export type NewMove = Omit<MoveRow, "moveNo" | "batchId" | "createdAt" | "asked">;

export async function insertMove(conn: PoolConnection, m: NewMove): Promise<void> {
  await conn.query(
    "INSERT INTO hypha_moves (id, direction, token_slug, user_id, address, units, wei, state, tx_hash, log_index, source_key, note, settled_at) " +
      "VALUES (?,?,?,?,?,?,?,?,?,?,?,?, IF(? IN ('released','refunded'), CURRENT_TIMESTAMP, NULL))",
    [m.id, m.direction, m.slug, m.userId, m.address, m.units, m.wei.toString(), m.state, m.txHash, m.logIndex, m.sourceKey, m.note, m.state],
  );
}

/** How far ahead of the newest move the numbers are ever pushed in one reading. */
const MOST_AHEAD = BigInt(100_000);

/**
 * Numbers the village has read as spent on Hypha are never given to a move. The
 * counter only goes forward, past the highest of these it can reach: one far
 * ahead is left standing, or a single number could use up all the others. A move
 * that ever meets that one is passed by.
 *
 * Writing a row with a number is what puts the counter past it, and no part of
 * the row is kept. A number somebody took in the meantime is past it already.
 */
export async function passSpentNumbers(conn: PoolConnection, slug: string, spent: readonly bigint[]): Promise<void> {
  if (!spent.length) return;
  const [rows] = await conn.query<RowDataPacket[]>("SELECT COALESCE(MAX(move_no), 0) AS n FROM hypha_moves");
  const newest = BigInt(String(rows[0].n));
  const top = spent.reduce((a, n) => (n > a && n <= newest + MOST_AHEAD ? n : a), newest);
  if (top === newest) return;
  const id = `spent-${top}`;
  await conn.query(
    "INSERT IGNORE INTO hypha_moves (id, move_no, direction, token_slug, units, wei, state, source_key) VALUES (?,?,'out',?,0,'0','refunded',?)",
    [id, top.toString(), slug, id],
  );
  await conn.query("DELETE FROM hypha_moves WHERE id = ?", [id]);
}

export async function moveById(db: Db, id: string): Promise<MoveRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE id = ?", [id]);
  const row = named(rows, "id", id);
  return row ? toMove(row) : null;
}

export async function moveLocked(conn: PoolConnection, id: string): Promise<MoveRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE id = ? FOR UPDATE", [id]);
  const row = named(rows, "id", id);
  return row ? toMove(row) : null;
}

/** Locked, so a row another press has just written is seen and not an older picture of the table. */
export async function moveBySourceLocked(conn: PoolConnection, sourceKey: string): Promise<MoveRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE source_key = ? FOR UPDATE", [sourceKey]);
  return rows[0] ? toMove(rows[0]) : null;
}

/** The token's rows in one state, oldest first, locked. */
export async function movesLocked(conn: PoolConnection, slug: string, state: BridgeMoveState, limit = 100_000): Promise<MoveRow[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT * FROM hypha_moves WHERE token_slug = ? AND state = ? ORDER BY move_no LIMIT ? FOR UPDATE",
    [slug, state, limit],
  );
  return rows.map(toMove);
}

export async function movesOfMember(db: Db, userId: string, limit = 50): Promise<MoveRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE user_id = ? ORDER BY move_no DESC LIMIT ?", [userId, limit]);
  return rows.map(toMove);
}

export async function movesOfBatch(db: Db, batchId: string): Promise<MoveRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE batch_id = ? ORDER BY move_no", [batchId]);
  return rows.map(toMove);
}

export async function unclaimedMoves(db: Db): Promise<MoveRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE state = 'unclaimed' ORDER BY move_no");
  return rows.map(toMove);
}

/** This member's moves that have left here and have not arrived there, for one token or for all. */
export async function openOutCount(db: Db, userId: string, slug?: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM hypha_moves WHERE user_id = ? AND state IN ('held','listed')" + (slug ? " AND token_slug = ?" : ""),
    slug ? [userId, slug] : [userId],
  );
  return Number(rows[0]?.n ?? 0);
}

/** The same across the village, with what they add up to. */
export async function openOutRows(db: Db): Promise<Array<{ slug: string; n: number; units: number }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT token_slug, COUNT(*) AS n, SUM(units) AS units FROM hypha_moves WHERE state IN ('held','listed') GROUP BY token_slug",
  );
  return rows.map((r) => ({ slug: String(r.token_slug), n: Number(r.n), units: Number(r.units ?? 0) }));
}

export async function countMovesOf(db: Db, slug: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM hypha_moves WHERE token_slug = ?", [slug]);
  return Number(rows[0]?.n ?? 0);
}

/** Move a row on, once. Only the caller whose update changed it may act on it. */
export async function claimMove(
  conn: PoolConnection,
  id: string,
  from: BridgeMoveState,
  to: BridgeMoveState,
  set: { userId?: string; txHash?: string; logIndex?: number; note?: string } = {},
): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE hypha_moves SET state = ?, settled_at = CURRENT_TIMESTAMP, user_id = COALESCE(?, user_id), tx_hash = COALESCE(?, tx_hash), " +
      "log_index = COALESCE(?, log_index), note = COALESCE(?, note) WHERE id = ? AND state = ?",
    [to, set.userId ?? null, set.txHash ?? null, set.logIndex ?? null, set.note?.slice(0, 500) ?? null, id, from],
  );
  return r.affectedRows === 1;
}

/**
 * Less of an arrival still waits than came: the rest was settled by itself, in a row of its own. What one steward said
 * was about the whole, so somebody says it again.
 */
export async function leaveWaiting(conn: PoolConnection, id: string, left: { units: number; wei: bigint }): Promise<void> {
  await conn.query(
    "UPDATE hypha_moves SET units = ?, wei = ?, asked_for = NULL, asked_by = NULL, asked_why = NULL, asked_at = NULL WHERE id = ? AND state = 'unclaimed'",
    [left.units, left.wei.toString(), id],
  );
}

/**
 * Run one part of a transaction, and undo only that part when it fails. Null
 * then. A lost race is not a failure of this part: the whole transaction runs
 * again for it, so it is thrown on.
 */
export async function orUndone<T>(conn: PoolConnection, what: string, run: () => Promise<T>): Promise<T | null> {
  await conn.query("SAVEPOINT hypha_part");
  try {
    const done = await run();
    await conn.query("RELEASE SAVEPOINT hypha_part");
    return done;
  } catch (e) {
    if (lostConcurrencyRace(e)) throw e;
    await conn.query("ROLLBACK TO SAVEPOINT hypha_part");
    console.error(`[hypha-bridge] ${what}: ${String((e as Error)?.message ?? e)}`);
    return null;
  }
}

/** What one steward said about an arrival, kept until another agrees: whose it is, or with no member that it is nobody's. A newer word takes the place of an older one. */
export async function askWhose(conn: PoolConnection, id: string, a: { userId: string | null; by: string; why: string }): Promise<void> {
  await conn.query("UPDATE hypha_moves SET asked_for = ?, asked_by = ?, asked_why = ?, asked_at = CURRENT_TIMESTAMP WHERE id = ? AND state = 'unclaimed'", [
    a.userId, a.by, a.why.slice(0, 500), id,
  ]);
}

/**
 * Units of one token that came home from this address and that a person has to
 * give out, or already did: an amount sent in parts is still one amount. What
 * went to a known member by itself carries no note and is not among them.
 */
export async function unitsByHandFrom(db: Db, slug: string, address: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(units), 0) AS units FROM hypha_moves WHERE token_slug = ? AND direction = 'home' AND address = ? AND (state = 'unclaimed' OR (state = 'released' AND note IS NOT NULL))",
    [slug, address],
  );
  return Number(rows[0]?.units ?? 0);
}

/** The mints of one token the village has already counted, as `tx:logIndex`. */
export async function confirmedMints(db: Db, slug: string, txHashes: readonly string[]): Promise<Set<string>> {
  if (!txHashes.length) return new Set();
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT tx_hash, log_index FROM hypha_moves WHERE token_slug = ? AND direction = 'out' AND state = 'confirmed' AND tx_hash IN (?)",
    [slug, [...txHashes]],
  );
  return new Set(rows.map((r) => `${r.tx_hash}:${r.log_index}`));
}

// ── Lists ───────────────────────────────────────────────────────────────────

export async function insertBatch(
  conn: PoolConnection,
  b: { id: string; slug: string; fromBlock: number; lineCount: number; totalUnits: number; digest: string; madeBy: string },
  moveIds: readonly string[],
): Promise<void> {
  await conn.query(
    "INSERT INTO hypha_batches (id, token_slug, state, from_block, line_count, total_units, digest, made_by) VALUES (?,?,'listed',?,?,?,?,?)",
    [b.id, b.slug, b.fromBlock, b.lineCount, b.totalUnits, b.digest, b.madeBy],
  );
  await conn.query("UPDATE hypha_moves SET state = 'listed', batch_id = ? WHERE id IN (?) AND state = 'held'", [b.id, [...moveIds]]);
}

export async function batchById(db: Db, id: string): Promise<BatchRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_batches WHERE id = ?", [id]);
  const row = named(rows, "id", id);
  return row ? toBatch(row) : null;
}

export async function batchLocked(conn: PoolConnection, id: string): Promise<BatchRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_batches WHERE id = ? FOR UPDATE", [id]);
  const row = named(rows, "id", id);
  return row ? toBatch(row) : null;
}

/** Lists still waiting for Hypha, oldest first. */
export async function openBatches(db: Db, slug?: string): Promise<BatchRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM hypha_batches WHERE state IN ('listed','published')" + (slug ? " AND token_slug = ?" : "") + " ORDER BY made_at, id",
    slug ? [slug] : [],
  );
  return rows.map(toBatch);
}

/** The newest finished lists, for the record. */
export async function closedBatches(db: Db, limit = 10): Promise<BatchRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM hypha_batches WHERE state IN ('executed','dead') ORDER BY made_at DESC, id DESC LIMIT ?",
    [limit],
  );
  return rows.map(toBatch);
}

/** Finished lists that nobody has looked for a second proposal of yet, or that had one open at the last look. */
export async function finishedToWatch(db: Db, slug?: string): Promise<BatchRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM hypha_batches WHERE state = 'executed' AND (also_open IS NULL OR JSON_LENGTH(also_open) > 0)" + (slug ? " AND token_slug = ?" : "") + " ORDER BY made_at, id",
    slug ? [slug] : [],
  );
  return rows.map(toBatch);
}

export async function saveAlsoOpen(db: Db, id: string, proposals: readonly string[]): Promise<void> {
  await db.query("UPDATE hypha_batches SET also_open = ? WHERE id = ?", [JSON.stringify(proposals), id]);
}

/** Proposals other lists of this token already belong to. */
export async function proposalsOfOtherBatches(db: Db, slug: string, batchId: string): Promise<Set<string>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT proposal_id FROM hypha_batches WHERE token_slug = ? AND id <> ? AND proposal_id IS NOT NULL",
    [slug, batchId],
  );
  return new Set(rows.map((r) => String(r.proposal_id)));
}

export async function setBatchPublished(conn: PoolConnection, id: string, proposalId: string): Promise<void> {
  await conn.query("UPDATE hypha_batches SET state = 'published', proposal_id = ? WHERE id = ? AND state IN ('listed','published')", [proposalId, id]);
}

export async function saveBatchCheck(db: Db, id: string, check: ProposalCheck): Promise<void> {
  await db.query("UPDATE hypha_batches SET last_check = ? WHERE id = ?", [JSON.stringify(check), id]);
}

/** A list whose lines can never arrive now. They wait for the next list, and remember this one in `batch_id`. */
export async function killBatch(conn: PoolConnection, id: string, reason: string): Promise<number> {
  await conn.query("UPDATE hypha_batches SET state = 'dead', closed_at = CURRENT_TIMESTAMP, closed_reason = ? WHERE id = ?", [reason.slice(0, 500), id]);
  const [r] = await conn.query<ResultSetHeader>("UPDATE hypha_moves SET state = 'held' WHERE batch_id = ? AND state = 'listed'", [id]);
  return r.affectedRows;
}

/** Lists with no line still waiting are done. */
export async function finishBatches(conn: PoolConnection, slug: string): Promise<void> {
  await conn.query(
    "UPDATE hypha_batches b SET b.state = 'executed', b.closed_at = CURRENT_TIMESTAMP WHERE b.token_slug = ? AND b.state IN ('listed','published') " +
      "AND NOT EXISTS (SELECT 1 FROM hypha_moves m WHERE m.batch_id = b.id AND m.state = 'listed')",
    [slug],
  );
}

// ── Leaving, and a member's own copy ────────────────────────────────────────

export async function heldMovesOf(db: Db, userId: string): Promise<MoveRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_moves WHERE user_id = ? AND state = 'held' ORDER BY move_no", [userId]);
  return rows.map(toMove);
}

/**
 * The member's addresses go. A line already on a list keeps its address, because
 * the village has to recognise it when it arrives. A later arrival from one of
 * these addresses is nobody's until a steward looks at it.
 *
 * A finished move keeps its transaction, which the verifier needs so that nothing is counted twice, and no longer says
 * whose it was. The ledger's own row still names the move, because the ledger is never edited, so the two together can
 * still be followed. docs/modules/hypha.md and the member's own notice say so.
 *
 * What a steward said about an arrival goes too, when it was about them or said by them, so somebody says it again.
 */
export async function forgetAddressesOf(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM hypha_wallets WHERE user_id = ?", [userId]);
  await db.query("UPDATE hypha_moves SET address = '', user_id = NULL WHERE user_id = ? AND state IN ('confirmed','refunded','released')", [userId]);
  await db.query("UPDATE hypha_moves SET asked_for = NULL, asked_by = NULL, asked_why = NULL, asked_at = NULL WHERE asked_for = ? OR asked_by = ?", [userId, userId]);
}

/** Everything these tables hold about one member, for their own download. */
export async function exportHyphaBridgeFor(db: Db, userId: string): Promise<{ wallets: unknown[]; moves: unknown[]; arrivals: unknown[] }> {
  const [wallets] = await db.query<RowDataPacket[]>(
    "SELECT address, proof, active, added_at, spoken_at, goes_from, retired_at FROM hypha_wallets WHERE user_id = ? ORDER BY added_at",
    [userId],
  );
  const [moves] = await db.query<RowDataPacket[]>(
    "SELECT move_no, direction, token_slug, address, units, state, tx_hash, note, created_at, settled_at FROM hypha_moves WHERE user_id = ? ORDER BY move_no",
    [userId],
  );
  const [arrivals] = await db.query<RowDataPacket[]>(
    "SELECT move_no, token_slug, units, asked_why, asked_at FROM hypha_moves WHERE asked_for = ? AND state = 'unclaimed' ORDER BY move_no",
    [userId],
  );
  return { wallets, moves, arrivals };
}
