/**
 * WHAT AGENTS DID, as rows: the record of agent actions and the approved writes, merged by time, newest first
 * (design/AGENTS.md 2.3). Pure: the reads are handed in, and nothing here invents a fact the record does not hold.
 *
 *   agent_actions    (GET /api/admin/agent-actions)  the token's holder, the tool, the method and path, whom it
 *                    touched, the state. No words of the instruction, no one who told it, no reason for a refusal.
 *   approved writes  (GET /api/admin/agent-approvals)  who approved it and their words, AS THE AGENT TYPED THEM.
 *
 * "Directed by" is said only from an approved write's record. A refusal's reason is never claimed: where the path
 * falls under one of the rules that are always a person's (`alwaysAPerson`, the same function the server asks), the
 * row names that rule as a rule the path is under, and says the record keeps no reason.
 */
import { ADMIN_READ_METHODS, alwaysAPerson, isAdminPathTool, pathMatches, SHIPPED_AGENT_READS } from "@shared/agentAdmin";
import type { AgentAction, ApprovedWrite, PathEntry, PlayerRow } from "./agentReads";

export const RECORD_KINDS = ["read", "pressed", "asked", "refused", "undone", "approved"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export interface RecordRow {
  key: string;
  at: string;
  kind: RecordKind;
  /** The account the record names as acting: an agent account, or the person whose own connector it is. */
  actorId: string | null;
  actorName: string | null;
  /** True when the actor is marked as an agent's account. */
  actorIsAgent: boolean;
  /** The member the act touched, by name, where the record names one. */
  aboutName: string | null;
  aboutId: string | null;
  tool: string | null;
  method: string | null;
  path: string | null;
  /** The few words the agent path list gives this path, where it lists it. */
  pathLabel: string | null;
  /** An approved write's own words. */
  what: string | null;
  approvedBy: string | null;
  approvalNote: string | null;
  /** For a refusal: the always-a-person rule this path falls under, if any. */
  ruleWords: string | null;
}

export function kindOf(a: Pick<AgentAction, "state" | "method" | "tool">): RecordKind {
  if (a.state === "refused") return "refused";
  if (a.state === "asked") return "asked";
  if (a.state === "undone") return "undone";
  // A read of an admin path, through either tool that names one (admin_read takes HEAD as well as GET).
  if (isAdminPathTool(a.tool) && (ADMIN_READ_METHODS as readonly string[]).includes((a.method ?? "").toUpperCase())) return "read";
  return "pressed";
}

function labelOf(method: string | null, path: string | null, list: readonly PathEntry[]): string | null {
  if (!method || !path) return null;
  const m = method.toUpperCase();
  const hit = [...list, ...SHIPPED_AGENT_READS].find((e) => e.method === m && pathMatches(e.path, path));
  return hit?.label ?? null;
}

export function buildRecord(input: {
  actions: readonly AgentAction[];
  approvals: readonly ApprovedWrite[];
  agentIds: readonly string[];
  players: readonly PlayerRow[];
  paths: readonly PathEntry[];
}): RecordRow[] {
  const names = new Map(input.players.map((p) => [String(p.id), String(p.name ?? "")]));
  const agents = new Set(input.agentIds.map(String));
  const rows: RecordRow[] = input.actions.map((a) => {
    const kind = kindOf(a);
    const rule = kind === "refused" && a.method && a.path ? alwaysAPerson(a.method, a.path, a.actorUserId) : null;
    return {
      key: `act:${a.id}`,
      at: a.createdAt,
      kind,
      actorId: a.actorUserId,
      actorName: names.get(a.actorUserId) || null,
      actorIsAgent: agents.has(a.actorUserId),
      aboutName: a.subjectName ?? (a.subjectUserId ? names.get(a.subjectUserId) ?? null : null),
      aboutId: a.subjectUserId,
      tool: a.tool,
      method: a.method,
      path: a.path,
      pathLabel: labelOf(a.method, a.path, input.paths),
      what: null,
      approvedBy: null,
      approvalNote: null,
      ruleWords: rule?.words ?? null,
    };
  });
  for (const w of input.approvals) {
    rows.push({
      key: `approved:${w.writeKey}`,
      at: w.at,
      kind: "approved",
      actorId: null,
      actorName: null,
      actorIsAgent: true,
      aboutName: w.target,
      aboutId: null,
      tool: null,
      method: null,
      path: null,
      pathLabel: null,
      what: w.what || w.text || null,
      approvedBy: w.approvedBy,
      approvalNote: w.approvalNote,
      ruleWords: null,
    });
  }
  return rows.sort((x, y) => (Date.parse(y.at) || 0) - (Date.parse(x.at) || 0) || (x.key < y.key ? 1 : -1));
}

/** The record's filters, as the view's address carries them (`&agent=`, `&who=`, `&kind=`). */
export interface RecordFilter {
  agent?: string;
  who?: string;
  kind?: string;
}

export function filterRecord(rows: readonly RecordRow[], f: RecordFilter): RecordRow[] {
  return rows.filter((r) => {
    if (f.agent && r.actorId !== f.agent) return false;
    // A person: the one the act was for (a person's own connector acts as them), or the one it touched.
    if (f.who && !((!r.actorIsAgent && r.actorId === f.who) || r.aboutId === f.who)) return false;
    if (f.kind && r.kind !== f.kind) return false;
    return true;
  });
}

/** The agents the record names, for the filter: each actor once, agent accounts first. */
export function actorsOf(rows: readonly RecordRow[]): Array<{ id: string; name: string; isAgent: boolean }> {
  const seen = new Map<string, { id: string; name: string; isAgent: boolean }>();
  for (const r of rows) if (r.actorId && !seen.has(r.actorId)) seen.set(r.actorId, { id: r.actorId, name: r.actorName ?? "", isAgent: r.actorIsAgent });
  return Array.from(seen.values()).sort((a, b) => Number(b.isAgent) - Number(a.isAgent) || a.name.localeCompare(b.name));
}

/** The people the record names as for whom or about whom, for the filter. */
export function peopleOf(rows: readonly RecordRow[]): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const r of rows) {
    if (r.actorId && !r.actorIsAgent && r.actorName) seen.set(r.actorId, r.actorName);
    if (r.aboutId && r.aboutName) seen.set(r.aboutId, r.aboutName);
  }
  return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
