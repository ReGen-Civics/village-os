/**
 * THE APPLICANTS SPREADSHEET'S DOOR (the lead, 2 Dec 2026; shared/applicantsExport.ts says what is in it).
 *
 *   GET /api/admin/applicants-export          the file, text/csv; ?role=<id> for one role's proposals and applications
 *   GET /api/admin/applicants-export/roles    the roles a proposal names, the Comms Tower's applicant choices
 *
 * WHO: admins and founders, the gate the submissions export uses (`isAdmin`), and only a person. An agent never reads
 * it: an agent account is refused `agent_account`, and a request through the connector or an agent token
 * `person_only`, before anything is read. The applicant doors' guard stands on this prefix too
 * (server/lib/applicantDoorGuard.ts).
 *
 * Each download writes one admin audit event: who, when, the role filter and the row count. Never an address.
 */
import type { Express } from "express";
import type { Pool } from "mysql2/promise";
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard } from "../lib/applicantDoorGuard";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { recordEvent } from "../lib/events";
import { listOrgRoles } from "../lib/orgChart";
import { isAgentAccount } from "../repos/agentAccounts";
import { stageFactsOf } from "../repos/applicationReview";
import { accountsForExport, joiningFormsForExport, proposalsForExport, seatApplicationsForExport } from "../repos/applicantsExport";
import { usersRepo } from "../repos/users";
import { isAcceptedMember } from "../lib/applicantAccount";
import { isExampleUser } from "../lib/examples";
import { isTombstone } from "../lib/oauthAccounts";
import { STATUS_WORDS } from "../../shared/seatApplications";
import { letterApplicants, roleNamesOf } from "../repos/letterApplicants";
import { contactsWithLettersYes } from "../repos/commsLetters";
import { stageAt } from "../../shared/applicationStageTiming";
import { emailKeyOf } from "../../shared/comms/address";
import { formKindWords } from "../../shared/formsWaiting";
import { applicantsCsv, exportFileName, exportRoleOf, joiningStepWords, stageWords, type ApplicantExportRow } from "../../shared/applicantsExport";

export interface ApplicantsExportDeps {
  getPool(): Pool;
  authedUser(req: any): Promise<any | null>;
  isAdmin(req: any): Promise<boolean>;
  now?: () => Date;
}

export const APPLICANTS_EXPORT_PATH = APPLICANT_DOOR_PREFIXES.applicantsExport[0];

export const APPLICANTS_EXPORT_WORDS = {
  personOnly: "The applicants list is downloaded by a person, never an agent.",
  agentAccount: "An agent account reads no application.",
  notAdmin: "The applicants list is for admins and founders.",
  role: "Choose one of the roles offered.",
} as const;

const day = (d: Date | null) => (d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "");
const tombstone = (email: string) => email.toLowerCase().endsWith("@anonymized.invalid");

/**
 * Every row, in arrival order: outside proposals, members' applications and joining forms together. `roleId` keeps
 * one role's proposals and applications, and no form.
 *
 * An outside proposal the village accepted writes a member's application for its roles (server/lib/openProposalDecide.ts
 * `placeOnRoles`), with no column linking the two. So a member's application for roles the same person's accepted
 * proposal already names is that proposal's placement, and is left out: one row per person per proposal.
 */
