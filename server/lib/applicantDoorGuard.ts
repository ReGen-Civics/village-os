/**
 * THE APPLICANT DOORS' ONE GUARD (QA pass 3, 29 Nov 2026: S1 P3-5 and S2 P3-3).
 *
 * Two of Rye's rules, held at the door of every route that carries applicants' data or decides an applicant, for
 * outside applicants (`op-`) and members' applications (`sa-`) alike:
 *
 *   - "Actually 2 is no": an agent ACCOUNT (users.is_agent = 1) reads no application and acts on none, whatever title,
 *     power group or badge it holds, through any path, its own sign-in or a token. P3-5 found an agent account with an
 *     admin title reading the whole desk, Compare, letters and scorecards, because those doors asked only
 *     `intake.moderate`, which the title passes.
 *   - "Agents can read applications if their role tells them to and has the power": a person's OWN agent, through the
 *     connector (`x-village-connector`), may READ for its holder; every WRITE is a person's. P3-3 found a connector-marked
 *     request adopting and declining, once train 154 counted the welcoming role through the connector.
 *
 * Each module that registers these routes mounts this guard on its own path prefixes first (`app.use`), so its routes
 * are guarded whatever order the modules register in. The doors' own gates still decide everything else.
 *
 * ONE NAMED OPENING (`QUOTED_APPROVAL_WRITES`): the lead changed the second rule for two acts on 15 Dec 2026 (item 116:
 * "me telling you here is my permission, so if you get a confirmation from me here, you copy that over and use it to do
 * it directly - no need for a second confirmation"), and the lane's own person approved it on 16 Dec 2026 ("YEs to them
 * all you have permission to make a connector for these three"). A person's own agent may, through the connector, move
 * an application on and add notes to one conversation, and only when the call carries `approvedBy` and a non-empty
 * `approvalNote`: the person's confirmation quoted from the chat. The route's own gates still decide whether that person
 * could make the write themselves. Every other write through the connector stays refused, and an agent ACCOUNT still
 * reads and writes nothing.
 *
 * THE THIRD ACT (the lead, 24 Dec 2026: "You definitely need to be able to do this for me from my account when I give you
 * explicit permissions to do so!"): one applicant's letter, on the same quoted approval, through a door of its own
 * (server/routes/agentApplicantLetters.ts). The doors a person presses to write, reply and decline stay closed to agents. The same door takes a reply
 * to a form somebody sent (the lead, 26 Dec 2026), asked of the form's own two gates; the forms' own doors stay closed.
 */
