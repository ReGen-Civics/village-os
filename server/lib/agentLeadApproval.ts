/**
 * THE SERVER HALF OF THE LEAD-APPROVED WRITES (shared/agentAdmin.ts, LEAD_APPROVED_WRITES).
 *
 * The lead's ruling of 10 and 11 November 2026, binding: "I want you to extend agent powers to be able to make
 * these changes - they're text changes and I'm still approving them here." And on seating: "they should be
 * seated already and this is again one of those powers our connector should have. Especially when I'm giving the
 * approval in chat here - this is the 'human decides' when I give the comment or approval in a prompt here."
 *
 * Two things live here, and the decision itself does not: `leadApprovedBodyProblem` in shared/agentAdmin.ts is
 * pure and decides. This file only reads the facts it needs and leaves the record.
 *
 *   `readLeadSeatFacts`  what a seat carries: every capability on its linked power groups, and whether one of
 *                        them opens the admin panel. Read fresh at both calls of the two-call write.
 *   `recordLeadApproval` for EVERY lead-approved write, BEFORE it is dispatched: one admin-audience event saying
 *                        who the agent says approved it, quoting the agent's words, keyed on the spent confirm token.
 *   `settleLeadApproval` after the route answered: for a seating one notice to every admin and founder, and one
 *                        record queued for the organisational memory; or, when the route refused, an event saying so.
 *   `recentApprovedWrites` the events read back with the memory outbox's status, for Admin, Players, Agents.
 */
import type { NoticeWordsRef } from "../../shared/noticeKeys";
import type { Pool } from "mysql2/promise";
import { leadApprovalSubject, type LeadApprovalSubject, type LeadApprovedKind, type LeadSeatFacts } from "../../shared/agentAdmin";
import { APPROVAL_RECORD_KIND, approvalRecordKey, approvalRecordPayload, CONFIRMED_IN_APP_MARK, confirmedInAppAt, memoryReasonOf, NOT_CONFIRMED_IN_APP, readApprovalRecordPayload, type ApprovalRecordPayload, type MemoryReason } from "../../shared/agentApprovalRecord";
import { enqueue, OUTBOX_MAX_TRIES, type OutboxKind } from "../repos/memberTaskFeedback";
import { APPROVAL_EVENT_ENTITY, APPROVAL_REFUSED_ENTITY, approvalEventExists, approvalOutboxRows, recentApprovalEvents } from "../repos/agentApprovals";
import { listSeatGroupLinks, liveSeatingHeader, seatHeader } from "../repos/seatPowerGroups";
import { recordEvent } from "./events";

/** A power group as the roles plane holds it, the two fields read here. */
export interface PowerGroupFacts {
  id: string;
  capabilities?: unknown;
  grantsAdmin?: unknown;
}

/** The seat a seating names (by role id) or an unseating names (by seating id), with what it carries. */
export async function readLeadSeatFacts(
  pool: Pool,
  groups: () => readonly PowerGroupFacts[],
  target: { roleId: string } | { seatingId: string },
): Promise<LeadSeatFacts> {
  const none: LeadSeatFacts = { found: false, isExample: false, capabilities: [], grantsAdmin: false };
  let roleId: string;
  let seating: Awaited<ReturnType<typeof liveSeatingHeader>> = null;
  if ("seatingId" in target) {
    seating = await liveSeatingHeader(pool, target.seatingId);
    if (!seating) return none;
    roleId = seating.orgRoleId;
  } else {
    roleId = target.roleId;
  }
  const seat = await seatHeader(pool, roleId);
  if (!seat) return none;
  const linked = (await listSeatGroupLinks(pool)).filter((l) => l.orgRoleId === seat.id).map((l) => l.roleId);
  const byId = new Map(groups().map((g) => [String(g.id), g]));
  const capabilities = new Set<string>();
  let grantsAdmin = false;
  for (const id of linked) {
    const g = byId.get(id);
    // A link to a group that cannot be read is treated as carrying the most, which is the safe direction.
    if (!g) {
      grantsAdmin = true;
      continue;
    }
    for (const c of Array.isArray(g.capabilities) ? g.capabilities : []) capabilities.add(String(c));
    if (g.grantsAdmin === true) grantsAdmin = true;
  }
  return {
    found: true,
    roleId: seat.id,
    isExample: seat.isExample || !!seating?.isExample,
    capabilities: Array.from(capabilities),
    grantsAdmin,
    ...(seating ? { seatingIsAgent: seating.isAgent, seatingUserId: seating.userId } : {}),
  };
}

