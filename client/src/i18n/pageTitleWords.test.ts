// @vitest-environment jsdom
/**
 * The pages' names in the reader's language (client/src/i18n/pageTitleWords.ts, 10 Dec 2026): every page name
 * shared/pageTitles.ts gives has a catalog line, and a page named by its title reads it.
 */
import { i18n as appI18n, setupI18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { documentTitle as englishTitle, EXACT_TITLES, PAGE_TITLES, pageTitleFor } from "@shared/pageTitles";
import { documentTitle, PAGE_NAMES, pageNameIn } from "./pageTitleWords";

const NAMES = PAGE_NAMES;

describe("the tab's page names", () => {
  it("are each the catalog line of their own English, with one id apiece", () => {
    const ids = new Set<string>();
    for (const [name, d] of Object.entries(NAMES)) {
      // The macro hands the message compiled (a list of parts), or as written.
      expect([d.message].flat().join(""), name).toBe(name);
      ids.add(d.id);
    }
    expect(ids.size).toBe(Object.keys(NAMES).length);
  });

  it("cover every page name shared/pageTitles.ts gives, so no page name is left in English", () => {
    const given = new Set([...Object.values(PAGE_TITLES), ...Object.values(EXACT_TITLES)].filter((n) => n && !n.includes("{")));
    const missing = Array.from(given).filter((n) => !(n in NAMES));
    expect(missing, "add each to client/src/i18n/pageTitleWords.ts and its Spanish to an es.d fragment").toEqual([]);
  });

  it("read the reader's line, and the village's own name for a page as it wrote it", () => {
    const es = setupI18n({ locale: "es", messages: { es: { [NAMES["Make a proposal"].id]: "Haga una propuesta" } } });
    expect(pageNameIn("Make a proposal", es)).toBe("Haga una propuesta");
    expect(pageNameIn("Our own garden page", es)).toBe("Our own garden page");
    expect(pageNameIn("", es)).toBe("");
  });

  it("read as written in English, when no language has been started", () => {
    for (const at of ["/", "/roles", "/propose-a-role", "/visitor", "/nowhere-at-all"]) expect(pageNameIn(pageTitleFor(at))).toBe(pageTitleFor(at));
  });

  it("make the tab the same English title the server writes, when no language has been started (Rye, 10 Dec 2026)", () => {
    for (const at of ["/", "/roles", "/propose-a-role", "/visitor", "/love-letter", "/nowhere-at-all"]) {
      expect(documentTitle(at, "The Village", { commitment: "Our Pact" })).toBe(englishTitle(at, "The Village", { commitment: "Our Pact" }));
    }
  });

  it("name the tab in the reader's language, and rename it when the language changes", () => {
    const id = NAMES["Make a proposal"].id;
    appI18n.load({ es: { [id]: "Haga una propuesta" }, fr: { [id]: "Faites une proposition" } });
    appI18n.activate("es");
    expect(documentTitle("/propose-a-role", "Test Village")).toBe("Haga una propuesta · Test Village");
    appI18n.activate("fr");
    expect(document.title).toBe("Faites une proposition · Test Village");
  });
});
