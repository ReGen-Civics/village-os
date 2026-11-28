/**
 * THE ROAD'S GUIDE, THE ONE EXCEPTION ON THE ADMIN-ON-MEMBER LIST (28 Nov 2026).
 *
 * scripts/admin-on-member.json lists the modules under components/admin/ that ride a file a member's browser can
 * fetch, and only shrinks. On 28 Nov 2026 sixteen were added by ruling, all of them the guide's dock and garden as the
 * road to launch draws them: /journey-to-launch is a member route by the graph rule (client/src/lib/privilegedChunks.ts),
 * and it imports dock/JourneyGuide. Each of the sixteen carries its reason, its date and its exit under `exceptions`.
 *
 * This proves the exception is exactly that, from the source and with #1917's own rule (lazyRoutesFromApp,
 * adminRootPages, adminOnlyModules), so it needs no build:
 *   - cut the one import named in the file (`through`) and every one of the sixteen becomes admin-only: no second path
 *     from a member route reaches any of them;
 *   - that cut moves no other module under components/admin/: a 17th fails by name;
 *   - none of the sixteen is in a key route's first view (scripts/route-first-view.json), read as the static imports of
 *     the entry, the route's page and the pieces drawn on every page. The build checks the same on the real chunks.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { ADMIN_FOLDER, adminOnlyModules, adminRootPages, exceptionsInFirstView, type GraphNode } from "./privilegedChunks";
import { lazyRoutesFromApp } from "./routePreload";

const ROOT = process.cwd();
const rel = (id: string) => path.relative(ROOT, id).replace(/\\/g, "/");
const abs = (r: string) => path.resolve(ROOT, r).replace(/\\/g, "/");

interface Exception { reason: string; date: string; todo: string }
interface ListFile { modules: string[]; through: { from: string; to: string }; exceptions: Record<string, Exception> }
const list = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "admin-on-member.json"), "utf8")) as ListFile;
const EXCEPTIONS = Object.keys(list.exceptions).sort();

/** Our own source's import graph, as the bundler sees it: type-only imports are erased, packages are left out. */
function sourceGraph(): Map<string, GraphNode> {
  const nodes = new Map<string, GraphNode>();
  const resolve = (spec: string, from: string): string | null => {
    const bare = spec.split("?")[0];
    let base: string;
    if (bare.startsWith("@/")) base = path.join(ROOT, "client", "src", bare.slice(2));
    else if (bare.startsWith("@shared/")) base = path.join(ROOT, "shared", bare.slice(8));
    else if (bare.startsWith(".")) base = path.resolve(path.dirname(from), bare);
    else return null;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
      if (/\.[cm]?[jt]sx?$/.test(c) && fs.existsSync(c) && fs.statSync(c).isFile()) return c.replace(/\\/g, "/");
    }
    return null;
  };
  const read = (file: string) => {
    if (nodes.has(file)) return;
    const node: GraphNode = { importedIds: [], dynamicallyImportedIds: [], isEntry: false };
    nodes.set(file, node);
    const src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const add = (spec: string, lazy: boolean) => {
      const to = resolve(spec, file);
      if (!to) return;
      (lazy ? (node.dynamicallyImportedIds as string[]) : (node.importedIds as string[])).push(to);
      read(to);
    };
    const visit = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && !n.importClause?.isTypeOnly) add(n.moduleSpecifier.text, false);
      else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && !n.isTypeOnly) add(n.moduleSpecifier.text, false);
      else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) add(n.arguments[0].text, true);
      ts.forEachChild(n, visit);
    };
    visit(src);
  };
  const entry = abs("client/src/main.tsx");
  read(entry);
  (nodes.get(entry) as GraphNode).isEntry = true;
  return nodes;
}

let graph: Map<string, GraphNode>;
let roots: Set<string>;
const router = abs("client/src/App.tsx");
const info = (g: Map<string, GraphNode>) => (id: string) => g.get(id) ?? null;
/** The graph with the list's one import cut, static or lazy. */
function cut(g: Map<string, GraphNode>, from: string, to: string): Map<string, GraphNode> {
  const out = new Map(g);
  const n = g.get(from);
  if (n) out.set(from, { ...n, importedIds: n.importedIds.filter((d) => d !== to), dynamicallyImportedIds: n.dynamicallyImportedIds.filter((d) => d !== to) });
  return out;
}
const adminFolder = (ids: Iterable<string>) => Array.from(ids).filter((id) => ADMIN_FOLDER.test(id)).map(rel).sort();
/**
 * What no member route reaches, by #1917's walk. The sixteen are seeded as roots beside the admin pages, so one that
 * nothing reaches once the import is cut (the road's guide, which only the road imports) counts as out of members' reach.
 */
const outOfMembersReach = (g: Map<string, GraphNode>) => adminOnlyModules(Array.from(g.keys()), info(g), new Set([...roots, ...EXCEPTIONS.map(abs)]), router);

beforeAll(() => {
  graph = sourceGraph();
  const app = fs.readFileSync(router, "utf8");
  roots = new Set(adminRootPages(lazyRoutesFromApp(app)).map((p) => [abs(`client/src/${p}.tsx`), abs(`client/src/${p}.ts`)].find((f) => graph.has(f)) as string));
}, 120_000);

