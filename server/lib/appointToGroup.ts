/**
 * APPOINTING SOMEBODY TO A POWER GROUP WHO MAY ALREADY HAVE A PLACE IN IT (the lead, 23 Dec 2026).
 *
 * `role_holders` holds one row for each person and group, and a place that has ended keeps its row. Appointing the same
 * person again found that row, wrote nothing and answered success: the page said "Appointed" and every power stayed shut.
 *
 *   - NOBODY THERE: a place is given, as ever.
 *   - THE PLACE HAS ENDED: a new one stands in its stead, in one write, and the ended term goes to the history
 *     (`role_holder_terms`).
 *   - IT STILL RUNS: nothing is written, and the answer says until when. When the appointer named another day, the answer
 *     asks whether to move the end there. The yes is a second request that names the day it was asked about (`insteadOf`):
 *     when somebody else has moved the end meanwhile, it is asked again. One write swaps the end, so no power is missing
 *     for a moment.
 *   - THEY HOLD IT THROUGH A ROLE on the org chart (server/lib/seatGrants.ts): nothing is written, and the answer says so.
 *
 * A new end is a row with an id of its own, both times: the notices before and at a place's end are sent once for each id
 * (server/lib/stewardship.ts), and the person is owed them for this end as well.
 *
 * WHO MAY. Who may appoint is the route's, unchanged. A term is the village's agreement with an end in it (the founder,
 * 31 Aug 2026: "this role too needs to be voted back in to be maintained"), so whoever appoints gives a place, and gives
 * one again that has ended, and moving the end of one that runs is an admin act, as taking somebody out is. Nobody keeps
 * THEMSELVES in either way: only an account that is itself admin or founder does that, which is also why a sooner end
 * never closes the last way into the admin panel. A later end asks what giving a place asks, the stage.
 *
 * The read and the write run under the one role-holder lock, which is why two people pressing at once leave one row: the
 * second finds the first one's place running.
 *
 * A VOTE OF THE VILLAGE TO SEAT SOMEBODY AGAIN goes by the same rule (`seatByVote`). The vote is the yes, so a place that
 * still runs gets the later end the village decided. An admin may name a sooner end; a vote to seat somebody never does:
 * the village takes a place back through a vote of its own (`role_unseat`).
 */
import type { Pool } from "mysql2/promise";
import { civilDateKey } from "../../shared/lunar";
import { resolveSeatTerm, type SeatCalendar, type SeatTerm } from "../../shared/seatTerms";
import { closeTerm, insertTerm, openTermRow, restampOpenTerm } from "../repos/roleHolderTerms";
import { recordEvent } from "./events";
import type { NotifyInput } from "./notify";
import { refusalWords } from "./refuse";
import { holdingHasLapsed, recordTermStarted } from "./stewardship";

/** The fields of a `role_holders` row this reads and writes. */
export interface PlaceRow {
  id: string;
  roleId: string;
  userId: string;
  grantedBy?: string;
  grantedAt: string;
  termEndsAt?: string | null;
  seasonId?: string | null;
  termFollowsSeason?: boolean;
}

export type Appointment<R extends PlaceRow> =
  /** Nobody held it. */
  | { did: "appointed"; row: R }
  /** The place had ended, and a new one stands in its stead. */
  | { did: "again"; row: R; before: R }
  /** It runs, and its end was moved. */
  | { did: "moved"; row: R; before: R }
  /** It runs, and nothing else was asked. Nothing is written. */
  | { did: "holds"; row: R }
  /** It runs, and another day was named without a yes to the end it has now. Nothing is written. */
  | { did: "ask"; row: R }
  /** They hold the group through a role on the org chart. Nothing is written. */
  | { did: "throughRole" }
  /** It is the appointer's own place, running or ended, and somebody else says how long it lasts. Nothing is written. */
  | { did: "own"; row: R }
  /** It runs, and somebody who is no admin named another day. Nothing is written. */
  | { did: "adminOnly"; row: R }
  /** They have not reached the stage the group asks for: no place is given and none lengthened. Nothing is written. */
  | { did: "belowStage" }
  /** No end could be given (shared/seatTerms.ts says why). Nothing is written. */
  | { did: "noTerm"; error: string; code: string };

