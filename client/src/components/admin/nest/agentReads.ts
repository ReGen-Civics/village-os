/**
 * THE AGENTS SECTION'S READS: routes that exist today, read as the signed-in person, with nothing new on the server
 * (design/AGENTS.md, the overseer's first round: "changes no permission and needs no new server work").
 *
 * Every GET this folder makes is in SECTION_READS, and agentsReads.test.ts holds each to a route the server already
 * registers, and the server's answer to an agent account to what it is today. The one write is "Stop it", over the
 * route Players' "Sign out everywhere" already calls.
 *
 * Each read keeps its status, so a refusal (401 or 403) gets its own sentence and a failed read its own.
 */
import { useCallback, useEffect, useState } from "react";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { READ_TIMEOUT_MS } from "@/components/admin/gardenMount/gardenRead";

/** Every read the section makes, as the server registers it. */
export const SECTION_READS = [
  "/api/admin/agent-actions",
  "/api/admin/agent-approvals",
  "/api/admin/agent-accounts",
  "/api/admin/agent-accounts/full-access",
  "/api/admin/agent-admin-paths",
  "/api/admin/players",
  "/api/admin/audit",
  "/api/agent/tokens",
] as const;

/** The most the record's read gives in one answer (listAgentActions caps `limit` at 500). */
export const ACTIONS_READ_LIMIT = 500;

/** A read: loading, answered (with when it was read), or failed with its status. A failed read never reads as empty. */
export type Read<T> = { phase: "loading" } | { phase: "ready"; body: T; at: number } | { phase: "failed"; status: number; error: string };

