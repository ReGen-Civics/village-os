/**
 * K34 (contract v1.2.13): a lot category's description. The steward's lots route reads it with
 * `categoryDescriptionFrom` (the contract's `descriptionVerdict`, a blank saying nothing), and the public read sets it
 * beside its category with `describedCategories`. Held without a database; the routes and the store are held in
 * crowdpoolVillage.test.ts and crowdpool.test.ts.
 */
import { describe, expect, it } from "vitest";
import { CATEGORY_DESCRIPTION_MAX, descriptionVerdict, settingsProblems, type LotCategory, type ShareCategory } from "../../shared/crowdpool";
import { lotSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import { categoryDescriptionFrom, descriptionEditOf } from "./crowdpoolAdmin";
import { describedCategories } from "./crowdpoolVillage";

const CONDO = "Each comes with its condo built. The sooner you reserve, the more say you have in its design.";

describe("K34: a steward's description, read by the contract's rule", () => {
  it("absent, null or blank says nothing", () => {
    for (const raw of [undefined, null, "", "   ", "\n\t "]) expect(categoryDescriptionFrom(raw)).toEqual({ ok: true, description: null });
  });

  it("keeps what the contract returns: every run of spaces one space, trimmed", () => {
    expect(categoryDescriptionFrom(`  Each comes with\n  its condo built.  `)).toEqual({ ok: true, description: "Each comes with its condo built." });
    expect(categoryDescriptionFrom(CONDO)).toEqual({ ok: true, description: CONDO });
  });

  it("refuses by the contract's reason, as the contract does for the same text", () => {
    const cases: Array<[unknown, string]> = [
      ["Write to sales@example.test", "CONTACT_DETAIL"],
      ["Call 555 123 4567 to reserve.", "CONTACT_DETAIL"],
      ["Each\u200B comes built.", "HIDDEN_CHARACTER"],
      ["x".repeat(CATEGORY_DESCRIPTION_MAX + 1), "TOO_LONG"],
      [42, "EMPTY"],
    ];
    for (const [raw, reason] of cases) {
      expect(categoryDescriptionFrom(raw)).toEqual({ ok: false, reason });
      expect(descriptionVerdict(raw)).toEqual({ ok: false, reason });
    }
  });

  it("what it keeps leaves the campaign whole; a stored one the rule refuses names categories", () => {
    const kept = categoryDescriptionFrom(CONDO);
    if (!kept.ok || kept.description === null) throw new Error("expected a description");
    const s = lotSettings();
    const described = { ...s, categories: s.categories.map((c, i) => (i === 0 ? { ...c, description: kept.description! } : c)) };
    expect(settingsProblems(described)).not.toContain("categories");
    const bad = { ...s, categories: s.categories.map((c, i) => (i === 0 ? { ...c, description: "sales@example.test" } : c)) };
    expect(settingsProblems(bad)).toContain("categories");
  });
});

describe("K34: one category's description edit (ROOM's editor)", () => {
  it("null clears it, and a string is kept as the contract returns it", () => {
    expect(descriptionEditOf({ description: null })).toEqual({ ok: true, description: null });
    expect(descriptionEditOf({ description: `  Each comes with\n its condo built. ` })).toEqual({ ok: true, description: "Each comes with its condo built." });
  });

  it("a string the contract refuses is refused by its reason, a blank one as EMPTY", () => {
    expect(descriptionEditOf({ description: "Write to sales@example.test" })).toEqual({ ok: false, code: "BAD_DESCRIPTION", reason: "CONTACT_DETAIL" });
    expect(descriptionEditOf({ description: "   " })).toEqual({ ok: false, code: "BAD_DESCRIPTION", reason: "EMPTY" });
    expect(descriptionEditOf({ description: "x".repeat(CATEGORY_DESCRIPTION_MAX + 1) })).toEqual({ ok: false, code: "BAD_DESCRIPTION", reason: "TOO_LONG" });
  });

  it("a body with no description, or one that is not words, is no body", () => {
    for (const body of [undefined, null, [], {}, { description: undefined }, { description: 42 }, { description: ["a"] }]) {
      expect(descriptionEditOf(body)).toEqual({ ok: false, code: "BAD_BODY" });
    }
  });
});

describe("K34: the public read's categories", () => {
  const shown: ShareCategory[] = [
    { id: "cat-a", label: "A", minimumMinor: 5_000_000, lots: 3, offered: 1, shortlisted: null, confirmed: 0 },
    { id: "cat-b", label: "B", minimumMinor: 12_000_000, lots: 1, offered: 0, shortlisted: null, confirmed: 0 },
    { id: "cat-c", label: "C", minimumMinor: 9_000_000, lots: 1, offered: 0, shortlisted: null, confirmed: 0 },
  ];
  const kept: LotCategory[] = [
    { id: "cat-a", label: "A", minimumMinor: 5_000_000, description: CONDO },
    { id: "cat-b", label: "B", minimumMinor: 12_000_000 },
    { id: "cat-c", label: "C", minimumMinor: 9_000_000, description: "Reserve at sales@example.test" },
  ];

  it("sets each description beside its category, and leaves a category with none as it was", () => {
    const out = describedCategories(shown, kept);
    expect(out[0]).toEqual({ ...shown[0], description: CONDO });
    expect(out[1]).toEqual(shown[1]);
    expect("description" in out[1]!).toBe(false);
  });

  it("runs the rule again on the way out: a stored one it refuses is never shown", () => {
    expect(describedCategories(shown, kept)[2]).toEqual(shown[2]);
    expect(JSON.stringify(describedCategories(shown, kept))).not.toContain("sales@example.test");
  });
});