describe("the admin-on-member list's exceptions are the road's guide and nothing else", () => {
  it("lists sixteen, each on the list, each with its reason, its date and its exit", () => {
    expect(EXCEPTIONS).toHaveLength(16);
    for (const m of EXCEPTIONS) {
      expect(list.modules, m).toContain(m);
      const e = list.exceptions[m];
      expect(e.reason.length, m).toBeGreaterThan(20);
      expect(e.date, m).toBe("2026-11-28");
      expect(e.todo, m).toMatch(/^TODO/);
    }
    expect(list.through).toEqual({ from: "client/src/pages/JourneyToLaunch.tsx", to: "client/src/components/admin/dock/JourneyGuide.tsx" });
  });

  it("the road really imports its guide, and the guide lazily imports the dock (the edges the reasons name)", () => {
    expect(graph.get(abs(list.through.from))?.importedIds).toContain(abs(list.through.to));
    expect(graph.get(abs(list.through.to))?.dynamicallyImportedIds).toContain(abs("client/src/components/admin/dock/GuideDock.tsx"));
    expect(roots.size).toBeGreaterThan(0);
  });

  it("every one of the sixteen is a member's today, and only through the road's import of its guide: cut it and each is admin-only", () => {
    const today = outOfMembersReach(graph);
    const without = outOfMembersReach(cut(graph, abs(list.through.from), abs(list.through.to)));
    // An exception the graph already calls admin-only is one the list no longer needs.
    expect(EXCEPTIONS.filter((m) => today.has(abs(m))), "admin-only already: drop the exception").toEqual([]);
    // A second path: a member route that still reaches one of them with the road's import cut.
    expect(EXCEPTIONS.filter((m) => !without.has(abs(m))), "a member route reaches these by another path").toEqual([]);
    // A 17th: the road's import also carries another module of the admin folder the list does not name as an exception.
    const moved = adminFolder(Array.from(without).filter((id) => !today.has(id)));
    expect(moved.filter((m) => !EXCEPTIONS.includes(m)), "the road's import carries these too").toEqual([]);
  });

  it("says which of the sixteen every visitor of the road downloads and which only an admin with the dial on does", () => {
    // Cut the guide's lazy import of the dock instead: what is still a member's rides the road's own file.
    const without = outOfMembersReach(cut(graph, abs(list.through.to), abs("client/src/components/admin/dock/GuideDock.tsx")));
    const onTheRoad = EXCEPTIONS.filter((m) => !without.has(abs(m)));
    for (const m of EXCEPTIONS) {
      const downloaded = list.exceptions[m].reason.includes("every visitor of /journey-to-launch downloads it");
      expect(downloaded, `${m}: the reason must say who downloads it`).toBe(onTheRoad.includes(m));
    }
  });
});

describe("none of the sixteen is in a key route's first view", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "route-first-view.json"), "utf8")) as { everyPage?: string[]; routes: Array<{ path: string; page: string }> };
  const staticReach = (starts: string[]): Set<string> => {
    const seen = new Set<string>();
    const stack = [...starts];
    while (stack.length) {
      const id = stack.pop() as string;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const d of graph.get(id)?.importedIds ?? []) stack.push(d);
    }
    return seen;
  };

  it("reads every key route's page", () => {
    expect(spec.routes.length).toBeGreaterThanOrEqual(5);
    for (const r of spec.routes) expect(graph.has(abs(r.page)), r.page).toBe(true);
  });

  for (const r of spec.routes) {
    it(`${r.path}: the entry, ${path.basename(r.page)} and every page's pieces import none of them`, () => {
      const view = staticReach([abs("client/src/main.tsx"), abs(r.page), ...(spec.everyPage ?? []).map(abs)]);
      expect(EXCEPTIONS.filter((m) => view.has(abs(m)))).toEqual([]);
    });
  }

  it("is checked on the real chunks too, in the build (guard-route-first-views), and that check names the module", () => {
    const config = fs.readFileSync(path.join(ROOT, "vite.config.ts"), "utf8");
    expect(config).toMatch(/const riding = exceptionsInFirstView\(v\.chunks, chunks, exceptions, name\);/);
    const chunks = [
      { fileName: "first-page.js", moduleIds: ["/r/client/src/App.tsx"] },
      { fileName: "smallui.js", moduleIds: ["/r/client/src/components/admin/adminWords.ts", "/r/client/src/components/B.tsx"] },
      { fileName: "JourneyToLaunch.js", moduleIds: ["/r/client/src/components/admin/dock/JourneyGuide.tsx"] },
    ];
    const name = (id: string) => id.replace("/r/", "");
    const ex = new Set(["client/src/components/admin/adminWords.ts", "client/src/components/admin/dock/JourneyGuide.tsx"]);
    expect(exceptionsInFirstView(["first-page.js", "smallui.js"], chunks, ex, name)).toEqual(["client/src/components/admin/adminWords.ts"]);
    expect(exceptionsInFirstView(["first-page.js"], chunks, ex, name)).toEqual([]);
  });
});
