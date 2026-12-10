/**
 * A CIRCLE CONSENTS BETWEEN MEETINGS: the acts. Send, answer, comment, hold a
 * call, amend, withdraw, and the sweep that refreshes "reached" and settles
 * rounds whose window closed. The rules are shared/circleConsent.ts, the SQL is
 * server/repos/circleConsent.ts, the routes are server/routes/circleConsent.ts,
 * and the design is docs/CIRCLE_CONSENT_DESIGN.md.
 *
 * Built from what exists, never as a second system:
 *
 *   who is asked      the org chart's anchor circle (`anchorCircleIdOf`), its
 *                     live member holders, agents and lapsed terms left out
 *   the bell + email  `notify`, one dedupe key per proposal, round and person;
 *                     the email is the notice's own, through the post office
 *   the task          the person's own list (`member_tasks`, source "consent")
 *   the next meeting  the circle's agenda library (`itemFromTension`)
 *   the decision log  a done `decision` entry in the circle's last closed session
 *   the Hub           the outbox the Sera bridge already drains, and the
 *                     timeline's `outcome` lines the Hub's backend can read
 *
 * NOTHING BINDS. An outcome is a record a human acts on, in trial mode and out
 * of it. Trial mode labels every outcome "Trial:" and the Hub record `trial`.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  CONSENT_COPY,
  CONSENT_HREF,
  NOTICE_TYPE,
  TASK_SOURCE,
  closesAt,
  consentDecisionText,
  decidedWords,
  isLoggedOutcome,
  goesToMeeting,
  HUB_SCHEMA,
  isSettled,
  outcomeKey,
  parseAnswer,
  parseComment,
  parseProposal,
  pauseSeconds,
  reached,
  settle,
  shortMoment,
  tally,
  type ConsentAnswer,
  type HubRecord,
  type LapseReason,
  type ProposalCard,
  type ProposalStatus,
  type ProposalView,
  type ViewAsk,
  type RoundOutcome,
} from "../../shared/circleConsent";
import { civilDateKey } from "../../shared/lunar";
import * as store from "../repos/circleConsent";
import type { StoredConsentAsk, StoredConsentProposal } from "../repos/circleConsent";
import { anchorCircleIdOf } from "../repos/applicationReview";
import { inTransaction, insertEntry, lastTimeInCircle } from "../repos/liveSessions";
import { enqueue } from "../repos/memberTaskFeedback";
import { insertTask } from "../repos/memberTasks";
import type { NotifyInput, NotifyResult } from "./notify";
import { listOrgAssignments, type LapseContext } from "./orgChart";
import { itemFromTension, TensionSentAlready } from "./sessionLibrary";

export interface ConsentDeps {
  pool: Pool;
  notify(input: NotifyInput): Promise<NotifyResult>;
  now: Date;
  timeZone: string;
  lapse: LapseContext;
  /** The trial dial, read now. */
  trial: boolean;
  /** The window's hours, read now (already bounded by `windowHoursFrom`). */
  windowHours: number;
  /** Whether Live Sessions is on, so the agenda and the decision log have somewhere to go. */
  sessionsOn: boolean;
}

export type Refused = { ok: false; status: number; error: string; message: string; field?: string };
export type Outcome<T> = { ok: true; value: T } | Refused;

const refuse = (status: number, error: string, message: string, field?: string): Refused => ({
  ok: false, status, error, message, ...(field ? { field } : {}),
});

const newId = (): string => `cp${crypto.randomBytes(11).toString("hex")}`;
const taskKey = (id: string, round: number) => `${id}:${round}`;

// ── Who is asked ───────────────────────────────────────────────────────────

export interface Anchor {
  circleId: string;
  name: string;
}

/** The circle the village marks as its anchor, and its name; null when it marks none. */
export async function anchorOf(pool: Pool): Promise<Anchor | null> {
  const id = await anchorCircleIdOf(pool);
  if (!id) return null;
  return { circleId: id, name: (await store.circleName(pool, id)) || "the circle" };
}

/**
 * Everyone asked: each live member holder of a seat in the circle, once,
 * under the first seat they hold there. Agents are never asked, a lapsed
 * term is not a live seat, and the proposer is not asked about their own.
 */
