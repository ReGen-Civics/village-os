import { describe, expect, it } from "vitest";
import { readsAboutThem } from "./proposalReaders";

describe("who reads a candidate's own words beyond the terms", () => {
  const base = { viewerId: "u-reader", isCandidate: false, readsIt: false, asks: [] as Array<{ userId: string }> };
  it("the people who decide it, and the welcoming role", () => {
    expect(readsAboutThem({ ...base, readsIt: true })).toBe(true);
  });
  it("the people the circle asked for consent", () => {
    expect(readsAboutThem({ ...base, asks: [{ userId: "u-other" }, { userId: "u-reader" }] })).toBe(true);
  });
  it("never another member, a visitor, or the candidate through this rule", () => {
    expect(readsAboutThem(base)).toBe(false);
    expect(readsAboutThem({ ...base, asks: [{ userId: "u-other" }] })).toBe(false);
    expect(readsAboutThem({ ...base, viewerId: null, readsIt: true })).toBe(false);
    expect(readsAboutThem({ ...base, isCandidate: true, readsIt: true })).toBe(false);
  });
});
