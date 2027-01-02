/**
 * THE CONTRACT'S minorDigits IS THE SEAT SETTINGS' (K31, v1.2.11). digits.ts declares its own copy so the contract
 * never reaches shared/seatSettings.ts, which no value-moving module may reach (shared/seatSettings.boundary.test.ts).
 * Tests are not walked, so this one imports both and pins them equal on every ISO 4217 code the runtime's Intl
 * supports, an unknown code, a malformed one and a blank.
 */
import { describe, expect, it } from "vitest";
import { minorDigits as settingsDigits } from "../seatSettings";
import { minorDigits } from "./digits";

const CODES = Intl.supportedValuesOf("currency");

describe("the contract's minorDigits is the seat settings' (K31, v1.2.11)", () => {
  it("reads cents, yen and dinars the usual way", () => {
    expect([minorDigits("USD"), minorDigits("EUR"), minorDigits("JPY"), minorDigits("KWD")]).toEqual([2, 2, 0, 3]);
  });

  it("agrees on every ISO 4217 code the runtime supports", () => {
    expect(CODES.length).toBeGreaterThan(100);
    expect(CODES.filter((c) => minorDigits(c) !== settingsDigits(c))).toEqual([]);
  });

  it("agrees on an unknown code, a malformed one and a blank", () => {
    for (const c of ["XQQ", "dollars", "", undefined]) expect([c, minorDigits(c)]).toEqual([c, settingsDigits(c)]);
  });
});
