import { describe, expect, it } from "vitest";
import { GARDEN_OUTSIDE_PAGES } from "@shared/gardenOutsidePages";
import { OUTSIDE_PAGE_WORDS, outsideName } from "./outsideWords";

const PAGES = GARDEN_OUTSIDE_PAGES.flatMap((m) => m.pages);

describe("the pages beside Admin have a name in the reader's language", () => {
  it("names every page the garden lists, by the same plain name, and no page it does not", () => {
    expect(Object.keys(OUTSIDE_PAGE_WORDS).sort()).toEqual(PAGES.map((p) => p.path).sort());
    for (const p of PAGES) expect(OUTSIDE_PAGE_WORDS[p.path].message, p.path).toBe(p.label);
  });

  it("keeps the plain name for a page a village's own fork added without words", () => {
    expect(outsideName({ path: "/our-own-page", label: "Our own page" })).toBe("Our own page");
  });
});
