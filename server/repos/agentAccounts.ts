/**
 * Agent accounts and what they did (0319; End of Moon addendum v6, B6 and B7).
 *
 *   users.is_agent   1 for an account a software agent holds: the Operations
 *                    agent and Sera's agent. NULL and 0 both mean a person.
 *   agent_actions    one row per admin or Sera action an agent took through
 *                    the connector, with what puts an undoable one back.
 *
 * The flag lives here, beside the members repository and not in its column
 * list, so the members code reads and writes exactly what it always has. Both
 * tables go in member erasure through `forgetAgentForMember`
 * (server/repos/memberAgent.ts).
 */
import { randomBytes } from "node:crypto";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

/** Whether this account is held by a software agent. An unknown id is not an agent. */
export async function isAgentAccount(db: Db, userId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `is_agent` FROM `users` WHERE `id` = ? LIMIT 1", [userId]);
  return Number(rows[0]?.is_agent ?? 0) === 1;
}

/** The account an id names, for `findPerson` (server/lib/foundPerson.ts), or null. */
export async function accountById(db: Db, id: string): Promise<{ id: string } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id` FROM `users` WHERE `id` = ? LIMIT 1", [id]);
  return rows[0] ? { id: String(rows[0].id) } : null;
}

/** Mark an account as an agent's, or as a person's again. */
export async function setAgentAccount(db: Db, userId: string, isAgent: boolean): Promise<boolean> {
  // Callers that flip the flag also end the account's agent tokens (server/routes/agentAccounts.ts).
  const [res] = await db.query("UPDATE `users` SET `is_agent` = ? WHERE `id` = ?", [isAgent ? 1 : null, userId]);
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

/** Whether this account holds the founder role (`users.role`). An unknown id does not. */
export async function holdsFounderRole(db: Db, userId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `role` FROM `users` WHERE `id` = ? LIMIT 1", [userId]);
  return String(rows[0]?.role ?? "") === "founder";
}

/**
 * WHETHER THIS ACCOUNT ACTS AS A FOUNDER: it holds the founder role and is a person's. An agent account never holds
 * the role (marking a founder as an agent is refused, server/routes/agentAccounts.ts), and this is the check every
 * founder's act makes, so an account that held both before that refusal existed still cannot act as one.
 */
export async function actsAsFounder(db: Db, user: { id?: unknown; role?: unknown } | null | undefined): Promise<boolean> {
  if (!user || user.role !== "founder") return false;
  return !(await isAgentAccount(db, String(user.id ?? "")));
}

/** Every agent account's id, for the Agent badge. */
export async function agentAccountIds(db: Db): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id` FROM `users` WHERE `is_agent` = 1");
  return rows.map((r) => String(r.id));
}