async function getJson<T>(url: string, token: string): Promise<Read<T>> {
  // A read that hangs is given up as failed after READ_TIMEOUT_MS (QA P9-10), and "Read it again" asks again.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), READ_TIMEOUT_MS);
  try {
    const res = await Promise.race([
      fetch(url, { headers: authHeaders(token), signal: ctl.signal }),
      new Promise<never>((_, reject) => ctl.signal.addEventListener("abort", () => reject(new Error("timeout")))),
    ]);
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { phase: "ready", body: data as T, at: Date.now() };
    return { phase: "failed", status: res.status, error: refusal(data, "") };
  } catch {
    return { phase: "failed", status: 0, error: "" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One answer shared by every part that asks within a few seconds: the Nest's View and its Rail read the same record,
 * and the server is asked once. A reload asks again.
 */
const SHARED_MS = 4000;
const shared = new Map<string, { at: number; answer: Promise<Read<unknown>> }>();
function sharedJson<T>(url: string, token: string, fresh: boolean): Promise<Read<T>> {
  const key = `${url} ${token}`; // in memory only, never shown or logged
  const hit = shared.get(key);
  if (!fresh && hit && Date.now() - hit.at < SHARED_MS) return hit.answer as Promise<Read<T>>;
  const answer = getJson<T>(url, token);
  shared.set(key, { at: Date.now(), answer });
  return answer;
}
/** For tests: forget every shared answer. */
export function forgetSharedReads(): void {
  shared.clear();
}

function useRead<T>(url: string, token: string): [Read<T>, () => void] {
  const [state, setState] = useState<Read<T>>({ phase: "loading" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ phase: "loading" });
    void sharedJson<T>(url, token, round > 0).then((r) => {
      if (live) setState(r);
    });
    return () => {
      live = false;
    };
  }, [url, token, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return [state, reload];
}

// ── The answers, as the routes give them today ─────────────────────────────────

export type ActionState = "done" | "refused" | "asked" | "undone";
export interface AgentAction {
  id: string;
  tokenId: string;
  actorUserId: string;
  scope: string;
  tool: string;
  method: string | null;
  path: string | null;
  subjectUserId: string | null;
  subjectName?: string | null;
  state: ActionState;
  createdAt: string;
  undoneAt: string | null;
  undoneByUserId: string | null;
}
export interface ApprovedWrite {
  writeKey: string;
  at: string;
  what: string;
  target: string | null;
  approvedBy: string | null;
  approvalNote: string | null;
  text: string;
}
export interface PlayerRow {
  id: string;
  name: string;
  role?: string;
  adminVia?: string[];
}
export interface AuditRow {
  id: number | string;
  at: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
}
export interface FullAccess {
  on: boolean;
  roleId: string | null;
  roleName: string | null;
  setBy: string | null;
  setAt: string | null;
  readsOpen: boolean;
  floor?: string[];
}
export interface PathEntry {
  method: string;
  path: string;
  confirm: "agent" | "person";
  label: string;
}
export interface AgentPaths {
  document: { paths: PathEntry[] };
  shipped: { paths: PathEntry[] };
  edited: boolean;
  alwaysAPerson: Array<{ key: string; words: string }>;
  leadApprovedWrites?: { on: boolean; routes?: Array<{ kind: string; method: string; path: string }> };
}
/** One of the signed-in person's own connectors, as Your agent lists it: never a value. */
export interface OwnConnector {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  live: boolean;
}

export const useActions = (token: string) => useRead<{ actions: AgentAction[] }>(`${API_BASE}/admin/agent-actions?limit=${ACTIONS_READ_LIMIT}`, token);
export const useApprovals = (token: string) => useRead<{ writes: ApprovedWrite[] }>(`${API_BASE}/admin/agent-approvals`, token);
/** A held stop on one agent account (shared/agentStop.ts): when, by whom, and the reason a person gave. */
export interface AgentStopRow {
  userId: string;
  at: string;
  by: string | null;
  reason: string | null;
}

export const useAgentAccounts = (token: string) => useRead<{ agents: string[]; stops?: AgentStopRow[] }>(`${API_BASE}/admin/agent-accounts`, token);
export const useFullAccess = (token: string) => useRead<FullAccess>(`${API_BASE}/admin/agent-accounts/full-access`, token);
export const useAgentPaths = (token: string) => useRead<AgentPaths>(`${API_BASE}/admin/agent-admin-paths`, token);
export const usePlayers = (token: string) => useRead<PlayerRow[]>(`${API_BASE}/admin/players`, token);
export const useAudit = (token: string) => useRead<AuditRow[]>(`${API_BASE}/admin/audit`, token);
export const useOwnConnectors = (token: string) => useRead<{ tokens: OwnConnector[] }>(`${API_BASE}/agent/tokens`, token);

/** A refusal: the person may not read this, as against a read that failed. */
export const isRefused = (r: Read<unknown>): boolean => r.phase === "failed" && (r.status === 401 || r.status === 403);

/**
 * "Stop it": A STOP THAT HOLDS (shared/agentStop.ts; PUT /api/admin/agent-accounts/:id/stop). It ends everything
 * "Sign out everywhere" ends (every session, agent key, inbox, own model key and calendar address), and until a person
 * lifts it the account gets no new key and cannot sign in.
 */
export async function stopAgent(token: string, userId: string, reason: string): Promise<{ ok: true; keysEnded: number } | { ok: false; said: string }> {
  try {
    const res = await fetch(`${API_BASE}/admin/agent-accounts/${encodeURIComponent(userId)}/stop`, { method: "PUT", headers: { ...authHeaders(token), "Content-Type": "application/json" }, body: JSON.stringify({ stop: true, reason }) });
    const data = (await res.json().catch(() => ({}))) as { tokensEnded?: unknown };
    if (!res.ok) return { ok: false, said: refusal(data, "") };
    return { ok: true, keysEnded: Number(data.tokensEnded ?? 0) || 0 };
  } catch {
    return { ok: false, said: "" };
  }
}

/** "Lift the stop": the same route, `stop: false`. The account may make a key and sign in again at once. */
export async function liftStop(token: string, userId: string): Promise<{ ok: true } | { ok: false; said: string }> {
  try {
    const res = await fetch(`${API_BASE}/admin/agent-accounts/${encodeURIComponent(userId)}/stop`, { method: "PUT", headers: { ...authHeaders(token), "Content-Type": "application/json" }, body: JSON.stringify({ stop: false }) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return res.ok ? { ok: true } : { ok: false, said: refusal(data, "") };
  } catch {
    return { ok: false, said: "" };
  }
}
