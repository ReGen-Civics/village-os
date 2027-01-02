/** The steward's figures read a comma as the co-founder's form does (live QA, 23 Dec 2026). */
import { describe, expect, it } from "vitest";
import { toMinor } from "./CrowdpoolSetup";

describe("a figure a steward types", () => {
  it("takes commas and spaces that part thousands, and refuses a decimal comma in place of reading it as more", () => {
    expect(toMinor("1,250,000", "USD")).toBe(125_000_000);
    expect(toMinor("40 000", "USD")).toBe(4_000_000);
    expect(toMinor("1234.5", "USD")).toBe(123_450);
    expect(toMinor(" ", "USD")).toBeNull();
    for (const text of ["1,25", "1250,50", "1,2500", "abc", "-5"]) expect(toMinor(text, "USD"), text).toBeNaN();
  });
});
