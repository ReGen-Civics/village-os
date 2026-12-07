import { describe, expect, it } from "vitest";
import {
  ADVICE_MAX,
  askedByRole,
  askedRolesProblem,
  parseAdvice,
  ROLE_PROPOSAL_ADVISE_ROLES_KEY,
  ROLE_PROPOSAL_CONSENT_ROLES_KEY,
  roleIdsOf,
  type Holding,
} from "./proposalAskedRoles";
import { validateVariable, VARIABLES_BY_KEY } from "./gameVariables";

// Three consenting roles held by three people, one of whom holds three of them, and one advising role.
const H: Holding[] = [
  { userId: "u-source", roleId: "r-source", circleId: "c-anchor" },
  { userId: "u-ops", roleId: "r-tech", circleId: "c-anchor" },
  { userId: "u-ops", roleId: "r-memory", circleId: "c-anchor" },
  { userId: "u-ops", roleId: "r-ai", circleId: "c-anchor" },
  { userId: "u-design", roleId: "r-design", circleId: null },
  { userId: "u-crm", roleId: "r-crm", circleId: "c-anchor" },
  { userId: "u-other", roleId: "r-garden", circleId: "c-garden" },
];
const CONSENT = ["r-source", "r-design", "r-tech", "r-memory", "r-ai"];
const ADVISE = ["r-crm"];

describe("who a role proposal asks, by role", () => {
  it("reads role ids in order, each once, separated by commas, spaces or new lines", () => {
    expect(roleIdsOf("r-a, r-b r-a\nr-c")).toEqual(["r-a", "r-b", "r-c"]);
    expect(roleIdsOf("")).toEqual([]);
    expect(roleIdsOf(undefined)).toEqual([]);
  });

  it("refuses what is not a role id, and more than twenty; blank passes", () => {
    expect(askedRolesProblem("")).toBeNull();
    expect(askedRolesProblem("r-a, 3ff0a88e-f36a-815e-aeb4-ddf512635628")).toBeNull();
    expect(askedRolesProblem("Source Steward")).toBeNull(); // two tokens, each a valid id shape
    expect(askedRolesProblem("r-a, <script>")).toMatch(/is not a role id/);
    expect(askedRolesProblem(Array.from({ length: 21 }, (_, i) => `r-${i}`).join(","))).toMatch(/at most 20/);
  });

  it("asks each consenting person once, however many listed roles they hold, with the first listed role's circle", () => {
    const { consent, advise } = askedByRole(H, CONSENT, ADVISE, "u-other");
    expect(consent).toEqual([
      { userId: "u-source", circleId: "c-anchor" },
      { userId: "u-design", circleId: "" },
      { userId: "u-ops", circleId: "c-anchor" },
    ]);
    expect(advise).toEqual(["u-crm"]);
  });

  it("never asks the proposer about their own proposal, to consent or to advise", () => {
    expect(askedByRole(H, CONSENT, ADVISE, "u-ops").consent.map((c) => c.userId)).toEqual(["u-source", "u-design"]);
    expect(askedByRole(H, CONSENT, ADVISE, "u-crm").advise).toEqual([]);
  });

  it("a person holding a consenting role and an advising role consents, and is never also an adviser", () => {
    const both = askedByRole(H, CONSENT, ["r-crm", "r-source"], "u-other");
    expect(both.consent.map((c) => c.userId)).toContain("u-source");
    expect(both.advise).toEqual(["u-crm"]);
  });

  it("an advising role alone asks nobody to consent", () => {
    expect(askedByRole(H, [], ADVISE, "u-other")).toEqual({ consent: [], advise: ["u-crm"] });
  });

  it("advice is trimmed words within its length", () => {
    expect(parseAdvice("  Name the review date.  ")).toEqual({ ok: true, value: "Name the review date." });
    expect(parseAdvice("   ").ok).toBe(false);
    expect(parseAdvice("x".repeat(ADVICE_MAX + 1)).ok).toBe(false);
  });

  it("both dials are registered as text, blank by default, and refuse a value that is not role ids", () => {
    for (const key of [ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_ADVISE_ROLES_KEY]) {
      const def = VARIABLES_BY_KEY[key];
      expect(def?.type).toBe("text");
      expect(def?.default).toBe("");
      expect(validateVariable(def!, "r-a, r-b")).toBeNull();
      expect(validateVariable(def!, "r-a; drop")).toMatch(/is not a role id/);
    }
  });
});