import type { NextFunction, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import { cameThroughAnAgent } from "./adminUncapped";
import { isAgentAccount } from "../repos/agentAccounts";

/** Every path prefix that carries applicants' data or decides an applicant, by the module that serves it. */
export const APPLICANT_DOOR_PREFIXES = {
  openProposals: ["/api/admin/open-proposals"],
  proposalCompare: ["/api/admin/proposal-compare"],
  letterDrafts: ["/api/admin/letter-drafts"],
  openProposalDecide: ["/api/governance/open-proposals"],
  applicationReview: ["/api/governance/applications", "/api/governance/open-proposals"],
  applicantOnboarding: ["/api/governance/applications"],
  agentLetters: ["/api/governance/applications"],
  // waiting-on-me carries applicants' first names, seats and circles for whoever must decide (shared/waitingOnYou.ts);
  // the composed review of train 155 found an agent account seated in a role with org.seat reading it.
  seatApplications: ["/api/governance/role-applications", "/api/governance/waiting-on-me"],
  applicationCard: ["/api/governance/role-applications"],
  // People's votes and comments on the Gate's cards (Rye, 29 Nov 2026): an agent account gets none of them.
  gateCards: ["/api/admin/gate-cards"],
  // Every form a person sends, a signed Love Letter and an investor's interest among them (server/index.ts, mounted once
  // ahead of every submissions route, server/routes/submissionHandling.ts's included), and who may read the investor page.
  submissions: ["/api/admin/submissions"],
  investorAccess: ["/api/admin/investor-access"],
  // The applicants spreadsheet (the lead, 2 Dec 2026): names and addresses of everyone who applied.
  applicantsExport: ["/api/admin/applicants-export"],
} as const;

export const APPLICANT_DOOR_WORDS = {
  agentAccount: "An agent account reads no application and acts on none.",
  personOnly: "Deciding or writing about an applicant is a person's act, never their agent's.",
  notTheTeam: "Applications are read by the people who welcome newcomers, the admins and the founders.",
} as const;

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/** The only writes the connector may make on these doors, each by exact shape: an outside applicant's move, one conversation's notes, and one applicant's letter. */
export const QUOTED_APPROVAL_WRITES: readonly RegExp[] = [
  /^\/api\/governance\/applications\/op-[0-9a-f]{20}\/move-on$/,
  /^\/api\/governance\/applications\/op-[0-9a-f]{20}\/interviews\/[1-9][0-9]{0,9}\/notes$/,
  /^\/api\/governance\/applications\/(?:op-[0-9a-f]{20}|sub-[A-Za-z0-9_-]{4,58})\/agent-letter$/,
];

/** How long the quoted approval may be: who said it, and their words. */
export const QUOTED_APPROVAL_MAX = { by: 200, note: 1200 } as const;

/** The person's confirmation as a call carries it, or null when either part is missing, empty or too long. */
export function quotedApproval(body: unknown): { approvedBy: string; approvalNote: string } | null {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const by = typeof b.approvedBy === "string" ? b.approvedBy.trim() : "";
  const note = typeof b.approvalNote === "string" ? b.approvalNote.trim() : "";
  if (!by || !note || by.length > QUOTED_APPROVAL_MAX.by || note.length > QUOTED_APPROVAL_MAX.note) return null;
  return { approvedBy: by, approvalNote: note };
}

/** Whether this connector write is one of the opening's three, carrying the person's quoted approval. */
export function opensOnQuotedApproval(req: { method?: string; originalUrl?: string; url?: string; headers?: Record<string, unknown>; body?: unknown }): boolean {
  if (req.method !== "POST") return false;
  const path = String(req.originalUrl ?? req.url ?? "").split("?")[0] ?? "";
  if (!QUOTED_APPROVAL_WRITES.some((re) => re.test(path))) return false;
  if (!String(req.headers?.["content-type"] ?? "").startsWith("application/json")) return false;
  return quotedApproval(req.body) !== null;
}

/**
 * The refusal a door gives a SIGNED-IN person it does not let read applications: 403 with a sentence. The capability
 * gate's own default is 401 auth_required, which tells somebody who is signed in to sign in (applications drive,
 * 30 Nov 2026). Nobody signed in still gets that 401. Who may read is unchanged.
 */
export function notTheTeam(signedIn: boolean): { status: number; body: Record<string, unknown> } | undefined {
  return signedIn ? { status: 403, body: { error: "not_the_team", message: APPLICANT_DOOR_WORDS.notTheTeam } } : undefined;
}

/**
 * The guard as Express middleware. When the agent flag cannot be read (the database unreachable), it steps aside and
 * the route's own gates answer: those routes read the same database for every row they serve, so nothing an agent
 * could read is served without it.
 */
export function applicantDoorGuard(deps: { getPool(): Pool; authedUser(req: any): Promise<any | null> }) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!READS.has(req.method) && cameThroughAnAgent(req) && !opensOnQuotedApproval(req)) {
      res.status(403).json({ error: "person_only", message: APPLICANT_DOOR_WORDS.personOnly });
      return;
    }
    let agent = false;
    try {
      const user = await deps.authedUser(req);
      agent = user?.id != null && (await isAgentAccount(deps.getPool(), String(user.id)));
    } catch {
      agent = false;
    }
    if (agent) {
      res.status(403).json({ error: "agent_account", message: APPLICANT_DOOR_WORDS.agentAccount });
      return;
    }
    next();
  };
}
