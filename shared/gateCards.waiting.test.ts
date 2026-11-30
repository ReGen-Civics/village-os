/** THE WAITING FILTER (U12): a filter only. It keeps or hides a card and never orders one. */
import { describe, expect, it } from "vitest";
import { waitsOnMeLonger } from "./gateCards";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const DAY = 86_400_000;

describe("waitsOnMeLonger", () => {
  it("keeps only a card whose next act is the reader's", () => {
    expect(waitsOnMeLonger({ yours: false, arrived: "2020-01-01" }, "2020-01-01T00:00:00Z", 7, NOW)).toBe(false);
    expect(waitsOnMeLonger({ yours: true, arrived: "2020-01-01" }, "2020-01-01T00:00:00Z", 7, NOW)).toBe(true);
  });

  it("measures from the last step, and from the day it arrived when it has taken none", () => {
    const recent = new Date(NOW - 2 * DAY).toISOString();
    const old = new Date(NOW - 10 * DAY).toISOString();
    expect(waitsOnMeLonger({ yours: true, arrived: old }, recent, 7, NOW)).toBe(false);
    expect(waitsOnMeLonger({ yours: true, arrived: recent }, old, 7, NOW)).toBe(true);
    expect(waitsOnMeLonger({ yours: true, arrived: old }, undefined, 7, NOW)).toBe(true);
    expect(waitsOnMeLonger({ yours: true, arrived: recent }, undefined, 7, NOW)).toBe(false);
  });

  it("is strict at the edge: exactly N days is not more than N", () => {
    expect(waitsOnMeLonger({ yours: true, arrived: null }, new Date(NOW - 7 * DAY).toISOString(), 7, NOW)).toBe(false);
    expect(waitsOnMeLonger({ yours: true, arrived: null }, new Date(NOW - 7 * DAY - 1).toISOString(), 7, NOW)).toBe(true);
  });

  it("never hides a card for want of a date", () => {
    expect(waitsOnMeLonger({ yours: true, arrived: null }, undefined, 7, NOW)).toBe(true);
  });
});
