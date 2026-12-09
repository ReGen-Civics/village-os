/**
 * Laying a translation over the English (shared/contentTranslationOverlay.ts):
 * only the translated fields change, and a malformed answer changes nothing.
 */
import { describe, expect, it } from "vitest";
import { overlayPageRaw, overlaySeat, overlaySections, readPageTranslation, readRoleCardTranslation } from "./contentTranslationOverlay";
import { fallbackLangOf } from "./contentTranslationOverlay";
import type { ResolvedPage } from "./pageContent/types";
import type { RoleCardSections } from "./roleCardSections";

const page: ResolvedPage = {
  hero: { hidden: false, fields: { title: "Steward the {village}", intro: "Roles are how work gets done." }, lists: {} },
  steps: { hidden: false, fields: {}, lists: { items: [{ id: "apply", body: "Apply" }, { id: "meet", body: "Meet the circle" }] } },
};

describe("overlayPageRaw", () => {
  it("replaces only the translated fields and rows", () => {
    const out = overlayPageRaw(page, { "hero.title": "Cuida {village}", "steps.items.meet.body": "Conoce el círculo", "steps.items.1.body": "Conoce el círculo" });
    expect(out.hero.fields).toEqual({ title: "Cuida {village}", intro: "Roles are how work gets done." });
    expect(out.steps.lists.items).toEqual([{ id: "apply", body: "Apply" }, { id: "meet", body: "Conoce el círculo" }]);
    expect(page.hero.fields.title).toBe("Steward the {village}");
  });

  it("ignores an address the page does not have", () => {
    const out = overlayPageRaw(page, { "hero.nope": "x", "gone.title": "x", "steps.items.zzz.body": "x", "steps.items.9.body": "x", "hero": "x" });
    expect(out).toEqual(page);
  });
});

describe("the role card overlay", () => {
  it("lays the translated words over the seat and sections", () => {
    const t = readRoleCardTranslation({ locale: "es", seat: { aim: "Sostener", accountabilities: ["a", "b"], bad: 3 }, sections: { payNote: "Se paga" }, machine: ["role_card:aim"] })!;
    expect(t.seat).toEqual({ aim: "Sostener", accountabilities: ["a", "b"] });
    expect(overlaySeat({ id: "r", aim: "Hold", name: "Legal" }, t)).toEqual({ id: "r", aim: "Sostener", name: "Legal", accountabilities: ["a", "b"] });
    const sections = { payNote: "Paid", aiSupport: "AI" } as unknown as RoleCardSections;
    expect(overlaySections(sections, t)).toMatchObject({ payNote: "Se paga", aiSupport: "AI" });
    expect(overlaySections(null, t)).toBeNull();
  });

  it("lays the card's parameters and pay note only where the seat's card carries them", () => {
    const t = readRoleCardTranslation({ locale: "es", seat: {}, card: { selectionCriteria: ["Conoce los impuestos"], payNote: "Abierto a negociación.", languages: 3 }, sections: {}, machine: [] })!;
    expect(t.card).toEqual({ selectionCriteria: ["Conoce los impuestos"], payNote: "Abierto a negociación." });
    const seat = { id: "r", card: { selectionCriteria: ["Knows tax"], publicPay: { kind: "tbd", note: "Open for negotiation." } } };
    expect(overlaySeat(seat, t)).toEqual({ id: "r", card: { selectionCriteria: ["Conoce los impuestos"], publicPay: { kind: "tbd", note: "Abierto a negociación." } } });
    // A visitor's card that was sent no pay group and no criteria gains neither.
    const bare = { id: "r", card: { languages: ["Spanish"] } };
    expect(overlaySeat(bare, t)).toBe(bare);
    expect(readRoleCardTranslation({ locale: "es", seat: {}, sections: {} })!.card).toBeUndefined();
  });

  it("reads nothing from a malformed answer", () => {
    expect(readRoleCardTranslation(null)).toBeNull();
    expect(readRoleCardTranslation({ seat: {} })).toBeNull();
    expect(readPageTranslation({ locale: "es" })).toBeNull();
    expect(readPageTranslation({ locale: "es", fields: { a: "x", b: 1 } })).toEqual({ locale: "es", fields: { a: "x" }, machine: [] });
  });
});

describe("fallbackLangOf: a block still in English says so", () => {
  const es = { fields: { "hero.title": "Bienvenida", "steps.items.0.title": "Venga" }, machine: [], locale: "es" };
  it("marks an untranslated section and field with the source language", () => {
    expect(fallbackLangOf(es, "es", "faq")).toBe("en");
    expect(fallbackLangOf(es, "es", "hero.lede")).toBe("en");
  });
  it("leaves a translated field, or a section with any translated field, in the page's language", () => {
    expect(fallbackLangOf(es, "es", "hero.title")).toBeUndefined();
    expect(fallbackLangOf(es, "es", "hero")).toBeUndefined();
    expect(fallbackLangOf(es, "es", "steps.items")).toBeUndefined();
  });
  it("adds nothing for a reader in the source language, and ignores another language's translation", () => {
    expect(fallbackLangOf(es, "en", "faq")).toBeUndefined();
    expect(fallbackLangOf(es, "en-GB", "faq")).toBeUndefined();
    expect(fallbackLangOf(es, "pt", "hero.title")).toBe("en");
    expect(fallbackLangOf(null, "es", "hero")).toBe("en");
  });
});