export async function askedIn(pool: Pool, circleId: string, proposerId: string, lapse: LapseContext): Promise<Array<{ userId: string; roleId: string; roleName: string }>> {
  const holders = await store.circleHolders(pool, circleId);
  if (!holders.length) return [];
  const live = new Set((await listOrgAssignments(pool, lapse)).filter((a: any) => !a.lapsed).map((a) => String(a.id)));
  const out = new Map<string, { userId: string; roleId: string; roleName: string }>();
  for (const h of holders) {
    if (h.userId === proposerId || !live.has(h.assignmentId) || out.has(h.userId)) continue;
    out.set(h.userId, { userId: h.userId, roleId: h.roleId, roleName: h.roleName });
  }
  return Array.from(out.values());
}

// ── Asking ──────────────────────────────────────────────────────────────────

/** The bell, its email and the task, for every ask of a round. Each act once, however often it is run. */
async function reachOut(deps: ConsentDeps, p: StoredConsentProposal, circleName: string, asks: readonly { userId: string }[], again: boolean): Promise<void> {
  const closes = closesAt(p, deps.now);
  const closesWords = shortMoment(closes, deps.timeZone);
  const link = CONSENT_HREF(p.id);
  for (const a of asks) {
    // One key for each way the ask reads: the first ask, and the ask again after an amendment.
    let res: Awaited<ReturnType<typeof deps.notify>>;
    if (again) {
      res = await deps.notify({
        userId: a.userId,
        type: "consent_ask",
        title: CONSENT_COPY.againTitle(p.title),
        body: CONSENT_COPY.askBody(circleName, closesWords),
        link,
        actorUserId: null,
        dedupeKey: `cp:${p.id}:${p.round}:ask:${a.userId}`,
        words: { key: "consent.askAgain", params: { title: p.title, circleName, closes: closesWords } },
      });
    } else {
      res = await deps.notify({
        userId: a.userId,
        type: "consent_ask",
        title: CONSENT_COPY.askTitle(p.title),
        body: CONSENT_COPY.askBody(circleName, closesWords),
        link,
        actorUserId: null,
        dedupeKey: `cp:${p.id}:${p.round}:ask:${a.userId}`,
        words: { key: "consent.ask", params: { title: p.title, circleName, closes: closesWords } },
      });
    }
    if (res.id) await store.setNotification(deps.pool, p.id, p.round, a.userId, String(res.id));
    try {
      await insertTask(
        deps.pool,
        a.userId,
        {
          title: `Answer for ${circleName}: ${p.title}`.slice(0, 200),
          tier: "priority",
          dueOn: civilDateKey(new Date(closes.getTime() - 1), deps.timeZone),
          horizon: null,
          minutes: 5,
          privateDetail: `Consent, advise, object or ask for a call: ${link}`,
          source: TASK_SOURCE,
          externalId: taskKey(p.id, p.round),
          createdOn: civilDateKey(deps.now, deps.timeZone),
        },
        null,
      );
    } catch (e) {
      // There already from an earlier run of this round: one task is enough.
      if ((e as { code?: string })?.code !== "ER_DUP_ENTRY") throw e;
    }
  }
}

export interface SendResult {
  id: string;
  asked: number;
}

/** Send a proposal for consent. The caller has checked the person is a member and no agent account. */
export async function sendProposal(deps: ConsentDeps, userId: string, body: unknown, byAgent = false): Promise<Outcome<SendResult>> {
  const parsed = parseProposal(body);
  if (!parsed.ok) return refuse(400, "invalid", parsed.error, parsed.field);
  const seats = await store.seatsOf(deps.pool, userId);
  if (!seats.length) return refuse(403, "no_seat", CONSENT_COPY.noSeat);
  if (!seats.some((s) => s.roleId === parsed.proposerRoleId)) return refuse(403, "not_your_seat", CONSENT_COPY.notYourSeat, "proposerRoleId");
  const anchor = await anchorOf(deps.pool);
  if (!anchor) return refuse(409, "no_circle", CONSENT_COPY.noCircle);
  const asked = await askedIn(deps.pool, anchor.circleId, userId, deps.lapse);
  if (!asked.length) return refuse(409, "nobody_to_ask", CONSENT_COPY.nobodyToAsk);

  const id = newId();
  await inTransaction(deps.pool, async (conn: PoolConnection) => {
    await store.insertProposal(conn, {
      id, circleId: anchor.circleId, proposerUserId: userId, proposerRoleId: parsed.proposerRoleId, title: parsed.title, what: parsed.what, why: parsed.why,
      changes: parsed.changes, clearYes: parsed.clearYes, highPriority: parsed.highPriority, windowHours: deps.windowHours, trial: deps.trial, now: deps.now,
    });
    await store.insertAsks(conn, asked.map((a) => ({ proposalId: id, round: 1, userId: a.userId, roleId: a.roleId })));
    await store.appendEvent(conn, { proposalId: id, round: 1, userId, roleId: parsed.proposerRoleId, kind: "sent", body: null, byAgent, now: deps.now });
  });
  const p = (await store.readProposal(deps.pool, id)) as StoredConsentProposal;
  await reachOut(deps, p, anchor.name, asked, false);
  return { ok: true, value: { id, asked: asked.length } };
}

