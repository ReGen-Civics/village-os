/**
 * WHO ACTS NEXT NAMES THE ROLE FIRST (rehearsal village, finding 12, 10 Dec 2026). The reviewer's page read
 * "Founders Circle, Steward Circle or Human Operations & Onboarding Lead Steward": the generic circles first.
 */
import { describe, expect, it } from "vitest";
import { placingWords } from "./applicantOnboarding";

describe("the roles that place people, as the who-acts-next line says them", () => {
  it("names the welcoming role first, then the groups that carry the power", () => {
    expect(placingWords(["Founders Circle", "Steward Circle"], "Human Operations & Onboarding Lead Steward")).toBe(
      "Human Operations & Onboarding Lead Steward, Founders Circle or Steward Circle",
    );
  });

  it("names a role once, and the groups alone when no role welcomes people (control)", () => {
    expect(placingWords(["Founders Circle", "Ops Lead"], "Ops Lead")).toBe("Ops Lead or Founders Circle");
    expect(placingWords(["Founders Circle", "Steward Circle"], null)).toBe("Founders Circle or Steward Circle");
    expect(placingWords([], null)).toBeNull();
  });

  it("in Spanish the last is joined the way Spanish joins it (23 Dec 2026)", () => {
    expect(placingWords(["Founders Circle", "Steward Circle"], "Welcome Steward", "es")).toBe("Welcome Steward, Founders Circle o Steward Circle");
    expect(placingWords(["Operations"], "Welcome Steward", "es")).toBe("Welcome Steward u Operations");
  });
});
