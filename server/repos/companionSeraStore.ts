/**
 * What the companion bridge reads about roles: the two facts `orgRoleForSera`
 * needs, and the other direction (our role id to the service's page id) the chat needs.
 * Same reads as `seraRoleNames` in saberraBridge.ts. A table a village has not
 * migrated yet reads as empty, never as an error.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

/** `saberra_links` for roles: page key to our role id. */
export async function roleLinks(pool: Pool): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const [rows] = await pool.query<RowDataPacket[]>("SELECT `page_key`, `our_id` FROM `saberra_links` WHERE `subject_kind` = 'role'");
    for (const r of rows) out[String(r.page_key)] = String(r.our_id);
  } catch {
    // no links table: no links
  }
  return out;
}

/** Every role id this village has. */
export async function ourRoleIds(pool: Pool): Promise<Set<string>> {
  try {
    const [rows] = await pool.query<RowDataPacket[]>("SELECT `id` FROM `org_roles`");
    return new Set(rows.map((r) => String(r.id)));
  } catch {
    return new Set();
  }
}

/** Every role's name, by our role id: a role companion starts out named after its role. */
export async function roleNames(pool: Pool): Promise<Map<string, string>> {
  try {
    const [rows] = await pool.query<RowDataPacket[]>("SELECT `id`, `name` FROM `org_roles`");
    return new Map(rows.map((r) => [String(r.id), String(r.name ?? "")]));
  } catch {
    return new Map();
  }
}

/** 32 hex digits as the dashed page id the service speaks; anything else is not a page id. */
export function dashedPageId(key: string): string | null {
  const k = String(key ?? "").toLowerCase().replace(/-/g, "");
  return /^[0-9a-f]{32}$/.test(k) ? `${k.slice(0, 8)}-${k.slice(8, 12)}-${k.slice(12, 16)}-${k.slice(16, 20)}-${k.slice(20)}` : null;
}

/** The service's page id for one of our roles: the person's link first, else the role's own id when it is a page id. Null: not tied. */
export async function seraRoleIdFor(pool: Pool, roleId: string): Promise<string | null> {
  const links = await roleLinks(pool);
  for (const [key, ours] of Object.entries(links)) if (ours === roleId) return dashedPageId(key);
  return dashedPageId(roleId);
}