export async function applicantRows(pool: Pool, roleId: string | null, now: Date): Promise<ApplicantExportRow[]> {
  const [proposals, seatApps, roles, yes] = await Promise.all([proposalsForExport(pool), seatApplicationsForExport(pool), listOrgRoles(pool), contactsWithLettersYes(pool)]);
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const lettersYes = new Set(yes.map((c) => c.emailKey));
  const people = usersRepo(pool);
  const memberByKey = new Map<string, boolean>();
  /** Whether this address is an accepted member of the village now; never an example or a tombstone. */
  const memberOf = async (email: string): Promise<boolean> => {
    const key = emailKeyOf(email);
    const known = memberByKey.get(key);
    if (known !== undefined) return known;
    const m: any = await people.byEmail(email).catch(() => null);
    const member = !!m && !isExampleUser(m) && !isTombstone({ email: String(m.email ?? "") }) && (await isAcceptedMember(m, pool).catch(() => false));
    memberByKey.set(key, member);
    return member;
  };
  const named = (ids: readonly string[]) => ids.map((id) => roleById.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
  const out: Array<{ at: number; row: ApplicantExportRow }> = [];
  const push = (at: Date | null, row: ApplicantExportRow) => out.push({ at: at && !Number.isNaN(at.getTime()) ? at.getTime() : 0, row });

  const placed = new Map<string, Set<string>>();
  for (const p of proposals) {
    if (p.status === "adopted") {
      const key = emailKeyOf(p.email);
      const roleSet = placed.get(key) ?? new Set<string>();
      for (const id of p.roleIds) roleSet.add(id);
      placed.set(key, roleSet);
    }
    if (roleId && !p.roleIds.includes(roleId)) continue;
    const rs = named(p.roleIds);
    let stage: string;
    if (p.status === "adopted") stage = stageWords("start");
    else if (p.status === "declined" || p.status === "withdrawn") stage = stageWords(p.status);
    else {
      const facts = await stageFactsOf(pool, p.id).catch(() => null);
      stage = stageWords(facts ? stageAt(facts, now.getTime()) : "received");
    }
    push(p.createdAt, {
      name: p.name,
      email: p.email,
      proposedFor: rs.map((r) => r.name).join("; "),
      kind: rs.some((r) => r.futureVenture === true) ? "venture" : "role",
      stage,
      proposedOn: day(p.createdAt),
      letters: lettersYes.has(emailKeyOf(p.email)),
      alreadyMember: await memberOf(p.email),
    });
  }

  for (const a of seatApps) {
    if (a.agent || !a.email || tombstone(a.email)) continue;
    if (roleId && !a.roleIds.includes(roleId)) continue;
    const fromProposal = placed.get(emailKeyOf(a.email));
    if (fromProposal && a.roleIds.length > 0 && a.roleIds.every((id) => fromProposal.has(id))) continue;
    const rs = named(a.roleIds);
    push(a.createdAt, {
      name: a.name,
      email: a.email,
      proposedFor: rs.map((r) => r.name).join("; "),
      kind: rs.some((r) => r.futureVenture === true) ? "venture" : "role",
      stage: (STATUS_WORDS as Record<string, string>)[a.status] ?? a.status,
      proposedOn: day(a.createdAt),
      letters: lettersYes.has(emailKeyOf(a.email)),
      alreadyMember: await memberOf(a.email),
    });
  }

  if (!roleId) {
    const forms = await joiningFormsForExport(pool);
    const accounts = await accountsForExport(pool, Array.from(new Set(forms.map((f) => f.userId).filter((x): x is string => !!x))));
    for (const f of forms) {
      const account = f.userId ? accounts.get(f.userId) : undefined;
      if (account?.agent) continue;
      const given = typeof f.data.email === "string" ? f.data.email.trim() : "";
      const email = given || account?.email || "";
      if (!email || tombstone(email)) continue;
      const name = typeof f.data.name === "string" && f.data.name.trim() ? f.data.name.trim() : (f.userName ?? "");
      push(f.submittedAt, {
        name,
        email,
        proposedFor: formKindWords(f.type),
        kind: "joining form",
        stage: joiningStepWords(f.status),
        proposedOn: day(f.submittedAt),
        letters: lettersYes.has(emailKeyOf(email)),
        alreadyMember: await memberOf(email),
      });
    }
  }
  // Arrival order across all three, stable within the same moment. Nothing else orders anybody.
  return out
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => a.at - b.at || a.i - b.i)
    .map((x) => x.row);
}

export function register(app: Express, deps: ApplicantsExportDeps): void {
  app.use(APPLICANTS_EXPORT_PATH, applicantDoorGuard(deps));

  /** A person, an admin or a founder, never an agent: the user, or null with the refusal already sent. */
  const admitted = async (req: any, res: any): Promise<{ id: string } | null> => {
    if (cameThroughAnAgent(req)) {
      res.status(403).json({ error: "person_only", message: APPLICANTS_EXPORT_WORDS.personOnly });
      return null;
    }
    const user = await deps.authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    if (await isAgentAccount(deps.getPool(), String(user.id)).catch(() => true)) {
      res.status(403).json({ error: "agent_account", message: APPLICANTS_EXPORT_WORDS.agentAccount });
      return null;
    }
    if (!(await deps.isAdmin(req))) {
      res.status(403).json({ error: "not_admin", message: APPLICANTS_EXPORT_WORDS.notAdmin });
      return null;
    }
    return { id: String(user.id) };
  };

  app.get("/api/admin/applicants-export/roles", async (req, res) => {
    if (!(await admitted(req, res))) return;
    const pool = deps.getPool();
    const ids = Array.from(new Set((await letterApplicants(pool)).flatMap((a) => a.roleIds)));
    const names = await roleNamesOf(pool, ids);
    const roles = Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    res.set("Cache-Control", "private, no-store").json({ roles });
  });

  app.get("/api/admin/applicants-export", async (req, res) => {
    const who = await admitted(req, res);
    if (!who) return;
    const filter = exportRoleOf(req.query?.role);
    if (!filter) return res.status(400).json({ error: "role", message: APPLICANTS_EXPORT_WORDS.role });
    const pool = deps.getPool();
    const now = deps.now?.() ?? new Date();
    const rows = await applicantRows(pool, filter.roleId, now);
    await recordEvent(pool, {
      kind: "audit",
      text: `Applicants list downloaded: ${rows.length} row(s), ${filter.roleId ? `one role (${filter.roleId})` : "every role and joining form"}.`,
      actorUserId: who.id,
      actorKind: "human",
      entityType: "applicants_export",
      entityRef: filter.roleId ?? "all",
      audience: "admin",
    });
    res.set("Cache-Control", "private, no-store");
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${exportFileName(now)}"`);
    res.send(applicantsCsv(rows));
  });
}
