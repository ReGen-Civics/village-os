/**
 * WHICH MOON IS OPEN TODAY is a question about a village DAY. My moon and the moon in the corner must name the same
 * moon for the same day. The December 2026 new moon falls at 00:53 UTC on 9 December, which is 18:53 on 8 December
 * in Costa Rica, so 8 December is day 1 of the December moon on village time. Before this fix My moon chose by the
 * bare instant and showed November all of 8 December until 18:53, on a day November's own `lastDay` had already
 * given away (7 December).
 */
import { describe, expect, it } from "vitest";
import { CALENDAR_CLOCK, LUNAR_CLOCK } from "../../shared/cycleClock";
import { moonDayInstant, moonDays } from "../../shared/moonRecap";
import { defaultCycleId, resolveMoon } from "./moonRecap";

const TZ = "America/Costa_Rica";

const daysOf = (now: Date) => {
  const moon = resolveMoon(LUNAR_CLOCK, null, TZ, now);
  expect(moon).not.toBeNull();
  return moonDays(moon!.bounds, TZ);
};

describe("the moon open today follows the village day", () => {
  it("opens the December moon on 8 December from the first hour, before the evening new moon", () => {
    for (const iso of ["2026-12-08T06:30:00Z", "2026-12-08T16:00:00Z", "2026-12-09T00:30:00Z"]) {
      const now = new Date(iso);
      const days = daysOf(now);
      expect(days.firstDay).toBe("2026-12-08");
      expect(days.firstDay <= "2026-12-08" && "2026-12-08" <= days.lastDay).toBe(true);
      expect(defaultCycleId(LUNAR_CLOCK, [], now, TZ)).toBe(resolveMoon(LUNAR_CLOCK, null, TZ, now)!.bounds.id);
    }
  });

  it("keeps November through the last minute of 7 December", () => {
    const days = daysOf(new Date("2026-12-08T05:59:00Z"));
    expect(days.lastDay).toBe("2026-12-07");
  });

  it("reads the calendar clock on UTC days", () => {
    const at = moonDayInstant(new Date("2026-12-31T23:00:00-06:00"), CALENDAR_CLOCK.mode, TZ);
    expect(CALENDAR_CLOCK.boundsFor(at).id).toBe(CALENDAR_CLOCK.boundsFor(new Date("2027-01-01T05:00:00Z")).id);
  });
});
