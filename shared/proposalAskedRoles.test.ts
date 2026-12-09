import { describe, expect, it } from "vitest";
import {
  ADVICE_MAX,
  askedByRole,
  askedRolesProblem,
  parseAdvice,
  ROLE_PROPOSAL_ADVISE_ROLES_KEY,
  ROLE_PROPOSAL_CONSENT_ROLES_KEY,
  ROLE_PROPOSAL_MIN_CONSENTS_KEY,
  ROLE_IDS_TEXT_MAX,
  roleIdsOf,
  type Holding,
} from "./proposalAskedRoles";
import { validateVariable, VARIABLES_BY_KEY } from "./gameVariables";
import { consentState, consentStateWords, CONSENT_WORDS } from "./roleProposalConsent";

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

  it("takes a long list of role ids, past the 255 a short text setting holds, and still caps it", () => {
    // The lead, 8 Dec 2026: seven uuid role ids (7 x 36 + 6 commas = 258 characters) were refused on Approve with
    // "Too long (255 characters maximum)". A list of role ids is held to its own rule, never a one-line field's cap.
    const seven = Array.from({ length: 7 }, (_, i) => `3ff0a88e-f36a-815e-aeb4-ddf51263562${i}`).join(",");
    expect(seven.length).toBe(258);
    const twenty = Array.from({ length: 20 }, (_, i) => `${"r".repeat(62)}${String(i).padStart(2, "0")}`).join(", ");
    for (const key of [ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_ADVISE_ROLES_KEY]) {
      const def = VARIABLES_BY_KEY[key]!;
      expect(validateVariable(def, seven)).toBeNull();
      // Twenty of the longest ids the rule allows, the most a dial may list, fit too.
      expect(validateVariable(def, twenty)).toBeNull();
      // Past the list's own cap it is still refused, in words.
      expect(validateVariable(def, seven + " ".repeat(ROLE_IDS_TEXT_MAX))).toMatch(/characters maximum/);
    }
    // Every other short text setting keeps its 255.
    expect(validateVariable({ ...VARIABLES_BY_KEY[ROLE_PROPOSAL_CONSENT_ROLES_KEY]!, key: "org.some_other_text" }, seven)).toMatch(/255 characters maximum/);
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

describe("a village's minimum of yeses (the lead, 7 Dec 2026)", () => {
  const T0 = new Date("2026-12-14T15:00:00Z");
  const CLOSED = new Date("2026-12-16T15:00:00Z"); // the 2 business days long past by the meeting
  const LATER = new Date("2026-12-22T15:00:00Z");
  const ask = (answer: "consent" | "object" | null) => ({ answer, closesAt: CLOSED });
  const five = (...answers: Array<"consent" | "object" | null>) => [...answers, ...Array(5 - answers.length).fill(null)].map(ask);

  it("2 yes and 0 no: consented at once, with three asked still silent", () => {
    expect(consentState(five("consent", "consent"), T0, 2)).toBe("consented");
  });
  it("2 yes and 1 no: not consented; an objection blocks", () => {
    expect(consentState(five("consent", "consent", "object"), T0, 2)).toBe("objected");
  });
  it("1 yes: still open, before and after the old window; silence never counts", () => {
    expect(consentState(five("consent"), T0, 2)).toBe("open");
    expect(consentState(five("consent"), LATER, 2)).toBe("open");
    expect(consentState(five(), LATER, 2)).toBe("open");
  });
  it("control, today's rule (0): one yes and the window closed consents", () => {
    expect(consentState(five("consent"), LATER, 0)).toBe("consented");
    expect(consentState(five("consent"), LATER)).toBe("consented");
  });
  it("names the yeses and no day while open", () => {
    expect(consentStateWords("open", "2026-12-16", 2)).toBe(CONSENT_WORDS.openNeeds(2));
    expect(CONSENT_WORDS.openNeeds(2)).toBe("The circle is asked to consent or object. It is consented once 2 say yes and nobody objects.");
  });
  it("the minimum is a registered whole number, 0 by default", () => {
    const def = VARIABLES_BY_KEY[ROLE_PROPOSAL_MIN_CONSENTS_KEY];
    expect(def?.type).toBe("integer");
    expect(def?.default).toBe("0");
  });
});
