/**
 * WHAT TRAVELS INTO THE NEXT TERM. The agreement does; the days of the term that is closing do not. The two cases that
 * reached people are held here by the door's own rule (`resolveSeatTerm`): terms that end with the season were refused
 * at the last press, and terms that end with the moon became a role of three days.
 */
import { describe, expect, it } from "vitest";
import { carriedTerms, dayInTerm } from "./carriedTerms";
import { civilDateInstant, resolveSeatTerm } from "./seatTerms";
import { parseSeatSettings, type SeatSettings } from "./seatSettings";

const ZONE = "America/Costa_Rica";
const NEXT = { firstDay: "2027-01-04", endsOn: "2027-04-04" };
const CALENDAR = {
  timezone: ZONE,
  currentSeasonId: "s-one",
  seasons: [
    { id: "s-one", startsOn: "2026-09-21", endsOn: "2027-01-03" },
    { id: "s-two", startsOn: NEXT.firstDay, endsOn: NEXT.endsOn },
  ],
};

/** The term the door writes for these settings, asked for on 24 December for the season after. */
const termOf = (settings: SeatSettings) =>
  resolveSeatTerm({
    requestedEndsOn: settings.term?.endsOn ?? null,
    calendar: CALENDAR,
    capAtSeasonEnd: false,
    now: new Date("2026-12-24T16:00:00Z"),
    startsNoEarlierThan: civilDateInstant(NEXT.firstDay, ZONE),
  });

const PAY = { kind: "fixed", currency: "XTS", amountMinor: 80_000, per: "moon" } as const;

describe("the end day of the term that is closing", () => {
  it("is refused by the door when it is copied, and ends with the season once it is carried", () => {
    const now: SeatSettings = { v: 1, term: { endsOn: "2027-01-03" }, pay: PAY };
    expect(termOf(now)).toMatchObject({ ok: false, code: "ends_before_it_starts" });
    const next = carriedTerms(now, NEXT);
    expect(next).toEqual({ v: 1, term: { endsOn: null }, pay: PAY });
    expect(termOf(next)).toMatchObject({ ok: true, endsOn: "2027-04-04", followsSeason: true });
  });

  it("is a role of three days when it is copied from a moon's term, and the whole season once it is carried", () => {
    const now: SeatSettings = { v: 1, term: { endsOn: "2027-01-07" } };
    expect(termOf(now)).toMatchObject({ ok: true, endsOn: "2027-01-07", followsSeason: false });
    expect(termOf(carriedTerms(now, NEXT))).toMatchObject({ ok: true, endsOn: "2027-04-04", followsSeason: true });
  });

  it("stands when it is later than the next season's own end, or when the writer chose it for next season", () => {
    const long: SeatSettings = { v: 1, term: { endsOn: "2027-09-21" } };
    expect(carriedTerms(long, NEXT)).toEqual(long);
    expect(carriedTerms(long, { firstDay: NEXT.firstDay })).toEqual({ v: 1, term: { endsOn: null } });
    const chosen: SeatSettings = { v: 1, term: { endsOn: "2027-02-28", reviewOn: "2026-12-15" } };
    expect(carriedTerms(chosen, NEXT, false)).toEqual({ v: 1, term: { endsOn: "2027-02-28" } });
  });
});

describe("the other days and everything agreed", () => {
  it("drops a review and a renewal day before the new term, and keeps the ones inside it", () => {
    const now: SeatSettings = { v: 1, term: { endsOn: null, reviewOn: "2026-12-15", renewalOn: "2027-02-10" } };
    expect(carriedTerms(now, NEXT)).toEqual({ v: 1, term: { endsOn: null, renewalOn: "2027-02-10" } });
    expect(dayInTerm("2027-01-04", NEXT.firstDay)).toBe("2027-01-04");
    expect(dayInTerm("2027-01-03", NEXT.firstDay)).toBeNull();
    expect(dayInTerm(null, NEXT.firstDay)).toBeNull();
  });

  it("keeps what is counted, never dated, and leaves no empty term behind", () => {
    expect(carriedTerms({ v: 1, term: { lengthMoons: 3, noticeDays: 14 } }, NEXT)).toEqual({ v: 1, term: { lengthMoons: 3, noticeDays: 14 } });
    expect(carriedTerms({ v: 1, term: { reviewOn: "2026-11-23" } }, NEXT)).toEqual({ v: 1 });
    expect(carriedTerms({ v: 1 }, NEXT)).toEqual({ v: 1 });
  });

  it("carries the pay, the commitment and the gatherings untouched, in settings the parser accepts", () => {
    const now: SeatSettings = {
      v: 1,
      term: { endsOn: "2027-01-03", noticeDays: 14 },
      clocks: { commitmentPct: 60 },
      rhythm: { gatherings: [{ label: "Circle", weekday: 1, time: "09:00" }] },
      pay: PAY,
    };
    const next = carriedTerms(now, NEXT);
    expect(next).toEqual({ ...now, term: { noticeDays: 14, endsOn: null } });
    expect(parseSeatSettings(next)).toMatchObject({ ok: true });
  });
});
