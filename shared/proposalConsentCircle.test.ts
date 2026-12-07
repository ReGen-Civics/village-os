import { describe, expect, it } from "vitest";
import { circlesAsked, PROPOSAL_CONSENT_CIRCLES, proposalConsentCircle, ROLE_PROPOSAL_CONSENT_KEY } from "./proposalConsentCircle";
import { VARIABLES_BY_KEY } from "./gameVariables";

describe("which circle consents to a member's role proposal", () => {
  it("reads the dial strictly: an unknown value is the default, the roles' circles", () => {
    expect(proposalConsentCircle("anchor")).toBe("anchor");
    expect(proposalConsentCircle("both")).toBe("both");
    expect(proposalConsentCircle("role")).toBe("role");
    expect(proposalConsentCircle("Anchor")).toBe("role");
    expect(proposalConsentCircle("")).toBe("role");
    expect(proposalConsentCircle(undefined)).toBe("role");
  });

  it("role: the circles the roles sit in, in order, each once (the behaviour before the dial)", () => {
    expect(circlesAsked("role", ["c-land", "c-water", "c-land"], "c-anchor")).toEqual(["c-land", "c-water"]);
  });

  it("anchor: the anchor circle alone, whichever circle the roles sit in", () => {
    expect(circlesAsked("anchor", ["c-land", "c-water"], "c-anchor")).toEqual(["c-anchor"]);
    expect(circlesAsked("anchor", [], "c-anchor")).toEqual(["c-anchor"]);
  });

  it("both: the anchor circle first, then the roles' circles, the anchor once when a role sits in it", () => {
    expect(circlesAsked("both", ["c-land", "c-anchor"], "c-anchor")).toEqual(["c-anchor", "c-land"]);
  });

  it("a village with no anchor circle falls back to the roles' circles, so nobody is left unasked by an unmarked circle", () => {
    expect(circlesAsked("anchor", ["c-land"], null)).toEqual(["c-land"]);
    expect(circlesAsked("both", ["c-land"], null)).toEqual(["c-land"]);
  });

  it("the dial is registered with every value this file knows, defaulting to the roles' circles", () => {
    const def = VARIABLES_BY_KEY[ROLE_PROPOSAL_CONSENT_KEY];
    expect(def?.type).toBe("choice");
    expect(def?.default).toBe("role");
    expect((def?.choices ?? []).map((c) => c.value)).toEqual([...PROPOSAL_CONSENT_CIRCLES]);
  });
});
