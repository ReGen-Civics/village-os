/**
 * The one read build 3 needs from the calls pipeline (drizzle/0028): a call's
 * suggested task with the recording it came from. Read only. The task's
 * status is written by its accept route in server/index.ts, never here.
 */
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./memberTasks";

export interface CallTaskForOffer {
  id: string;
  description: string;
  quote: string;
  roleId: string | null;
  status: string;
  recordingId: string | null;
  recordingTitle: string | null;
  /** When the recording was added: the call's day, read in the village's zone by the caller. */
  recordedAt: Date | null;
}

export async function callTaskForOffer(db: Queryable, id: string): Promise<CallTaskForOffer | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT t.`id`, t.`description`, t.`quote`, t.`role_id`, t.`status`, r.`id` AS `recording_id`, r.`title` AS `recording_title`, r.`created_at` AS `recorded_at` " +
      "FROM `call_tasks` t LEFT JOIN `call_syntheses` s ON s.`id` = t.`synthesis_id` LEFT JOIN `recordings` r ON r.`id` = s.`recording_id` WHERE t.`id` = ? LIMIT 1",
    [id],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    description: String(r.description ?? ""),
    quote: String(r.quote ?? ""),
    roleId: r.role_id == null || String(r.role_id) === "" ? null : String(r.role_id),
    status: String(r.status),
    recordingId: r.recording_id == null ? null : String(r.recording_id),
    recordingTitle: r.recording_title == null ? null : String(r.recording_title),
    recordedAt: r.recorded_at instanceof Date ? r.recorded_at : r.recorded_at ? new Date(String(r.recorded_at)) : null,
  };
}