/** Of these ids, the ones agent accounts hold. */
export async function agentsAmong(db: Db, userIds: readonly string[]): Promise<Set<string>> {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (ids.length === 0) return new Set();
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id` FROM `users` WHERE `is_agent` = 1 AND `id` IN (?)", [ids]);
  return new Set(rows.map((r) => String(r.id)));
}

// ── agent_actions ────────────────────────────────────────────────────────────

export type AgentActionState = "done" | "refused" | "asked" | "undone";

export interface AgentActionInput {
  tokenId: string;
  actorUserId: string;
  scope: string;
  tool: string;
  method?: string | null;
  path?: string | null;
  subjectUserId?: string | null;
  echoHash: string;
  state: AgentActionState;
  undo?: unknown;
}

export interface AgentActionRow {
  id: string;
  tokenId: string;
  actorUserId: string;
  scope: string;
  tool: string;
  method: string | null;
  path: string | null;
  subjectUserId: string | null;
  echoHash: string;
  state: AgentActionState;
  undo: unknown;
  createdAt: string;
  undoneAt: string | null;
  undoneByUserId: string | null;
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : v ? String(v) : null);

function toAction(r: RowDataPacket): AgentActionRow {
  let undo: unknown = null;
  if (typeof r.undo_json === "string" && r.undo_json) {
    try {
      undo = JSON.parse(r.undo_json);
    } catch {
      undo = null;
    }
  }
  return {
    id: String(r.id),
    tokenId: String(r.token_id),
    actorUserId: String(r.actor_user_id),
    scope: String(r.scope),
    tool: String(r.tool),
    method: r.method == null ? null : String(r.method),
    path: r.path == null ? null : String(r.path),
    subjectUserId: r.subject_user_id == null ? null : String(r.subject_user_id),
    echoHash: String(r.echo_hash),
    state: String(r.state) as AgentActionState,
    undo,
    createdAt: iso(r.created_at) ?? "",
    undoneAt: iso(r.undone_at),
    undoneByUserId: r.undone_by_user_id == null ? null : String(r.undone_by_user_id),
  };
}

/** Record one action. Returns its id. */
export async function recordAgentAction(db: Db, a: AgentActionInput): Promise<string> {
  const id = `aac-${randomBytes(8).toString("hex")}`;
  await db.query(
    "INSERT INTO `agent_actions` (`id`, `token_id`, `actor_user_id`, `scope`, `tool`, `method`, `path`, `subject_user_id`, `echo_hash`, `state`, `undo_json`) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [
      id,
      a.tokenId,
      a.actorUserId,
      a.scope.slice(0, 32),
      a.tool.slice(0, 64),
      a.method ? a.method.slice(0, 8) : null,
      a.path ? a.path.slice(0, 500) : null,
      a.subjectUserId ?? null,
      a.echoHash,
      a.state,
      a.undo === undefined || a.undo === null ? null : JSON.stringify(a.undo),
    ],
  );
  return id;
}

/** The newest actions first, optionally one scope's. */
export async function listAgentActions(db: Db, opts: { scope?: string; limit?: number } = {}): Promise<AgentActionRow[]> {
  const limit = Math.min(500, Math.max(1, Math.floor(opts.limit ?? 100)));
  const [rows] = opts.scope
    ? await db.query<RowDataPacket[]>("SELECT * FROM `agent_actions` WHERE `scope` = ? ORDER BY `created_at` DESC, `id` DESC LIMIT ?", [opts.scope, limit])
    : await db.query<RowDataPacket[]>("SELECT * FROM `agent_actions` ORDER BY `created_at` DESC, `id` DESC LIMIT ?", [limit]);
  return rows.map(toAction);
}

export async function agentActionById(db: Db, id: string): Promise<AgentActionRow | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM `agent_actions` WHERE `id` = ? LIMIT 1", [id]);
  return rows[0] ? toAction(rows[0]) : null;
}

/** Mark an action undone, once. False when it was already undone or is not undoable. */
export async function markAgentActionUndone(db: Db, id: string, byUserId: string): Promise<boolean> {
  const [res] = await db.query(
    "UPDATE `agent_actions` SET `state` = 'undone', `undone_at` = CURRENT_TIMESTAMP, `undone_by_user_id` = ? WHERE `id` = ? AND `state` = 'done' AND `undone_at` IS NULL",
    [byUserId, id],
  );
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) === 1;
}

/** How many roles this account holds now. An account is marked an agent's only while it holds none. */
export async function liveRoleCount(db: Db, userId: string): Promise<number> {
  // Both planes: the org chart's seatings, and the permission roles that carry powers. A place there whose term is over is no role held.
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT (SELECT COUNT(*) FROM `org_role_assignments` WHERE `user_id` = ? AND `ended_at` IS NULL) + (SELECT COUNT(*) FROM `role_holders` WHERE `user_id` = ? AND (`term_ends_at` IS NULL OR `term_ends_at` > ?)) AS n",
    [userId, userId, new Date()],
  );
  return Number(rows[0]?.n ?? 0);
}

/** Members' names by id, for the actions list. An id with no row is left out. */
export async function namesOf(db: Db, ids: readonly string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(ids.filter(Boolean))).slice(0, 500);
  if (!unique.length) return {};
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id`, `name` FROM `users` WHERE `id` IN (?)", [unique]);
  return Object.fromEntries(rows.map((r) => [String(r.id), String(r.name ?? "")]));
}

/**
 * Every agent account with its name and the scopes its live tokens hold (0374): what the member door
 * offers a keeper to pick, and what the circle reads as the agent's reach. Scopes are read from the
 * tokens themselves, never typed by the keeper.
 */
export async function agentsWithReach(db: Db, onlyId?: string): Promise<Array<{ id: string; name: string; scopes: string[] }>> {
  const [agents] = await db.query<RowDataPacket[]>(
    `SELECT \`id\`, \`name\` FROM \`users\` WHERE \`is_agent\` = 1${onlyId ? " AND `id` = ?" : ""} ORDER BY \`name\`, \`id\` LIMIT 200`,
    onlyId ? [onlyId] : [],
  );
  if (!agents.length) return [];
  const ids = agents.map((a) => String(a.id));
  const [tokens] = await db.query<RowDataPacket[]>(
    "SELECT `user_id`, `scopes` FROM `agent_tokens` WHERE `user_id` IN (?) AND `revoked_at` IS NULL AND `expires_at` > NOW()",
    [ids],
  );
  const reach = new Map<string, Set<string>>();
  for (const t of tokens) {
    let scopes: unknown = t.scopes;
    if (typeof scopes === "string") {
      try {
        scopes = JSON.parse(scopes);
      } catch {
        scopes = [];
      }
    }
    const set = reach.get(String(t.user_id)) ?? new Set<string>();
    for (const s of Array.isArray(scopes) ? scopes : []) set.add(String(s));
    reach.set(String(t.user_id), set);
  }
  return agents.map((a) => ({ id: String(a.id), name: String(a.name ?? "").trim() || "An agent", scopes: Array.from(reach.get(String(a.id)) ?? []).sort() }));
}

