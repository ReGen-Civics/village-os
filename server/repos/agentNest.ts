/**
 * THE MACAW NEST'S ONE READ OF THE EVENTS SPINE: what one member's own agents did, the whole history, newest first
 * (the lead, 8 Dec 2026: "show the whole list of all agent actions that their agents have made").
 *
 * Every line this member wrote through an agent: a connector's write, a token made or ended, a connector allowed,
 * their own assistant key. Read by that member alone (server/routes/agentNest.ts); it names no other person's acts.
 * Example rows are never history. Paged by a cursor on (at, id), the order of `health_events_actor_idx`
 * (actor_user_id, at), so every page is an index range and it needs no migration.
 *
 * Each act says what was done in plain words (shared/agentActWords.ts), when, and which agent did it: the member's
 * own token (its name and prefix) or the connector they allowed, where the line names one.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { agentActParts, plainAgentAct, type AgentActParts } from "../../shared/agentActWords";

export interface AgentAct {
  id: string;
  kind: string;
  /** What was done, in plain words. */
  what: string;
  /** The line as the spine keeps it. */
  text: string;
  /** What the act was, in parts, for the page to word in the reader's language; null for a line it does not know. */
  parts: AgentActParts | null;
  at: string;
  /** Which agent did it, where the line names one. */
  by: { kind: "token"; name: string; prefix: string } | { kind: "connector"; name: string } | null;
}

export const ACTS_PAGE_DEFAULT = 50;
export const ACTS_PAGE_MAX = 200;

/** The cursor a page hands back: the last act's time and id. Opaque to the client; it sends it back as `before`. */
export function actsCursor(a: { at: string; id: string }): string {
  return `${a.at}|${a.id}`;
}

export function parseActsCursor(raw: unknown): { at: Date; id: string } | null {
  if (typeof raw !== "string" || raw.length > 200) return null;
  const bar = raw.indexOf("|");
  if (bar < 1) return null;
  const at = new Date(raw.slice(0, bar));
  const id = raw.slice(bar + 1);
  return Number.isNaN(at.getTime()) || !id ? null : { at, id };
}

export async function agentActsBy(
  pool: Pool,
  userId: string,
  opts: { limit?: number; before?: { at: Date; id: string } | null } = {},
): Promise<{ acts: AgentAct[]; next: string | null }> {
  const limit = Math.max(1, Math.min(ACTS_PAGE_MAX, Math.floor(opts.limit ?? ACTS_PAGE_DEFAULT)));
  const before = opts.before ?? null;
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT e.id, e.kind, e.text, e.at, t.name AS token_name, t.prefix AS token_prefix, c.name AS client_name " +
      "FROM health_events e " +
      "LEFT JOIN agent_tokens t ON e.entity_type = 'agent_token' AND t.id = e.entity_ref AND t.user_id = e.actor_user_id " +
      "LEFT JOIN agent_oauth_clients c ON e.entity_type = 'agent_oauth_client' AND c.client_id = e.entity_ref " +
      "WHERE e.actor_user_id = ? AND e.actor_kind = 'agent' AND e.is_example = 0" +
      (before ? " AND (e.at < ? OR (e.at = ? AND e.id < ?))" : "") +
      " ORDER BY e.at DESC, e.id DESC LIMIT ?",
    before ? [userId, before.at, before.at, before.id, limit + 1] : [userId, limit + 1],
  );
  const page = rows.slice(0, limit).map((r): AgentAct => {
    const kind = String(r.kind);
    const text = String(r.text);
    const by: AgentAct["by"] = r.token_name
      ? { kind: "token", name: String(r.token_name), prefix: String(r.token_prefix ?? "") }
      : r.client_name
        ? { kind: "connector", name: String(r.client_name) }
        : null;
    return {
      id: String(r.id),
      kind,
      what: plainAgentAct(kind, text),
      text,
      parts: agentActParts(kind, text),
      at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
      by,
    };
  });
  const last = page[page.length - 1];
  return { acts: page, next: rows.length > limit && last ? actsCursor(last) : null };
}
