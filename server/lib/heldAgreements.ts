/**
 * THE AGREEMENTS A MEMBER HOLDS THEIR ROLES ON, and which one a role proposal is about. PURE.
 *
 * A proposal carries one set of terms for all its roles, and pay is counted once for each agreement (server/lib/moonRecap.ts).
 * So one proposal is about one agreement: its roles and its terms. "Keep my role as it is" used to start from every role
 * held with the newest agreement's terms laid over all of them, so somebody with two agreements asked for the pay and the
 * commitment of one of them twice, or of the wrong one (24 Dec 2026). The other roles go in a proposal of their own.
 */
import { canonicalJson } from "../../shared/canonicalJson";
import type { ProposalBody } from "../../shared/roleProposals";
import { parseSeatSettings, type SeatSettings } from "../../shared/seatSettings";
import type { StoredApplication } from "../repos/seatApplications";

export interface HeldAgreement {
  /** The adopted application these roles are held through. Null for roles somebody was seated in without one. */
  applicationId: string | null;
  roleIds: string[];
  /** Its terms as they were agreed, or null where there are none to read. */
  settings: SeatSettings | null;
}

const unique = (ids: readonly string[]): string[] => Array.from(new Set(ids));

/** The newest agreement first. Roles held without one come last, together: there are no terms between them to mix. */
export function heldAgreements(live: ReadonlyArray<{ orgRoleId: string; applicationId?: string | null }>, applications: readonly StoredApplication[]): HeldAgreement[] {
  const decided = (a: StoredApplication) => (a.decidedAt ?? a.createdAt).getTime();
  const out: HeldAgreement[] = [];
  for (const a of applications.filter((x) => x.status === "adopted").sort((x, y) => decided(y) - decided(x) || y.id.localeCompare(x.id))) {
    const roleIds = unique(live.filter((l) => l.applicationId === a.id).map((l) => l.orgRoleId));
    const parsed = parseSeatSettings(a.settings);
    if (roleIds.length) out.push({ applicationId: a.id, roleIds, settings: parsed.ok ? parsed.settings : null });
  }
  const through = new Set(out.flatMap((h) => h.roleIds));
  const bare = unique(live.map((l) => l.orgRoleId)).filter((id) => !through.has(id));
  if (bare.length) out.push({ applicationId: null, roleIds: bare, settings: { v: 1 } });
  return out;
}

/** The agreement the next proposal is about: the newest one with a role not asked for yet, and those roles of it. */
export function nextAgreement(held: readonly HeldAgreement[], asked: { has(roleId: string): boolean }): HeldAgreement | null {
  return held.map((h) => ({ ...h, roleIds: h.roleIds.filter((id) => !asked.has(id)) })).find((h) => h.roleIds.length > 0) ?? null;
}

/** Whether these terms are, word for word, the agreement's, carried into the season the draft is for. */
export function sameTerms(terms: SeatSettings, h: HeldAgreement, carry: (s: SeatSettings) => SeatSettings): boolean {
  return !!h.settings && canonicalJson(carry(h.settings)) === canonicalJson(terms);
}

/**
 * A DRAFT FROM BEFORE A PROPOSAL KEPT TO ONE AGREEMENT, put right. Its terms are a copy when they are word for word those
 * of an agreement its writer holds; where that is not the one agreement all its roles share, the draft goes back to one:
 * the agreement of the role whose words they have changed, else the newest not asked for. Nothing somebody typed is lost,
 * and the first screen names the roles that left it. Terms written by hand, a role they do not hold and a new role are all
 * signs that they put the draft together themselves: then it stays as it is.
 */
export function onOneAgreement(body: ProposalBody, held: readonly HeldAgreement[], asked: { has(roleId: string): boolean }, carry: (s: SeatSettings) => SeatSettings): ProposalBody {
  const parts = held.map((h) => ({ h, roles: body.roles.filter((r) => h.roleIds.includes(r.roleId)) })).filter((p) => p.roles.length > 0);
  const theirs = parts.reduce((n, p) => n + p.roles.length, 0);
  if (!body.roles.length || body.newRoles.length || theirs !== body.roles.length) return body;
  if (!held.some((h) => sameTerms(body.settings, h, carry))) return body;
  if (parts.length === 1 && sameTerms(body.settings, parts[0]!.h, carry)) return body;
  const changed = parts.filter((p) => p.roles.some((r) => Object.keys(r.words).length > 0));
  const keep = changed.length > 1 ? null : (changed[0] ?? parts.find((p) => p.roles.some((r) => !asked.has(r.roleId))) ?? parts[0]!);
  return keep?.h.settings ? { ...body, roles: keep.roles, settings: carry(keep.h.settings) } : body;
}
