import { describe, expect, it } from "vitest";
import { field, villageNow } from "./campDates";

describe("the camp's clock", () => {
  it("is the village's, wherever the reader is", () => {
    const at = new Date("2027-01-26T03:30:00Z");
    expect(villageNow("America/Costa_Rica", at)).toEqual({ day: "2027-01-25", min: 21 * 60 + 30 });
    expect(villageNow("Pacific/Auckland", at)).toEqual({ day: "2027-01-26", min: 16 * 60 + 30 });
    expect(villageNow("America/Costa_Rica", new Date("2027-01-26T06:05:00Z"))).toEqual({ day: "2027-01-26", min: 5 });
  });
  it("falls back to UTC when a village's zone is not one the browser knows", () => {
    expect(villageNow("Not/AZone", new Date("2027-01-26T03:30:00Z"))).toEqual({ day: "2027-01-26", min: 210 });
  });
  it("writes a time the way a time field reads it", () => {
    expect([field(540), field(5), field(1440 - 1)]).toEqual(["09:00", "00:05", "23:59"]);
  });
});
