/**
 * THE POWER-GROUP DOOR, read and remembered (the lead, 1 Dec 2026; shared/agentPowerDoor.ts holds the rule).
 *
 *   readPowerDoorFacts   the group a door write names (its name, powers, whether it opens the admin panel, whether it
 *                        is an example) and the person a holder write names (their name, whether they are an agent
 *                        account), read fresh at each call. A group that cannot be read answers null, and the door
 *                        then refuses: the safe direction.
 *   rememberPowerDoor    after the route made the write: one record queued for the village's organisational memory,
 *                        through the same outbox and payload the lead-approved writes use, carrying the lead's quoted
 *                        permission and the plain sentence the person pressed Yes on. Never throws.
 */
import type { Pool } from "mysql2/promise";
import { approvalRecordKey, approvalRecordPayload } from "../../shared/agentApprovalRecord";
import type { PowerDoorFacts } from "../../shared/agentPowerDoor";
import { isAgentAccount, namesOf } from "../repos/agentAccounts";
import { queueToMemory, type QueueRecord } from "./agentLeadApproval";

/** One power group as the roles store holds it. */
export interface PowerGroupRow {
  id?: unknown;
  name?: unknown;
  capabilities?: unknown;
  grantsAdmin?: unknown;
  isExample?: unknown;
}

export async function readPowerDoorFacts(
  pool: Pool,
  groups: () => readonly PowerGroupRow[],
  groupId: string,
  userId: string | null,
): Promise<PowerDoorFacts | null> {
  const row = groups().find((g) => String(g?.id ?? "") === groupId);
  const group: PowerDoorFacts["group"] = row
    ? {
        found: true,
        id: groupId,
        name: String(row.name ?? groupId),
        capabilities: Array.isArray(row.capabilities) ? row.capabilities.map(String) : [],
        grantsAdmin: row.grantsAdmin === true,
        isExample: row.isExample === true,
      }
    : { found: false, id: groupId, name: groupId, capabilities: [], grantsAdmin: false, isExample: false };
  if (userId === null) return { group };
  const names = await namesOf(pool, [userId]);
  const found = Object.prototype.hasOwnProperty.call(names, userId);
  return { group, person: { found, id: userId, name: found ? names[userId] || userId : userId, isAgent: found ? await isAgentAccount(pool, userId) : false } };
}

export async function rememberPowerDoor(
  pool: Pool,
  a: { writeKey: string; what: string; target: string; changed: string[]; approvedBy: string; approvalNote: string; summary: string; method: string; confirmedInAppAt?: string | null },
  queue: QueueRecord = queueToMemory(pool),
  now: () => Date = () => new Date(),
): Promise<void> {
  try {
    await queue(
      approvalRecordKey(a.writeKey),
      approvalRecordPayload({ writeKey: a.writeKey, what: a.what, target: a.target, method: a.method, changed: a.changed, approvedBy: a.approvedBy, approvalNote: a.approvalNote, summary: a.summary, at: now(), confirmedInAppAt: a.confirmedInAppAt ?? null }),
    );
  } catch (err) {
    console.error("[agent-power-door] could not queue the memory record (the write and its audit event stand)", err);
  }
}
