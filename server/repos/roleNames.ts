/**
 * ROLES' ENGLISH NAMES BY ID, read on their own for a letter (rehearsal village, finding 5, 10 Dec 2026).
 * `server/lib/roleWords.ts` lays each name's approved translation over these; the read lives here so the raw SQL stays
 * under server/repos, as the burn-down register asks.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

/** Each wanted role's id and English name; an id with no role is left out. */
export async function roleEnglishNames(pool: Pool, ids: readonly string[]): Promise<Array<{ id: string; name: string }>> {
  if (!ids.length) return [];
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id, name FROM org_roles WHERE id IN (?)", [ids]);
  return rows.map((r) => ({ id: String(r.id), name: String(r.name ?? r.id) }));
}
