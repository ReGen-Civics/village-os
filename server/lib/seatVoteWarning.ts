/**
 * THE WARNING TO SOMEBODY WHOSE PLACE ONLY A VOTE OF THE VILLAGE CAN CARRY ON (the lead, 24 Dec 2026).
 *
 * The founder, 31 Aug 2026 (docs/GOVERNANCE.md, rulings 2 and 5): "just like every role resets every season - this role
 * too needs to be voted back in to be maintained", and "If they're not voted back in then they expire when they expire!".
 * A vote needs days to open, to close and to take effect. A warning that only says "before the date" can be read in good
 * time and still leave days in which nobody holds the powers, so this one names the last good day to open the vote, and
 * once that day has passed it says when a vote opened now would take effect.
 *
 * THE DAYS ARE NOT WORKED OUT HERE. When a vote opened at some instant takes effect is asked of `seatVoteLandsAt`
 * (server/lib/seatTermLanding.ts), which reads what a real vote is stamped by, and whether it may be opened then is asked
 * of the village's own window for such votes (server/lib/governanceWindows.ts). This file steps back from the end, one
 * day of the village at a time, until a vote opened in the LAST SECOND of that day still takes effect by the end. So the
 * whole day is good, at whatever hour somebody opens it, and the day after it is not.
 *
 * Pure: the clock, the landing and the window come in. The daily watch that sends the words is `runTermWatch`
 * (server/lib/stewardship.ts); what it is handed is put together in server/lib/seatVoteWatch.ts.
 */
import { civilDateKey } from "../../shared/lunar";
import { civilDateInstant } from "../../shared/seatTerms";

/** The first warning goes out this long before the last good day, when the usual time would come later than that. */
export const OPEN_BY_NOTICE_DAYS = 7;

/**
 * How far ahead the watch looks for places a vote must carry on. The last good day lies before the end by the length of
 * the vote (30 days at most), the wait after it (a cycle at most) and, in a village that opens such votes only at certain
 * times, up to one cycle more; the week of notice comes on top.
 */
export const SEAT_VOTE_REACH_DAYS = 120;

/** How a vote to seat somebody runs in this village today. */
export interface SeatVoteRun {
  /** When a vote opened at this instant takes effect, if it carries and closes on time. */
  landsAt(openedAt: Date): Date;
  /** Whether the village lets such a vote be opened at this instant (`governance.window_role_seat`; always, unless it chose otherwise). */
  mayOpen(at: Date): boolean;
  timezone: string;
}

/**
 * The last good day to open a vote that carries a place on past `endsAt`, as the last second of that day, or null when
 * that day has passed.
 */
export function openVoteBy(endsAt: Date, run: SeatVoteRun, now: Date): Date | null {
  const zone = run.timezone || "UTC";
  const midnightOf = (at: Date) => civilDateInstant(civilDateKey(at, zone), zone) as Date;
  for (let midnight = midnightOf(endsAt); ; ) {
    const last = new Date(midnight.getTime() - 1000);
    if (last.getTime() < now.getTime()) return null;
    if (run.mayOpen(last) && run.landsAt(last).getTime() <= endsAt.getTime()) return last;
    midnight = midnightOf(last);
  }
}

export type SeatVoteWarning =
  /** A vote opened on this day at the latest leaves no day without a holder. */
  | { say: "openBy"; openBy: Date }
  /** That day has passed: a vote opened now takes effect at this instant, and until then nobody holds the place. */
  | { say: "gap"; landsAt: Date }
  /** The day has passed and the village's window for such votes is shut, so neither sentence is true today. */
  | { say: "usual" };

/**
 * What to tell somebody whose place ends at `endsAt`, or null for nothing today: on the day after the last good one a vote
 * can still be in time for some hours, and neither sentence is true of the whole of that day.
 *
 * The second sentence never waits for a rounder day. A vote opened on the first late day may take effect some hours after
 * the end, and one opened a day later can miss the new moon and come a month after it.
 */
export function seatVoteWarning(endsAt: Date, run: SeatVoteRun, now: Date): SeatVoteWarning | null {
  const openBy = openVoteBy(endsAt, run, now);
  if (openBy) return { say: "openBy", openBy };
  if (!run.mayOpen(now)) return { say: "usual" };
  const landsAt = run.landsAt(now);
  return landsAt.getTime() > endsAt.getTime() ? { say: "gap", landsAt } : null;
}