// ── Answering ───────────────────────────────────────────────────────────────

async function openFor(deps: ConsentDeps, id: string): Promise<StoredConsentProposal | Refused> {
  const p = await store.readProposal(deps.pool, id);
  if (!p) return refuse(404, "not_found", CONSENT_COPY.notFound);
  return p;
}

const isRefusal = (v: StoredConsentProposal | Refused): v is Refused => (v as { ok?: unknown }).ok === false;

/** An asked person answers, or changes their answer, while the round is open. */
export async function answer(deps: ConsentDeps, id: string, userId: string, body: unknown, byAgent = false): Promise<Outcome<{ answer: ConsentAnswer; settled: RoundOutcome | null }>> {
  const got = await openFor(deps, id);
  if (isRefusal(got)) return got;
  const p = got;
  const ask = await store.readAsk(deps.pool, p.id, p.round, userId);
  if (!ask) return refuse(403, "not_asked", CONSENT_COPY.notAsked);
  if (p.status !== "open") return refuse(409, "closed", CONSENT_COPY.closed);
  const parsed = parseAnswer(body);
  if (!parsed.ok) return refuse(400, "invalid", parsed.error, parsed.field);

  await inTransaction(deps.pool, async (conn: PoolConnection) => {
    await store.writeAnswer(conn, { proposalId: p.id, round: p.round, userId, answer: parsed.answer, comment: parsed.comment, byAgent, now: deps.now });
    await store.appendEvent(conn, { proposalId: p.id, round: p.round, userId, roleId: ask.roleId, kind: "answer", body: JSON.stringify({ answer: parsed.answer, comment: parsed.comment }), byAgent, now: deps.now });
    // A call pauses the clock for everyone, once, until the last call is held.
    if (parsed.answer === "call" && !p.pausedSince) await store.setPause(conn, p.id, deps.now, 0, deps.now);
  });
  await store.finishConsentTask(deps.pool, userId, taskKey(p.id, p.round), deps.now);

  const name = (await store.circleName(deps.pool, p.circleId)) || "the circle";
  if (p.proposerUserId && (parsed.answer === "object" || parsed.answer === "call")) {
    if (parsed.answer === "object") {
      await deps.notify({
        userId: p.proposerUserId,
        type: "consent_update",
        title: CONSENT_COPY.objectionTitle(p.title),
        body: "Read the reason, then amend the proposal or withdraw it.",
        link: CONSENT_HREF(p.id),
        actorUserId: null,
        dedupeKey: `cp:${p.id}:${p.round}:${parsed.answer}:${userId}:${deps.now.getTime()}`,
        words: { key: "consent.objection", params: { title: p.title } },
      });
    } else {
      await deps.notify({
        userId: p.proposerUserId,
        type: "consent_update",
        title: CONSENT_COPY.callTitle(p.title),
        body: CONSENT_COPY.paused,
        link: CONSENT_HREF(p.id),
        actorUserId: null,
        dedupeKey: `cp:${p.id}:${p.round}:${parsed.answer}:${userId}:${deps.now.getTime()}`,
        words: { key: "consent.callAsked", params: { title: p.title } },
      });
    }
  }
  const settled = await settleIfDue(deps, p.id, name);
  return { ok: true, value: { answer: parsed.answer, settled } };
}

