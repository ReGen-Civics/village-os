/**
 * START A ROUTE'S OWN CHUNK WITH THE BUNDLE, NOT AFTER IT.
 *
 * BUILD-TIME ONLY. `vite.config.ts` imports this to write a tiny script into
 * `dist/public`; nothing in the app imports it, so it never ships in a chunk.
 * It lives under client/src so `pnpm check` type-checks it.
 *
 * Almost every page is `lazy()` (the rule is in App.tsx), which is right: a
 * visitor downloads the shell plus the one page they asked for. The cost is
 * WHEN that page arrives. The browser learns the page's file name only by
 * running the main bundle, so on a first visit the page chunk is requested
 * after the bundle has downloaded AND executed: one more full round trip in
 * series, on exactly the visit where every round trip hurts most.
 *
 * The page for a URL is already known at build time. So the build emits a
 * small script, loaded `async` beside the bundle, that reads `location`,
 * finds the first route that matches (wouter's Switch takes the first match
 * too, and the table keeps App.tsx's order), and adds `modulepreload` links for
 * that page's chunk and the chunks it imports. When the bundle later runs and
 * calls `import()`, the module is already there, and Vite's own preload helper
 * sees the links and does not ask again.
 *
 * WHAT IT CANNOT GET WRONG, by construction:
 *  - A path no route matches preloads nothing. A route this parser cannot read
 *    preloads nothing. Either way the page loads exactly as it did before.
 *  - Files the entry already loads (index.html names them) are never listed.
 *  - Every link it adds is a hint. A wrong one costs bytes, never correctness.
 *
 * External, not inline: a script-src CSP that allows 'self' allows it with no
 * hash to keep in step with each build.
 */

import { ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE, SIGN_IN_STORE_KEY } from "../../../shared/entrance";

export interface LazyRoute {
  /** The wouter pattern, exactly as App.tsx declares it. */
  path: string;
  /** The page module, relative to client/src and without extension: "pages/Quests". */
  module: string;
}

/**
 * The routes App.tsx serves from a lazily loaded page, in declaration order.
 *
 * Reads the shapes App.tsx uses, `const X = lazyPage(() => import("./pages/Y"))`
 * (or `brochurePage(...)`, or `lazy(...)`) and `<Route path="/p" component={X} />`,
 * or a route that renders a lazy page with props, `<Route path="/p">{() => <X a="b" />}</Route>`
 * (the two training pages, 12 Nov 2026). A route whose component is eager
 * (Home, Login, NotFound, a Redirect) is left out: it is already in the main bundle.
 */
