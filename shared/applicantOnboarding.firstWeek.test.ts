/** Adopted people stay in Start until their first week is done (the lead, 30 Nov 2026). PURE. */
import { describe, expect, it } from "vitest";
import { FIRST_WEEK_DAYS, inFirstWeek } from "./applicantOnboarding";

const DAY = 86_400_000;
const NOW = new Date("2026-11-30T12:00:00Z");

describe("inFirstWeek", () => {
  it("counts the week from the start day, and from the adoption when no start day is known", () => {
    const adopted = new Date(NOW.getTime() - 20 * DAY);
    expect(inFirstWeek(new Date(NOW.getTime() + 10 * DAY), adopted, NOW)).toBe(true);
    expect(inFirstWeek(new Date(NOW.getTime() - 3 * DAY), adopted, NOW)).toBe(true);
    expect(inFirstWeek(new Date(NOW.getTime() - FIRST_WEEK_DAYS * DAY), adopted, NOW)).toBe(false);
    expect(inFirstWeek(null, new Date(NOW.getTime() - 2 * DAY), NOW)).toBe(true);
    expect(inFirstWeek(null, adopted, NOW)).toBe(false);
  });
});
