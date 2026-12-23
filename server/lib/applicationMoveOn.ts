/**
 * MOVE AN APPLICATION ON TO A LATER STEP, DONE OFFLINE, AND SEND THAT STEP'S LETTER (14 Dec 2026). The rule is
 * shared/moveOn.ts; this is the work. Only the people who answer the shortlist may (`holdsPower`, the same as
 * `answerShortlist` and `askForReferences`), never the applicant and never anyone who stepped out.
 *
 * Each part reuses the act a person would have pressed, so its letter and its notices are that act's own:
 *   1. a `moved_on` step claims the move first (two presses at once: exactly one moves it);
 *   2. every conversation jumped over is marked skipped, with an `interview` step saying it was done offline;
 *   3. the shortlist yes (`answerShortlist`), which opens the next conversation;
 *   4. References and proposal: the references asked for (`askForReferences`), which sends that stage's letter with the
 *      open conversation's booking link; or Final conversation: the final opened for the final-call role, whose letter
 *      carries its booking link (`tellInterviewers`).
 * Notes already written on a skipped conversation stay where they are. Nothing here scores anybody.
 */
import { FINAL_CALL_ROLE_VARIABLE } from "../../shared/applicantOnboarding";
import { kindOfRef } from "../../shared/applicationReview";
import { MOVE_ON_WORDS, moveOnPlan, type MoveOnPlan, type MoveOnTarget } from "../../shared/moveOn";
import { moveOnLetterWords, type MoveOnPreview } from "../../shared/moveOnAsk";
import * as review from "../repos/applicationReview";
import * as proposals from "../repos/openProposals";
import { inTransaction } from "../repos/liveSessions";
import { answerShortlist, applicantTrackFactsOf, askForReferences, standingOf, type Refusal } from "./applicantOnboarding";
import { openAfterShortlist, tellInterviewers, type ReviewDeps } from "./applicationReview";
import { stringVar } from "./variables";

const refuse = (status: number, code: string, error: string): Refusal => ({ ok: false, status, error, code });

export type MoveOnOutcome = { ok: true; plan: MoveOnPlan; skippedRoles: string[] } | Refusal;

type Stored = Awaited<ReturnType<typeof review.interviewsOf>>[number];

/** Who may move it, and what moving it would do: the checks every move and every preview of one share. */
async function planFor(deps: ReviewDeps, ref: string, viewerId: string, to: MoveOnTarget): Promise<{ ok: true; plan: MoveOnPlan; stored: Stored[]; finalRole: string } | Refusal> {
  const pool = deps.getPool();
  if (kindOfRef(ref) !== "open") return refuse(404, "not_found", "This proposal is not here.");
  const read = await applicantTrackFactsOf(deps, ref);
  if (!read) return refuse(404, "not_found", "This proposal is not here.");
  const s = await standingOf(deps, ref, viewerId);
  if (s.isApplicant || s.recused || !s.holdsPower) return refuse(403, "not_allowed", "This is for the people who review this proposal.");
  const stored = [...(await review.interviewsOf(pool, ref))].sort((a, b) => a.position - b.position);
  const finalRole = stringVar(FINAL_CALL_ROLE_VARIABLE).trim();
  const plan = moveOnPlan(read.facts, stored, to, !!finalRole);
  if ("refused" in plan) return refuse(409, plan.refused, MOVE_ON_WORDS[plan.refused]);
  return { ok: true, plan, stored, finalRole };
}

/**
 * WHAT A MOVE WOULD DO, WRITING NOTHING (the lead, 15 Dec 2026; shared/moveOnAsk.ts): the same checks as the move, for
 * the person asking, with the first name, the roles marked done offline, the role the letter books and the letter in
 * words. A person's own agent reads it before it asks them; the move route reads it again at their Yes.
 */
export async function previewMoveOn(deps: ReviewDeps, ref: string, viewerId: string, to: MoveOnTarget): Promise<({ ok: true } & MoveOnPreview) | Refusal> {
  const p = await planFor(deps, ref, viewerId, to);
  if (!p.ok) return p;
  const pool = deps.getPool();
  const skipIds = new Set(p.plan.skip.map((i) => i.id));
  // The conversation the new step's letter books: References opens the first one still waiting after those marked
  // done; Final books the final-call role.
  const next = to === "references" ? (p.stored.find((i) => !i.final && i.state === "waiting" && !skipIds.has(i.id))?.roleId ?? null) : (p.stored.find((i) => i.final)?.roleId ?? p.finalRole) || null;
  const roleIds = [...p.plan.skip.map((i) => p.stored.find((x) => x.id === i.id)?.roleId ?? ""), next ?? ""].filter(Boolean);
  const names = await review.roleNamesById(pool, roleIds);
  const skipped = p.plan.skip.map((i) => names.get(p.stored.find((x) => x.id === i.id)?.roleId ?? "") ?? "").filter(Boolean);
  const bookWith = next ? (names.get(next) ?? null) : null;
  const name = (await proposals.readOpenProposal(pool, ref))?.name ?? null;
  const first = name ? (name.trim().split(/\s+/)[0] || null) : null;
  return { ok: true, ref, first, from: p.plan.from, to, skipped, shortlisted: p.plan.shortlist, bookWith, letter: moveOnLetterWords(to, first, bookWith) };
}

