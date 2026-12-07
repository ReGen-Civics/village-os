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
    if (!READS.has(req.method) && cameThroughAnAgent(req)) {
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