export interface LeadApprovalRecord {
  kind: LeadApprovedKind;
  roleId: string | null;
  path: string;
  method?: string;
  /** What changed, said without member data (shared/agentAdmin.ts, `leadApprovalSubject`). */
  subject?: LeadApprovalSubject;
  approvedBy: string;
  approvalNote: string;
  /** The plain sentence the connector's caller wrote for the person (admin_request's `summary`). */
  summary?: string;
  /** One key per write: derived from the spent confirm token. */
  writeKey: string;
  /** Who pressed Yes in the app, and when, when the write waited for it (shared/agentWriteConfirm.ts). */
  confirmed?: { userId: string; at: string; id?: string };
}

/** The outbox writer, a seam so a test can make the memory side fail. */
export type QueueRecord = (key: string, payload: ApprovalRecordPayload) => Promise<void>;

/** The default: the outbox the member-task bridge drains to the memory service, every 15 minutes, with back-off. */
export const queueToMemory = (pool: Pool): QueueRecord => (key, payload) =>
  enqueue(pool, null, key, APPROVAL_RECORD_KIND as OutboxKind, payload as unknown as Record<string, unknown>);

/**
 * THE APPROVAL IS THE AGENT'S CLAIM, AND IS RECORDED AS ONE (audit, 15 Nov 2026). `approvedBy` and `approvalNote`
 * are typed by the agent, and the confirm token is minted and spent by the same agent, so nothing here shows that a
 * person approved anything. Every line this file writes says "the agent says X approved", never "approved by X".
 * The lasting fix is a person confirming the change in the app; until then the record must not read as verified.
 */
export const AGENT_SAYS = {
  audit: (what: string, by: string, note: string) => `${what}. The agent says ${by} approved it: "${note}". ${NOT_CONFIRMED_IN_APP}`,
  /** The same, once the holder pressed Yes in the app (shared/agentWriteConfirm.ts): the press is a fact, the approval still the agent's statement. */
  confirmed: (what: string, by: string, note: string, holderId: string, at: string) =>
    `${what}. The agent says ${by} approved it: "${note}". The person who holds the agent (${holderId}) ${CONFIRMED_IN_APP_MARK} ${at}`,
  notice: (act: string, role: string, by: string) => `Our agent ${act} in ${role}. It says ${by} approved`,
  refused: (what: string) => `${what}: the admin path refused it, so nothing was written`,
} as const;

/**
 * STEP ONE, BEFORE THE WRITE IS DISPATCHED (audit, 15 Nov 2026): one admin-audience audit event (entity
 * `agent_approval`, ref = the write's key), naming the agent as the actor and quoting what it says was approved.
 * Skipped when that key's event is already stored, so a retry is a no-op. It THROWS when the event cannot be
 * stored, and the caller then dispatches nothing: an approved write never runs without its record.
 *
 * The key is the spent confirm token's, and the token is spendable once (`createConfirmSpendBook`), so two calls
 * never race for one key in a process. health_events carries no unique key to lean on, and a migration is not this
 * change's to make, so the read-then-insert stays.
 */
export async function recordLeadApproval(
  deps: { pool: Pool; agentUserId: string; tokenPrefix: string },
  a: LeadApprovalRecord,
): Promise<void> {
  const subject = a.subject ?? leadApprovalSubject(a.kind, a.path, {}, a.roleId);
  const where = subject.target ? ` (${subject.target})` : "";
  if (await approvalEventExists(deps.pool, a.writeKey)) return;
  // The approval can name people, so the line is admin-audience, and it names the agent as the actor.
  await recordEvent(deps.pool, {
    kind: "audit",
    text: `connector (${deps.tokenPrefix}...): ${a.confirmed ? AGENT_SAYS.confirmed(`${subject.what}${where}`, a.approvedBy, a.approvalNote.slice(0, 1000), a.confirmed.userId, a.confirmed.at) : AGENT_SAYS.audit(`${subject.what}${where}`, a.approvedBy, a.approvalNote.slice(0, 1000))}${a.summary ? `. Summary given: "${a.summary.slice(0, 400)}"` : ""}${a.confirmed?.id ? `. Yes card ${a.confirmed.id.slice(0, 40)}` : ""}`,
    actorUserId: deps.agentUserId,
    actorKind: "agent",
    entityType: APPROVAL_EVENT_ENTITY,
    entityRef: a.writeKey,
    audience: "admin",
  });
}

/**
 * STEP TWO, AFTER THE ROUTE ANSWERED. Written: for a seating or unseating one notice to every admin and founder on a
 * stable key, and one record queued for the village's organisational memory (shared/agentApprovalRecord.ts), INSERT
 * IGNORE on the same key. Queue-and-forget: a failure is logged, and the outbox's own job retries a queued record
 * until the memory confirms it holds it. Refused: one more admin event says so, and the recent list leaves it out.
 * Never throws: the record that has to exist was stored before the write.
 */
