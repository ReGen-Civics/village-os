/** K63: the part of a role period worked before somebody left, and whether it counts on their place. */
import { describe, expect, it } from "vitest";
import { partWorked } from "./leaving";
import { deliveryState } from "./states";
import { partWorkedRule } from "./value";

const june = { valueMinor: 3000_00, startOn: "2027-06-01", dueOn: "2027-07-01" };

describe("partWorked: floor(value x days worked / days in the period)", () => {
  it("counts the days from the period's start to the last day, rounded down in whole minor units", () => {
    expect(partWorked({ ...june, lastDay: "2027-06-16" })).toEqual({ daysWorked: 15, daysInPeriod: 30, valueMinor: 1500_00 });
    // 100_01 x 10 / 30 is 3333.66 and a bit: never rounded up.
    expect(partWorked({ ...june, valueMinor: 100_01, lastDay: "2027-06-11" })).toEqual({ daysWorked: 10, daysInPeriod: 30, valueMinor: 3333 });
  });

  it("is nothing on the day the period began, and all but a day the day before it ends", () => {
    expect(partWorked({ ...june, lastDay: "2027-06-01" })).toEqual({ daysWorked: 0, daysInPeriod: 30, valueMinor: 0 });
    expect(partWorked({ ...june, lastDay: "2027-06-30" })).toEqual({ daysWorked: 29, daysInPeriod: 30, valueMinor: 2900_00 });
  });

  it("is never less than nothing nor more than the whole period", () => {
    expect(partWorked({ ...june, lastDay: "2027-05-20" })).toMatchObject({ daysWorked: 0, valueMinor: 0 });
    expect(partWorked({ ...june, lastDay: "2027-07-01" })).toMatchObject({ daysWorked: 30, valueMinor: 3000_00 });
    expect(partWorked({ ...june, lastDay: "2027-09-01" })).toMatchObject({ daysWorked: 30, valueMinor: 3000_00 });
  });

  it("K65: counts from the day the work began when that is later, over the period's own days", () => {
    expect(partWorked({ ...june, workedFrom: "2027-06-14", lastDay: "2027-06-16" })).toEqual({ daysWorked: 2, daysInPeriod: 30, valueMinor: 200_00 });
    // A beginning before the period changes nothing, and one after the last day counts nothing.
    expect(partWorked({ ...june, workedFrom: "2027-01-01", lastDay: "2027-06-16" }).daysWorked).toBe(15);
    expect(partWorked({ ...june, workedFrom: "2027-06-20", lastDay: "2027-06-16" })).toEqual({ daysWorked: 0, daysInPeriod: 30, valueMinor: 0 });
  });

  it("reads a leap February's own 29 days, and an ordinary one's 28", () => {
    expect(partWorked({ valueMinor: 2900, startOn: "2028-02-01", dueOn: "2028-03-01", lastDay: "2028-02-29" })).toEqual({ daysWorked: 28, daysInPeriod: 29, valueMinor: 2800 });
    expect(partWorked({ valueMinor: 2800, startOn: "2027-02-01", dueOn: "2027-03-01", lastDay: "2027-02-28" })).toEqual({ daysWorked: 27, daysInPeriod: 28, valueMinor: 2700 });
  });

  it("counts a year-long period by its days, a leap year's 366 among them", () => {
    expect(partWorked({ valueMinor: 36_500_00, startOn: "2026-12-12", dueOn: "2027-12-12", lastDay: "2027-03-22" })).toEqual({ daysWorked: 100, daysInPeriod: 365, valueMinor: 10_000_00 });
    expect(partWorked({ valueMinor: 366, startOn: "2028-01-01", dueOn: "2029-01-01", lastDay: "2028-12-31" })).toEqual({ daysWorked: 365, daysInPeriod: 366, valueMinor: 365 });
  });

  it("is exact where the product passes 2^53", () => {
    const valueMinor = Number.MAX_SAFE_INTEGER;
    // Plain numbers answer one too many here, so this fails for anything worked out in a double.
    expect(Math.floor((valueMinor * 100) / 365)).toBe(2467725823216710);
    expect(partWorked({ valueMinor, startOn: "2026-12-12", dueOn: "2027-12-12", lastDay: "2027-03-22" })).toEqual({ daysWorked: 100, daysInPeriod: 365, valueMinor: 2467725823216709 });
  });

  it("counts nothing for a day that does not exist, a period of no days or a value that is no whole amount", () => {
    for (const p of [{ ...june, lastDay: "2027-06-31" }, { ...june, lastDay: "soon" }, { ...june, dueOn: "2027-06-01", lastDay: "2027-06-01" }, { ...june, startOn: "2027-08-01", lastDay: "2027-08-02" }]) {
      expect(partWorked(p), JSON.stringify(p)).toEqual({ daysWorked: 0, daysInPeriod: 0, valueMinor: 0 });
    }
    for (const valueMinor of [0, -5, 1.5, Number.NaN, 2 ** 53]) expect(partWorked({ ...june, valueMinor, lastDay: "2027-06-16" }).valueMinor, String(valueMinor)).toBe(0);
  });
});

describe("partWorkedRule and an ended delivery", () => {
  it("always keeps the part on a lot, whatever the campaign says; elsewhere the campaign says, and unset reads kept", () => {
    expect(partWorkedRule({ kind: "lot" }, { partWorked: "lost" })).toBe("kept");
    for (const kind of ["seat", "none"] as const) {
      expect(partWorkedRule({ kind }, {})).toBe("kept");
      expect(partWorkedRule({ kind }, { partWorked: "kept" })).toBe("kept");
      expect(partWorkedRule({ kind }, { partWorked: "lost" })).toBe("lost");
    }
  });

  it("J4: what somebody who left had not confirmed ended, said or paused or late; what was confirmed stays confirmed", () => {
    const d = { dueOn: "2027-01-01", saidDelivered: false, confirmed: false, paused: false, offerLeft: true };
    for (const over of [{}, { saidDelivered: true }, { paused: true }]) expect(deliveryState({ ...d, ...over }, "2030-01-01", 30)).toBe("ended");
    expect(deliveryState({ ...d, confirmed: true }, "2030-01-01", 30)).toBe("confirmed");
    expect(deliveryState({ ...d, confirmed: true, issueHeld: true }, "2030-01-01", 30)).toBe("held");
    expect(deliveryState({ ...d, offerLeft: false }, "2030-01-01", 30)).toBe("behind");
  });
});