/**
 * Whether this account holds a LIVE seat in this org role now: a member's seating, not ended, its term not run
 * out, on a real role that is active. The full-access switch reads it at every connector call (the lead,
 * 20 Nov 2026; shared/agentFullAccess.ts), so the access ends the moment the seat changes hands.
 */
export async function holdsLiveSeat(db: Db, userId: string, orgRoleId: string): Promise<boolean> {
  if (!userId || !orgRoleId) return false;
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 AS `ok` FROM `org_role_assignments` a JOIN `org_roles` r ON r.`id` = a.`org_role_id` " +
      "WHERE a.`user_id` = ? AND a.`org_role_id` = ? AND a.`ended_at` IS NULL AND a.`holder_kind` = 'member' AND a.`is_example` = 0 " +
      "AND (a.`term_ends_at` IS NULL OR a.`term_ends_at` > NOW()) AND r.`is_example` = 0 AND r.`active` = 1 LIMIT 1",
    [userId, orgRoleId],
  );
  return rows.length > 0;
}

/** One org role's name and whether it can be named for full access (real and active), or null. */
export async function orgRoleForFullAccess(db: Db, orgRoleId: string): Promise<{ id: string; name: string; usable: boolean } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id`, `name`, `is_example`, `active` FROM `org_roles` WHERE `id` = ? LIMIT 1", [orgRoleId]);
  const r = rows[0];
  return r ? { id: String(r.id), name: String(r.name ?? r.id), usable: !Number(r.is_example) && Number(r.active) === 1 } : null;
}

// ── A STOP THAT HOLDS (Rye, 28 Nov 2026, item 22: "Let's go with yes") ───────────────────────────────────────────────
//
// A stopped agent account gets no new key, cannot sign in, and no key of its resolves, until a person lifts the stop.
// The record is three columns on `users` (migration 0448_agent_stop.sql): when, by whom, and the reason a person gave.

/** A stop on one account, as the record keeps it. */
export interface AgentStop {
  userId: string;
  at: string;
  by: string | null;
  reason: string | null;
}

const STOPPED_TTL_MS = 5_000;
let stoppedCache: { at: number; ids: Set<string> } | null = null;

/**
 * The accounts stopped now, read at most every few seconds for the session check every request makes. A stop or a
 * lift in this process forgets the cache at once (`setAgentStop`), and a stop also ends the account's sessions and
 * keys, so the window never lets a stopped account back in. When the read fails, the last answer stands.
 */
export async function stoppedAccountIds(db: Db, now = Date.now()): Promise<Set<string>> {
  if (stoppedCache && now - stoppedCache.at < STOPPED_TTL_MS) return stoppedCache.ids;
  try {
    const [rows] = await db.query<RowDataPacket[]>("SELECT `id` FROM `users` WHERE `agent_stopped_at` IS NOT NULL");
    stoppedCache = { at: now, ids: new Set(rows.map((r) => String(r.id))) };
  } catch (e) {
    console.error("[agent-stop] the stopped accounts could not be read; the last answer stands", e);
    if (!stoppedCache) return new Set();
  }
  return stoppedCache!.ids;
}

/** Whether this account is stopped now, read fresh. */
export async function isAgentStopped(db: Db, userId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `agent_stopped_at` FROM `users` WHERE `id` = ? LIMIT 1", [userId]);
  return rows[0]?.agent_stopped_at != null;
}

/** Stop an account, or lift its stop. Answers false when there is no such account. */
export async function setAgentStop(db: Db, userId: string, stop: { by: string; reason: string | null } | null): Promise<boolean> {
  const [res] = stop
    ? await db.query("UPDATE `users` SET `agent_stopped_at` = UTC_TIMESTAMP(), `agent_stopped_by` = ?, `agent_stop_reason` = ? WHERE `id` = ?", [stop.by, stop.reason, userId])
    : await db.query("UPDATE `users` SET `agent_stopped_at` = NULL, `agent_stopped_by` = NULL, `agent_stop_reason` = NULL WHERE `id` = ?", [userId]);
  stoppedCache = null;
  return Number((res as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

/** Every stop standing now, newest first. */
export async function agentStops(db: Db): Promise<AgentStop[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `agent_stopped_at`, `agent_stopped_by`, `agent_stop_reason` FROM `users` WHERE `agent_stopped_at` IS NOT NULL ORDER BY `agent_stopped_at` DESC",
  );
  return rows.map((r) => ({
    userId: String(r.id),
    at: r.agent_stopped_at instanceof Date ? r.agent_stopped_at.toISOString() : String(r.agent_stopped_at),
    by: r.agent_stopped_by == null ? null : String(r.agent_stopped_by),
    reason: r.agent_stop_reason == null ? null : String(r.agent_stop_reason),
  }));
}
