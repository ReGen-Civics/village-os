import { describe, expect, it } from "vitest";
import { field, phoneIn, villageNow } from "./campDates";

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

describe("the hosts' phone number", () => {
  const digits = (words: string) => phoneIn(words).replace(/\D/g, "");
  it("is found in their own words, and shown as they wrote it", () => {
    expect(phoneIn("Nia on WhatsApp: +000 0000 0000")).toBe("+000 0000 0000");
    expect(["+00000000000", "+1 (555) 010-0000", "+33 6 00 00 00 00", "+000.0000.0000", "+000-0000-0000"].map(digits)).toEqual(["00000000000", "15550100000", "33600000000", "00000000000", "00000000000"]);
  });
  it("ends where the number ends, whatever a host writes after it", () => {
    const after = [" (8 to 5)", ". 9 to 5", ", 9 to 5", " 8 to 5", " 08:00", " 10am", " 24h", "\n24 hours", ".", "; or +111 1111 1111", " / 2222 2222"];
    expect(after.map((x) => digits(`WhatsApp +506 0000 1111${x}`))).toEqual(after.map(() => "50600001111"));
  });
  it("leaves out the nought that is only dialled at home", () => {
    expect(digits("+44 (0) 7700 900123")).toBe("447700900123");
  });
  it("is no number at all when two run together, so no button points at a stranger", () => {
    expect(phoneIn("+506 0000 1111 0000 2222")).toBe("");
  });
  it("is empty when there is none with its country in front", () => {
    expect([phoneIn("Ask for Nia at the gate"), phoneIn("0000 0000"), phoneIn("")]).toEqual(["", "", ""]);
  });
});