/** A comment on the proposal, from the proposer or anyone asked; it answers nothing. */
export async function comment(deps: ConsentDeps, id: string, userId: string, body: unknown, byAgent = false): Promise<Outcome<null>> {
  const got = await openFor(deps, id);
  if (isRefusal(got)) return got;
  const p = got;
  const ask = await store.readAsk(deps.pool, p.id, p.round, userId);
  if (!ask && p.proposerUserId !== userId) return refuse(403, "not_asked", CONSENT_COPY.notAsked);
  if (isSettled(p.status)) return refuse(409, "closed", CONSENT_COPY.closed);
  const parsed = parseComment(body);
  if (!parsed.ok) return refuse(400, "invalid", parsed.error, parsed.field);
  await store.appendEvent(deps.pool, { proposalId: p.id, round: p.round, userId, roleId: ask?.roleId ?? p.proposerRoleId, kind: "comment", body: parsed.body, byAgent, now: deps.now });
  return { ok: true, value: null };
}

/** The call was held: the proposer, or anyone who asked for a call, marks it, and the clock runs again. */
export async function holdCall(deps: ConsentDeps, id: string, userId: string): Promise<Outcome<null>> {
  const got = await openFor(deps, id);
  if (isRefusal(got)) return got;
  const p = got;
  if (p.status !== "open") return refuse(409, "closed", CONSENT_COPY.closed);
  const asks = await store.asksOf(deps.pool, p.id, p.round);
  const mine = asks.find((a) => a.userId === userId);
  const waiting = asks.filter((a) => a.answer === "call" && !a.callHeldAt);
  if (p.proposerUserId !== userId && !(mine?.answer === "call" && !mine.callHeldAt)) return refuse(403, "not_yours", CONSENT_COPY.notProposer);
  if (!waiting.length) return refuse(409, "no_call", CONSENT_COPY.noCallToHold);
  await inTransaction(deps.pool, async (conn: PoolConnection) => {
    await store.holdCalls(conn, p.id, p.round, deps.now);
    if (p.pausedSince) await store.setPause(conn, p.id, null, pauseSeconds(p.pausedSince, deps.now), deps.now);
    await store.appendEvent(conn, { proposalId: p.id, round: p.round, userId, roleId: mine?.roleId ?? p.proposerRoleId, kind: "call_held", body: null, now: deps.now });
  });
  // Those who asked for the call are waiting on again: the board says so, and silence counts for them as for anyone reached.
  return { ok: true, value: null };
}

/**
 * The proposer amends: the words are replaced, the round closes as amended, a
 * new round opens with everyone asked again (read live), and the window starts
 * again. Open while a round runs or after an objection stood.
 */
export async function amend(deps: ConsentDeps, id: string, userId: string, body: unknown): Promise<Outcome<{ round: number; asked: number }>> {
  const got = await openFor(deps, id);
  if (isRefusal(got)) return got;
  const p = got;
  if (p.proposerUserId !== userId) return refuse(403, "not_proposer", CONSENT_COPY.notProposer);
  if (isSettled(p.status)) return refuse(409, "closed", CONSENT_COPY.closed);
  const parsed = parseProposal({ ...(body && typeof body === "object" ? body : {}), proposerRoleId: p.proposerRoleId ?? "" });
  if (!parsed.ok) return refuse(400, "invalid", parsed.error, parsed.field);
  const name = (await store.circleName(deps.pool, p.circleId)) || "the circle";
  const asked = await askedIn(deps.pool, p.circleId, userId, deps.lapse);
  if (!asked.length) return refuse(409, "nobody_to_ask", CONSENT_COPY.nobodyToAsk);

  // The round that ends: recorded as amended, when it was still open (an objected one has its outcome already).
  if (p.status === "open") await recordOutcome(deps, p, name, "amended", 0, 0);
  const oldAsks = await store.asksOf(deps.pool, p.id, p.round);
  const round = p.round + 1;
  await inTransaction(deps.pool, async (conn: PoolConnection) => {
    await store.openRound(conn, { id: p.id, round, title: parsed.title, what: parsed.what, why: parsed.why, changes: parsed.changes, clearYes: parsed.clearYes, highPriority: parsed.highPriority, windowHours: deps.windowHours, now: deps.now });
    await store.insertAsks(conn, asked.map((a) => ({ proposalId: p.id, round, userId: a.userId, roleId: a.roleId })));
    await store.appendEvent(conn, {
      proposalId: p.id, round, userId, roleId: p.proposerRoleId, kind: "amended",
      body: JSON.stringify({ title: parsed.title, what: parsed.what, why: parsed.why, changes: parsed.changes, clearYes: parsed.clearYes, highPriority: parsed.highPriority }), now: deps.now,
    });
  });
  for (const a of oldAsks) await store.dropConsentTask(deps.pool, a.userId, taskKey(p.id, p.round), deps.now);
  const fresh = (await store.readProposal(deps.pool, p.id)) as StoredConsentProposal;
  await reachOut(deps, fresh, name, asked, true);
  return { ok: true, value: { round, asked: asked.length } };
}

