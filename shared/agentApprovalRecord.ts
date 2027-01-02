/**
 * THE RECORD A LEAD-APPROVED WRITE LEAVES IN THE VILLAGE'S ORGANISATIONAL MEMORY.
 *
 * The lead, 11 Nov 2026: "ensure that agents are acting as people with their permission and agreement in Claude so
 * it's all recorded here in Claude and in Sera." Every write the connector makes under `agents.lead_approved_writes`
 * carries who approved it and their approval in their own words (shared/agentAdmin.ts, APPROVAL_FIELDS). The server
 * keeps one admin-only audit event per write and queues one of these for the memory service, through the outbox that
 * already carries a member's task feedback there (server/lib/memberTaskBridge.ts, `planSend`, kind
 * `decision_record`), retried with back-off by the `member-task-bridge` job.
 *
 * PRIVACY. The record says what changed (field NAMES, never values), which role, draft or variable it reached, who
 * approved it, their approval note with emails and phone numbers stripped, and when. It never carries a member id,
 * the member a seating names, or any value the write set. Pure: the payload is shaped here and nowhere else.
 */
import { stripContact } from "./memberTaskFeedback";

/** The outbox kind these records travel under. */
export const APPROVAL_RECORD_KIND = "decision_record" as const;

/** The outbox key for one write: unique with the kind, so a second queueing of the same write is a no-op. */
export const approvalRecordKey = (writeKey: string): string => `agent-approval-${writeKey}`.slice(0, 64);

/** What is queued, as stored in the outbox row. */
export interface ApprovalRecordPayload {
  record: "agent_approval";
  writeKey: string;
  /** e.g. "Changed a role card's words". */
  what: string;
  /** The role, draft or variable, by id or key. */
  target: string | null;
  method: string;
  /** Field names only. */
  changed: string[];
  /** Who the agent SAYS approved it, and the agent's words for the approval: its claim, never verified. */
  approvedBy: string;
  approvalNote: string;
  /** The plain sentence written for the person who approved it; empty on a record made before it existed. */
  summary: string;
  /** ISO time the write was made. */
  at: string;
  /**
   * When the person who holds the agent pressed Yes in the app, null when nobody did. Absent on a record queued
   * before this field existed: the sender then reads it from the audit event (`confirmedInAppAt`). Never who.
   */
  confirmedInAppAt?: string | null;
}

/** The words the audit event carries once the holder pressed Yes in the app, and the ones it carries otherwise. */
export const CONFIRMED_IN_APP_MARK = "confirmed it in the app at";
export const NOT_CONFIRMED_IN_APP = "No person confirmed this in the app";

/**
 * When the holder pressed Yes, read back from the audit event's line, or null. The line quotes words the agent
 * typed, so the server's own "No person confirmed" always wins: an agent quoting the mark never makes a press.
 */
export function confirmedInAppAt(eventText: string): string | null {
  if (eventText.includes(NOT_CONFIRMED_IN_APP)) return null;
  return new RegExp(`${CONFIRMED_IN_APP_MARK} (\\d{4}-\\d\\d-\\d\\d[T ][\\d:.]*\\dZ?)`).exec(eventText)?.[1] ?? null;
}

/** Why the memory does not hold a record yet, as the page says it in plain words. */
export const MEMORY_REASONS = ["needs_access", "key_refused", "no_answer", "unreadable", "declined", "unknown"] as const;
export type MemoryReason = (typeof MEMORY_REASONS)[number];

/**
 * The connection may not use the tool a record needs: the memory does not list it for this connection, or lists it
 * and answers that its scope is too narrow. Trying again changes nothing until somebody gives fuller access.
 */
export const needsFullerAccess = (error: string): boolean =>
  /^the service does not offer /i.test(error) || /\b(full|insufficient)[-_ ]scope\b|\bscope\b.{0,40}\b(only|required|not allow)/i.test(error);

