/**
 * THE ROLES AN APPLICATION NAMES CHANGED AFTER SENDING (lane C3; the lead, 8 Dec 2026: "roles may change after
 * sending, routed to the new holders"; the lead's answers of 9 Dec 2026, Q79 to Q83, as recommended).
 *
 * `editProposal` (server/lib/applicantOnboarding.ts) saves a change of roles under the application's row lock and
 * calls `rerouteRoles` in the same transaction. After the commit, `tellRolesChanged` sends the notices.
 *
 * THE REVIEW'S COPY. At confirm the roles were copied into the confirmed step (`beginReview`): the status page, the
 * guide, the nudges and the roles' names read that copy. It follows: the roles, and the qualities the conversations score
 * against while nobody has scored yet. What stays as stamped: the booking mode, whether the circle waits for the
 * conversations, our review first, and the day applications close (Q83: "re-times nothing").
 *
 * THE CONVERSATIONS (Q79). One booked, held or scored stays on the record as it is, whatever its role. One not yet
 * booked follows the new path (`setupFor`, the first role that names conversations): kept when the new path has its
 * role, skipped when it does not. The new path's conversations not yet on the list are added after the others, waiting.
 * When the one open was skipped, the next waiting one opens and its holders hear it. Once every conversation is written
 * up (scores in), none is added: the final conversation and the circle carry the rest. The final conversation, which the
 * team adds, is never touched.
 *
 * THE CIRCLE'S ASKS (Q80). Only where the circle was asked at confirm (no conversations first): the circles of the
 * removed roles are no longer asked to decide. Their asks close, open and answered, and the roles-changed step keeps
 * how many consented and objected in each (never who, never why). The circles of the new roles are asked, each live
 * holder once, the applicant never. Where the circle is asked at the send (every application with conversations), it
 * is the anchor circle's, and the edit window has closed by then: nothing to move.
 *
 * THE FILES (Q82). A removed circle's holders read the private files through their ask; it closes here, so their
 * access ends with it, unless they read as deciders, the welcoming role or the guide.
 *
 * WHO HEARS (Q81). In the app only, never by email: the holders of an added role, and the holders of a removed role whose
 * conversation was booked or whose ask was open. The applicant reads the change in their own record of edits; a
 * conversation it opens sends them no letter (their page shows it with its booking link).
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import * as repo from "../repos/applicationReview";
import { asksFor, holdersInCircles, insertAsks, removeAsks } from "../repos/roleProposals";
import { setupFor, tellInterviewers, type ReviewDeps } from "./applicationReview";
import { listOrgRoles } from "./orgChart";
import { REVIEW_WORDS } from "../../shared/applicationReview";
import { CONSENT_WORDS, consentClosesAt } from "../../shared/roleProposalConsent";
import { greetingName, openProposalHref } from "../../shared/openProposalDecide";
import { civilDateKey } from "../../shared/lunar";

type Db = Pool | PoolConnection;

/** What a change of roles did, for the notices after the commit. Null when the application has no review to follow. */
export interface RolesRerouted {
  ref: string;
  /** The save's time: the step's subject and the notices' key. */
  at: Date;
  /** The roles applied for now, in order. */
  to: string[];
  added: string[];
  removed: string[];
  /** The conversation the change opened, if it did. */
  opened: { position: number; roleId: string; minutes: number } | null;
  /** Holders newly asked to consent or object, by circle. */
  asked: Array<{ userId: string; circleId: string }>;
  closesAt: Date | null;
  /** Holders of a removed role told it no longer applies: a booked conversation, or an open ask that closed. */
  toldRemoved: string[];
  applicantUserId: string | null;
}

/** Rewrite the confirmed step's roles (and, while nothing is scored, its qualities) to the roles applied for now. */
export async function followRoles(db: Db, ref: string, roleIds: readonly string[]): Promise<{ applicantUserId: string | null } | null> {
  const step = (await repo.stepsOf(db, ref)).find((s) => s.kind === "confirmed");
  if (!step) return null;
  const detail: Record<string, unknown> = step.detail && typeof step.detail === "object" ? { ...(step.detail as Record<string, unknown>) } : {};
  detail.roleIds = [...roleIds];
  if (!(await repo.interviewsOf(db, ref)).some((iv) => iv.state === "scored")) {
    const setup = await setupFor(db, roleIds);
    if (setup.interviewers.length) detail.criteria = setup.criteria;
  }
  await repo.setStepDetail(db, ref, "confirmed", step.subject, detail);
  return { applicantUserId: typeof detail.applicantUserId === "string" ? detail.applicantUserId : null };
}

