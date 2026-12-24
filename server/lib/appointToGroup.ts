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
 *
 * A new end is a row with an id of its own, both times: the notices before and at a place's end are sent once for each id
 * (server/lib/stewardship.ts), and the person is owed them for this end as well.
 *
 * Who may appoint is the route's, unchanged. One rule follows from it: taking somebody out is an admin act, so bringing
 * the end of a running place FORWARD is one too.
 *
 * The read and the write run under the one role-holder lock, which is why two people pressing at once leave one row: the
 * second finds the first one's place running.
 *
 * A VOTE OF THE VILLAGE TO SEAT SOMEBODY AGAIN goes by the same rule (`seatByVote`). The vote is the yes, so a place that
 * still runs gets the end the village decided. It is never made shorter by one: the village takes a place back through a
 * vote of its own (`role_unseat`).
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
  /** It runs, and somebody who may not take a person out named a sooner day. Nothing is written. */
  | { did: "adminOnly"; row: R }
  /** No end could be given (shared/seatTerms.ts says why). Nothing is written. */
  | { did: "noTerm"; error: string; code: string };

const instantOf = (at: string | Date | null | undefined): Date | null => {
  const d = at ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/** The day a place ends, as the village's calendar writes it, or null for a place with no end. */
export const lastDayOf = (row: PlaceRow, timezone: string): string | null => {
  const ends = instantOf(row.termEndsAt);
  return ends ? civilDateKey(ends, timezone || "UTC") : null;
};

/** What appointing this person does, given the place they have (none, ended, running). PURE. */
export function appointmentFor<R extends PlaceRow>(
  held: R | undefined,
  ask: { id: string; roleId: string; userId: string; by: string; term: SeatTerm; dayNamed: boolean; insteadOf: string | null | undefined; mayEndSooner: boolean; timezone: string; now: Date },
): Appointment<R> {
  const { term } = ask;
  const runs = !!held && !holdingHasLapsed(held, ask.now);
  // Asked first: a place that runs is said to run, whatever the calendar could give a new one today.
  if (runs && !ask.dayNamed) return { did: "holds", row: held };
  if (!term.ok) return { did: "noTerm", error: term.error, code: term.code };
  const end = { termEndsAt: term.endsAt.toISOString(), seasonId: term.seasonId, termFollowsSeason: term.followsSeason };
  if (!runs) {
    // Spread from the ended row, so the store still knows which reading of the table this write was made on.
    const row = { ...(held as R), id: ask.id, roleId: ask.roleId, userId: ask.userId, grantedBy: ask.by, grantedAt: ask.now.toISOString(), ...end };
    return held ? { did: "again", row, before: held } : { did: "appointed", row };
  }
  const ends = instantOf(held.termEndsAt);
  if (ends?.getTime() === term.endsAt.getTime()) return { did: "holds", row: held };
  if (!ask.mayEndSooner && (!ends || term.endsAt.getTime() < ends.getTime())) return { did: "adminOnly", row: held };
  return ask.insteadOf === lastDayOf(held, ask.timezone) ? { did: "moved", row: { ...held, id: ask.id, ...end }, before: held } : { did: "ask", row: held };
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

export interface AppointAsk {
  role: { id: string; name: string; description?: string | null };
  member: { id: string; firstName: string };
  /** Who appoints, or null when no account stands behind the press. */
  by: string | null;
  /** Taking somebody out is an admin act, so ending their place sooner is one as well. */
  mayEndSooner: boolean;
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
      id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roleId: role.id,
      userId: member.id,
      by: ask.by ?? "admin",
      term: resolveSeatTerm({ requestedEndsOn: ask.requestedEndsOn, calendar: deps.calendar, capAtSeasonEnd: ask.capAtSeasonEnd, now }),
      dayNamed: String(ask.requestedEndsOn ?? "").trim() !== "",
      insteadOf: ask.insteadOf === null || typeof ask.insteadOf === "string" ? ask.insteadOf : undefined,
      mayEndSooner: ask.mayEndSooner,
      timezone: tz,
      now,
    });
    const next = answer.did === "appointed" || answer.did === "again" || answer.did === "moved" ? answer.row : null;
    if (next) await deps.write(held ? places.map((h) => (h === held ? next : h)) : [...places, next]);
    return { done: answer, holders: places.filter((h) => h.roleId === role.id).length + (answer.did === "appointed" ? 1 : 0) };
  });
  if (done.did === "noTerm") return { status: 409, body: { error: done.error, code: done.code } };

  const endsOn = lastDayOf(done.row, tz);
  if (done.did === "adminOnly") {
    return { status: 403, body: { did: done.did, endsOn, ...refusalWords("role.endingPlaceSoonerAdminAct", "{firstName} holds {name} longer than that, and ending a place sooner is an admin act. Nothing has changed.", { firstName: member.firstName, name: role.name }) } };
  }
  if (done.did === "holds" || done.did === "ask") {
    // Refused as the org chart refuses it ("They already hold this role"): a success here would say that something was done.
    const words = !endsOn
      ? refusalWords("role.alreadyHoldsPlaceWithNoEnd", "{firstName} already holds {name}, with no end date. Nothing has changed.", { firstName: member.firstName, name: role.name })
      : done.did === "ask"
        ? refusalWords("role.alreadyHoldsPlace", "{firstName} already holds {name}, until {endsOn}. Nothing has changed.", { firstName: member.firstName, name: role.name, endsOn })
        : refusalWords("role.alreadyHoldsPlacePickEnd", "{firstName} already holds {name}, until {endsOn}. Nothing has changed. To change that, pick another end date.", { firstName: member.firstName, name: role.name, endsOn });
    return { status: 409, body: { did: done.did, endsOn, ...(done.did === "ask" ? { confirmWith: "insteadOf" } : {}), ...words } };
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
        body: "Your end date was changed. When it comes the role ends, and the powers that came with it end too.",
        link: "/roles",
        actorUserId: ask.by,
        dedupeKey: `place-moved:${done.row.id}`,
        words: { key: "term.byHand", params: { roleName: role.name, endsOn } },
      });
    }
  }
  if (done.did === "appointed" || done.did === "again") {
    if (done.did === "again") await keepTermHistory(deps.pool, done.row, done.before);
    await audit(done.did === "again" ? `group:appointed-again:${who}:ended:${lastDayOf(done.before, tz)}:until:${endsOn}` : `group:appointed:${who}:until:${endsOn}`);
    await deps.addActivity("role", `${member.firstName} joined the ${role.name}`, { actorUserId: ask.by, entityType: "user", entityRef: member.id }); // its subject, for the erasure (server/repos/pulseLines.ts)
    await deps.notify({
      userId: member.id,
      type: "role_appointed",
      title: `You were appointed to the ${role.name}`,
      body: role.description ? String(role.description).slice(0, 140) : null,
      link: "/roles",
      actorUserId: ask.by,
      // Keyed on the holder row: a new place after a removal, or after the last one ended, notifies again.
      dedupeKey: `role:${done.row.id}`,
      words: { key: "role.appointed", params: { name: role.name } },
    });
  }
  return { status: 200, body: { roleId: role.id, userId: member.id, action: "add", holders, did: done.did, endsOn } };
}