/** The proposer withdraws it, at any point before it settled. */
export async function withdraw(deps: ConsentDeps, id: string, userId: string): Promise<Outcome<null>> {
  const got = await openFor(deps, id);
  if (isRefusal(got)) return got;
  const p = got;
  if (p.proposerUserId !== userId) return refuse(403, "not_proposer", CONSENT_COPY.notProposer);
  if (isSettled(p.status)) return refuse(409, "closed", CONSENT_COPY.closed);
  const name = (await store.circleName(deps.pool, p.circleId)) || "the circle";
  const asks = await store.asksOf(deps.pool, p.id, p.round);
  const t = tally(asks.map(askIn));
  await recordOutcome(deps, p, name, "withdrawn", t.humanYes, 0);
  return { ok: true, value: null };
}

// ── Settling ───────────────────────────────────────────────────────────────

const askIn = (a: StoredConsentAsk) => ({ answer: a.answer, reached: a.reachedAt != null, callHeld: a.callHeldAt != null });

/** Settle the round when it is due: everyone said yes, or the window closed. Returns the outcome it wrote. */
export async function settleIfDue(deps: ConsentDeps, id: string, circleName?: string): Promise<RoundOutcome | null> {
  const p = await store.readProposal(deps.pool, id);
  if (!p || p.status !== "open") return null;
  const asks = await store.asksOf(deps.pool, p.id, p.round);
  const closed = deps.now.getTime() >= closesAt(p, deps.now).getTime();
  const s = settle(asks.map(askIn), p.clearYes.length > 0, closed, p.pausedSince != null, p.highPriority);
  if (!s) return null;
  const name = circleName ?? ((await store.circleName(deps.pool, p.circleId)) || "the circle");
  const wrote = await recordOutcome(deps, p, name, s.outcome, s.yesCount, s.silenceCount, s.lapseReason);
  return wrote ? s.outcome : null;
}

const STATUS_AFTER: Record<RoundOutcome, ProposalStatus> = {
  consented: "consented",
  objected: "objected",
  amended: "open",
  withdrawn: "withdrawn",
  lapsed: "lapsed",
};

/** The roles of everyone in a round, read once. */
async function rolesOf(pool: Pool, p: StoredConsentProposal, asks: readonly StoredConsentAsk[]): Promise<Map<string, string>> {
  return store.roleNames(pool, [...asks.map((a) => a.roleId).filter((x): x is string => !!x), ...(p.proposerRoleId ? [p.proposerRoleId] : [])]);
}

/** The Hub record of a round's outcome. Roles, never names. */
export function hubRecord(p: StoredConsentProposal, circleName: string, asks: readonly StoredConsentAsk[], roles: Map<string, string>, outcome: RoundOutcome, yes: number, silence: number, words: string, trial: boolean, at: Date): HubRecord {
  const t = tally(asks.map(askIn));
  return {
    schema: HUB_SCHEMA,
    key: outcomeKey(p.id, p.round, outcome),
    proposalId: p.id,
    round: p.round,
    circle: { id: p.circleId, name: circleName },
    proposerRole: p.proposerRoleId ? roles.get(p.proposerRoleId) ?? null : null,
    title: p.title,
    what: p.what,
    why: p.why,
    changes: p.changes,
    clearYesTags: p.clearYes,
    highPriority: p.highPriority,
    outcome,
    counts: { asked: t.asked, humanYes: yes, advised: t.advised, bySilence: silence, objected: t.objected, notReached: t.silentNotReached },
    answersByRole: asks.map((a) => ({ role: a.roleId ? roles.get(a.roleId) ?? null : null, answer: a.answer ?? "none", comment: a.comment, reached: a.reachedAt != null })),
    decidedWords: words,
    trial,
    openedAt: p.windowStartedAt.toISOString(),
    closedAt: at.toISOString(),
    link: CONSENT_HREF(p.id),
  };
}

/**
 * Write a round's outcome ONCE (guarded on the round and the open status), and
 * then everything that follows from it: the timeline's outcome line carrying
 * the Hub record, the Sera outbox, the circle's next meeting for an unsettled
 * one, the decision log for a settled one, the notices, and the tasks.
 */
