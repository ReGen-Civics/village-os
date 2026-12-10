/**
 * THE ENGLISH OF A MOMENT IS `deadlineInVillage`'S, BYTE FOR BYTE (shared/noticeMoment.ts; the `moment` kind of value).
 *
 * Seventeen ballot notices say "Voting is open until 9 November 2026." with the date written by `deadlineInVillage` in the village's
 * own time zone. A key carries the close time instead (the instant, with the zone stored beside it) and the bell, the notice email and
 * the digest say the day from it. For an English reader the words must never differ by a character from what the producer stores, so
 * this runs BOTH functions over a table of instants and zones chosen to break a careless formatter: a month's end, a year's end, a
 * leap day, local midnight and the millisecond either side of it, both edges of a daylight-saving change, zones ahead of and behind
 * UTC, a zone on the half hour and one on the quarter hour, the date line, and a few thousand seeded random instants.
 *
 * The formatter also holds to its own rules: it reads no date through the runtime's default locale (`toLocaleDateString` is poisoned
 * for the English run) and every Intl call names its locale and its zone.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { civilDateKey } from "../../shared/lunar";
import { cleanMoment, momentWords } from "../../shared/noticeMoment";
import { deadlineInVillage } from "./villageReaders";

const ZONES = [
  "UTC",
  "America/Costa_Rica", // UTC-6, no daylight saving
  "America/New_York", // daylight saving, northern
  "America/St_Johns", // UTC-3:30
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Africa/Casablanca",
  "Asia/Kolkata", // UTC+5:30
  "Asia/Kathmandu", // UTC+5:45
  "Australia/Sydney", // daylight saving, southern
  "Australia/Lord_Howe", // a 30-minute daylight-saving step
  "Pacific/Auckland", // UTC+12/+13
  "Pacific/Kiritimati", // UTC+14: the first day on earth
  "Pacific/Pago_Pago", // UTC-11: the last
  "Etc/GMT+12",
] as const;

const same = (iso: string, zone: string) => {
  const legacy = deadlineInVillage(iso, zone);
  expect(momentWords(iso, zone, "en"), `${iso} in ${zone}`).toBe(legacy);
  return legacy;
};

/** The first instant (to the millisecond) at which `zone`'s calendar reads `day`, found by bisection on the English function's own date key. */
function startOfDay(zone: string, day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  let lo = Date.UTC(y, m - 1, d) - 36 * 3600_000;
  let hi = Date.UTC(y, m - 1, d) + 36 * 3600_000;
  // lo reads an earlier day, hi a later or equal one; find the first instant whose key is >= day.
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (civilDateKey(new Date(mid), zone) >= day) hi = mid;
    else lo = mid;
  }
  return hi;
}