/**
 * A move the person's own agent made on their quoted approval (the lead, 15 Dec 2026, item 116; server/lib/applicantDoorGuard.ts):
 * who the agent says approved it and their words, as the agent quoted them. Its statement, never a fact the code checked.
 */
export interface MoveOnAgentApproval {
  approvedBy: string;
  approvalNote: string;
}

export async function moveOn(deps: ReviewDeps, ref: string, viewerId: string, to: MoveOnTarget, agent?: MoveOnAgentApproval): Promise<MoveOnOutcome> {
  const pool = deps.getPool();
  const p = await planFor(deps, ref, viewerId, to);
  if (!p.ok) return p;
  const { plan, stored } = p;
  const finalRole = p.finalRole;

  const at = deps.now();
  const steps = await review.stepsOf(pool, ref);
  const round = String(steps.filter((x) => x.kind === "moved_on").length + 1);
  const names = await review.roleNamesById(pool, plan.skip.map((i) => stored.find((x) => x.id === i.id)?.roleId ?? "").filter(Boolean));
  const skippedRoles = plan.skip.map((i) => names.get(stored.find((x) => x.id === i.id)?.roleId ?? "") ?? "").filter(Boolean);
  if (!(await review.stampStep(pool, { ref, kind: "moved_on", subject: round, at, actorUserId: viewerId, detail: { from: plan.from, to: plan.to, skipped: plan.skip.map((i) => i.position), shortlisted: plan.shortlist, referencesAsked: plan.askReferences, ...(agent ? { agent: { approvedBy: agent.approvedBy, approvalNote: agent.approvalNote } } : {}) } })))
    return refuse(409, "raced", "Somebody moved it a moment ago. Reload to see where it stands.");

  // 2. The conversations jumped over: done offline, no scorecard. Their notes stay on the application.
  await inTransaction(pool, async (conn) => {
    for (const i of plan.skip) {
      if (await review.skipInterview(conn, i.id)) await review.stampStep(conn, { ref, kind: "interview", subject: String(i.position), at, actorUserId: viewerId, detail: { skipped: true, offline: true } });
    }
  });

  // 3. The shortlist: the act's own route, its letter rules included. With an answer already there, the next waiting
  // conversation still opens now that the one before is done.
  if (plan.shortlist) {
    const out = await answerShortlist(deps, ref, viewerId, "yes");
    if (!out.ok && out.code !== "done") return out;
  } else if (plan.to === "references") {
    await openAfterShortlist(deps, ref);
  }

  // 4. The new step's letter.
  if (plan.askReferences) {
    const out = await askForReferences(deps, ref, viewerId);
    if (!out.ok && out.code !== "done") return out;
  } else if (plan.to === "references") {
    await deps.tellApplicant?.stage?.(ref);
  }
  if (plan.openFinal) {
    let opened: { position: number; roleId: string; minutes: number } | null = null;
    await inTransaction(pool, async (conn) => {
      const list = await review.interviewsOf(conn, ref, true);
      const final = list.find((i) => i.final);
      if (final) {
        if (final.state === "waiting" && (await review.openInterview(conn, final.id, at))) opened = { position: final.position, roleId: final.roleId, minutes: final.minutes };
        return;
      }
      const position = list.reduce((m, i) => Math.max(m, i.position), 0) + 1;
      if (await review.insertInterviewAt(conn, ref, { position, roleId: finalRole, minutes: 30, final: true }, at)) opened = { position, roleId: finalRole, minutes: 30 };
    });
    const o = opened as { position: number; roleId: string; minutes: number } | null;
    if (o) {
      const name = (await proposals.readOpenProposal(pool, ref))?.name ?? null;
      await tellInterviewers(deps, ref, o.position, o.roleId, o.minutes, name ? (name.trim().split(/\s+/)[0] ?? null) : null, { final: true });
    }
  }
  return { ok: true, plan, skippedRoles };
}
