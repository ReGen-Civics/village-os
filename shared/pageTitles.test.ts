/**
 * EVERY ROUTE HAS A PAGE NAME.
 *
 * A route with no entry in PAGE_TITLES falls back to the village name alone,
 * so its tab, its link preview and what a screen reader says on arrival are
 * all the same as the home page's. Fifteen routes were in that state on
 * 2026-10-31, found by a production sweep rather than by anything here.
 *
 * The routes are read from App.tsx itself, so a route added there with no
 * title fails this file by name.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PAGE_TITLES, documentTitle, pageTitleFor } from "./pageTitles";

const app = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf8");
const routes = Array.from(new Set(Array.from(app.matchAll(/<Route\s+path="([^"]+)"/g), (m) => m[1])));

/** A concrete location for a route pattern: each `:param` becomes a sample segment. */
const sample = (path: string) => path.replace(/:[A-Za-z]+/g, "x");

describe("page titles", () => {
  it("reads the routes out of App.tsx", () => {
    // A parser that matched nothing would make every assertion below vacuous.
    expect(routes.length).toBeGreaterThan(80);
    expect(routes).toContain("/quests");
  });

  it("names every route but the home page", () => {
    const untitled = routes.filter((p) => p !== "/" && pageTitleFor(sample(p)) === "");
    expect(untitled).toEqual([]);
  });

  it("names the pages the sweep found untitled", () => {
    expect(documentTitle("/claim", "Village")).toBe("Claim this village · Village");
    expect(documentTitle("/email/preferences", "Village")).toBe("Your email · Village");
    expect(documentTitle("/season-plans/mine", "Village")).toBe("Your season · Village");
    expect(documentTitle("/season-plans", "Village")).toBe("The village's season · Village");
    expect(documentTitle("/404", "Village")).toBe("Page not found · Village");
    expect(documentTitle("/oauth/authorize", "Village")).toBe("Connect an agent · Village");
  });

  it("names the season places pages, the longer key first", () => {
    expect(documentTitle("/season-places", "Village")).toBe("Join the season · Village");
    expect(documentTitle("/season-places/circles", "Village")).toBe("The season's circles · Village");
    expect(documentTitle("/role-path/r-1", "Village")).toBe("A role's path · Village");
  });

  it("keeps the longer key winning where one key is a prefix of another", () => {
    expect(pageTitleFor("/propose-quest")).toBe(PAGE_TITLES["/propose-quest"]);
    expect(pageTitleFor("/propose")).toBe(PAGE_TITLES["/propose"]);
    // QA P1-17: the founding application has its own key, so the /propose prefix never names it.
    // Its name is the page's own heading, and the lead's word is proposal, never apply (1 Dec 2026).
    expect(documentTitle("/propose-a-role", "Village")).toBe("Make a proposal · Village");
    expect(documentTitle("/propose-a-role/confirm", "Village")).toBe("Make a proposal · Village");
    expect(pageTitleFor("/role-proposals/new")).toBe(PAGE_TITLES["/role-proposals"]);
    expect(pageTitleFor("/role-applications/x")).toBe(PAGE_TITLES["/role-applications"]);
  });

  it("names the visitor's own pages as their visit, never the Plan a visit page whose key is a prefix of theirs", () => {
    // "/visit" is a prefix of "/visitor" as a string, so without a key of their own every visitor page took its name.
    for (const path of ["/visitor", "/visitor/characters", "/visitor/gene-keys", "/visitor/sign-in"]) {
      expect(documentTitle(path, "Village")).toBe("Your visit · Village");
    }
    expect(documentTitle("/visit", "Village")).toBe("Plan a visit · Village");
  });

  it("names four pages by their own headings, where the tab used to say something else (the visitor audit, 27 Dec 2026)", () => {
    const client = (file: string) => readFileSync(resolve(__dirname, "../client/src", file), "utf8");
    // Each title is held to the heading the page itself draws, read from the page's source.
    const pages: Array<[string, string, string]> = [
      ["/set-password", "pages/SetPassword.tsx", "Set your password"],
      ["/crowdpool/holders/confirm", "pages/CrowdpoolHolderConfirm.tsx", "Confirm you are part of an offer"],
      ["/email/a", "pages/EmailPages.tsx", "Your answer"],
      ["/email/unsubscribe", "pages/EmailPages.tsx", "Unsubscribe"],
    ];
    for (const [at, file, heading] of pages) {
      expect(pageTitleFor(at), at).toBe(heading);
      expect(client(file), `${file} draws "${heading}"`).toContain(heading);
    }
    // The email choices page keeps the name its heading starts with, and a link with its key in the address still matches.
    expect(pageTitleFor("/email/preferences")).toBe("Your email");
    expect(pageTitleFor("/email/unsubscribe?t=abc")).toBe("Unsubscribe");
    expect(pageTitleFor("/email/a?t=abc")).toBe("Your answer");
  });

  it("has no key that no route can reach", () => {
    const dead = Object.keys(PAGE_TITLES).filter((key) => !routes.some((p) => sample(p) === key || sample(p).startsWith(key)));
    expect(dead).toEqual([]);
  });
});
