/**
 * THE ROLES AN APPLICATION NAMES CHANGED AFTER SENDING (lane C3; the lead, 8 Dec 2026: "roles may change after
 * sending, routed to the new holders").
 *
 * At confirm the roles were copied into the confirmed step (`beginReview`, server/lib/applicationReview.ts): the status
 * page, the guide, the nudges and the roles' names read that copy, never the live application. So a change of roles,
 * saved by `editProposal` (server/lib/applicantOnboarding.ts) under the application's row lock, rewrites the copy in
 * the same transaction:
 *  - the roles, in the application's order;
 *  - the qualities the conversations score against, from the first new role that names conversations, while nobody
 *    has scored yet. Once a conversation is scored, its scores stand against the qualities they were given on.
 * What stays as it was stamped: the booking mode the applicant may have chosen, whether the circle waits for the
 * conversations, our review first, and the day applications close (`applyBy`, "re-times nothing").
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import * as repo from "../repos/applicationReview";
import { setupFor } from "./applicationReview";

type Db = Pool | PoolConnection;

/** What the change did to the confirmed copy. Null when the application has no confirmed step to follow. */
export interface RolesFollowed {
  roleIds: string[];
  criteriaRederived: boolean;
}

/** Rewrite the confirmed step's roles (and, while nothing is scored, its qualities) to the roles applied for now. */
export async function followRoles(db: Db, ref: string, roleIds: readonly string[]): Promise<RolesFollowed | null> {
  const step = (await repo.stepsOf(db, ref)).find((s) => s.kind === "confirmed");
  if (!step) return null;
  const detail: Record<string, unknown> = step.detail && typeof step.detail === "object" ? { ...(step.detail as Record<string, unknown>) } : {};
  detail.roleIds = [...roleIds];
  const scored = (await repo.interviewsOf(db, ref)).some((iv) => iv.state === "scored");
  let criteriaRederived = false;
  if (!scored) {
    const setup = await setupFor(db, roleIds);
    if (setup.interviewers.length) {
      detail.criteria = setup.criteria;
      criteriaRederived = true;
    }
  }
  await repo.setStepDetail(db, ref, "confirmed", step.subject, detail);
  return { roleIds: [...roleIds], criteriaRederived };
}
