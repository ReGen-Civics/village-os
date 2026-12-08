/**
 * THE MACAW NEST'S ONE READ OF THE EVENTS SPINE: what one member's own agents did, newest first (the lead, 8 Dec 2026).
 * Every line this member wrote through an agent: a connector's write, a token minted, a connector allowed, their own
 * assistant key. Read by that member alone (server/routes/agentNest.ts); it names no other person's acts. Example rows
 * are never history. Reads on `health_events_actor_idx` (actor_user_id, at), so it needs no migration.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

export interface AgentAct {
  id: string;
  kind: string;
  text: string;
  at: string;
}

export async function agentActsBy(pool: Pool, userId: string, limit = 50): Promise<AgentAct[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, kind, text, at FROM health_events WHERE actor_user_id = ? AND actor_kind = 'agent' AND is_example = 0 ORDER BY at DESC, id DESC LIMIT ?",
    [userId, Math.max(1, Math.min(200, Math.floor(limit)))],
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind),
    text: String(r.text),
    at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
  }));
}
