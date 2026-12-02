/**
 * The outside pages and the router agree, and no admin-facing page is homeless (shared/gardenOutsidePages.ts).
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_ACTS } from "./adminActs";
import { ADMIN_PLACES } from "./adminTabs";
import { GARDEN_OUTSIDE_PAGES, outsidePageAt, outsidePaths, outsideRow, pathMatches } from "./gardenOutsidePages";
import { GARDEN_GATE_IMPORTS, gardenGate } from "./gardenOutsideGate";

const app = readFileSync(resolve(__dirname, "../client/src/App.tsx"), "utf8");
const PAGES = resolve(__dirname, "../client/src/pages");
const pageText = (file: string) => readFileSync(resolve(PAGES, file + ".tsx"), "utf8").replace(/\r\n/g, "\n");

/** The router's lazy pages: component name to page file (client/src/pages/<file>.tsx). */
const lazyPages = new Map([...app.matchAll(/^const (\w+) = (?:lazyPage|brochurePage)\(\(\) => import\("\.\/pages\/(\w+)"\)\);/gm)].map((m) => [m[1], m[2]] as const));
/** The page files that carry the garden's gate. */
const gatedFiles = readdirSync(PAGES).filter((f) => f.endsWith(".tsx") && pageText(f.replace(/\.tsx$/, "")).includes("\nexport default gardenGate(")).map((f) => f.replace(/\.tsx$/, ""));
/** The router's components whose page carries the gate. */
const wrapped = [...lazyPages].filter(([, file]) => gatedFiles.includes(file)).map(([c]) => c);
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

  it("ends every gardened page with the one gate, and changes nothing else in it but its name", () => {
    expect(gatedFiles.length).toBe(wrapped.length);
    for (const file of gatedFiles) {
      const text = pageText(file);
      expect(text.includes(`${GARDEN_GATE_IMPORTS}\n`), `${file} lacks the gate's imports`).toBe(true);
      // The page's own function, by its own name (ChangeRequest.tsx names it ChangeRequestPage).
      const fn = text.match(/\nexport default gardenGate\((\w+)\);/)?.[1] ?? "";
      expect(fn, `${file} has no gated default export`).not.toBe("");
      expect(text.endsWith(gardenGate(fn)), `${file} has drifted from shared/gardenOutsideGate.ts`).toBe(true);
      expect(text).toContain(`\nfunction ${fn}() {`);
      expect(text.match(/^export default /gm)?.length).toBe(1);
    }
  });

  it("finds the place of an address, with its parts", () => {
    // The decision pages wait at the Fire (the rooms audit, 1 Dec 2026); an org chart draft is drafted in the Hall.
    expect(outsidePageAt("/admin/review?kind=claim")?.place).toBe("fire");
    expect(outsidePageAt("/review/structure/abc")?.place).toBe("fire");
    expect(outsidePageAt("/governance/decisions/42")?.place).toBe("fire");
    expect(outsidePageAt("/governance/decisions/changes/42")?.place).toBe("fire");
    expect(outsidePageAt("/governance/consent/42")?.place).toBe("fire");
    expect(outsidePageAt("/governance/decisions/drafts/d1")?.place).toBe("hall");
    expect(outsidePageAt("/open-proposals/12#terms")?.place).toBe("gate");
    // The Module Library is a door: the Greenhouse's own builder draws it in place.
    expect(outsidePageAt("/modules/forum")).toBeNull();
    expect(outsidePageAt("/admin/role-progress")?.page.label).toBe("Role progress");
    expect(outsidePageAt("/governance/treasury#desks")?.place).toBe("store");
    expect(outsidePageAt("/project-history")?.place).toBe("stage");
    expect(outsidePageAt("/governance")).toBeNull();
    expect(outsidePageAt("/admin")).toBeNull();
    expect(pathMatches("/modules/:id", "/modules/")).toBe(false);
  });

  it("lists in a row only the pages that open on their own", () => {
    // Who holds what is the Hall's (the lead, 30 Nov 2026: "powers shouldn't be in the Gate!").
    expect(outsideRow("hall").map((p) => p.href)).toEqual(["/forum", "/powers", "/map/circles"]);
    expect(outsideRow("fire").map((p) => p.href)).toEqual(["/governance/work", "/governance/decisions"]);
    expect(outsideRow("gate").map((p) => p.href)).not.toContain("/powers");
    expect(outsideRow("gate").map((p) => p.href)).not.toContain("/map/circles");
    // The page's own garden address still lands: it names the path, and the path now answers with the Hall.
    expect(outsidePageAt("/powers")?.place).toBe("hall");
    // Meeting templates moved to the Library and Village health to the Greenhouse (the rooms audit, 1 Dec 2026).
    expect(outsideRow("stage").map((p) => p.href)).toEqual(["/project-history"]);
    expect(outsideRow("library").map((p) => p.href)).toContain("/sessions");
    expect(outsideRow("greenhouse").map((p) => p.href)).toContain("/village-health");
    expect(outsideRow("spring")).toEqual([]);
  });

  it("keeps a door a door: a member's page is listed in its place and never drawn inside it", () => {
    const doors = GARDEN_OUTSIDE_PAGES.flatMap((m) => m.pages).filter((p) => p.door);
    expect(doors.length).toBeGreaterThan(10);
    for (const d of doors) {
      expect(outsidePageAt(d.path), `${d.path} is a door and must not be drawn inside a place`).toBeNull();
      expect(outsidePaths()).not.toContain(d.path);
      // The member's page itself is untouched: it carries no garden gate.
      const file = [...lazyPages].find(([c]) => routes.some(([p, rc]) => p === d.path && rc === c))?.[1];
      if (file) expect(gatedFiles, `${file} is a member page and stays as it is`).not.toContain(file);
    }
  });

  it("leaves no admin route outside the garden", () => {
    const adminRoutes = routes.map(([p]) => p).filter((p) => p.startsWith("/admin/"));
    const doors = new Set(GARDEN_OUTSIDE_PAGES.flatMap((m) => m.pages.filter((p) => p.door).map((p) => p.path)));
    for (const p of adminRoutes) expect(outsidePageAt(p) !== null || doors.has(p), `${p} has no place`).toBe(true);
  });

  it("leaves no page an admin act or search entry opens homeless", () => {
    const homeless: string[] = [];
    for (const a of ADMIN_ACTS) {
      if (!a.path || a.path.startsWith("/api/")) continue;
      let path = a.path.replace(/[?#].*$/, "");
      // A garden address (`/admin?place=<place>&view=<view>`) is its own place's view: it is home when it names its own place.
      if (path === "/admin" && new URLSearchParams(a.path.split("?")[1] ?? "").get("place") === a.place) continue;
      path = redirects.get(path) ?? path;
      if (NOT_MOUNTED[path]) continue;
      // A home is a page drawn inside its place, or a door to it in its place's row.
      const door = GARDEN_OUTSIDE_PAGES.some((m) => m.pages.some((p) => p.door && pathMatches(p.path, path)));
      if (!outsidePageAt(path) && !door) homeless.push(`${a.id} -> ${a.path}`);
    }
    expect(homeless).toEqual([]);
  });
});
