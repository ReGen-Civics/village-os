/**
 * THE PEOPLE WHO PROPOSED FOR A ROLE, FOR A LETTER'S AUDIENCE (the lead, 1 Dec 2026). Read only: nothing here writes
 * an application.
 *
 * One row per proposal a letter may name: confirmed and waiting, adopted, or declined. Never one withdrawn, never one
 * whose address was not confirmed, never one anonymised (an erased applicant's proposal is anonymised, so it is never
 * listed), and never an agent's proposal, which its keeper made. In the order the proposals arrived: nothing here
 * ranks, scores or suggests anybody.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import type { ApplicantStage } from "../../shared/comms/letters";

export interface LetterApplicant {
  /** The proposal's reference (`op-...`). */
  ref: string;
  name: string;
  emailKey: string;
  roleIds: string[];
  stage: ApplicantStage;
}

const json = (v: unknown): Record<string, unknown> => {
  if (v && typeof v === "object") return v as Record<string, unknown>;
  if (typeof v !== "string") return {};
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** Where a proposal is: decided, shortlisted by the latest answer to the shortlist, or received. */
function stageOf(status: string, shortlist: unknown): ApplicantStage | null {
  if (status === "adopted") return "accepted";
  if (status === "declined") return "declined";
  if (status !== "confirmed") return null;
  return shortlist === "yes" ? "shortlisted" : "received";
}

/** Every proposal a letter may name, oldest first. */
export async function letterApplicants(pool: Pool): Promise<LetterApplicant[]> {
  const [rows] = await pool.query<RowDataPacket[]>( // module-review-ok: a read of the proposals a letter may name, never a write
    "SELECT p.id, p.name, p.email, p.status, p.body_json, " +
      "(SELECT JSON_UNQUOTE(JSON_EXTRACT(s.detail_json, '$.answer')) FROM application_steps s WHERE s.application_ref = p.id AND s.kind = 'shortlist' ORDER BY s.stamped_at DESC, s.id DESC LIMIT 1) AS shortlist " +
      "FROM open_role_proposals p WHERE p.status IN ('confirmed', 'adopted', 'declined') AND p.anonymised_at IS NULL AND p.email IS NOT NULL " +
      "ORDER BY p.created_at, p.id",
  );
  const out: LetterApplicant[] = [];
  for (const r of rows) {
    const body = json(r.body_json);
    if (body.agent || body.addressUnconfirmed) continue;
    const stage = stageOf(String(r.status), r.shortlist);
    const emailKey = emailKeyOf(String(r.email ?? ""));
    if (!stage || !emailKey) continue;
    const roles = Array.isArray(body.roles) ? body.roles : [];
    const roleIds = Array.from(new Set(roles.map((x) => (x && typeof x === "object" ? String((x as { roleId?: unknown }).roleId ?? "") : "")).filter(Boolean)));
    out.push({ ref: String(r.id), name: String(r.name ?? "").trim(), emailKey, roleIds, stage });
  }
  return out;
}

/** The names of these roles by id, for an audience's label. A role no longer on the chart is left out. */
export async function roleNamesOf(pool: Pool, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id, name FROM org_roles WHERE id IN (?)", [[...ids]]); // module-review-ok: role names by id, a read
  return new Map(rows.map((r) => [String(r.id), String(r.name ?? "")]));
}
