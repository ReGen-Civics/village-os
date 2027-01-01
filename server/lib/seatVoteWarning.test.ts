/**
 * THE LAST GOOD DAY TO OPEN A VOTE THAT CARRIES A PLACE ON (server/lib/seatVoteWarning.ts).
 *
 * The landing is the real one, `seatVoteLandsAt`, which reads what a vote is stamped by. The days in the table are worked
 * out by hand from the new moons of 2027 (7 January 20:25, 6 February 15:57, 8 March 09:30, 6 April 23:52, all UTC) and
 * the first of each month: a vote closes its length after it opens, and takes effect at the next new moon (or month), or
 * 72 hours after it closed when that is later. The second half asks the same rule of many villages, hour by hour.
 */
import { describe, expect, it } from "vitest";
import { CALENDAR_CLOCK, LUNAR_CLOCK, type CycleClock } from "../../shared/cycleClock";
import { civilDateKey } from "../../shared/lunar";
import { civilDateInstant } from "../../shared/seatTerms";
import { ALWAYS_OPEN, openingRefusal, type WindowShape } from "./governanceWindows";
import { openVoteBy, seatVoteWarning, SEAT_VOTE_REACH_DAYS, type SeatVoteRun } from "./seatVoteWarning";
import { seatVoteLandsAt } from "./seatTermLanding";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (iso: string) => new Date(iso);
const COSTA_RICA = "America/Costa_Rica"; // six hours behind UTC

/** A village: its clock, its zone, how long its votes last, how long a carried one waits, and when such votes may be opened. */
const village = (over: { clock?: CycleClock; timezone?: string; days?: number; vetoHours?: number; window?: WindowShape } = {}): SeatVoteRun => {
  const { clock = LUNAR_CLOCK, timezone = COSTA_RICA, days = 7, vetoHours = 72, window = ALWAYS_OPEN } = over;
  return {
    timezone,
    landsAt: (openedAt) => seatVoteLandsAt({ vetoHours: () => vetoHours, nextBoundaryAfter: (after) => clock.nextBoundaryAfter(after) }, days, openedAt),
    mayOpen: (when) => openingRefusal({ subjectType: "role_seat", durationDays: days, at: when }, { clock, season: null, shapeOf: () => window, voteDays: days, graceDays: 0 }) === null,
  };
};
const endOf = (day: string, zone = COSTA_RICA) => civilDateInstant(day, zone) as Date;
/** The day as the village's calendar writes it. */
const dayOf = (when: Date | null, zone = COSTA_RICA) => (when ? civilDateKey(when, zone) : null);

describe("the last good day, worked out by hand", () => {
  const LONG_BEFORE = at("2026-12-01T12:00:00Z");
  const by = (day: string, over: Parameters<typeof village>[0] = {}) => dayOf(openVoteBy(endOf(day, over.timezone), village(over), LONG_BEFORE), over.timezone);

  it("before a season's end, which is also across a month's end: the new moon of 8 March has to be reached", () => {
    expect(by("2027-03-21")).toBe("2027-02-28");
  });

  it("in a village whose vote lasts one day, and in one whose vote lasts fourteen", () => {
    expect(by("2027-03-21", { days: 1 })).toBe("2027-03-06");
    expect(by("2027-03-21", { days: 14 })).toBe("2027-02-21");
  });

  it("when the end comes within three days after a new moon, the 72 hours decide", () => {
    expect(by("2027-02-08")).toBe("2027-01-28");
    expect(by("2027-02-08", { days: 1 })).toBe("2027-02-03");
    expect(by("2027-02-08", { days: 14 })).toBe("2027-01-21");
  });

  it("before a month's end, in a village that keeps calendar months, west of UTC and in it", () => {
    for (const timezone of [COSTA_RICA, "UTC"]) {
      expect(by("2027-04-01", { clock: CALENDAR_CLOCK, timezone }), timezone).toBe("2027-03-21");
      expect(by("2027-04-01", { clock: CALENDAR_CLOCK, timezone, days: 1 }), timezone).toBe("2027-03-27");
      expect(by("2027-04-01", { clock: CALENDAR_CLOCK, timezone, days: 14 }), timezone).toBe("2027-03-14");
    }
    expect(dayOf(openVoteBy(endOf("2028-04-01", "UTC"), village({ clock: CALENDAR_CLOCK, timezone: "UTC", days: 28 }), LONG_BEFORE), "UTC"), "a leap day").toBe("2028-02-29");
  });

  it("east of UTC the first of April begins before the month does there, so the vote has to be open a month sooner", () => {
    expect(by("2027-04-01", { clock: CALENDAR_CLOCK, timezone: "Pacific/Auckland" })).toBe("2027-02-21");
  });

  it("a place that ends at the very moment of a new moon is carried on by a vote that takes effect at that moment", () => {
    const moon = at("2027-03-08T09:30:00Z");
    const last = openVoteBy(moon, village(), LONG_BEFORE) as Date;
    expect(dayOf(last)).toBe("2027-02-25");
    expect(village().landsAt(last)).toEqual(moon);
  });

  it("in a village whose stewards have thirty days to stop a change", () => {
    expect(by("2027-03-21", { vetoHours: 720 })).toBe("2027-02-11");
  });
});

