/**
 * THE GRANTS THAT WAIT FOR A SECOND SIGNATURE (`admin_mint_requests`, 0106).
 *
 * Moved out of the two admin routes in server/index.ts when a village vote
 * became the second way to decide one (vote-path gap 8). The decisions live in
 * server/lib/mintRequests.ts; this file holds the statements, so the one
 * question "who else writes this table" has one place to be answered.
 *
 * EVERY DECISION IS A GUARDED CLAIM. Each write carries `status = 'pending'` in
 * its WHERE, so two deciders pressing at once (two stewards, or a steward and
 * a landing vote) both pass their read and only one wins the row. The caller
 * reads the affected-rows count and tells the loser.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import type { ContributionKind } from "../../shared/voiceSourceCaps";

export interface MintRequestRow {
  id: string;
  tokenSlug: string;
  toUserId: string;
  amount: number;
  reason: string;
  requestedBy: string;
  requestedAt: string | null;
  status: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** What stood behind the grant (0407): cash put in, or any other contribution. */
  contribution: ContributionKind;
  /**
   * The posting the approval makes, when the grant was asked for through a door that names its own (0457_fix_thanks):
   * the fix desk's thanks in a minted token sets `fix_thanks` and `fix_thanks:<report>:<user>`. Null for every grant
   * asked for through the hand-mint itself, which posts `admin_mint` under `admin_mint:req:<id>` as it always did.
   */
  ledgerSource: string | null;
  ledgerKey: string | null;
}

const COLUMNS =
  "id, token_slug, to_user_id, amount, reason, requested_by, requested_at, status, decided_by, decided_at, decision_note, contribution_kind, ledger_source, ledger_key";

export function mintRequestRow(r: any): MintRequestRow {
  return {
    id: String(r.id),
    tokenSlug: String(r.token_slug),
    toUserId: String(r.to_user_id),
    amount: Number(r.amount),
    reason: String(r.reason ?? ""),
    requestedBy: String(r.requested_by),
    requestedAt: r.requested_at instanceof Date ? r.requested_at.toISOString() : r.requested_at ?? null,
    status: String(r.status),
    decidedBy: r.decided_by ?? null,
    decidedAt: r.decided_at instanceof Date ? r.decided_at.toISOString() : r.decided_at ?? null,
    decisionNote: r.decision_note ?? null,
    // Anything but a stored "cash" reads as other, the meaning before the tag.
    contribution: r.contribution_kind === "cash" ? "cash" : "other",
    ledgerSource: r.ledger_source == null ? null : String(r.ledger_source),
    ledgerKey: r.ledger_key == null ? null : String(r.ledger_key),
  };
}

/** A grant to record as waiting for a second signer. Every column named. */
export interface NewMintRequest {
  id: string;
  tokenSlug: string;
  toUserId: string;
  amount: number;
  reason: string;
  requestedBy: string;
  contribution: ContributionKind;
  ledgerSource: string | null;
  ledgerKey: string | null;
}

/** Record a grant that waits (moved out of the hand-mint route with `handMint`, server/lib/handMint.ts). */
export async function insertMintRequest(pool: Pool, r: NewMintRequest): Promise<void> {
  await pool.query(
    "INSERT INTO admin_mint_requests (id, token_slug, to_user_id, amount, reason, requested_by, status, contribution_kind, ledger_source, ledger_key) " +
      "VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)",
    [r.id, r.tokenSlug, r.toUserId, r.amount, r.reason, r.requestedBy, r.contribution, r.ledgerSource, r.ledgerKey],
  );
}

/**
 * 0106: what is already asked for and waiting for a second steward, in whole tokens (moved out of server/index.ts's
 * `pendingMints` with `handMint`, the same statement).
 *
 * A PENDING GRANT IS SPOKEN FOR. It counts against the cap alongside what has actually been minted, because otherwise
 * an admin who cannot mint over the cap in one call raises a hundred requests just under it and holds a hundred times
 * the cap, each needing one signature. A cap that only counts completed acts is a cap on paperwork.
 *
 * NOT filtered by cycle, on purpose. A grant raised last lunation and signed this one mints THIS lunation, so it has to
 * be spoken for now.
 */
export async function pendingMintTotal(pool: Pool, slug: string): Promise<number> {
  const [[row]] = await pool.query<any[]>(
    "SELECT COALESCE(SUM(amount), 0) AS waiting FROM admin_mint_requests " +
      "WHERE status = 'pending' AND token_slug = ?",
    [slug],
  );
  return Number(row?.waiting ?? 0);
}

/** A grant still waiting under this posting key, or null. Only a door that names its own key ever finds one. */
export async function waitingRequestForKey(pool: Pool, ledgerKey: string): Promise<MintRequestRow | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM admin_mint_requests WHERE ledger_key = ? AND status = 'pending' ORDER BY requested_at ASC LIMIT 1`,
    [ledgerKey],
  );
  return rows[0] ? mintRequestRow(rows[0]) : null;
}

/** The grants these ids name, for the fix desk's thanks that wait on one. */
export async function mintRequestsByIds(pool: Pool, ids: readonly string[]): Promise<MintRequestRow[]> {
  const list = Array.from(new Set(ids.filter(Boolean)));
  if (!list.length) return [];
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM admin_mint_requests WHERE id IN (?)`, [list]);
  return rows.map(mintRequestRow);
}

export async function mintRequestById(pool: Pool, id: string): Promise<MintRequestRow | null> {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM admin_mint_requests WHERE id = ?`, [id]);
  return rows[0] ? mintRequestRow(rows[0]) : null;
}

/** The admin list: pending first, then the newest, a hundred at most. */
export async function recentMintRequests(pool: Pool): Promise<MintRequestRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM admin_mint_requests ORDER BY (status = 'pending') DESC, requested_at DESC LIMIT 100`,
  );
  return rows.map(mintRequestRow);
}

/** Take the row for an approval. True when this call won it. */
export async function claimForApproval(pool: Pool, id: string, decidedBy: string, note: string | null): Promise<boolean> {
  const [res]: any = await pool.query(
    "UPDATE admin_mint_requests SET status = 'approved', decided_by = ?, decided_at = NOW(), decision_note = ? " +
      "WHERE id = ? AND status = 'pending'",
    [decidedBy, note, id],
  );
  return Number(res?.affectedRows ?? 0) > 0;
}

/** Put a claim back after the transfer refused, so the grant can be decided again. */
export async function releaseApprovalClaim(pool: Pool, id: string): Promise<void> {
  await pool.query(
    "UPDATE admin_mint_requests SET status = 'pending', decided_by = NULL, decided_at = NULL, decision_note = NULL " +
      "WHERE id = ? AND status = 'approved'",
    [id],
  );
}

/** Decline it. True when this call won the row. */
export async function claimForDecline(pool: Pool, id: string, decidedBy: string, note: string | null): Promise<boolean> {
  const [res]: any = await pool.query(
    "UPDATE admin_mint_requests SET status = 'declined', decided_by = ?, decided_at = NOW(), decision_note = ? " +
      "WHERE id = ? AND status = 'pending'",
    [decidedBy, note, id],
  );
  return Number(res?.affectedRows ?? 0) > 0;
}
