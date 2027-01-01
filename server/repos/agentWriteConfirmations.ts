/**
 * The record of a person's yes, pressed in the app (0449_agent_write_confirmations.sql; shared/agentWriteConfirm.ts).
 * Every write here is guarded on the state it expects, so two presses, or a press racing a spend, settle once.
 */
import { randomBytes } from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { CONFIRM_KINDS, YES_GOOD_FOR_MS, type AgentConfirmation, type ConfirmKind, type ConfirmState } from "../../shared/agentWriteConfirm";

type Db = Pool | PoolConnection;

export interface StoredConfirmation extends AgentConfirmation {
  holderUserId: string;
  echoHash: string;
  status: ConfirmState;
  decidedBy: string | null;
  decidedAt: string | null;
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

function rowOf(r: RowDataPacket): StoredConfirmation {
  let detail: AgentConfirmation["detail"] = null;
  try {
    detail = r.detail_json ? JSON.parse(String(r.detail_json)) : null;
  } catch {
    detail = null;
  }
  return {
    id: String(r.id),
    holderUserId: String(r.holder_user_id),
    kind: ((CONFIRM_KINDS as readonly string[]).includes(String(r.kind)) ? r.kind : "full_access") as ConfirmKind,
    tool: String(r.tool),
    method: r.method == null ? null : String(r.method),
    path: r.path == null ? null : String(r.path),
    echoHash: String(r.echo_hash),
    summary: String(r.summary),
    platformSays: r.platform_says == null ? null : String(r.platform_says),
    detail,
    agentSays: r.approved_by_claim ? { by: String(r.approved_by_claim), note: String(r.approval_note ?? "") } : null,
    status: String(r.status) as ConfirmState,
    createdAt: iso(r.created_at),
    expiresAt: iso(r.expires_at),
    decidedBy: r.decided_by_user_id == null ? null : String(r.decided_by_user_id),
    decidedAt: r.decided_at == null ? null : iso(r.decided_at),
  };
}

const COLS =
  "`id`, `holder_user_id`, `kind`, `tool`, `method`, `path`, `echo_hash`, `summary`, `platform_says`, `detail_json`, `approved_by_claim`, `approval_note`, `status`, `created_at`, `expires_at`, `decided_by_user_id`, `decided_at`";

/**
 * The live row for this holder, tool and write, newest first, in one of `states` (waiting or confirmed unless asked
 * otherwise: the second call also reads a No), and not lapsed; null when there is none.
 * A new row is made only where no live one stands, so beside a No of the same second the live one is the newer.
 */
export async function liveConfirmation(
  db: Db,
  holderUserId: string,
  tool: string,
  echoHash: string,
  states: readonly ConfirmState[] = ["waiting", "confirmed"],
): Promise<StoredConfirmation | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLS} FROM \`agent_write_confirmations\` WHERE \`holder_user_id\` = ? AND \`tool\` = ? AND \`echo_hash\` = ? AND \`status\` IN (?) AND \`expires_at\` > UTC_TIMESTAMP() ORDER BY \`created_at\` DESC, \`status\` = 'declined' LIMIT 1`,
    [holderUserId, tool, echoHash, [...states]],
  );
  return rows[0] ? rowOf(rows[0]) : null;
}

/** Ask the holder for their yes on one write; the live row for the same write is reused, never doubled. */
export async function askConfirmation(
  db: Db,
  a: {
    holderUserId: string;
    tokenId: string | null;
    tool: string;
    kind: ConfirmKind;
    method: string | null;
    path: string | null;
    echoHash: string;
    summary: string;
    platformSays: string | null;
    detail: AgentConfirmation["detail"];
    agentSays: AgentConfirmation["agentSays"];
    ttlMs: number;
  },
): Promise<{ row: StoredConfirmation; fresh: boolean }> {
  const live = await liveConfirmation(db, a.holderUserId, a.tool, a.echoHash);
  if (live) return { row: live, fresh: false };
  const id = `awc_${randomBytes(12).toString("hex")}`;
  await db.query(
    "INSERT INTO `agent_write_confirmations` (`id`, `holder_user_id`, `token_id`, `tool`, `kind`, `method`, `path`, `echo_hash`, `summary`, `platform_says`, `detail_json`, `approved_by_claim`, `approval_note`, `status`, `created_at`, `expires_at`) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))",
    [
      id, a.holderUserId, a.tokenId, a.tool, a.kind, a.method, a.path ? a.path.slice(0, 400) : null, a.echoHash, a.summary.slice(0, 600),
      a.platformSays ? a.platformSays.slice(0, 600) : null, a.detail ? JSON.stringify(a.detail) : null,
      a.agentSays ? a.agentSays.by.slice(0, 200) : null, a.agentSays ? a.agentSays.note.slice(0, 1200) : null, Math.max(1, Math.round(a.ttlMs / 1000)),
    ],
  );
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLS} FROM \`agent_write_confirmations\` WHERE \`id\` = ?`, [id]);
  return { row: rowOf(rows[0]), fresh: true };
}