const instantOf = (at: string | Date | null | undefined): Date | null => {
  const d = at ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

const endOf = (term: Extract<SeatTerm, { ok: true }>) => ({ termEndsAt: term.endsAt.toISOString(), seasonId: term.seasonId, termFollowsSeason: term.followsSeason });

/** The day a place ends, as the village's calendar writes it, or null for a place with no end. */
export const lastDayOf = (row: PlaceRow, timezone: string): string | null => {
  const ends = instantOf(row.termEndsAt);
  return ends ? civilDateKey(ends, timezone || "UTC") : null;
};

/** Who appoints whom, as the route knows it before anything is written. */
export interface Standing {
  /** Moving the end of a place that runs is an admin act, as taking somebody out is. */
  mayMoveEnd: boolean;
  /** The person appointed is the one who appoints, and their account is not itself admin or founder. */
  own: boolean;
  /** They hold the group through a role on the org chart now. */
  throughRole: boolean;
  /** The stage the group asks for, when they have not reached it. */
  belowStage: { id: string; name: string } | null;
}

/** What appointing this person does, given the place they have (none, ended, running). PURE. */
export function appointmentFor<R extends PlaceRow>(
  held: R | undefined,
  ask: Standing & { id: string; roleId: string; userId: string; by: string; term: SeatTerm; dayNamed: boolean; insteadOf: string | null | undefined; timezone: string; now: Date },
): Appointment<R> {
  const { term } = ask;
  const noTerm = (t: Extract<SeatTerm, { ok: false }>) => ({ did: "noTerm", error: t.error, code: t.code }) as const;
  if (!held || holdingHasLapsed(held, ask.now)) {
    if (ask.throughRole) return { did: "throughRole" };
    if (held && ask.own) return { did: "own", row: held };
    if (ask.belowStage) return { did: "belowStage" };
    if (!term.ok) return noTerm(term);
    // Spread from the ended row, so the store still knows which reading of the table this write was made on.
    const row = { ...(held as R), id: ask.id, roleId: ask.roleId, userId: ask.userId, grantedBy: ask.by, grantedAt: ask.now.toISOString(), ...endOf(term) };
    return held ? { did: "again", row, before: held } : { did: "appointed", row };
  }
  const ends = instantOf(held.termEndsAt);
  // Asked first: a place that runs is said to run, whatever the calendar could give a new one today.
  if (!ask.dayNamed || (term.ok && ends?.getTime() === term.endsAt.getTime())) return { did: "holds", row: held };
  if (ask.own) return { did: "own", row: held };
  if (!ask.mayMoveEnd) return { did: "adminOnly", row: held };
  if (!term.ok) return noTerm(term);
  if (ask.insteadOf !== lastDayOf(held, ask.timezone)) return { did: "ask", row: held };
  if (ends && term.endsAt.getTime() > ends.getTime() && ask.belowStage) return { did: "belowStage" };
  return { did: "moved", row: { ...held, id: ask.id, ...endOf(term) }, before: held };
}

/**
 * Keep the history of the terms (`role_holder_terms`) true. With `ended`, that term is closed and the new one is opened;
 * without it, the end of the open term moves. A term that reached its day is closed on that day, by nobody; one that a
 * vote took the place of (`byBallot`) is closed now, by that vote. The record, never the authority: the gate reads
 * `role_holders` alone, so a failure here is logged and takes nothing back.
 */
async function keepTermHistory(pool: Pool, row: PlaceRow, ended: PlaceRow | null, byBallot: string | null = null): Promise<void> {
  const { roleId, userId } = row;
  const endsAt = instantOf(row.termEndsAt);
  try {
    if (!ended) {
      if (endsAt) await restampOpenTerm(pool, roleId, userId, endsAt);
      return;
    }
    const endedOn = (byBallot ? null : instantOf(ended.termEndsAt)) ?? new Date();
    let open = await openTermRow(pool, roleId, userId);
    if (!open) {
      // An appointment by hand never opened one, and the row it stood in is gone now.
      const id = `rht-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await insertTerm(pool, { id, roleId, userId, startedAt: instantOf(ended.grantedAt) ?? endedOn, termEndsAt: endedOn, seasonId: ended.seasonId ?? null });
      open = await openTermRow(pool, roleId, userId);
    }
    if (open) await closeTerm(pool, open.id, endedOn, byBallot);
    await recordTermStarted(pool, { roleId, userId, termEndsAt: endsAt, seasonId: row.seasonId ?? null, startedAt: byBallot ? endedOn : new Date(row.grantedAt) });
  } catch (err) {
    console.error(`[appoint] the term history of ${userId} in ${roleId} was not written; the place itself stands`, err);
  }
}

export interface AppointDeps<R extends PlaceRow> {
  pool: Pool;
  calendar: SeatCalendar;
  /** Every place the store holds, the write of all of them, and the one lock over both. */
  places(): R[];
  write(rows: R[]): Promise<void>;
  lock<T>(fn: () => Promise<T>): Promise<T>;
  addActivity(kind: string, text: string, about: { actorUserId: string | null; entityType: string; entityRef: string }): unknown;
  notify(n: NotifyInput): Promise<unknown>;
}

export interface AppointAsk extends Standing {
  role: { id: string; name: string; description?: string | null };
  /** The person who was found. */
  member: { id: string; firstName: string };
  /** Who appoints, or null when no account stands behind the press. */
  by: string | null;
  /** The day as it was sent, or nothing for "with the season". */
  requestedEndsOn: unknown;
  capAtSeasonEnd: boolean;
  /** The yes to `ask`: the day the place ended on when it was asked (null: it had no end). Anything else is no yes. */
  insteadOf: unknown;
}

/** Appoint, and answer with what was really done. Nothing that failed to be written is ever announced. */
export async function appointToGroup<R extends PlaceRow>(deps: AppointDeps<R>, ask: AppointAsk): Promise<{ status: number; body: Record<string, unknown> }> {
  const { role, member } = ask;
  const tz = deps.calendar.timezone;
  const { done, holders } = await deps.lock(async () => {
    const now = new Date();
    const places = deps.places();
    const held = places.find((h) => h.roleId === role.id && h.userId === member.id);
    const answer = appointmentFor(held, {
      ...ask,
      id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roleId: role.id,
      userId: member.id,
      by: ask.by ?? "admin",
      term: resolveSeatTerm({ requestedEndsOn: ask.requestedEndsOn, calendar: deps.calendar, capAtSeasonEnd: ask.capAtSeasonEnd, now }),
      dayNamed: String(ask.requestedEndsOn ?? "").trim() !== "",
      insteadOf: ask.insteadOf === null || typeof ask.insteadOf === "string" ? ask.insteadOf : undefined,
      timezone: tz,
      now,
    });
    const next = answer.did === "appointed" || answer.did === "again" || answer.did === "moved" ? answer.row : null;
    if (next) await deps.write(held ? places.map((h) => (h === held ? next : h)) : [...places, next]);
    return { done: answer, holders: places.filter((h) => h.roleId === role.id).length + (answer.did === "appointed" ? 1 : 0) };
  });

  // Nothing was written: every answer from here to the audit is refused as the org chart refuses it ("They already hold
  // this role"), because a success would say that something was done.
  if (done.did === "noTerm") return { status: 409, body: { error: done.error, code: done.code } };
  if (done.did === "belowStage") {
    return { status: 409, body: { ...refusalWords("role.notReachedStageRoleAsks", "{firstName} has not reached the {stageName} stage this role asks for.", { firstName: member.firstName, stageName: ask.belowStage?.name ?? "" }), minStage: ask.belowStage?.id } };
  }
  if (done.did === "throughRole") {
    return { status: 409, body: { did: "holds", throughRole: true, ...refusalWords("role.alreadyHoldsThroughRole", "{firstName} already holds {name} through their role on the org chart. Nothing has changed.", { firstName: member.firstName, name: role.name }) } };
  }
  const endsOn = lastDayOf(done.row, tz);
  if (done.did === "own") {
    return { status: 403, body: { did: done.did, endsOn, ...refusalWords("role.ownPlaceSomebodyElseSetsEnd", "This is your own place, so somebody else sets when it ends. Nothing has changed.") } };
  }
  if (done.did === "holds" || done.did === "ask" || done.did === "adminOnly") {
    // Only somebody who may move the end is told how, and the page draws the button for it from this.
    const mayMove = ask.mayMoveEnd && !ask.own;
    const words = !endsOn
      ? refusalWords("role.alreadyHoldsPlaceWithNoEnd", "{firstName} already holds {name}, with no end date. Nothing has changed.", { firstName: member.firstName, name: role.name })
      : done.did === "adminOnly"
        ? refusalWords("role.movingEndAdminAct", "{firstName} already holds {name}, until {endsOn}. Moving that day is an admin act. Nothing has changed.", { firstName: member.firstName, name: role.name, endsOn })
        : done.did === "ask" || !mayMove
          ? refusalWords("role.alreadyHoldsPlace", "{firstName} already holds {name}, until {endsOn}. Nothing has changed.", { firstName: member.firstName, name: role.name, endsOn })
          : refusalWords("role.alreadyHoldsPlacePickEnd", "{firstName} already holds {name}, until {endsOn}. Nothing has changed. To change that, pick another end date.", { firstName: member.firstName, name: role.name, endsOn });
    return { status: done.did === "adminOnly" ? 403 : 409, body: { did: done.did, endsOn, ...(mayMove ? { confirmWith: "insteadOf" } : {}), ...words } };
  }

  const audit = (text: string) => recordEvent(deps.pool, { kind: "audit", text, actorUserId: ask.by, entityType: "user", entityRef: member.id, audience: "admin" });
  const who = `${role.id}:${member.id}`;
  if (done.did === "moved") {
    const wasOn = lastDayOf(done.before, tz);
    await keepTermHistory(deps.pool, done.row, null);
    await audit(`group:end-moved:${who}:from:${wasOn ?? "no-end"}:to:${endsOn}`);
    if (endsOn) {
      await deps.notify({
        userId: member.id,
        type: "term_expiring",
        title: `Your term as ${role.name} now ends on ${endsOn}`,
        body: wasOn
          ? `It used to end on ${wasOn}. On the new day the role ends, and its powers with it.`
          : "It had no end date until now. On that day the role ends, and its powers with it.",
        link: "/roles",
        actorUserId: ask.by,
        dedupeKey: `place-moved:${done.row.id}`,
        words: wasOn ? { key: "term.byHand", params: { roleName: role.name, endsOn, wasOn } } : { key: "term.byHandFirstEnd", params: { roleName: role.name, endsOn } },
      });
    }
  }
  if (done.did === "appointed" || done.did === "again") {
    if (done.did === "again") await keepTermHistory(deps.pool, done.row, done.before);
    await audit(done.did === "again" ? `group:appointed-again:${who}:ended:${lastDayOf(done.before, tz)}:until:${endsOn}` : `group:appointed:${who}:until:${endsOn}`);
    await deps.addActivity("role", done.did === "again" ? `${member.firstName} holds ${role.name} again` : `${member.firstName} joined the ${role.name}`, { actorUserId: ask.by, entityType: "user", entityRef: member.id }); // its subject, for the erasure (server/repos/pulseLines.ts)
    await deps.notify({
      userId: member.id,
      type: "role_appointed",
      title: endsOn ? `You were appointed to the ${role.name}, until ${endsOn}` : `You were appointed to the ${role.name}`,
      body: role.description ? String(role.description).slice(0, 140) : null,
      link: "/roles",
      actorUserId: ask.by,
      // Keyed on the holder row: a new place after a removal, or after the last one ended, notifies again.
      dedupeKey: `role:${done.row.id}`,
      words: endsOn ? { key: "role.appointedUntil", params: { name: role.name, endsOn } } : { key: "role.appointed", params: { name: role.name } },
    });
  }
  return { status: 200, body: { roleId: role.id, userId: member.id, action: "add", holders, did: done.did, endsOn } };
}

/** The term a carried vote gives (`termForCarriedSeat`, server/lib/seatTermLanding.ts). */
export type VotedTerm = Pick<Extract<SeatTerm, { ok: true }>, "endsAt" | "endsOn" | "seasonId" | "followsSeason">;

/**
 * Seat somebody by a vote that carried, and answer what was written, if anything, whether they had a place there before
 * (running or ended), and the day they sit until now: the day the village decided, or a later one that their place had
 * already. Null: their place has no end.
 */
export async function seatByVote<R extends PlaceRow>(
  deps: Pick<AppointDeps<R>, "pool" | "calendar" | "places" | "write" | "lock">,
  vote: { roleId: string; userId: string; ballotId: string; term: VotedTerm },
): Promise<{ wrote: R | null; again: boolean; endsOn: string | null }> {
  const { roleId, userId, ballotId } = vote;
  const tz = deps.calendar.timezone;
  const done = await deps.lock(async () => {
    const now = new Date();
    const places = deps.places();
    const held = places.find((h) => h.roleId === roleId && h.userId === userId);
    // Never sooner: a place with no end, and one that runs to that day or past it, stay as they are.
    const ends = held ? instantOf(held.termEndsAt) : null;
    if (held && !holdingHasLapsed(held, now) && !(ends && ends.getTime() < vote.term.endsAt.getTime())) return { next: null, answer: null, again: true, until: lastDayOf(held, tz) };
    const answer = appointmentFor(held, {
      id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roleId,
      userId,
      by: ballotId,
      term: { ok: true, caution: null, ...vote.term },
      dayNamed: true,
      // The village's yes is to whatever end the place has on the day the vote lands, and it is the village that gives the
      // place: the stage was asked before this (`role_seat` in server/index.ts).
      insteadOf: held ? lastDayOf(held, tz) : undefined,
      mayMoveEnd: true, own: false, throughRole: false, belowStage: null,
      timezone: tz,
      now,
    });
    // From here on the village holds them there, whoever gave the place before.
    const next = answer.did === "moved" ? { ...answer.row, grantedBy: ballotId } : answer.did === "appointed" || answer.did === "again" ? answer.row : null;
    if (next) await deps.write(held ? places.map((h) => (h === held ? next : h)) : [...places, next]);
    return { next, answer, again: !!held, until: vote.term.endsOn };
  });
  const { next, answer } = done;
  if (next && answer) {
    if (answer.did === "again") await keepTermHistory(deps.pool, next, answer.before);
    else if (answer.did === "moved") await keepTermHistory(deps.pool, next, answer.before, ballotId);
    // The record, never the authority: like the two above, a failure here takes nothing back.
    else await recordTermStarted(deps.pool, { roleId, userId, termEndsAt: vote.term.endsAt, seasonId: vote.term.seasonId }).catch((err) => console.error(`[appoint] the term history of ${userId} in ${roleId} was not written; the place itself stands`, err));
  }
  return { wrote: next, again: done.again, endsOn: done.until };
}
