/**
 * WHAT BECAME OF AN APPLICATION'S CONFIRMATION LETTER (shared/confirmationLetter.ts), read from the post office's ledger
 * beside the applications it was for. Read-only: nothing here changes an application, and no address is read.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { confirmAgainPrefix, confirmLetterKey, letterLostOf, type LetterLost } from "../../shared/confirmationLetter";
import type { StoredOpenProposal } from "./openProposals";

/** The ledger's village, as every read of it names it (server/repos/commsMessages.ts). */
const VILLAGE = "local";

/** The ledger's own words for one sent email: what it was for, and where it stands. */
export async function letterOfMessage(db: Pool, messageId: string): Promise<{ origin: string; key: string; status: string } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT origin, idempotency_key, status FROM comms_messages WHERE village_id = ? AND id = ? LIMIT 1", [VILLAGE, messageId]);
  const r = rows[0];
  return r ? { origin: String(r.origin ?? ""), key: String(r.idempotency_key ?? ""), status: String(r.status) } : null;
}

/** Whether this application still waits on its address: unconfirmed, or kept by the village with the address not confirmed. */
export const waitsOnAddress = (p: Pick<StoredOpenProposal, "status" | "addressUnconfirmed">): boolean =>
  p.status === "unconfirmed" || (p.status === "confirmed" && !!p.addressUnconfirmed);

/** The applications still waiting on their address, by id: a kept one, or one nobody may open yet. */
export async function waitingOnAddress(db: Pool, limit = 200): Promise<Array<{ id: string; kept: boolean; roleIds: string[]; createdAt: Date }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, status, created_at, JSON_EXTRACT(body_json, '$.roles[*].roleId') AS role_ids FROM open_role_proposals WHERE anonymised_at IS NULL " +
      "AND (status = 'unconfirmed' OR (status = 'confirmed' AND JSON_EXTRACT(body_json, '$.addressUnconfirmed') IS NOT NULL)) ORDER BY created_at DESC, id LIMIT ?",
    [limit],
  );
  return rows.map((r) => {
    const ids = typeof r.role_ids === "string" ? JSON.parse(r.role_ids) : r.role_ids;
    return { id: String(r.id), kept: r.status === "confirmed", roleIds: Array.isArray(ids) ? ids.map(String) : [], createdAt: new Date(r.created_at) };
  });
}

/**
 * Which of these applications' LATEST confirmation letter was lost, and how. The latest, because a later try that is on its
 * way or arrived is what counts. An application with no such letter is absent.
 */
export async function lostLetters(db: Pool, ids: readonly string[]): Promise<Map<string, LetterLost>> {
  const out = new Map<string, LetterLost>();
  if (!ids.length) return out;
  const like = (s: string) => `${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT idempotency_key, status, sent_at IS NOT NULL AS went FROM comms_messages WHERE village_id = ? AND origin = 'open_proposal.confirm' AND (idempotency_key IN (?)${" OR idempotency_key LIKE ?".repeat(ids.length)}) ORDER BY created_at, id`,
    [VILLAGE, ids.map(confirmLetterKey), ...ids.map((id) => like(confirmAgainPrefix(id)))],
  );
  const latest = new Map<string, LetterLost | null>();
  for (const r of rows) {
    const id = ids.find((x) => r.idempotency_key === confirmLetterKey(x) || String(r.idempotency_key).startsWith(confirmAgainPrefix(x)));
    if (id) latest.set(id, letterLostOf(String(r.status), Number(r.went) === 1));
  }
  latest.forEach((lost, id) => { if (lost) out.set(id, lost); });
  return out;
}