describe("the English of a moment is deadlineInVillage's, on a table", () => {
  it("the days that break a careless formatter, in every zone: local midnight and the millisecond either side", () => {
    const DAYS = [
      "2026-01-01",
      "2026-02-28",
      "2026-03-01",
      "2028-02-29", // a leap day
      "2026-03-08", // New York springs forward
      "2026-03-29", // London and Berlin spring forward
      "2026-04-05", // Sydney falls back
      "2026-04-05", // Lord Howe too, by thirty minutes
      "2026-10-04", // Sydney springs forward
      "2026-10-25", // London and Berlin fall back
      "2026-11-01", // New York falls back
      "2026-11-09",
      "2026-11-30", // a month's end
      "2026-12-09",
      "2026-12-31", // a year's end
      "2027-01-01",
      "2027-12-31",
    ];
    let checked = 0;
    for (const zone of ZONES) {
      for (const day of DAYS) {
        const start = startOfDay(zone, day);
        for (const at of [start - 1, start, start + 1, start + 1000, start + 12 * 3600_000, start + 23 * 3600_000 + 59 * 60_000, start + 24 * 3600_000 - 1, start + 24 * 3600_000]) {
          same(new Date(at).toISOString(), zone);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });

  it("midnight and the minute before it, in the village's zone: the day it closes on is the day it is, not the next", () => {
    // The closes_at of a ballot opened for N days is "now + N days", so any minute of the day is possible; the edges are the risk.
    expect(same("2026-12-21T05:59:00.000Z", "America/Costa_Rica")).toBe("20 December 2026"); // 23:59 on the 20th
    expect(same("2026-12-21T06:00:00.000Z", "America/Costa_Rica")).toBe("21 December 2026"); // 00:00 on the 21st
    expect(same("2026-12-31T23:59:00.000Z", "UTC")).toBe("31 December 2026");
    expect(same("2027-01-01T00:00:00.000Z", "UTC")).toBe("1 January 2027");
    expect(same("2026-12-31T23:59:00.000Z", "Pacific/Auckland")).toBe("1 January 2027"); // already the new year there
    expect(same("2027-01-01T00:00:00.000Z", "America/New_York")).toBe("31 December 2026"); // still the old one there
    expect(same("2026-11-30T23:59:59.999Z", "UTC")).toBe("30 November 2026");
    expect(same("2026-12-01T00:00:00.000Z", "UTC")).toBe("1 December 2026");
    expect(same("2026-03-29T00:59:59.000Z", "Europe/London")).toBe("29 March 2026"); // the last second before the hour that is skipped
    expect(same("2026-03-29T01:00:00.000Z", "Europe/London")).toBe("29 March 2026");
  });

  it("every month, every zone, on its first, middle and last day: all twelve names, as the producer writes them", () => {
    const months = new Set<string>();
    for (const zone of ZONES) {
      for (let m = 1; m <= 12; m++) {
        for (const d of [1, 15, 28]) {
          const said = same(`2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00:00.000Z`, zone);
          months.add(said.split(" ")[1]);
        }
      }
    }
    expect([...months].sort()).toEqual(["April", "August", "December", "February", "January", "July", "June", "March", "May", "November", "October", "September"]);
  });

  it("a few thousand seeded random instants in every zone", () => {
    let seed = 20261209;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const FROM = Date.UTC(2020, 0, 1);
    const SPAN = Date.UTC(2036, 0, 1) - FROM;
    let n = 0;
    for (const zone of ZONES) {
      for (let i = 0; i < 400; i++) {
        same(new Date(FROM + Math.floor(next() * SPAN)).toISOString(), zone);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(5000);
  });

  it("the same instant written with an offset, as a Date, or with fewer digits reads the same day", () => {
    for (const zone of ZONES) {
      const want = deadlineInVillage("2026-11-09T04:59:59.000Z", zone);
      expect(momentWords("2026-11-08T22:59:59-06:00", zone, "en")).toBe(want);
      expect(momentWords("2026-11-09T04:59:59Z", zone, "en")).toBe(want);
      expect(momentWords(new Date("2026-11-09T04:59:59.000Z"), zone, "en")).toBe(want);
      expect(momentWords(cleanMoment("2026-11-09T10:29:59+05:30"), zone, "en")).toBe(want);
    }
  });

  it("what it will not say, deadlineInVillage says differently on purpose: an unknown zone is no words, not UTC", () => {
    expect(deadlineInVillage("2026-12-21T05:59:59.000Z", "Not/AZone")).toBe("21 December 2026"); // the producer's English falls back to UTC
    expect(momentWords("2026-12-21T05:59:59.000Z", "Not/AZone", "en")).toBeNull(); // so the key stores no words and that English stands
  });
});

describe("the English does not depend on the runtime's default locale or its ICU long dates", () => {
  afterEach(() => vi.restoreAllMocks());

  it("never reads a date through toLocaleDateString, and every Intl.DateTimeFormat names its locale and its zone", () => {
    const calls: Array<{ locale: unknown; zone: unknown }> = [];
    const RealDTF = Intl.DateTimeFormat;
    const spy = vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (this: unknown, locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
      calls.push({ locale, zone: options?.timeZone });
      return new RealDTF(locale, options);
    } as never);
    const poisoned = vi.spyOn(Date.prototype, "toLocaleDateString").mockImplementation(() => {
      throw new Error("the English of a moment must not come from the runtime's long-date data");
    });
    try {
      for (const zone of ZONES) expect(momentWords("2026-11-09T04:59:59.000Z", zone, "en")).toMatch(/^\d{1,2} [A-Z][a-z]+ 2026$/);
      expect(momentWords("2026-11-09T04:59:59.000Z", "UTC", null)).toBe("9 November 2026");
    } finally {
      poisoned.mockRestore();
      spy.mockRestore();
    }
    expect(calls.length).toBeGreaterThan(ZONES.length);
    for (const c of calls) {
      expect(typeof c.locale, "an Intl call with no explicit locale reads the runtime's default").toBe("string");
      expect(typeof c.zone, "an Intl call with no explicit zone reads the device's").toBe("string");
    }
  });

  it("is the same on every English locale tag, and never reads the reader's zone", () => {
    const want = momentWords("2026-12-21T05:59:59.000Z", "America/Costa_Rica", "en");
    for (const l of ["en-US", "en-GB", "en-AU", "en-XA", "EN"]) expect(momentWords("2026-12-21T05:59:59.000Z", "America/Costa_Rica", l), l).toBe(want);
    const saved = process.env.TZ;
    for (const deviceZone of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
      process.env.TZ = deviceZone;
      expect(momentWords("2026-12-21T05:59:59.000Z", "America/Costa_Rica", "en"), `device zone ${deviceZone}`).toBe("20 December 2026");
    }
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  });
});

describe("Spanish: the same day, in Spanish words", () => {
  it("is the day deadlineInVillage names, with the month in Spanish and the order Spanish uses", () => {
    const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    let seed = 7;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    for (const zone of ZONES) {
      for (let i = 0; i < 60; i++) {
        const iso = new Date(Date.UTC(2026, 0, 1) + Math.floor(next() * 365 * 86400_000)).toISOString();
        const en = deadlineInVillage(iso, zone).split(" ");
        const es = momentWords(iso, zone, "es")!;
        expect(es, `${iso} in ${zone}`).toBe(`${en[0]} de ${MONTHS[["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].indexOf(en[1])]} de ${en[2]}`);
      }
    }
  });
});