export function lazyRoutesFromApp(appSource: string): LazyRoute[] {
  const loaders = new Map<string, string>();
  const decl = /const\s+(\w+)\s*=\s*(?:lazyPage|brochurePage|lazy)\(\s*\(\)\s*=>\s*import\(\s*["']\.\/([\w/.-]+?)(?:\.tsx?)?["']\s*\)/g;
  // Array.from, not for...of over the iterator: tsconfig.json sets no target.
  for (const m of Array.from(appSource.matchAll(decl))) loaders.set(m[1], m[2]);
  const routes: LazyRoute[] = [];
  // One pass over both shapes, so the table keeps App.tsx's order (wouter takes the first match).
  const route = /<Route\s+path=["']([^"']+)["'](?:\s+component=\{(\w+)\}\s*\/>|\s*>\s*\{\s*\(\)\s*=>\s*<(\w+)[\s/>])/g;
  for (const m of Array.from(appSource.matchAll(route))) {
    const module = loaders.get(m[2] ?? m[3]);
    if (module) routes.push({ path: m[1], module });
  }
  return routes;
}

/**
 * THE LANDING PAGE, which the parser above leaves out because "/" draws the
 * eager LandingRoute and LandingRoute draws the lazy Home (App.tsx, loadHome).
 * App.tsx already starts Home's chunk at boot on "/", but only once the main
 * bundle runs, and Home then waited on its copy parts one after another
 * (client/src/i18n/copySplit.ts): about four seconds of a slow phone's visit
 * before the page's own reads could even start (page speed pass, 14 Nov 2026).
 * Listed here, "/" preloads Home's chunk, its imports and their parts beside
 * the bundle, like every other page. `landingRoutes` adds it only while
 * App.tsx still loads Home that way, so a rename preloads nothing rather than
 * a stale file.
 */
export const LANDING_ROUTE: LazyRoute = { path: "/", module: "pages/Home" };

export function landingRoutes(appSource: string): LazyRoute[] {
  const draws = /<Route\s+path=["']\/["']\s+component=\{LandingRoute\}/.test(appSource);
  const loads = /import\(\s*["']\.\/pages\/Home["']\s*\)/.test(appSource);
  return draws && loads ? [LANDING_ROUTE] : [];
}

/** A wouter pattern as a RegExp source: `:param` is one segment, trailing slash optional. */
export function routePattern(path: string): string {
  const body = path
    .split("/")
    .map((seg) => (seg.startsWith(":") ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/")
    .replace(/\/$/, "");
  return `^${body}/?$`;
}

/** The facts this needs about one emitted chunk, read off Rollup's bundle. */
export interface ChunkFacts {
  fileName: string;
  /** Static imports, as emitted file names. */
  imports: readonly string[];
  isEntry: boolean;
  isDynamicEntry: boolean;
  /** The module the chunk stands for, an absolute path, or null. */
  facadeModuleId: string | null;
  /** CSS files this chunk pulls in. */
  css: readonly string[];
  /** Parts of moved English this chunk reads when it runs (client/src/i18n/copySplit.ts). */
  copyParts?: readonly string[];
  /**
   * True for a chunk made of CSS modules alone (a component's own stylesheet, such as
   * components/motion/motion.css). Vite removes such a chunk's empty script after this
   * table is built and keeps only its CSS, so the table lists the CSS and never the
   * script: listing it preloaded a file that was never written, a 404 on every page
   * (/assets/motion-*.js on main at 004e28f, 24 Nov 2026).
   */
  cssOnly?: boolean;
  /**
   * Every module the chunk holds, as absolute paths. A page packed into a shared group (vite.config.ts, "pages-N",
   * "midpages", "smallpages") has no chunk of its own, so its route is found through the group that holds it.
   * Without this, four menu pages in five had no row here (the menu's QA, 27 Nov 2026: /forum, /powers, /quests).
   */
  modules?: readonly string[];
}

/** Where a part of moved English is served, relative to `base` (server/routes/i18n.ts). */
export const copyPartPath = (part: string) => `api/i18n/catalog/en/part/${part}`;

/** The parts a built chunk reads, off its code: `__villageCopyGet("<part>")`. */
export function copyPartsIn(code: string): string[] {
  return Array.from(code.matchAll(/__villageCopyGet\("([A-Za-z0-9_-]{6,32})"\)/g), (m) => m[1]);
}

export interface RoutePreloadTable {
  /** Every file any route preloads, each once. */
  files: string[];
  /** [RegExp source, indexes into `files`], in route order. */
  routes: Array<[string, number[]]>;
  /**
   * The portal entrance's own files (indexes into `files`), when the build has an entrance page. No route draws
   * the entrance: it stands in front of whichever page a first visitor asked for (components/EntranceGate.tsx),
   * so the script hints these INSTEAD of that page's files when the page says the visitor stands outside
   * (shared/entrance.ts, "THE ENTRANCE STARTS WITH THE PAGE").
   */
  entrance?: number[];
}

/** The module the entrance is drawn from, relative to client/src: the `entrance` argument of `routePreloadTable`. */
export const ENTRANCE_MODULE = "pages/Entrance";

/** "C:\\x\\client\\src\\pages\\Quests.tsx" -> "pages/Quests" (null outside client/src). */
export function moduleKey(facadeModuleId: string): string | null {
  const unix = facadeModuleId.split("?")[0].replace(/\\/g, "/");
  const at = unix.lastIndexOf("/client/src/");
  if (at < 0) return null;
  return unix.slice(at + "/client/src/".length).replace(/\.[cm]?[jt]sx?$/, "");
}

export function routePreloadTable(routes: readonly LazyRoute[], chunks: readonly ChunkFacts[], entrance?: string): RoutePreloadTable {
  const byFile = new Map(chunks.map((c) => [c.fileName, c]));
  const closure = (start: ChunkFacts): ChunkFacts[] => {
    const seen = new Map<string, ChunkFacts>();
    const walk = (c: ChunkFacts) => {
      if (seen.has(c.fileName)) return;
      seen.set(c.fileName, c);
      for (const f of c.imports) {
        const next = byFile.get(f);
        if (next) walk(next);
      }
    };
    walk(start);
    return Array.from(seen.values());
  };
  // What index.html already loads: the entry and everything it imports statically.
  const loaded = new Set<string>();
  for (const e of chunks.filter((c) => c.isEntry)) {
    for (const c of closure(e)) {
      if (!c.cssOnly) loaded.add(c.fileName);
      for (const css of c.css) loaded.add(css);
    }
  }
  const byModule = new Map<string, ChunkFacts>();
  for (const c of chunks) {
    if (!c.isDynamicEntry || !c.facadeModuleId) continue;
    const key = moduleKey(c.facadeModuleId);
    if (key) byModule.set(key, c);
  }
  // A page packed into a group: the group's chunk is the page's own import. Only that chunk is listed for it, never
  // the group's whole closure, so the script index.html loads stays small (the menu's QA, round 1: hover warms it).
  const packed = new Set<string>();
  for (const c of chunks) {
    for (const id of c.modules ?? []) {
      const key = moduleKey(id);
      if (key && key.startsWith("pages/") && !byModule.has(key)) {
        byModule.set(key, c);
        packed.add(key);
      }
    }
  }
  const files: string[] = [];
  const index = new Map<string, number>();
  const at = (f: string) => {
    if (!index.has(f)) {
      index.set(f, files.length);
      files.push(f);
    }
    return index.get(f)!;
  };
  /** What a first visit to a page's module fetches beyond the entry: its chunk, that chunk's imports, their CSS and parts. */
  const wanted = (module: string, chunk: ChunkFacts): number[] => {
    const want: string[] = [];
    if (packed.has(module)) {
      if (!loaded.has(chunk.fileName)) want.push(chunk.fileName);
    } else for (const c of closure(chunk)) {
      if (loaded.has(c.fileName)) continue;
      if (!c.cssOnly) want.push(c.fileName);
      for (const css of c.css) if (!loaded.has(css)) want.push(css);
      for (const part of c.copyParts ?? []) want.push(copyPartPath(part));
    }
    return Array.from(new Set(want)).map(at);
  };
  const out: Array<[string, number[]]> = [];
  const patterns = new Set<string>();
  for (const r of routes) {
    const chunk = byModule.get(r.module);
    const pattern = routePattern(r.path);
    if (!chunk || patterns.has(pattern)) continue;
    patterns.add(pattern);
    const ids = wanted(r.module, chunk);
    if (ids.length) out.push([pattern, ids]);
  }
  // After the routes, so every route's indexes are what they were before the entrance was listed.
  const door = entrance ? byModule.get(entrance) : undefined;
  const doorIds = entrance && door ? wanted(entrance, door) : [];
  return doorIds.length ? { files, routes: out, entrance: doorIds } : { files, routes: out };
}

/**
 * The script itself: plain ES5, no imports. `base` is Vite's `base` ("/" here),
 * prepended to each emitted file name.
 *
 * WARM ON HOVER (27 Nov 2026, the lead's "do first" list). It runs once for the
 * page being opened, and leaves the same lookup on `window.__routePreload`, so
 * a menu link the pointer rests on can start its page's chunk before the click
 * (client/src/lib/warmRoute.ts). A hover asks for the page's own chunk alone,
 * the first file of its row (`own`), never the imports and parts the first
 * visit to the page hints. A file already hinted is never hinted twice.
 */
export function routePreloadScript(table: RoutePreloadTable, base: string): string {
  return `/* Generated by vite.config.ts (routeChunkPreload). See client/src/lib/routePreload.ts. */
(function () {
  var b = ${JSON.stringify(base)}, f = ${JSON.stringify(table.files)}, r = ${JSON.stringify(table.routes)}, e = ${JSON.stringify(table.entrance ?? [])};
  var d = document, seen = {};
  function hint(h) {
    if (seen[h]) return;
    seen[h] = 1;
    var l = d.createElement("link");
    if (/\\.css$/.test(h)) { l.rel = "preload"; l.as = "style"; } else if (/\\/part\\//.test(h)) { l.rel = "preload"; l.as = "fetch"; } else { l.rel = "modulepreload"; }
    l.crossOrigin = "";
    l.href = h;
    d.head.appendChild(l);
  }
  function load(p, own) {
    for (var i = 0; i < r.length; i++) {
      if (!new RegExp(r[i][0], "i").test(p)) continue;
      for (var j = 0; j < (own ? 1 : r[i][1].length); j++) hint(b + f[r[i][1][j]]);
      return;
    }
  }
  /* Outside the portal entrance, by the page's own word, and not signed in: the entrance is this visit's page. */
  var out = false;
  try { out = e.length > 0 && d.documentElement.getAttribute(${JSON.stringify(ENTRANCE_HINT_ATTR)}) === ${JSON.stringify(ENTRANCE_HINT_OUTSIDE)} && !localStorage.getItem(${JSON.stringify(SIGN_IN_STORE_KEY)}); } catch (x) {}
  if (out) for (var k = 0; k < e.length; k++) hint(b + f[e[k]]);
  else load(location.pathname);
  if (typeof window != "undefined") window.__routePreload = load;
})();
`;
}
