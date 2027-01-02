/**
 * "CARRY ON" ONCE THE TERM IS OVER (23 Dec 2026).
 *
 * The term notice, the profile's next step and the season page all lead a holder to "Carry on", and a holder who
 * came a day late was refused. A role whose term has run out, or whose season has turned, can be asked for again for
 * as long as nobody else was chosen for it. This answers that one question, for the door that takes the application
 * (server/routes/seatApplications.ts) and for the season page that draws the button (server/routes/seasonPlans.ts),
 * so the page never offers what the door refuses.
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { civilDateInstant } from "../../shared/seatTerms";
import { heldBefore } from "../repos/seatApplications";

/** One live seating of the role, as either caller has read it. */
export interface RoleSeating {
  userId: string | null;
  startedAt: Date | null;
  termEndsAt: Date | null;
  lapsed: boolean;
}

/** The running season's first instant: a term the season's turn ended was over then. */
export function seasonTurnedAt(seasons: ReadonlyArray<{ id: string; startsOn: string }>, currentSeasonId: string | null | undefined, timezone: string): Date | null {
  return civilDateInstant(seasons.find((s) => s.id === currentSeasonId)?.startsOn, timezone);
}

/**
 * Whether every place in a role went to somebody chosen since this holder's own term in it was over.
 *
 * Whoever held the role beside them is not somebody chosen since. Two people who share one place both ask again when
 * their terms end, and the first of them to be renewed did not take the other's. A role still recruiting takes
 * everybody's application, theirs included.
 */
export async function placeTakenSince(
  db: Pool | PoolConnection,
  role: { id: string; seats: number; recruiting?: boolean },
  mine: RoleSeating,
  seatings: readonly RoleSeating[],
  at: { now: Date; turnedAt: Date | null },
): Promise<boolean> {
  const others = seatings.filter((s) => !s.lapsed && s.userId !== mine.userId);
  if (role.recruiting === true || others.length < role.seats) return false;
  const over = mine.termEndsAt && mine.termEndsAt.getTime() <= at.now.getTime() ? mine.termEndsAt : (at.turnedAt ?? at.now);
  const since = others.filter((s) => !s.startedAt || s.startedAt.getTime() >= over.getTime());
  if (since.length < role.seats) return false;
  const beside = await heldBefore(db, role.id, since.flatMap((s) => (s.userId ? [s.userId] : [])), over);
  return since.filter((s) => !s.userId || !beside.has(s.userId)).length >= role.seats;
}