/** Inside the edit's transaction, after the application's roles were written. */
export async function rerouteRoles(db: PoolConnection, deps: Pick<ReviewDeps, "calendar">, ref: string, before: readonly string[], after: readonly string[], at: Date): Promise<RolesRerouted | null> {
  const followed = await followRoles(db, ref, after);
  if (!followed) return null;
  const added = after.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !after.includes(id));
  const steps = await repo.stepsOf(db, ref);
  const scoresIn = steps.some((s) => s.kind === "scores_in");

  // ── The conversations (Q79) ──
  const list = [...(await repo.interviewsOf(db, ref, true))].sort((a, b) => a.position - b.position);
  const talks = list.filter((iv) => !iv.final && iv.state !== "skipped");
  const path = (await setupFor(db, after)).interviewers.filter((x) => !x.final);
  const wanted = new Set(path.map((x) => x.roleId));
  const onRecord = (iv: (typeof talks)[number]) => iv.state === "scored" || !!iv.heldAt || !!iv.bookedAt;
  const wasOpen = talks.find((iv) => iv.state === "open") ?? null;
  const toldRemoved = new Set<string>();
  for (const iv of talks) {
    if (onRecord(iv)) {
      if (!wanted.has(iv.roleId) && iv.state !== "scored" && removed.includes(iv.roleId)) for (const u of await repo.liveHoldersOfRole(db, iv.roleId)) toldRemoved.add(u);
      continue;
    }
    if (!wanted.has(iv.roleId)) await repo.skipInterview(db, iv.id);
  }
  const have = new Set(talks.filter((iv) => onRecord(iv) || wanted.has(iv.roleId)).map((iv) => iv.roleId));
  if (!scoresIn) {
    let position = list.reduce((m, iv) => Math.max(m, iv.position), 0);
    for (const x of path) {
      if (have.has(x.roleId)) continue;
      await repo.insertInterviewAt(db, ref, { position: ++position, roleId: x.roleId, minutes: x.minutes, final: false }, null);
      have.add(x.roleId);
    }
  }
  let opened: RolesRerouted["opened"] = null;
  if (wasOpen && !onRecord(wasOpen) && !wanted.has(wasOpen.roleId)) {
    const now = [...(await repo.interviewsOf(db, ref, true))].filter((iv) => !iv.final).sort((a, b) => a.position - b.position);
    const next = now.some((iv) => iv.state === "open") ? null : now.find((iv) => iv.state === "waiting");
    if (next && (await repo.openInterview(db, next.id, at))) opened = { position: next.position, roleId: next.roleId, minutes: next.minutes };
  }

  // ── The circle's asks (Q80, Q82) ──
  const asks = (await asksFor(db, [ref])).get(ref) ?? [];
  const asked: RolesRerouted["asked"] = [];
  let closesAt: Date | null = null;
  const answersKept: Array<{ circleId: string; consent: number; object: number }> = [];
  if (asks.length) {
    const circleOf = new Map((await listOrgRoles(db as unknown as Pool)) /* one SELECT: a connection reads it the same */.map((r) => [r.id, r.circleId]));
    const circles: string[] = [];
    for (const id of after) {
      const c = circleOf.get(id);
      if (c && !circles.includes(c)) circles.push(c);
    }
    const leaving = asks.filter((a) => !circles.includes(a.circleId));
    for (const a of leaving) {
      if (a.answer === null) toldRemoved.add(a.userId);
      else {
        const row = answersKept.find((x) => x.circleId === a.circleId) ?? answersKept[answersKept.push({ circleId: a.circleId, consent: 0, object: 0 }) - 1];
        if (a.answer === "consent") row.consent++;
        else row.object++;
      }
    }
    await removeAsks(db, ref, leaving.map((a) => a.userId));
    const staying = new Set(asks.filter((a) => circles.includes(a.circleId)).map((a) => a.userId));
    const askedCircles = new Set(asks.filter((a) => circles.includes(a.circleId)).map((a) => a.circleId));
    const fresh = circles.filter((c) => !askedCircles.has(c));
    for (const h of await holdersInCircles(db, fresh)) {
      if (h.userId === followed.applicantUserId || staying.has(h.userId) || asked.some((a) => a.userId === h.userId)) continue;
      asked.push({ userId: h.userId, circleId: h.circleId });
    }
    if (asked.length) {
      closesAt = consentClosesAt(at, deps.calendar().timezone || "UTC");
      await insertAsks(db, asked.map((a) => ({ proposalId: ref, userId: a.userId, circleId: a.circleId, askedAt: at, closesAt: closesAt as Date })));
    }
  }
  if (followed.applicantUserId) toldRemoved.delete(followed.applicantUserId);

  await repo.stampStep(db, { ref, kind: "roles_changed", subject: at.toISOString().slice(0, 32), at, detail: { from: [...before], to: [...after], ...(answersKept.length ? { answersKept } : {}) } });
  return { ref, at, to: [...after], added, removed, opened, asked, closesAt, toldRemoved: Array.from(toldRemoved), applicantUserId: followed.applicantUserId };
}