/** The stored `last_error` (server/lib/memberTaskBridge.ts writes it) as one of the reasons above. */
export function memoryReasonOf(error: string | null): MemoryReason | null {
  if (!error) return null;
  if (needsFullerAccess(error)) return "needs_access";
  if (/^refused: the service answered 40[13]\b/.test(error)) return "key_refused";
  if (/^(refused|no-session): /.test(error)) return "no_answer";
  if (/^unreadable: /.test(error)) return "unreadable";
  if (/^vendor-error: /.test(error)) return "declined";
  return "unknown";
}

export function approvalRecordPayload(a: {
  writeKey: string;
  what: string;
  target: string | null;
  method: string;
  changed: readonly string[];
  approvedBy: string;
  approvalNote: string;
  summary?: string;
  at: Date;
  confirmedInAppAt: string | null;
}): ApprovalRecordPayload {
  return {
    record: "agent_approval",
    writeKey: a.writeKey,
    what: a.what.slice(0, 160),
    target: a.target ? a.target.slice(0, 120) : null,
    method: a.method.slice(0, 8),
    changed: a.changed.slice(0, 40).map((k) => String(k).slice(0, 80)),
    approvedBy: stripContact(a.approvedBy).slice(0, 120),
    approvalNote: stripContact(a.approvalNote),
    summary: stripContact(a.summary ?? "").slice(0, 400),
    at: a.at.toISOString(),
    confirmedInAppAt: a.confirmedInAppAt,
  };
}

/** Read a stored payload back, or null when it is not one of these. */
export function readApprovalRecordPayload(raw: unknown): ApprovalRecordPayload | null {
  const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!p || p.record !== "agent_approval" || typeof p.writeKey !== "string") return null;
  return {
    record: "agent_approval",
    writeKey: p.writeKey,
    what: String(p.what ?? ""),
    target: typeof p.target === "string" ? p.target : null,
    method: String(p.method ?? ""),
    changed: Array.isArray(p.changed) ? p.changed.map(String) : [],
    approvedBy: String(p.approvedBy ?? ""),
    approvalNote: String(p.approvalNote ?? ""),
    summary: String(p.summary ?? ""),
    at: String(p.at ?? ""),
    ...(p.confirmedInAppAt === null || typeof p.confirmedInAppAt === "string" ? { confirmedInAppAt: p.confirmedInAppAt } : {}),
  };
}

/**
 * The memory service's `save_document` arguments for one record: a short Governance record kept whole, put forward
 * by the person who approved it. Left as a draft there; publishing in the memory is a person's act.
 */
export function approvalRecordDocument(p: ApprovalRecordPayload): { args: Record<string, unknown>; minimal: Record<string, unknown> } {
  const where = p.target ? ` (${p.target})` : "";
  const pressed = p.confirmedInAppAt;
  const title = `Agent change, ${pressed ? "confirmed by a person in the app" : "approval as the agent states it"}: ${p.what}${where}`.slice(0, 200);
  const said = pressed
    ? `The person who holds the agent confirmed it in the app at ${pressed}.`
    : pressed === null
      ? `${NOT_CONFIRMED_IN_APP}.`
      : "The village's own audit record says whether a person confirmed it in the app.";
  const keyPoints = [
    `What: ${p.what}${where}`,
    p.changed.length ? `Fields: ${p.changed.join(", ")}` : null,
    `The agent says ${p.approvedBy} approved it. ${said}`,
    p.summary ? `Summary: ${p.summary}` : null,
    `Approval, in the agent's words: ${p.approvalNote}`,
    `When: ${p.at}`,
    `Made by: the village connector, acting as the person who connected it`,
    `Record: ${p.writeKey}`,
  ]
    .filter(Boolean)
    .join("\n");
  const args = {
    title,
    summary: `${p.what}${where}, made through the village connector, which says ${p.approvedBy} approved it.${pressed ? ` ${said}` : ""}`,
    key_points: keyPoints,
    category: "Governance",
    // The agent asserts this record (audit, 15 Nov 2026); a press in the app is stated in its key points.
    asserted_by: "the village connector",
    source_date: p.at.slice(0, 10),
  };
  return { args, minimal: { title, key_points: keyPoints } };
}
