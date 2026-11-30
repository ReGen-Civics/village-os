/**
 * THE WELCOME GUIDE'S READ (Rye, 29 Nov 2026): "a badge for "welcome guide /
 * interviewer" that we can give to any member who would then be able to see
 * everything in the onboarding process".
 *
 * ONE QUESTION, asked of the one gate: does this request hold
 * `applicants.read` through a ROLE or a BADGE? The doors that read the
 * onboarding process ask it BESIDE the gate they already asked, and only on a
 * read: the applications desk and its recordings
 * (server/routes/openProposals.ts), an application's page with its substance,
 * files and voice (server/routes/openProposalDecide.ts,
 * server/routes/seatApplications.ts), the walkthrough, the scorecards and the
 * conversations' files (server/routes/applicantOnboarding.ts,
 * server/routes/applicationReview.ts).
 *
 * WHAT IT NEVER OPENS. No decision asks it: adopting, declining, terms, moving a
 * stage (shortlist, references, the invitation, the final conversation, the send
 * to the circle), a reply, a letter, the desk's settings and links, role cards.
 *
 * WHAT IT WRITES (Rye, 29 Nov 2026, asked whether interviewer-badge holders also
 * write their interview notes and scores: "Yes"): the holder's OWN notes on a
 * conversation, taking their own note off, and their own scorecard on the
 * conversation that is open. `writesAsInterviewer` is that question, and it is
 * stricter than the read: a write is always a person's (ALWAYS_A_PERSON).
 *
 * WHO IT NEVER ANSWERS YES FOR:
 *   - an agent ACCOUNT (`users.is_agent = 1`), read or write, badged or seated:
 *     `capabilityCtx` already empties its role and badge capabilities, and this
 *     asks again. (Whether an agent account may read is Rye's open question.)
 *   - a call through the connector or an agent token (`cameThroughAnAgent`), read
 *     or write. Rye allowed agents to read (29 Nov 2026: "Agents can read
 *     applications if their role tells them to and has the power (for example me
 *     asking my agents to)"); whether that covers the desk and Compare through the
 *     connector is held for his answer of 30 Nov, so the read refuses it for now;
 *   - an administrator for being one: the gate's admin step answers "admin", and
 *     these count only "role" and "badge". An administrator keeps exactly the
 *     doors administrators had;
 *   - the applicant: each door still refuses a person their own application.
 *
 * A badge grants this only while the badges module is on, as every badge power does.
 */
import type { Pool } from "mysql2/promise";
import type { Capability } from "../../shared/capabilities";
import type { CapabilityVerdict } from "./appDeps";
import { cameThroughAnAgent } from "./adminUncapped";
import { isAgentAccount } from "../repos/agentAccounts";

/** The key the welcome guide's badge carries. */
export const APPLICANTS_READ: Capability = "applicants.read";

export interface ApplicantReaderDeps {
  getPool(): Pool;
  authedUser(req: any): Promise<any | null>;
  /** The one gate's verdict (`mayAct` in server/index.ts). Absent: nobody reads through the key. */
  mayAct?(req: any, cap: Capability): Promise<CapabilityVerdict>;
}

/** The gate steps that count as holding the key here: an appointment or a badge, never the admin short-circuit. */
const HELD_BY = new Set(["role", "badge"]);

/** The holder of `applicants.read` by a role or a badge, never an agent account; `connector` says whether a call through it counts. */
async function holdsTheKey(req: any, deps: ApplicantReaderDeps, connector: boolean): Promise<boolean> {
  if (!deps.mayAct || (!connector && cameThroughAnAgent(req))) return false;
  const me = await deps.authedUser(req);
  if (me?.id == null) return false;
  if (await isAgentAccount(deps.getPool(), String(me.id))) return false;
  const verdict = await deps.mayAct(req, APPLICANTS_READ);
  return verdict.ok && HELD_BY.has(verdict.source);
}

/**
 * A READ: the holder, or the holder's own agent through the connector, never an agent account. The lead, 30 Nov 2026:
 * "yes" to "every person's own agent reads what that person may read", so every door reading through this key (the
 * desk's list, the walkthrough, the scorecards, a conversation's file, an application's page and its files) admits it.
 * A door may still pass `connector: false`. A write never passes (`writesAsInterviewer`), and recordings and voice stay
 * off the connector at their own doors (server/lib/voiceForViewer.ts; a conversation's recording, applicantOnboarding).
 */
export function readsApplicants(req: any, deps: ApplicantReaderDeps, opts: { connector?: boolean } = {}): Promise<boolean> {
  return holdsTheKey(req, deps, opts.connector !== false);
}

/** A WRITE of the holder's own notes or scorecard: the holder as a person, never through the connector, never an agent account. */
export function writesAsInterviewer(req: any, deps: ApplicantReaderDeps): Promise<boolean> {
  return holdsTheKey(req, deps, false);
}