/** After the commit: the notices, in the app only (Q81). Keys carry the save's time, so a retry repeats nothing. */
export async function tellRolesChanged(deps: ReviewDeps, r: RolesRerouted, applicantName: string | null): Promise<void> {
  const pool = deps.getPool();
  const name = greetingName(applicantName);
  const roleName = new Map((await listOrgRoles(pool)).map((x) => [x.id, x.name]));
  const names = (ids: readonly string[]) => ids.map((id) => roleName.get(id) ?? id);
  const link = openProposalHref(r.ref);
  const stamp = r.at.getTime();
  const recused = new Set(await repo.recusedUsers(pool, r.ref));
  const skip = (userId: string) => userId === r.applicantUserId || recused.has(userId);
  if (r.opened) await tellInterviewers(deps, r.ref, r.opened.position, r.opened.roleId, r.opened.minutes, name, { quietApplicant: true });
  const told = new Set<string>();
  if (r.asked.length && r.closesAt) {
    const closesOn = civilDateKey(new Date(r.closesAt.getTime() - 1), deps.calendar().timezone || "UTC");
    const allNames = names(r.to);
    for (const a of r.asked) {
      if (skip(a.userId)) continue;
      told.add(a.userId);
      await deps.notify({ userId: a.userId, type: "open_role_proposal_consent_ask", title: CONSENT_WORDS.askTitle(allNames), body: CONSENT_WORDS.askBody(closesOn), link, actorUserId: null, dedupeKey: `op:${r.ref}:roles:${stamp}:ask:${a.userId}`, words: { key: "role.applicationConsentAsk", params: { roles: allNames, closesOn } } });
    }
  }
  if (r.added.length) {
    for (const roleId of r.added) {
      for (const userId of await repo.liveHoldersOfRole(pool, roleId)) {
        if (skip(userId) || told.has(userId)) continue;
        told.add(userId);
        await deps.notify({ userId, type: "application_roles_changed", title: REVIEW_WORDS.rolesAdded(name, names(r.added)), body: REVIEW_WORDS.rolesAddedBody, link, actorUserId: null, dedupeKey: `op:${r.ref}:roles:${stamp}:added:${userId}`, words: name ? { key: "application.rolesAdded", params: { applicant: name, roles: names(r.added) } } : { key: "application.rolesAddedAnon", params: { roles: names(r.added) } } });
      }
    }
  }
  for (const userId of r.toldRemoved) {
    if (skip(userId) || told.has(userId)) continue;
    told.add(userId);
    await deps.notify({ userId, type: "application_roles_changed", title: REVIEW_WORDS.rolesRemoved(name, names(r.removed)), body: REVIEW_WORDS.rolesRemovedBody, link, actorUserId: null, dedupeKey: `op:${r.ref}:roles:${stamp}:removed:${userId}`, words: name ? { key: "application.rolesRemoved", params: { applicant: name, roles: names(r.removed) } } : { key: "application.rolesRemovedAnon", params: { roles: names(r.removed) } } });
  }
}