async function recordOutcome(
  deps: ConsentDeps, p: StoredConsentProposal, circleName: string, outcome: RoundOutcome, yes: number, silence: number,
  lapseReason: LapseReason | null = null,
): Promise<boolean> {
  const asks = await store.asksOf(deps.pool, p.id, p.round);
  const roles = await rolesOf(deps.pool, p, asks);
  const words = decidedWords(outcome, deps.now, deps.timeZone, circleName, yes, silence, deps.trial);
  const from: ProposalStatus[] = outcome === "amended" || outcome === "withdrawn" ? ["open", "objected", "lapsed"] : ["open"];
  const record = hubRecord(p, circleName, asks, roles, outcome, yes, silence, words, deps.trial, deps.now);
  const wrote = await inTransaction(deps.pool, async (conn: PoolConnection) => {
    const ok = await store.writeOutcome(conn, { id: p.id, round: p.round, status: STATUS_AFTER[outcome], outcome, at: deps.now, yes, silence, words, trial: deps.trial, fromStatuses: from });
    if (!ok) return false;
    await store.appendEvent(conn, { proposalId: p.id, round: p.round, userId: null, roleId: null, kind: "outcome", body: JSON.stringify(record), now: deps.now });
    await enqueue(conn, null, record.key, "consent_outcome", record as unknown as Record<string, unknown>);
    return true;
  });
  if (!wrote) return false;

  if (deps.sessionsOn && goesToMeeting(outcome)) await toNextMeeting(deps, p, circleName, outcome, lapseReason);
  // The proposal row is the decision log's record either way: the circle's log reads it when no session entry was written
  // (the circle never met, or Live Sessions was off), server/lib/sessionDecisions.ts `circleDecisionLog`.
  if (deps.sessionsOn && isLoggedOutcome(outcome)) await toDecisionLog(deps, p, words);

  if (outcome !== "amended") {
    const everyone = new Set([...asks.map((a) => a.userId), ...(p.proposerUserId ? [p.proposerUserId] : [])]);
    for (const u of Array.from(everyone)) {
      if (u.startsWith("gone-")) continue;
      await deps.notify({
        userId: u,
        type: "consent_update",
        title: CONSENT_COPY.outcomeTitle(p.title),
        body: lapseReason ? `${words}. ${CONSENT_COPY.lapseWords[lapseReason]}` : words,
        link: CONSENT_HREF(p.id),
        actorUserId: null,
        dedupeKey: `cp:${p.id}:${p.round}:outcome:${u}`,
        words: { key: "consent.outcome", params: { title: p.title } },
      });
    }
    for (const a of asks) await store.dropConsentTask(deps.pool, a.userId, taskKey(p.id, p.round), deps.now);
  }
  return true;
}

/** An unsettled proposal waits on the circle's agenda for its next meeting, once per round. */
async function toNextMeeting(deps: ConsentDeps, p: StoredConsentProposal, circleName: string, outcome: RoundOutcome, lapseReason: string | null): Promise<void> {
  const why = outcome === "objected" ? "An objection stood when the window closed" : "It did not settle in its window";
  try {
    const libraryId = await inTransaction(deps.pool, (conn: PoolConnection) =>
      itemFromTension(conn, {
        circleId: p.circleId,
        text: `${p.title}. ${why}${lapseReason ? `: ${CONSENT_COPY.lapseWords[lapseReason as keyof typeof CONSENT_COPY.lapseWords]}` : "."} ${CONSENT_HREF(p.id)}`,
        broughtByNo: 0,
        origin: { kind: "circle_consent", ref: `${p.id}:${p.round}`, label: circleName },
        now: deps.now,
      }),
    );
    if (libraryId) await store.setAgendaItem(deps.pool, p.id, libraryId);
  } catch (e) {
    if (!(e instanceof TensionSentAlready)) throw e;
  }
}

/**
 * The circle's decision log: a done decision in its last closed session, when it has met. When it has not, nothing is
 * written here and the log reads the proposal row itself (`settledInCircle`), so no outcome is missing from it.
 */
async function toDecisionLog(deps: ConsentDeps, p: StoredConsentProposal, words: string): Promise<void> {
  const [last] = await lastTimeInCircle(deps.pool, p.circleId, 0);
  if (!last) return;
  const entryId = await insertEntry(deps.pool, {
    sessionId: Number(last.id), itemId: null, kind: "decision", text: consentDecisionText(p.title, words), authorNo: 0, ownerSeatId: null, dueOn: null, now: deps.now,
  });
  await store.markEntryDone(deps.pool, entryId);
}

