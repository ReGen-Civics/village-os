/**
 * WHICH DAYS A VOTE TO SEAT SOMEBODY IS ABOUT (the lead, 23 and 24 Dec 2026).
 *
 * Somebody who sits there already, or did until their place ended, can be asked for again. The village then decides on
 * the time AFTER the day they have. The days are read here, once, for everybody who says them: the door that opens the
 * vote and freezes its document (`openSeatVote`, server/routes/powerHands.ts), the form before it is sent, and the
 * ballot while it runs.
 */
import type { Pool } from "mysql2/promise";
import { civilDateKey } from "../../shared/lunar";
import type { SeatAgain } from "../../shared/seatAgain";
import type { SeatCalendar } from "../../shared/seatTerms";
import { STEWARD_VETO, holdingHasLapsed } from "./stewardship";
import type { BallotRow } from "./ballots";
import { landingOf, landingRow, type LandingDeps } from "./applyDue";
import { termForCarriedSeat } from "./seatTermLanding";

export interface SeatDays {
  /** The day their place there ends, while it runs, and the day it ended on, once it has. */
  sitsUntil: string | null;
  endedOn: string | null;
  /** The day the vote takes effect, if it carries and closes on time. */
  landsOn: string;
  /** When the time begins that the vote is about: the end of the place they have, or the vote's own day when that is later. */
  startsAt: Date;
  from: string;
  /** Their place runs until the new time begins, so nobody is missing for a day. */
  goesOn: boolean;
}

/** PURE. `place` is their row in `role_holders`, an ended one included. */
export function seatDays(place: { termEndsAt?: string | Date | null } | null | undefined, landsAt: Date, timezone: string, now: Date = new Date()): SeatDays {
  const day = (at: Date) => civilDateKey(at, timezone || "UTC");
  const ends = place?.termEndsAt ? new Date(place.termEndsAt) : null;
  const runs = !!ends && !holdingHasLapsed({ termEndsAt: ends }, now);
  const goesOn = runs && ends.getTime() >= landsAt.getTime();
  const startsAt = goesOn ? ends : landsAt;
  return { sitsUntil: runs ? day(ends) : null, endedOn: ends && !runs ? day(ends) : null, landsOn: day(landsAt), startsAt, from: day(startsAt), goesOn };
}

/** The days as the form and the ballot say them, or null for somebody who has no place there and never had one. */
export function seatAgain(days: SeatDays, names: { name: string; roleName: string }, until: string | null): SeatAgain | null {
  if (!days.sitsUntil && !days.endedOn) return null;
  return { ...names, sitsUntil: days.sitsUntil, endedOn: days.endedOn, from: days.from, until, gap: !!days.sitsUntil && !days.goesOn };
}

export interface SeatAgainReads {
  getPool(): Pool;
  places(): ReadonlyArray<{ roleId: string; userId: string; termEndsAt?: string | null }>;
  roles(): ReadonlyArray<{ id: string; name?: string; capabilities?: unknown }>;
  members: { byId(id: string): Promise<{ name?: unknown } | null | undefined> };
  firstName(name: unknown): string;
  calendar(): SeatCalendar;
  landing(): LandingDeps;
}

/**
 * What a ballot's page says about somebody who is asked for again, from the moment the vote opens until it has taken
 * effect. Null for every other ballot, and for one whose end their place has reached meanwhile by another way.
 */
export async function seatAgainOnBallot(reads: SeatAgainReads, b: BallotRow): Promise<SeatAgain | null> {
  if (b.subjectType !== "role_seat") return null;
  const carried = b.status === "passed" ? await landingRow(reads.getPool(), b.id) : null;
  if (b.status !== "open" && !(carried && ["pending", "applying", "stalled"].includes(carried.landingStatus))) return null;
  const at = b.subjectRef.indexOf("@");
  const [userId, roleId] = [b.subjectRef.slice(0, at), b.subjectRef.slice(at + 1)];
  const place = reads.places().find((h) => h.roleId === roleId && h.userId === userId);
  const role = reads.roles().find((r) => r.id === roleId);
  const member = place?.termEndsAt && role ? await reads.members.byId(userId) : null;
  if (!role || !member) return null;
  const calendar = reads.calendar();
  const days = seatDays(place, carried?.landsAt ?? landingOf(reads.landing(), { ballot: b }).landsAt ?? new Date(b.closesAt), calendar.timezone);
  const term = await termForCarriedSeat(reads.getPool(), b.id, calendar, Array.isArray(role.capabilities) && role.capabilities.includes(STEWARD_VETO));
  if (!term.ok || term.endsAt.getTime() <= days.startsAt.getTime()) return null;
  return seatAgain(days, { name: reads.firstName(member.name), roleName: role.name ?? roleId }, term.endsOn);
}
