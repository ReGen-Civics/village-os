/**
 * `hypha_link_requests` and `hypha_connects` (0482), and the two columns 0482
 * added to `hypha_wallets`: every statement against them lives here. The
 * wallets themselves are server/repos/hyphaBridge.ts.
 *
 * `...Locked` reads take the rows FOR UPDATE, so they are given the caller's
 * own connection and never a pool.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { WalletProof } from "../../shared/hyphaBridge";
import type { LinkRequestState } from "../../shared/hyphaPeople";

type Db = Pool | PoolConnection;

export interface LinkRequestRow {
  id: string;
  userId: string;
  address: string;
  profileSlug: string | null;
  state: LinkRequestState;
  reason: string | null;
  askedAt: string;
}

const toRequest = (r: RowDataPacket): LinkRequestRow => ({
  id: String(r.id),
  userId: String(r.user_id),
  address: String(r.address),
  profileSlug: r.profile_slug == null ? null : String(r.profile_slug),
  state: String(r.state) as LinkRequestState,
  reason: r.reason == null ? null : String(r.reason),
  askedAt: new Date(r.asked_at).toISOString(),
});

// ── What members asked for ──────────────────────────────────────────────────

export async function waitingRequests(db: Db): Promise<LinkRequestRow[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_link_requests WHERE state = 'waiting' ORDER BY asked_at, id");
  return rows.map(toRequest);
}

/** The one that waits, or else the newest answer. */
export async function latestRequest(db: Db, userId: string): Promise<LinkRequestRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM hypha_link_requests WHERE user_id = ? ORDER BY (state = 'waiting') DESC, decided_at DESC, id LIMIT 1",
    [userId],
  );
  return rows[0] ? toRequest(rows[0]) : null;
}

export async function requestLocked(conn: PoolConnection, id: string): Promise<LinkRequestRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_link_requests WHERE id = ? FOR UPDATE", [id]);
  return rows[0] && String(rows[0].id) === id ? toRequest(rows[0]) : null;
}

export async function requestById(db: Db, id: string): Promise<LinkRequestRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_link_requests WHERE id = ?", [id]);
  return rows[0] && String(rows[0].id) === id ? toRequest(rows[0]) : null;
}

/** Locked, so an ask another press has just written is seen. */
export async function waitingRequestLocked(conn: PoolConnection, userId: string): Promise<LinkRequestRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT * FROM hypha_link_requests WHERE user_id = ? AND state = 'waiting' FOR UPDATE", [userId]);
  return rows[0] ? toRequest(rows[0]) : null;
}

export async function insertRequest(conn: PoolConnection, r: { id: string; userId: string; address: string; profileSlug: string | null }): Promise<void> {
  await conn.query("INSERT INTO hypha_link_requests (id, user_id, address, profile_slug, state) VALUES (?,?,?,?,'waiting')", [r.id, r.userId, r.address, r.profileSlug]);
}

export async function decideRequest(conn: PoolConnection, id: string, to: "confirmed" | "refused", by: string, reason: string | null): Promise<void> {
  await conn.query(
    "UPDATE hypha_link_requests SET state = ?, decided_by = ?, reason = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND state = 'waiting'",
    [to, by, reason?.slice(0, 500) ?? null, id],
  );
}

/** The ask for an address the member now has, however they came to have it. */
export async function dropWaitingFor(conn: PoolConnection, userId: string, address: string): Promise<void> {
  await conn.query("DELETE FROM hypha_link_requests WHERE user_id = ? AND address = ? AND state = 'waiting'", [userId, address]);
}

/** An ask nobody needs any more leaves nothing behind. */
export async function dropWaiting(db: Db, userId: string): Promise<number> {
  const [r] = await db.query<ResultSetHeader>("DELETE FROM hypha_link_requests WHERE user_id = ? AND state = 'waiting'", [userId]);
  return r.affectedRows;
}

// ── What a wallet says about its owner on Hypha ─────────────────────────────

/** What vouched for a wallet, and the account behind it. A blank never takes away what is known. */
export async function setWalletAccount(
  conn: PoolConnection,
  address: string,
  a: { proof: WalletProof; profileSlug: string | null; hyphaId: string | null },
): Promise<void> {
  await conn.query(
    "UPDATE hypha_wallets SET proof = ?, profile_slug = COALESCE(?, profile_slug), hypha_id = COALESCE(?, hypha_id) WHERE address = ?",
    [a.proof, a.profileSlug, a.hyphaId, address],
  );
}

/** Whose Hypha account this already is here. Locked, so two sign-ins with one account are one after the other. */
export async function ownerOfHyphaId(conn: PoolConnection, hyphaId: string): Promise<string | null> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT user_id FROM hypha_wallets WHERE hypha_id = ? LIMIT 1 FOR UPDATE", [hyphaId]);
  return rows[0] ? String(rows[0].user_id) : null;
}

export async function profileSlugs(db: Db): Promise<Map<string, string>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT address, profile_slug FROM hypha_wallets WHERE profile_slug IS NOT NULL");
  return new Map(rows.map((r) => [String(r.address), String(r.profile_slug)]));
}

// ── Sign-ins on their way ───────────────────────────────────────────────────

export interface ConnectRow {
  browserHash: string;
  userId: string;
  issuer: string;
  expiresMs: number;
}

/** Keep one, and sweep the ones nobody came back from. */
export async function saveConnect(db: Db, stateHash: string, c: ConnectRow, nowMs: number): Promise<void> {
  await db.query("DELETE FROM hypha_connects WHERE expires_ms < ? OR user_id = ?", [nowMs, c.userId]);
  await db.query("INSERT INTO hypha_connects (state_hash, browser_hash, user_id, issuer, expires_ms) VALUES (?,?,?,?,?)", [
    stateHash, c.browserHash, c.userId, c.issuer, c.expiresMs,
  ]);
}

export async function connectAt(db: Db, stateHash: string): Promise<ConnectRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_connects WHERE state_hash = ?", [stateHash]);
  const r = rows[0];
  return r ? { browserHash: String(r.browser_hash), userId: String(r.user_id), issuer: String(r.issuer), expiresMs: Number(r.expires_ms) } : null;
}

/** Use it up. Only the caller whose delete found the row may go on. */
export async function spendConnect(db: Db, stateHash: string): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("DELETE FROM hypha_connects WHERE state_hash = ?", [stateHash]);
  return r.affectedRows === 1;
}

// ── Leaving, and a member's own copy ────────────────────────────────────────

export async function forgetHyphaPersonFor(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM hypha_link_requests WHERE user_id = ?", [userId]);
  await db.query("DELETE FROM hypha_connects WHERE user_id = ?", [userId]);
}

/** What 0482 holds about one member, for their own download. */
export async function exportHyphaPersonFor(db: Db, userId: string): Promise<{ accounts: unknown[]; linkRequests: unknown[] }> {
  const [accounts] = await db.query<RowDataPacket[]>(
    "SELECT address, hypha_id, profile_slug FROM hypha_wallets WHERE user_id = ? AND (hypha_id IS NOT NULL OR profile_slug IS NOT NULL)",
    [userId],
  );
  const [linkRequests] = await db.query<RowDataPacket[]>(
    "SELECT address, profile_slug, state, reason, asked_at, decided_at FROM hypha_link_requests WHERE user_id = ? ORDER BY asked_at",
    [userId],
  );
  return { accounts, linkRequests };
}
