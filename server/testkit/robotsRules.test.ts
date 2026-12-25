/**
 * THE READER OF robots.txt THAT THE TESTS ASK (server/testkit/robotsRules.ts).
 *
 * Held on small files written here, so a test that asks it about the village's own robots.txt is asking an
 * instrument that has been seen to answer both ways.
 */
import { describe, expect, it } from "vitest";
import { mayFetch } from "./robotsRules";

const FILE = [
  "# what every crawler is asked",
  "User-agent: *",
  "Allow: /api/pictures/",
  "Disallow: /api/",
  "Disallow: /private",
  "",
  "User-agent: Larkbot",
  "User-agent: Finchbot",
  "Disallow: /",
  "Sitemap: https://village.example/sitemap.xml",
].join("\n");

describe("reading robots.txt as a crawler does", () => {
  it("lets the longest rule that matches decide, and fetches what no rule names", () => {
    expect(mayFetch(FILE, "/api/pictures/one.jpg?v=2")).toBe(true);
    expect(mayFetch(FILE, "/api/roles")).toBe(false);
    expect(mayFetch(FILE, "/api/picture")).toBe(false);
    expect(mayFetch(FILE, "/private/notes")).toBe(false);
    expect(mayFetch(FILE, "/quests")).toBe(true);
    expect(mayFetch(FILE, "/")).toBe(true);
  });

  it("answers the same read in order, when each Allow comes before the Disallow it sits inside", () => {
    for (const address of ["/api/pictures/one.jpg?v=2", "/api/roles", "/private/notes", "/quests"]) {
      expect(mayFetch(FILE, address, "*", "first"), address).toBe(mayFetch(FILE, address, "*", "longest"));
    }
  });

  it("reads the two ways apart when a short Disallow comes first (control)", () => {
    const shortFirst = ["User-agent: *", "Disallow: /api/", "Allow: /api/pictures/"].join("\n");
    expect(mayFetch(shortFirst, "/api/pictures/one.jpg", "*", "longest")).toBe(true);
    expect(mayFetch(shortFirst, "/api/pictures/one.jpg", "*", "first")).toBe(false);
  });

  it("chooses the group that names the crawler, without regard to case, and else the group for every crawler", () => {
    expect(mayFetch(FILE, "/quests", "larkbot")).toBe(false);
    expect(mayFetch(FILE, "/quests", "Mozilla/5.0 (compatible; FinchBot/2.1)")).toBe(false);
    expect(mayFetch(FILE, "/quests", "Wrenbot")).toBe(true);
    expect(mayFetch(FILE, "/api/roles", "Wrenbot")).toBe(false);
  });

  it("lets Allow win when two rules of the same length match", () => {
    const tie = ["User-agent: *", "Disallow: /page", "Allow: /page"].join("\n");
    expect(mayFetch(tie, "/page")).toBe(true);
  });

  it("reads * and $ in a path, and takes a rule with no path as no rule", () => {
    const shaped = ["User-agent: *", "Disallow: /*.pdf$", "Disallow: /drafts/*/notes", "Disallow:"].join("\n");
    expect(mayFetch(shaped, "/files/plan.pdf")).toBe(false);
    expect(mayFetch(shaped, "/files/plan.pdf?page=2")).toBe(true);
    expect(mayFetch(shaped, "/drafts/2026/notes")).toBe(false);
    expect(mayFetch(shaped, "/drafts/2026/plan")).toBe(true);
    expect(mayFetch(shaped, "/anything")).toBe(true);
  });

  it("fetches everything when the file has no group for the crawler", () => {
    expect(mayFetch("User-agent: Larkbot\nDisallow: /", "/quests", "Wrenbot")).toBe(true);
    expect(mayFetch("", "/quests")).toBe(true);
  });
});
