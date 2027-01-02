/**
 * K34 (v1.2.13): a lot category's description: the name rule's clean-up, its hidden-text and contact checks, and a
 * length cap. The name rule itself is tested in share.test.ts.
 */
import { describe, expect, it } from "vitest";
import { CATEGORY_DESCRIPTION_MAX, descriptionVerdict, publishableDescription } from "./plainText";

const R47 = "Each comes with its condo built. The sooner you reserve, the more say you have in its design.";

describe("a category's description passes the plain-text rule (K34) [SPEC-C197 to C207]", () => {
  it("R47's words pass as written, and the rule on its own answer changes nothing", () => {
    expect(descriptionVerdict(R47)).toEqual({ ok: true, description: R47 });
    const once = descriptionVerdict("  Land only,\n\tready to build.  ");
    expect(once).toEqual({ ok: true, description: "Land only, ready to build." });
    expect(once.ok && descriptionVerdict(once.description)).toEqual(once);
  });

  it("one line: spaces and line breaks become one space, trimmed, in NFC [SPEC-C204 to C206]", () => {
    expect(descriptionVerdict("  Each comes with its condo built.  ")).toEqual({ ok: true, description: "Each comes with its condo built." });
    expect(descriptionVerdict("Each comes\nwith its\t\tcondo built.")).toEqual({ ok: true, description: "Each comes with its condo built." });
    expect(descriptionVerdict("Oce\u0301ano view")).toEqual({ ok: true, description: "Oc\u00E9ano view" });
  });

  it("something a person can see, or it is no description [SPEC-C197]", () => {
    for (const blank of ["", "   ", "\n\t", "\u200B", "\u3164", "\u2800 \u2800"]) expect(descriptionVerdict(blank), JSON.stringify(blank)).toEqual({ ok: false, reason: "EMPTY" });
    expect(descriptionVerdict(42)).toEqual({ ok: false, reason: "EMPTY" });
    expect(descriptionVerdict(null)).toEqual({ ok: false, reason: "EMPTY" });
  });

  it("at most 280 characters, counted in code points after the clean-up, refused beyond and never cut [SPEC-C198, C199]", () => {
    expect(CATEGORY_DESCRIPTION_MAX).toBe(280);
    expect(descriptionVerdict("a".repeat(280))).toEqual({ ok: true, description: "a".repeat(280) });
    expect(descriptionVerdict("a".repeat(281))).toEqual({ ok: false, reason: "TOO_LONG" });
    // An emoji is one character, though two UTF-16 units.
    const homes = "\u{1F3E1}".repeat(280);
    expect(descriptionVerdict(homes)).toEqual({ ok: true, description: homes });
    expect(descriptionVerdict(homes + "\u{1F3E1}")).toEqual({ ok: false, reason: "TOO_LONG" });
    // The spaces around it are not the description's.
    expect(descriptionVerdict(`   ${"a".repeat(280)}   `).ok).toBe(true);
  });

  it("nothing a viewer cannot see, and what the name rule keeps a description keeps [SPEC-C200]", () => {
    expect(descriptionVerdict("Built\u200Bcondo")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(descriptionVerdict("Condo \u{E0073}\u{E0061}\u{E006C}\u{E0065}")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(descriptionVerdict("Built for families \u{1F468}\u200D\u{1F469}\u200D\u{1F467}").ok).toBe(true);
  });

  it("no address and no long number, read in NFKC, as in a name [SPEC-C201 to C203]", () => {
    expect(descriptionVerdict("Ask sales@village.example for a visit")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    expect(descriptionVerdict("Call +506 8888 1234 to visit")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    expect(descriptionVerdict("Ask sales\uFF20village for a visit")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    // The name rule's own consequence, kept: a price or a year range in figures is six digits too.
    expect(descriptionVerdict("A condo from $450,000")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    expect(descriptionVerdict("Ready 2027-2028")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    // Short figures with words between them stand.
    expect(descriptionVerdict("120 m2, two bedrooms, ready in 2027").ok).toBe(true);
  });

  it("what a page shows: the description cleaned, or nothing [SPEC-C207]", () => {
    expect(publishableDescription(R47)).toBe(R47);
    expect(publishableDescription("  Land only,\n ready to build. ")).toBe("Land only, ready to build.");
    expect(publishableDescription("Ask sales@village.example")).toBeNull();
    expect(publishableDescription(undefined)).toBeNull();
    expect(publishableDescription(null)).toBeNull();
    expect(publishableDescription("\u200B")).toBeNull();
  });
});
