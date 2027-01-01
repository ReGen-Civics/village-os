/**
 * The organiser's Repeats list: the month-by-weekday choices come from the
 * start date as typed, and what is picked round-trips through the stored
 * rule so editing a first-Friday series shows the first Friday again.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { fromBox, toBox, recurrenceToRepeat, repeatChoicesFor, repeatToRecurrence } from "./gatheringFormTimes";

describe("Repeats choices", () => {
  beforeAll(() => { i18n.load("en", {}); i18n.activate("en"); });

  it("a start on the first Friday offers the first Friday, and no weekday rule without a start", () => {
    const labels = repeatChoicesFor("2026-11-06T11:00").map((c) => c.label);
    expect(labels).toContain("First Friday of every month");
    expect(labels).not.toContain("Last Friday of every month");
    expect(repeatChoicesFor("").some((c) => c.value.startsWith("monthly-nth:"))).toBe(false);
  });

  it("a start on a fourth Friday that is also the last offers both", () => {
    const values = repeatChoicesFor("2026-11-27T11:00").map((c) => c.value);
    expect(values).toEqual(expect.arrayContaining(["monthly-nth:4:5", "monthly-nth:-1:5"]));
  });

  it("reads the date as typed, so a late-evening start keeps its own weekday", () => {
    expect(repeatChoicesFor("2026-11-06T23:30").map((c) => c.value)).toContain("monthly-nth:1:5");
  });

  it("round-trips the choice through the stored rule", () => {
    const rule = repeatToRecurrence("monthly-nth:1:5", "2026-11-06T11:00");
    expect(rule).toEqual({ freq: "monthly", byNthWeekday: { nth: 1, weekday: 5 } });
    expect(recurrenceToRepeat(rule)).toBe("monthly-nth:1:5");
    expect(recurrenceToRepeat({ freq: "monthly", byMonthDay: 6 })).toBe("monthly");
    expect(repeatToRecurrence("monthly-nth:5:5", "2026-11-06T11:00")).toBeNull();
  });
});

/** The boxes are village time whatever zone the browser is in: the zones here stand for a village that is not the runner's. */
describe("the start and end boxes", () => {
  it("fill from the village's clock and read back to the same instant", () => {
    const supper = "2027-02-13T01:00:00.000Z"; // Friday 12 February, 19:00 in Costa Rica
    expect(toBox(supper, "America/Costa_Rica")).toBe("2027-02-12T19:00");
    expect(fromBox("2027-02-12T19:00", "America/Costa_Rica")).toBe(supper);
    expect(repeatToRecurrence("weekly", toBox(supper, "America/Costa_Rica"))).toEqual({ freq: "weekly", byWeekday: [5] });
    expect(toBox(supper, "Europe/Madrid")).toBe("2027-02-13T02:00");
    expect(fromBox("2027-07-01T09:30", "Europe/Madrid")).toBe("2027-07-01T07:30:00.000Z");
  });
});