/** One row by id, or null. */
export async function confirmationById(db: Db, id: string): Promise<StoredConfirmation | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLS} FROM \`agent_write_confirmations\` WHERE \`id\` = ? LIMIT 1`, [id]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/**
 * What a settled approval keeps of a guest list: nothing. The card shows exactly what is sent, so a write to the camp's
 * desk carries guests' names, addresses and numbers while it waits. The camp clears them ninety days after its last day
 * (server/lib/camp.ts), and a copy here would outlive that. Which rows those are is read from the row's own path, which a batch carries too (server/lib/agentMcpBatch.ts), never from what it holds: MySQL refuses to read some of what JavaScript writes as JSON, and a row it cannot read would stop a No, a write and the camp's daily job. Once it is pressed No, used or lapsed, the row keeps which
 * change it was, who decided and when. MySQL sets the columns in this order, so the one the test reads goes last.
 */
const OF_GUESTS = "LOWER(COALESCE(`path`, '')) LIKE '/api/camp/desk%'";
const LET_GO =
  `\`summary\` = IF(${OF_GUESTS}, COALESCE(\`platform_says\`, 'The camp desk'), \`summary\`), ` +
  `\`approved_by_claim\` = IF(${OF_GUESTS}, NULL, \`approved_by_claim\`), ` +
  `\`approval_note\` = IF(${OF_GUESTS}, NULL, \`approval_note\`), ` +
  `\`detail_json\` = IF(${OF_GUESTS}, NULL, \`detail_json\`)`;

/** The holder's waiting yeses, oldest first. */
export async function waitingConfirmations(db: Db, holderUserId: string): Promise<StoredConfirmation[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLS} FROM \`agent_write_confirmations\` WHERE \`holder_user_id\` = ? AND \`status\` = 'waiting' AND \`expires_at\` > UTC_TIMESTAMP() ORDER BY \`created_at\` ASC LIMIT 50`,
    [holderUserId],
  );
  return rows.map(rowOf);
}

/**
 * The holder presses Yes or No on a waiting, unlapsed row of theirs. True when this press decided it. A Yes stays good
 * for `goodForMs` from the press (`YES_GOOD_FOR_MS`), however long the row waited for it.
 */
export async function decideConfirmation(db: Db, id: string, holderUserId: string, decision: "confirmed" | "declined", goodForMs: number = YES_GOOD_FOR_MS): Promise<boolean> {
  const [res] = await db.query(
    `UPDATE \`agent_write_confirmations\` SET \`status\` = ?, \`decided_by_user_id\` = ?, \`decided_at\` = UTC_TIMESTAMP(), \`expires_at\` = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND)${decision === "declined" ? `, ${LET_GO}` : ""} ` +
      "WHERE `id` = ? AND `holder_user_id` = ? AND `status` = 'waiting' AND `expires_at` > UTC_TIMESTAMP()",
    [decision, holderUserId, Math.max(1, Math.round(goodForMs / 1000)), id, holderUserId],
  );
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) === 1;
}

/** The write spends the holder's yes, once, while it is still good. True only for the spend that moved it. */
export async function spendConfirmation(db: Db, id: string): Promise<boolean> {
  const [res] = await db.query(`UPDATE \`agent_write_confirmations\` SET \`status\` = 'spent', ${LET_GO} WHERE \`id\` = ? AND \`status\` = 'confirmed' AND \`expires_at\` > UTC_TIMESTAMP()`, [id]);
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) === 1;
}

/** An approval nobody pressed in time, or whose yes was never used, lets go of a guest list too. The daily camp job calls it (server/lib/camp.ts). */
export async function forgetLapsedGuestLists(db: Db): Promise<number> {
  const [res] = await db.query(`UPDATE \`agent_write_confirmations\` SET ${LET_GO} WHERE \`expires_at\` <= UTC_TIMESTAMP() AND \`detail_json\` IS NOT NULL AND ${OF_GUESTS}`);
  return Number((res as { affectedRows?: number }).affectedRows ?? 0);
}