// ── The sweep ──────────────────────────────────────────────────────────────

/**
 * Every few minutes: refresh REACHED for every unanswered ask of an open
 * round (a bounce takes it back), then settle every round whose window closed.
 */
export async function sweep(deps: ConsentDeps): Promise<string | void> {
  let reachedNow = 0;
  for (const f of await store.reachFacts(deps.pool)) {
    const is = reached({ noticeWritten: f.noticeWritten, mailAcceptedAt: f.mailAcceptedAt, bounced: f.bounced });
    if (is && !f.reachedAt) {
      await store.setReached(deps.pool, f.proposalId, f.round, f.userId, f.mailAcceptedAt);
      reachedNow += 1;
    } else if (!is && f.reachedAt) await store.setReached(deps.pool, f.proposalId, f.round, f.userId, null);
  }
  let settled = 0;
  for (const p of await store.openRounds(deps.pool)) if (await settleIfDue(deps, p.id)) settled += 1;
  if (reachedNow || settled) return `${reachedNow} ask(s) reached, ${settled} round(s) settled`;
}

// ── Reading ─────────────────────────────────────────────────────────────────

/**
 * The proposal as one reader sees it. Members who were asked, the proposer and
 * admins read the names; every other member reads roles and counts.
 */
export async function proposalView(deps: Pick<ConsentDeps, "pool" | "now" | "trial">, p: StoredConsentProposal, viewerId: string, isAdmin: boolean, nameOf: (userId: string) => string | null): Promise<ProposalView> {
  const asks = await store.asksOf(deps.pool, p.id, p.round);
  const events = await store.eventsOf(deps.pool, p.id);
  const roles = await store.roleNames(deps.pool, [...asks.map((a) => a.roleId), ...events.map((e) => e.roleId), p.proposerRoleId].filter((x): x is string => !!x));
  const inner = isAdmin || p.proposerUserId === viewerId || (await store.wasEverAsked(deps.pool, p.id, viewerId));
  const view = (a: StoredConsentAsk): ViewAsk => ({
    userId: inner ? a.userId : null,
    name: inner ? nameOf(a.userId) : null,
    role: a.roleId ? roles.get(a.roleId) ?? null : null,
    answer: a.answer,
    comment: inner ? a.comment : null,
    answeredAt: a.answeredAt ? a.answeredAt.toISOString() : null,
    byAgent: a.byAgent,
    reached: a.reachedAt != null,
    callHeld: a.callHeldAt != null,
  });
  const mine = asks.find((a) => a.userId === viewerId);
  return {
    id: p.id,
    circle: { id: p.circleId, name: (await store.circleName(deps.pool, p.circleId)) || "the circle" },
    proposerRole: p.proposerRoleId ? roles.get(p.proposerRoleId) ?? null : null,
    proposerName: inner && p.proposerUserId ? nameOf(p.proposerUserId) : null,
    isProposer: p.proposerUserId === viewerId,
    title: p.title,
    what: p.what,
    why: p.why,
    changes: p.changes,
    clearYes: p.clearYes,
    highPriority: p.highPriority,
    round: p.round,
    status: p.status,
    paused: p.pausedSince != null,
    closesAt: closesAt(p, deps.now).toISOString(),
    outcome: p.outcome,
    decidedWords: p.decidedWords,
    yesCount: p.yesCount,
    silenceCount: p.silenceCount,
    trial: p.status === "open" ? deps.trial : p.trial,
    tally: tally(asks.map(askIn)),
    myAsk: mine ? view(mine) : null,
    asks: asks.map(view),
    timeline: inner
      ? events.map((e) => ({
          kind: e.kind, round: e.round, role: e.roleId ? roles.get(e.roleId) ?? null : null, name: e.userId ? nameOf(e.userId) : null,
          body: e.kind === "comment" ? e.body : e.kind === "outcome" ? null : parseJson(e.body), byAgent: e.byAgent, at: e.at.toISOString(),
        }))
      : [],
    link: CONSENT_HREF(p.id),
  };
}

