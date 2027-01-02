/**
 * WHICH PAGES sitemap.xml LISTS (server/routes/searchEngines.ts), by the village's two switches that decide it
 * for a module's page: the entrance (the dial `entrance.required`) and the module's own lifecycle.
 *
 * /network and /contribute are listed while their module serves everyone, and no page behind the entrance is
 * listed while the village keeps one. The two readers the sitemap asks are stood in for here, so every
 * combination is a case: the entrance on and off, and each module public or not. One case stands in for the
 * reader of the story pages too, and holds the whole list of fixed pages in its order.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const village = vi.hoisted(() => ({ entrance: false, lifecycle: {} as Record<string, string>, everyStoryPage: false }));

vi.mock("../lib/brochurePages", async (original) => {
  const real = await original<typeof import("../lib/brochurePages")>();
  return { ...real, brochurePageServed: (path: string) => village.everyStoryPage || real.brochurePageServed(path) };
});
vi.mock("../lib/variables", async (original) => {
  const real = await original<typeof import("../lib/variables")>();
  return { ...real, boolVar: (key: string) => (key === "entrance.required" ? village.entrance : real.boolVar(key)) };
});
vi.mock("../lib/modules", async (original) => {
  const real = await original<typeof import("../lib/modules")>();
  return { ...real, effectiveLifecycle: (id: string) => (id in village.lifecycle ? village.lifecycle[id] : real.effectiveLifecycle(id)) };
});

import { sitemapXml } from "./searchEngines";

afterEach(() => {
  village.entrance = false;
  village.lifecycle = {};
  village.everyStoryPage = false;
});

/** The paths the sitemap lists for a village in this state. */
function listed(state: { entrance: boolean; network: string; commerce: string }): string[] {
  village.entrance = state.entrance;
  village.lifecycle = { network: state.network, commerce: state.commerce };
  return Array.from(sitemapXml("https://village.example").matchAll(/<loc>https:\/\/village\.example([^<]*)<\/loc>/g)).map((m) => m[1]);
}

const LIFECYCLES = ["off", "preview", "members", "public"];

describe("the pages sitemap.xml lists", () => {
  it("lists a module's page only while that module serves everyone, with no entrance", () => {
    for (const network of LIFECYCLES) {
      for (const commerce of LIFECYCLES) {
        const paths = listed({ entrance: false, network, commerce });
        expect(paths.includes("/network"), `network ${network}, commerce ${commerce}`).toBe(network === "public");
        expect(paths.includes("/contribute"), `network ${network}, commerce ${commerce}`).toBe(commerce === "public");
        // The fixed pages do not move with either module.
        expect(paths, `network ${network}, commerce ${commerce}`).toContain("/quests");
      }
    }
  });

  it("lists neither module's page while the village keeps an entrance, whatever the module says", () => {
    for (const network of LIFECYCLES) {
      for (const commerce of LIFECYCLES) {
        const paths = listed({ entrance: true, network, commerce });
        expect(paths, `network ${network}, commerce ${commerce}`).not.toContain("/network");
        expect(paths, `network ${network}, commerce ${commerce}`).not.toContain("/contribute");
      }
    }
  });

  it("treats a module's page as it treats a fixed page: both are listed with no entrance, and neither with one", () => {
    const open = listed({ entrance: false, network: "public", commerce: "public" });
    expect(open).toEqual(expect.arrayContaining(["/quests", "/roles", "/network", "/contribute"]));
    const kept = listed({ entrance: true, network: "public", commerce: "public" });
    for (const page of ["/quests", "/roles", "/network", "/contribute"]) expect(kept, page).not.toContain(page);
  });

  it("lists every fixed page, in the footer's order, for a village that serves all its story pages", () => {
    village.everyStoryPage = true;
    expect(listed({ entrance: false, network: "off", commerce: "off" })).toEqual([
      "/", "/investor", "/steward", "/resident", "/prosperity", "/love-letter",
      "/visit", "/gratitude", "/work-with-us", "/governance", "/circles", "/roles",
      "/how-we-create", "/good-neighbor", "/team", "/game-mechanics", "/exit-policy",
      "/co-creators-guide", "/quests", "/housing", "/opportunities",
      "/master-plan",
    ]);
    // The two modules' pages come after them.
    expect(listed({ entrance: false, network: "public", commerce: "public" }).slice(-2)).toEqual(["/network", "/contribute"]);
  });

  it("lists the two pages again once the entrance is switched off (control)", () => {
    expect(listed({ entrance: true, network: "public", commerce: "public" })).not.toContain("/network");
    const paths = listed({ entrance: false, network: "public", commerce: "public" });
    expect(paths).toContain("/network");
    expect(paths).toContain("/contribute");
  });
});
