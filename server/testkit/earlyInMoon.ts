/**
 * A TEST CLOCK THAT STANDS EARLY IN A MOON (2 Dec 2026).
 *
 * A moon proposal sent in the last MOON_TERM_MIN_DAYS of a moon is for the next one (shared/openProposalTerm.ts, on
 * purpose: nobody is adopted into a role that ends days later). Suites that send one and expect its roles to start
 * "today" therefore went red for the last week of every moon: on 2 Dec 2026, a week before the 9 Dec new moon, four
 * of them failed at once on every pull request. The rule itself is tested on fixed dates in
 * shared/openProposalTerm.test.ts, both sides of the line; these suites test the letters, seats and doors around it.
 *
 * So they run on the second day of the current moon, whatever the real date: `earlyInMoonShiftMs()` is how far to
 * move the clock, from the real now, to one day and one hour after the current moon's new moon. In-process suites
 * move `Date` with `pinEarlyInMoon()`; a suite that boots the built server in a child process hands the same shift to
 * the child through `clockShiftEnv()` and `CLOCK_SHIFT_PRELOAD`, which moves the child's `Date` the same way. The
 * clock keeps running in both, so waits and timestamps still advance.
 */
import path from "node:path";
import { vi } from "vitest";
import { LUNAR_CLOCK } from "../../shared/cycleClock";
import { MOON_TERM_MIN_DAYS } from "../../shared/openProposalTerm";

const DAY_MS = 86_400_000;

/** How far to move the clock from `real` to one day and one hour into the moon `real` falls in. */
export function earlyInMoonShiftMs(real: Date = new Date()): number {
  const start = LUNAR_CLOCK.boundsFor(real).startsAt.getTime();
  return start + DAY_MS + 3_600_000 - real.getTime();
}

/** Whether `at` is far enough from its moon's end that a moon proposal sent then is for that moon. */
export function isEarlyInMoon(at: Date): boolean {
  return LUNAR_CLOCK.boundsFor(at).endsAt.getTime() - at.getTime() >= MOON_TERM_MIN_DAYS * DAY_MS;
}

/** Move this process's `Date` (only `Date`: timers are untouched) to early in the current moon. Undo with `vi.useRealTimers()`. */
export function pinEarlyInMoon(): number {
  const shift = earlyInMoonShiftMs();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + shift, shouldAdvanceTime: true });
  return shift;
}

/** The env var a child server reads the shift from, through the preload below. Only the e2e harness sets it. */
export const CLOCK_SHIFT_ENV = "TEST_CLOCK_SHIFT_MS";

/** The preload a child server is started with (`node --import <it> dist/index.js`) to move its `Date` by the shift. */
export const CLOCK_SHIFT_PRELOAD = path.resolve(__dirname, "clockShift.mjs");

export function clockShiftEnv(shift: number): Record<string, string> {
  return { [CLOCK_SHIFT_ENV]: String(Math.round(shift)) };
}