export async function settleLeadApproval(
  deps: {
    pool: Pool;
    agentUserId: string;
    tokenPrefix: string;
    notifyAdmins: (type: string, title: string, dedupeKey: string, link?: string, except?: readonly string[], about?: { words?: NoticeWordsRef | null }) => Promise<void>;
    queue?: QueueRecord;
    now?: () => Date;
  },
  a: LeadApprovalRecord,
  outcome: "written" | "refused",
): Promise<void> {
  const subject = a.subject ?? leadApprovalSubject(a.kind, a.path, {}, a.roleId);
  try {
    if (outcome === "refused") {
      await recordEvent(deps.pool, {
        kind: "audit",
        text: `connector (${deps.tokenPrefix}...): ${AGENT_SAYS.refused(subject.what)}`,
        actorUserId: deps.agentUserId,
        actorKind: "agent",
        entityType: APPROVAL_REFUSED_ENTITY,
        entityRef: a.writeKey,
        audience: "admin",
      });
      return;
    }
    if (a.kind === "seat" || a.kind === "unseat") {
      const act = a.kind === "seat" ? "seated a person" : "ended a seating";
      await deps.notifyAdmins("governance", AGENT_SAYS.notice(act, a.roleId ?? "a role", a.approvedBy.slice(0, 80)), `agent-lead-${a.kind}:${a.writeKey}`, "/admin");
    }
  } catch (err) {
    console.error("[agent-approval] what follows an approved write did not finish (its audit event stands)", err);
    if (outcome === "refused") return;
  }
  const payload = approvalRecordPayload({
    writeKey: a.writeKey,
    what: subject.what,
    target: subject.target,
    method: a.method ?? "",
    changed: subject.changed,
    approvedBy: a.approvedBy,
    approvalNote: a.approvalNote,
    summary: a.summary,
    at: (deps.now ?? (() => new Date()))(),
    confirmedInAppAt: a.confirmed?.at ?? null,
  });
  try {
    await (deps.queue ?? queueToMemory(deps.pool))(approvalRecordKey(a.writeKey), payload);
  } catch (err) {
    console.error("[agent-approval] could not queue the memory record (the write and its audit event stand)", err);
  }
}

/** One approved write as Admin, Players, Agents lists it. */
export interface ApprovedWriteItem {
  writeKey: string;
  at: string;
  what: string;
  target: string | null;
  /** Who the AGENT says approved it, in its own words: its statement, never verified by itself. */
  approvedBy: string | null;
  /** Whether the person who holds the agent pressed Yes in the app for this write (shared/agentWriteConfirm.ts). */
  confirmedInApp: boolean;
  approvalNote: string | null;
  /** The event's own line, for a write whose memory record is gone or was never queued. */
  text: string;
  /**
   * Where the memory record is: sent (the memory confirmed it), waiting, failed (still trying, next at `memoryNextAt`),
   * blocked (the connection may not save it; no try is spent), stopped (the tries are used up), held, dropped, or none queued.
   */
  memory: "sent" | "waiting" | "failed" | "blocked" | "stopped" | "held" | "dropped" | "none";
  /** What the service answered, as stored. */
  memoryError: string | null;
  memoryReason: MemoryReason | null;
  memoryNextAt: string | null;
}

/** The recent approved writes, read from the audit events, with what the memory outbox says about each. */
export async function recentApprovedWrites(pool: Pool, limit = 50): Promise<ApprovedWriteItem[]> {
  const events = await recentApprovalEvents(pool, limit);
  const rows = await approvalOutboxRows(pool, APPROVAL_RECORD_KIND, events.map((e) => approvalRecordKey(e.writeKey)));
  return events.map((e) => {
    const row = rows.get(approvalRecordKey(e.writeKey)) ?? null;
    const p = row ? readApprovalRecordPayload(row.payload) : null;
    const memory: ApprovedWriteItem["memory"] = !row
      ? "none"
      : row.status === "sent"
        ? "sent"
        : row.status === "queued"
          ? "waiting"
          : row.status === "failed" && row.attempts >= OUTBOX_MAX_TRIES
            ? "stopped"
            : row.status === "failed" && memoryReasonOf(row.lastError) === "needs_access"
              ? "blocked"
              : row.status === "failed" || row.status === "held" || row.status === "dropped"
            ? row.status
            : "waiting";
    return {
      writeKey: e.writeKey,
      at: e.at,
      what: p?.what ?? "",
      target: p?.target ?? null,
      approvedBy: p?.approvedBy ?? null,
      approvalNote: p?.approvalNote ?? null,
      text: e.text,
      confirmedInApp: confirmedInAppAt(e.text) !== null,
      memory,
      memoryError: row?.lastError ?? null,
      memoryReason: memoryReasonOf(row?.lastError ?? null),
      memoryNextAt: row && (memory === "failed" || memory === "blocked") ? row.nextAt : null,
    };
  });
}
