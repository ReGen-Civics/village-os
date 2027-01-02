import { describe, expect, it } from "vitest";
import { monthKeyOf, monthStartEpochSeconds, parseExpiryPolicy, previousMonthKey } from "./usageCredits";

describe("usage credits: months and policies", () => {
  it("reads the month in the zone asked, not in UTC", () => {
    // 1 Jan 03:00 UTC is still 31 Dec in a UTC-6 zone.
    const at = new Date("2027-01-01T03:00:00Z");
    expect(monthKeyOf(at, "UTC")).toBe("2027-01");
    expect(monthKeyOf(at, "America/Costa_Rica")).toBe("2026-12");
  });

  it("steps back a month across a year", () => {
    expect(previousMonthKey("2027-01")).toBe("2026-12");
    expect(previousMonthKey("2026-12")).toBe("2026-11");
    expect(() => previousMonthKey("2026-1")).toThrow();
  });

  it("starts a month at local midnight", () => {
    expect(monthStartEpochSeconds("2027-01", "UTC")).toBe(Date.UTC(2027, 0, 1) / 1000);
    expect(monthStartEpochSeconds("2027-01", "America/Costa_Rica")).toBe(Date.UTC(2027, 0, 1, 6) / 1000);
    // A zone with daylight saving, on both sides of the change.
    expect(monthStartEpochSeconds("2027-01", "America/New_York")).toBe(Date.UTC(2027, 0, 1, 5) / 1000);
    expect(monthStartEpochSeconds("2027-07", "America/New_York")).toBe(Date.UTC(2027, 6, 1, 4) / 1000);
  });

  it("parses a stored policy, and refuses one it does not know", () => {
    expect(parseExpiryPolicy(null)).toBeNull();
    expect(parseExpiryPolicy("")).toBeNull();
    expect(parseExpiryPolicy("month_end_first_holder")).toBe("month_end_first_holder");
    expect(() => parseExpiryPolicy("weekly")).toThrow(/unknown/);
  });
});
