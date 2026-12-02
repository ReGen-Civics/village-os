/**
 * THE READS BEHIND THE APPLICANTS SPREADSHEET (shared/applicantsExport.ts says what and why). Read only: nothing here
 * writes an application, a form or an answer.
 *
 * Proposals: every one whose address was confirmed (waiting, accepted, declined or withdrawn), never an unconfirmed
 * one (nobody's address is listed because somebody typed it), never an anonymised one (an erased applicant is not
 * listed), never an agent's (its keeper made it). Joining forms: the Gate's Joining tab's own forms. Both oldest first.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { INBOUND_TYPES } from "../../shared/gateInbound";
import { listInbound, type InboundRow } from "./gateInbound";

export interface ProposalForExport {
  id: string;
  name: string;
  email: string;
  status: "confirmed" | "adopted" | "declined" | "withdrawn";
  roleIds: string[];
  createdAt: Date | null;
}

const json = (v: unknown): Record<string, unknown> => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v !== "string" || !v) return {};
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export async function proposalsForExport(pool: Pool): Promise<ProposalForExport[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, name, email, status, body_json, created_at FROM open_role_proposals " +
      "WHERE status IN ('confirmed', 'adopted', 'declined', 'withdrawn') AND anonymised_at IS NULL AND email IS NOT NULL ORDER BY created_at, id",
  );
  const out: ProposalForExport[] = [];
  for (const r of rows) {
    const body = json(r.body_json);
    if (body.agent || body.addressUnconfirmed) continue;
    const email = String(r.email ?? "").trim();
    if (!email) continue;
    const roles = Array.isArray(body.roles) ? body.roles : [];
    const roleIds = Array.from(new Set(roles.map((x) => (x && typeof x === "object" ? String((x as { roleId?: unknown }).roleId ?? "") : "")).filter(Boolean)));
    out.push({ id: String(r.id), name: String(r.name ?? "").trim(), email, status: r.status, roleIds, createdAt: r.created_at ? new Date(r.created_at) : null });
  }
  return out;
}

/** The Joining tab's forms, oldest first. */
export async function joiningFormsForExport(pool: Pool): Promise<InboundRow[]> {
  return listInbound(pool, INBOUND_TYPES.joining);
}

/** The address and agent flag of these accounts, for a form sent while signed in that carries no address of its own. */
export async function accountsForExport(pool: Pool, ids: readonly string[]): Promise<Map<string, { email: string; agent: boolean }>> {
  if (!ids.length) return new Map();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id, email, is_agent FROM users WHERE id IN (?)", [[...ids]]);
  return new Map(rows.map((r) => [String(r.id), { email: String(r.email ?? ""), agent: Number(r.is_agent) === 1 }]));
}

export interface SeatApplicationForExport {
  id: string;
  candidateUserId: string;
  name: string;
  email: string;
  agent: boolean;
  roleIds: string[];
  status: string;
  createdAt: Date | null;
}

/** Members' applications for roles, with their account's name and address, oldest first. */
export async function seatApplicationsForExport(pool: Pool): Promise<SeatApplicationForExport[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT sa.id, sa.candidate_user_id, sa.seat_ids, sa.status, sa.created_at, u.name, u.email, u.is_agent " +
      "FROM seat_applications sa JOIN users u ON u.id = sa.candidate_user_id ORDER BY sa.created_at, sa.id",
  );
  return rows.map((r) => {
    let ids: unknown = r.seat_ids;
    if (typeof ids === "string") {
      try {
        ids = JSON.parse(ids);
      } catch {
        ids = [];
      }
    }
    return {
      id: String(r.id),
      candidateUserId: String(r.candidate_user_id),
      name: String(r.name ?? "").trim(),
      email: String(r.email ?? "").trim(),
      agent: Number(r.is_agent) === 1,
      roleIds: Array.isArray(ids) ? Array.from(new Set(ids.map(String).filter(Boolean))) : [],
      status: String(r.status ?? ""),
      createdAt: r.created_at ? new Date(r.created_at) : null,
    };
  });
}
