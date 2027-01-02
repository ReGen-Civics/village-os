/**
 * WHICH APPLICATIONS A PERSON'S LETTER MAY NAME (30 Nov 2026).
 *
 * `POST /api/agent-proposals/letters` queues a first reply or a decision letter about one application, for a person to
 * read, change and send. A letter may only name an application the calling person deals with, by the reader rule the
 * Gate's desk read already holds (`GET /api/admin/open-proposals`, server/routes/openProposals.ts):
 *
 *   - the person holds `intake.moderate` (the one capability gate, every admin shortcut as it answers there), or
 *   - the person holds the village's onboarding role now (`isOnboardingPerson`, server/lib/onboardingRole.ts).
 *
 * The person is the holder, counted through their own connector too: "Agents can read applications if their role tells
 * them to and has the power" (Rye, 29 Nov 2026), and every letter is still sent by a person. Agent ACCOUNTS never reach
 * this: the route refuses them first.
 *
 * And the application must be live: an outside proposal that is confirmed and waiting (what the desk lists), or a
 * member's application still open. Never the person's own application. One answer for unknown and not yours, so a
 * ref cannot be probed.
 */
import type { Pool } from "mysql2/promise";
import { hasCapability, type CapabilityCtx } from "../../shared/capabilities";
import { kindOfRef } from "../../shared/applicationReview";
import { OPEN_STATUSES } from "../../shared/seatApplications";
import { readOpenProposal } from "../repos/openProposals";
import { readApplication } from "../repos/seatApplications";
import { isApplicant, type ReviewDeps } from "./applicationReview";
import { addressOnForm, formToWriteTo } from "./formLetter";
import { isOnboardingPerson } from "./onboardingRole";

export interface LetterReaderDeps {
  getPool(): Pool;
  capabilityCtx(user: any): Promise<CapabilityCtx>;
  members: ReviewDeps["members"];
  /** The forms desk's own gate, for a letter to somebody who sent a form. Left out: no form may be named. */
  isAdmin?(req: any): Promise<boolean>;
}

/** Whether the application this ref names is live: confirmed and waiting, or a member's application still open. */
async function liveApplication(pool: Pool, ref: string): Promise<boolean> {
  const kind = kindOfRef(ref);
  if (kind === "open") return (await readOpenProposal(pool, ref))?.status === "confirmed";
  if (kind === "member") {
    const a = await readApplication(pool, ref);
    return !!a && OPEN_STATUSES.includes(a.status);
  }
  return false;
}

/** Whether this person reads the Gate's desk: `intake.moderate`, or the onboarding role held now. */
export async function readsTheDesk(deps: LetterReaderDeps, user: { id?: unknown } | null | undefined): Promise<boolean> {
  if (user?.id == null) return false;
  if (hasCapability("intake.moderate", await deps.capabilityCtx(user))) return true;
  return isOnboardingPerson(deps.getPool(), String(user.id));
}

/** Whether a letter from this person may name this form: the one rule for writing to its sender (shared/formLetter.ts). */
export async function mayNameForm(deps: LetterReaderDeps, req: any, user: { id?: unknown } | null | undefined, ref: string): Promise<boolean> {
  const { isAdmin } = deps;
  if (user?.id == null || !isAdmin) return false;
  const answersForms = async () => hasCapability("intake.moderate", await deps.capabilityCtx(user));
  const form = await formToWriteTo({ getPool: deps.getPool, isAdmin, answersForms }, req, user, ref);
  return !!form && addressOnForm(form) !== null;
}

/** Whether a letter from this person may name this application. */
export async function mayNameApplication(deps: LetterReaderDeps, user: { id?: unknown } | null | undefined, ref: string): Promise<boolean> {
  if (user?.id == null || !kindOfRef(ref)) return false;
  const pool = deps.getPool();
  if (!(await liveApplication(pool, ref))) return false;
  if (await isApplicant({ getPool: deps.getPool, members: deps.members } as ReviewDeps, ref, String(user.id)).catch(() => true)) return false;
  return readsTheDesk(deps, user);
}
