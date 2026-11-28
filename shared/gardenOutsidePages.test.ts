/**
 * The outside pages and the router agree, and no admin-facing page is homeless (shared/gardenOutsidePages.ts).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_ACTS } from "./adminActs";
import { ADMIN_PLACES } from "./adminTabs";
import { GARDEN_OUTSIDE_PAGES, outsidePageAt, outsidePaths, outsideRow, pathMatches } from "./gardenOutsidePages";

const app = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf8");

/** The components the router wraps in `inGarden`. */
const wrapped = [...app.matchAll(/^const (\w+) = inGarden\(/gm)].map((m) => m[1]);
/** Every route that draws a component: [path, component]. */
const routes = [...app.matchAll(/<Route path="([^"]+)" component=\{(\w+)\} \/>/g)].map((m) => [m[1], m[2]] as const);
/** Routes that only send a person on: [path, where]. */
const redirects = new Map([...app.matchAll(/<Route path="([^"]+)">\{\(\) => <Redirect to=\{?[`"]([^`"$#?]+)/g)].map((m) => [m[1], m[2]] as const));

/**
 * Pages an admin act or a search entry sends a person to that are NOT mounted in the garden, each with its reason.
 * Adding to this list is a decision someone has to defend in review.
 */
const NOT_MOUNTED: Readonly<Record<string, string>> = {
  "/journey-to-launch": "the road to launch, which the road lane moves into the Ceiba",
  "/setup-game": "the road to launch, which the road lane moves into the Ceiba",
  "/claim": "claiming a village stays outside the garden and open to anybody (the plan's invariant)",
  "/profile": "a member's own profile, where a vouch is one of their own acts",
};

describe("the outside pages", () => {
  it("names real places, and every path once", () => {
    const paths = outsidePaths();
    expect(new Set(paths).size).toBe(paths.length);
    for (const m of GARDEN_OUTSIDE_PAGES) expect(ADMIN_PLACES).toContain(m.place);
  });

  it("is the router's list of wrapped pages, both ways", () => {
    expect(wrapped.length).toBeGreaterThan(10);
    const wrappedPaths = routes.filter(([, c]) => wrapped.includes(c)).map(([p]) => p);
    for (const p of outsidePaths()) expect(wrappedPaths, `${p} is in the list and its route is not wrapped`).toContain(p);
    // A wrapped component may also answer an address that is no outside page (it then draws bare): only /admin/mint's
    // component is known to; any new one is a choice to make here.
    const extra = wrappedPaths.filter((p) => !outsidePaths().includes(p));
    expect(extra).toEqual([]);
  });

  it("finds the place of an address, with its parts", () => {
    expect(outsidePageAt("/admin/review?kind=claim")?.place).toBe("hall");
    expect(outsidePageAt("/review/structure/abc")?.place).toBe("hall");
    expect(outsidePageAt("/open-proposals/12#terms")?.place).toBe("gate");
    expect(outsidePageAt("/modules/forum")?.place).toBe("greenhouse");
    expect(outsidePageAt("/modules")?.page.label).toBe("Module Library");
    expect(outsidePageAt("/governance/treasury#desks")?.place).toBe("store");
    expect(outsidePageAt("/project-history")?.place).toBe("stage");
    expect(outsidePageAt("/governance")).toBeNull();
    expect(outsidePageAt("/admin")).toBeNull();
    expect(pathMatches("/modules/:id", "/modules/")).toBe(false);
  });

  it("lists in a row only the pages that open on their own", () => {
    expect(outsideRow("hall").map((p) => p.href)).toEqual(["/admin/review", "/admin/proposals", "/governance/work", "/governance/decisions"]);
    expect(outsideRow("stage").map((p) => p.href)).toEqual(["/project-history"]);
  });

  it("leaves no admin route outside the garden", () => {
    const adminRoutes = routes.map(([p]) => p).filter((p) => p.startsWith("/admin/"));
    for (const p of adminRoutes) expect(outsidePageAt(p), `${p} has no place`).not.toBeNull();
  });

  it("leaves no page an admin act or search entry opens homeless", () => {
    const homeless: string[] = [];
    for (const a of ADMIN_ACTS) {
      if (!a.path || a.path.startsWith("/api/")) continue;
      let path = a.path.replace(/[?#].*$/, "");
      path = redirects.get(path) ?? path;
      if (NOT_MOUNTED[path]) continue;
      if (!outsidePageAt(path)) homeless.push(`${a.id} -> ${a.path}`);
    }
    expect(homeless).toEqual([]);
  });
});