function parseJson(s: string | null): unknown {
  if (s == null) return null;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

export async function cards(deps: Pick<ConsentDeps, "pool" | "now" | "trial">, list: readonly StoredConsentProposal[], viewerId: string): Promise<ProposalCard[]> {
  const asks = await store.currentAsks(deps.pool, list);
  const names = new Map<string, string>();
  const out: ProposalCard[] = [];
  for (const p of list) {
    if (!names.has(p.circleId)) names.set(p.circleId, (await store.circleName(deps.pool, p.circleId)) || "the circle");
    const mine = (asks.get(p.id) ?? []).find((a) => a.userId === viewerId);
    out.push({
      id: p.id, title: p.title, circleName: names.get(p.circleId) as string, status: p.status, round: p.round, closesAt: closesAt(p, deps.now).toISOString(),
      paused: p.pausedSince != null, clearYes: p.clearYes, highPriority: p.highPriority, decidedWords: p.decidedWords, yesCount: p.yesCount, silenceCount: p.silenceCount,
      trial: p.status === "open" ? deps.trial : p.trial,
      waitingOnMe: p.status === "open" && !!mine && (mine.answer == null || (mine.answer === "call" && mine.callHeldAt != null)),
      isProposer: p.proposerUserId === viewerId, tally: tally((asks.get(p.id) ?? []).map(askIn)), link: CONSENT_HREF(p.id),
    });
  }
  return out;
}

/** The open asks waiting on one person, for "waiting on you", the connector and the digest. */
export async function myOpenAsks(deps: Pick<ConsentDeps, "pool" | "now" | "trial">, userId: string): Promise<ProposalCard[]> {
  const ids = await store.proposalIdsAsking(deps.pool, userId);
  const open = (await store.proposalsByIds(deps.pool, ids)).filter((p) => p.status === "open");
  return (await cards(deps, open, userId)).filter((c) => c.waitingOnMe);
}

// ── The daily digest (dial consent.daily_digest, off by default) ────────────

/** The hour of the day in the village's zone. */
function villageHour(at: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: timeZone || "UTC" }).format(at)) % 24;
}

/** From this hour on, in the village's zone, the day's digest may go. */
export const DIGEST_FROM_HOUR = 8;

/**
 * One notice a day to each person with proposals still waiting on their answer,
 * listing them. Keyed per person per village day, so however often the job
 * runs it sends once. It is a reminder only: it never counts towards REACHED,
 * which is the ask's own notice and email.
 */
export async function sendDigest(deps: ConsentDeps): Promise<string | void> {
  if (villageHour(deps.now, deps.timeZone) < DIGEST_FROM_HOUR) return;
  const day = civilDateKey(deps.now, deps.timeZone);
  const open = await store.openRounds(deps.pool);
  if (!open.length) return;
  const asks = await store.currentAsks(deps.pool, open);
  const waiting = new Map<string, StoredConsentProposal[]>();
  for (const p of open) {
    for (const a of asks.get(p.id) ?? []) {
      if (a.userId.startsWith("gone-")) continue;
      if (a.answer == null || (a.answer === "call" && a.callHeldAt != null)) waiting.set(a.userId, [...(waiting.get(a.userId) ?? []), p]);
    }
  }
  let sent = 0;
  for (const [userId, list] of Array.from(waiting.entries())) {
    // One key for each way the line reads: one proposal waiting, and several.
    let r: Awaited<ReturnType<typeof deps.notify>>;
    if (list.length === 1) {
      r = await deps.notify({
        userId,
        type: "consent_update",
        title: CONSENT_COPY.digestTitle(list.length),
        body: list.map((p) => `${p.title} (${shortMoment(closesAt(p, deps.now), deps.timeZone)})`).join("; ").slice(0, 900),
        link: CONSENT_HREF(list[0].id),
        actorUserId: null,
        dedupeKey: `cp-digest:${day}:${userId}`,
        words: { key: "consent.digestOne", params: {} },
      });
    } else {
      r = await deps.notify({
        userId,
        type: "consent_update",
        title: CONSENT_COPY.digestTitle(list.length),
        body: list.map((p) => `${p.title} (${shortMoment(closesAt(p, deps.now), deps.timeZone)})`).join("; ").slice(0, 900),
        link: "/governance/decisions#consent",
        actorUserId: null,
        dedupeKey: `cp-digest:${day}:${userId}`,
        words: { key: "consent.digestMany", params: { count: list.length } },
      });
    }
    if (r.fresh) sent += 1;
  }
  if (sent) return `${sent} consent digest(s)`;
}
