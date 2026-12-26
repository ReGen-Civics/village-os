/**
 * THE FORMS THE GATE'S INBOUND TABS READ (shared/gateInbound.ts): the submissions table, read-only. A move is the
 * pipeline's own route (`PUT /api/admin/submissions/:id/status`, server/index.ts), never a write here.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

export interface InboundRow {
  id: string;
  type: string;
  status: string;
  data: Record<string, unknown>;
  userId: string | null;
  userName: string | null;
  submittedAt: Date | null;
}

const parse = (v: unknown): Record<string, unknown> => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v !== "string" || !v) return {};
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const rowOf = (r: any): InboundRow => ({
  id: String(r.id),
  type: String(r.type ?? ""),
  status: String(r.status ?? "new") || "new",
  data: parse(r.data),
  userId: r.user_id != null && r.user_id !== "" ? String(r.user_id) : null,
  userName: r.user_name != null && r.user_name !== "" ? String(r.user_name) : null,
  submittedAt: r.submitted_at ? new Date(r.submitted_at) : null,
});

/** Every form of these types, oldest first. */
export async function listInbound(db: Pool, types: readonly string[]): Promise<InboundRow[]> {
  if (types.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, type, status, data, user_id, user_name, submitted_at FROM submissions WHERE type IN (${types.map(() => "?").join(",")}) ORDER BY submitted_at, id`,
    [...types],
  );
  return (rows as any[]).map(rowOf);
}

/** One form, or null. */
export async function readInbound(db: Pool, id: string): Promise<InboundRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, type, status, data, user_id, user_name, submitted_at FROM submissions WHERE id = ? LIMIT 1", [id]);
  const r = (rows as any[])[0];
  return r ? rowOf(r) : null;
}

/** Every form's id, kind and sender, and whether it carries an address at all: never the address. */
export async function listFormSenders(db: Pool): Promise<Array<{ id: string; type: string; userId: string | null; hasAddress: boolean }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, type, status, data, user_id, user_name, submitted_at FROM submissions");
  return (rows as any[]).map(rowOf).map((r) => ({ id: r.id, type: r.type, userId: r.userId, hasAddress: typeof r.data.email === "string" && r.data.email.trim() !== "" }));
}