/** The term a carried vote gives (`termForCarriedSeat`, server/lib/seatTermLanding.ts). */
export type VotedTerm = Pick<Extract<SeatTerm, { ok: true }>, "endsAt" | "endsOn" | "seasonId" | "followsSeason">;

/**
 * Seat somebody by a vote that carried, and answer whether anything was written and the day they sit until now: the day
 * the village decided, or a later one that their place had already. Null: their place has no end.
 */
export async function seatByVote<R extends PlaceRow>(
  deps: Pick<AppointDeps<R>, "pool" | "calendar" | "places" | "write" | "lock">,
  vote: { roleId: string; userId: string; ballotId: string; term: VotedTerm },
): Promise<{ wrote: R | null; endsOn: string | null }> {
  const { roleId, userId, ballotId } = vote;
  const tz = deps.calendar.timezone;
  const done = await deps.lock(async () => {
    const places = deps.places();
    const held = places.find((h) => h.roleId === roleId && h.userId === userId);
    const answer = appointmentFor(held, {
      id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roleId,
      userId,
      by: ballotId,
      term: { ok: true, caution: null, ...vote.term },
      dayNamed: true,
      // The village's yes is to whatever end the place has on the day the vote lands.
      insteadOf: held ? lastDayOf(held, tz) : undefined,
      mayEndSooner: false,
      timezone: tz,
      now: new Date(),
    });
    // From here on the village holds them there, whoever gave the place before.
    const next = answer.did === "moved" ? { ...answer.row, grantedBy: ballotId } : answer.did === "appointed" || answer.did === "again" ? answer.row : null;
    if (next) await deps.write(held ? places.map((h) => (h === held ? next : h)) : [...places, next]);
    return { answer, next };
  });
  const { answer, next } = done;
  if (next) {
    if (answer.did === "again") await keepTermHistory(deps.pool, next, answer.before);
    else if (answer.did === "moved") await keepTermHistory(deps.pool, next, answer.before, ballotId);
    else await recordTermStarted(deps.pool, { roleId, userId, termEndsAt: vote.term.endsAt, seasonId: vote.term.seasonId });
  }
  return { wrote: next, endsOn: next ? vote.term.endsOn : answer.did === "noTerm" ? null : lastDayOf(answer.row, tz) };
}
