/**
 * The two dates the lead decided on 8 Dec 2026, as rules: the invoice is due with the new moon review (the same day
 * by default), and the season review is due in the season's last week (13 to 20 March for a season ending 20 March).
 */
import { describe, expect, it } from "vitest";
import { addDays as moonAddDays } from "./moonRecap";
import { addDays, invoiceDueDays, invoiceDueOn, moonDeepLink, moonFromSearch, seasonReviewDays, seasonReviewWindow } from "./myCycle";

describe("the moon and season rules", () => {
  it("puts the invoice on the review's own day by default, and the dial's days after it", () => {
    expect(invoiceDueOn("2027-01-04", 0)).toBe("2027-01-04");
    expect(invoiceDueOn("2027-01-04", 3)).toBe("2027-01-07");
    expect(invoiceDueOn("2026-12-30", 5)).toBe("2027-01-04");
  });

  it("asks for the season review in the season's last week by default: 13 to 20 March", () => {
    expect(seasonReviewWindow("2027-03-20", 7)).toEqual({ opensOn: "2027-03-13", dueOn: "2027-03-20" });
    expect(seasonReviewWindow("2027-03-20", 14)).toEqual({ opensOn: "2027-03-06", dueOn: "2027-03-20" });
  });

  it("falls back to the lead's defaults for a dial value outside its bounds", () => {
    expect(invoiceDueDays(-1)).toBe(0);
    expect(invoiceDueDays(99)).toBe(0);
    expect(invoiceDueDays("2")).toBe(2);
    expect(seasonReviewDays(0)).toBe(7);
    expect(seasonReviewDays(2.5)).toBe(7);
  });

  it("adds days exactly as the moon review does, across a month and a year", () => {
    for (const [day, n] of [["2026-12-30", 5], ["2027-03-20", -7], ["2028-02-28", 1]] as const) expect(addDays(day, n)).toBe(moonAddDays(day, n));
  });

  it("links straight into one moon in My moon, and reads only a cycle id back", () => {
    expect(moonDeepLink("2026-12")).toBe("/profile?moon=2026-12#my-moon");
    expect(moonFromSearch("?moon=2026-12")).toBe("2026-12");
    expect(moonFromSearch("?moon=<script>")).toBeNull();
    expect(moonFromSearch("")).toBeNull();
  });
});
