/**
 * THE SQL FOR WHO MAY READ THE INVESTOR PAGE (migration 0440; the contract is shared/investorInterest.ts).
 * Read and written only by server/routes/investorAccess.ts.
 *
 * One row per person let in, keyed by `user:<account id>` or `visitor:<sha256 of the proven
 * address>`. The address is hashed for the key only so it fits an index; it is kept in full in
 * `email_key` for the desk.
 */
import crypto from "node:crypto";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";

export type AccessHolder = { kind: "account"; userId: string } | { kind: "visitor"; emailKey: string };

export function accessKeyOf(h: AccessHolder): string {
  return h.kind === "account" ? `user:${h.userId}` : `visitor:${crypto.createHash("sha256").update(emailKeyOf(h.emailKey)).digest("hex")}`;
}

/** Whether any of these holders has been let in. */
export async function hasAccess(db: Pool, holders: AccessHolder[]): Promise<boolean> {
  const keys = holders.map(accessKeyOf);
  if (!keys.length) return false;
  const [rows] = await db.query<RowDataPacket[]>(`SELECT 1 FROM investor_access WHERE access_key IN (${keys.map(() => "?").join(",")}) LIMIT 1`, keys);
  return rows.length > 0;
}

/** Let one person in. A second acceptance of the same person keeps the first row. */
export async function grantAccess(db: Pool, h: AccessHolder, submissionId: string | null, grantedBy: string | null, at: Date): Promise<void> {
  await db.query(
    "INSERT INTO investor_access (access_key, user_id, email_key, submission_id, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE access_key = access_key",
    [accessKeyOf(h), h.kind === "account" ? h.userId : null, h.kind === "visitor" ? emailKeyOf(h.emailKey) : null, submissionId, grantedBy, at],
  );
}

/** Take one person's access away (their accepted answer was moved on to declined). */
export async function revokeAccess(db: Pool, h: AccessHolder): Promise<boolean> {
  const [r] = await db.query("DELETE FROM investor_access WHERE access_key = ?", [accessKeyOf(h)]);
  return Number((r as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

/** One key to the investor page, as the Stage reads it. */
export interface AccessKey {
  /** `user:<id>` or `visitor:<sha256>`: the key the close act names. */
  key: string;
  kind: "account" | "visitor";
  userId: string | null;
  /** The proven address, for a visitor's key. */
  emailKey: string | null;
  /** The answer whose acceptance opened it. */
  submissionId: string | null;
  grantedAt: string;
}

/** Every key, oldest first: the people the team let in. */
export async function listAccess(db: Pool): Promise<AccessKey[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT access_key, user_id, email_key, submission_id, granted_at FROM investor_access ORDER BY granted_at, access_key",
  );
  return rows.map((r) => ({
    key: String(r.access_key),
    kind: r.user_id != null ? "account" : "visitor",
    userId: r.user_id == null ? null : String(r.user_id),
    emailKey: r.email_key == null ? null : String(r.email_key),
    submissionId: r.submission_id == null ? null : String(r.submission_id),
    grantedAt: r.granted_at instanceof Date ? r.granted_at.toISOString() : String(r.granted_at),
  }));
}

/** Close one key by its name, from the Stage. True when there was a key to close. */
export async function revokeAccessByKey(db: Pool, key: string): Promise<boolean> {
  const [r] = await db.query("DELETE FROM investor_access WHERE access_key = ?", [key]);
  return Number((r as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

/** Close the key one answer's acceptance opened. The route calls it only when no other accepted answer names the person. */
export async function revokeAccessOpenedBy(db: Pool, submissionId: string): Promise<boolean> {
  const [r] = await db.query("DELETE FROM investor_access WHERE submission_id = ?", [submissionId]);
  return Number((r as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

/** The answer a key names went, and another accepted answer still lets the same person in: the key names that one now. */
export async function repointAccess(db: Pool, fromSubmissionId: string, toSubmissionId: string): Promise<void> {
  await db.query("UPDATE investor_access SET submission_id = ? WHERE submission_id = ?", [toSubmissionId, fromSubmissionId]);
}

/** Close a member's keys when they leave: the one on their account and the one on their proven address. */
export async function revokeAccessOfMember(db: Pool, userId: string, emailKey: string): Promise<void> {
  const holders: AccessHolder[] = [{ kind: "account", userId }];
  if (emailKey) holders.push({ kind: "visitor", emailKey });
  const keys = holders.map(accessKeyOf);
  await db.query(`DELETE FROM investor_access WHERE access_key IN (${keys.map(() => "?").join(",")}) OR user_id = ?`, [...keys, userId]);
}