describe("the same rule in many villages, hour by hour", () => {
  const zones = [COSTA_RICA, "UTC", "Pacific/Auckland", "America/New_York", "Asia/Kolkata"];
  const cases = zones.flatMap((timezone) =>
    [LUNAR_CLOCK, CALENDAR_CLOCK].flatMap((clock) =>
      [1, 7, 14, 30].map((days) => ({ timezone, clock, days })),
    ),
  );

  it("every hour of the last good day is in time, and the last hour of the next day is not", () => {
    let looked = 0;
    for (const c of cases) {
      const run = village(c);
      // Ends through a whole year, in steps that fall on every day of a moon and of a month.
      for (let n = 0; n < 12; n++) {
        const day = civilDateKey(new Date(Date.UTC(2027, 2, 1) + n * 31 * DAY + n * 2 * DAY), c.timezone);
        const ends = endOf(day, c.timezone);
        const last = openVoteBy(ends, run, new Date(ends.getTime() - SEAT_VOTE_REACH_DAYS * DAY)) as Date;
        const what = `${c.timezone} ${c.clock.mode} ${c.days} ${day}`;
        expect(last, what).not.toBeNull();
        const midnight = endOf(dayOf(last, c.timezone) as string, c.timezone);
        for (let h = midnight.getTime(); h <= last.getTime(); h += HOUR) expect(run.landsAt(new Date(h)).getTime(), `${what}, at ${new Date(h).toISOString()}`).toBeLessThanOrEqual(ends.getTime());
        const tomorrow = endOf(civilDateKey(new Date(last.getTime() + 1000), c.timezone), c.timezone);
        const dayAfter = endOf(civilDateKey(new Date(tomorrow.getTime() + 26 * HOUR), c.timezone), c.timezone);
        expect(run.landsAt(new Date(dayAfter.getTime() - 1000)).getTime(), `${what}, the last second of the next day`).toBeGreaterThan(ends.getTime());
        looked += 1;
      }
    }
    expect(looked).toBe(cases.length * 12);
  });
});

describe("what is said on a day", () => {
  const ends = endOf("2027-03-21");
  const said = (now: string, run = village(), end = ends) => seatVoteWarning(end, run, at(now));

  it("until the last second of the last good day, that day", () => {
    for (const now of ["2027-02-01T12:00:00Z", "2027-02-28T12:00:00Z", "2027-03-01T05:59:59Z"]) {
      const w = said(now);
      expect(w?.say, now).toBe("openBy");
      expect(w?.say === "openBy" && dayOf(w.openBy)).toBe("2027-02-28");
    }
  });

  it("after it, the day a vote opened now takes effect, from the first moment on", () => {
    // Opened on 1 March before 03:30 there it would still be in time by the new moon, so nothing is said in those hours.
    expect(said("2027-03-01T06:00:00Z")).toBeNull();
    const late = said("2027-03-01T18:00:00Z");
    expect(late).toEqual({ say: "gap", landsAt: at("2027-04-06T23:52:00Z") });
    expect(village().landsAt(at("2027-03-01T18:00:00Z")), "the very instant a real vote is stamped with").toEqual(at("2027-04-06T23:52:00Z"));
  });

  it("on the first late day at once, when it is late by hours: a day later it can be a month", () => {
    const soon = endOf("2027-02-08");
    expect(said("2027-01-29T18:00:00Z", village(), soon), "twelve hours after the end").toEqual({ say: "gap", landsAt: at("2027-02-08T18:00:00Z") });
    expect(said("2027-01-30T18:00:00Z", village(), soon), "the new moon is missed").toEqual({ say: "gap", landsAt: at("2027-03-08T09:30:00Z") });
  });

  it("names only a day on which the village lets such a vote be opened", () => {
    // Such votes open in the first ten days of a moon here, and a vote lasts seven: from 6 February 15:57 for three days.
    const windowed = village({ window: { kind: "custom", fromDay: 1, toDay: 10 } });
    const w = said("2027-02-01T12:00:00Z", windowed);
    expect(w?.say === "openBy" && dayOf(w.openBy)).toBe("2027-02-08");
    expect(windowed.mayOpen(at("2027-02-20T12:00:00Z")), "control: shut").toBe(false);
    expect(said("2027-02-20T12:00:00Z", windowed), "shut, and the day has passed: neither sentence would be true").toEqual({ say: "usual" });
    expect(said("2027-03-09T12:00:00Z", windowed)?.say, "open again, too late").toBe("gap");
  });

  it("a place that has ended has no last day", () => {
    expect(openVoteBy(ends, village(), new Date(ends.getTime() + 1000))).toBeNull();
  });
});
