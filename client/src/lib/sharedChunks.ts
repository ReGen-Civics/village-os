/**
 * WHERE A MODULE GOES THAT NO GROUP RULE IN vite.config.ts NAMED (Vite 8).
 *
 * BUILD-TIME ONLY. vite.config.ts imports this; nothing in the app does, so it never ships.
 *
 * Rollup's own chunking treated every named chunk as something that loads: a module that a named group and a page both
 * needed got a file of its own. Rolldown's asks only which PAGES reach a module. So a library one group member imports, and
 * whose only page is the org chart, lands inside the org chart's file, and the group then imports the whole page to get it
 * (and the page imports the group: two chunks that import each other). Left to it, that put 20 to 46 KB on the key
 * routes' first views. So the build decides for these modules too, by one question: when this module is needed, what
 * has loaded it?
 *
 *  - Everything the first page loads is already there, so a first-page module joins `bootChunk`.
 *  - A module only one named chunk imports rides in that chunk.
 *  - A module only one page or lazy piece loads is left to the bundler, which puts it in that page's own file.
 *  - Anything else shares a file with the modules that exactly the same pages and chunks load, a lazy piece that others
 *    also import among them.
 */

/**
 * FILES THAT DO NOTHING BUT DEFINE THINGS. Rollup worked out for itself that a table built with `.map` or `Object.fromEntries`
 * has no effect on anything else. Rolldown does not, so a file that imports one helper from a table's neighbour kept the
 * whole table on the page: 28 KB of the seat settings on the front door. These folders are told to it: a file here is left
 * out of the build when nothing it exports is used. sharedChunks.test.ts holds every one of them to it: a statement at the
 * top of a file may fill in that file's own tables and may not touch anything else.
 */
export const EFFECT_FREE = /^(?!.*node_modules).*\/(?:shared|client\/src\/components\/(?:natural|journey\/nature))\/.+\.tsx?$/;

/** What this reads of a module. `imports` may already leave out what a barrel re-exports and the importer never names. */
export interface PlanModule {
  imports: readonly string[];
  /** The modules that load this one with import(). */
  lazyImporters: readonly string[];
}

export interface SharedPlanInput {
  ids: readonly string[];
  module: (id: string) => PlanModule | null;
  /** The chunk a group rule named for a module, or undefined. */
  groupOf: (id: string) => string | undefined;
  /** The page's own entry modules. */
  entries: readonly string[];
  /** The chunk a first-page module joins. */
  bootChunk: (id: string) => string;
  label: (id: string) => string;
  /** What a module ships, about: used to choose, never to measure. */
  size: (id: string) => number;
  /** A shared chunk under this much may ride in another. */
  smallBytes: number;
  /** Pages held to a first-view budget: a small chunk never rides in a file one of these loads unless that page already loads it. */
  keyPages: readonly string[];
  /** Modules whose small leftovers may share a file with each other. */
  pool: (id: string) => boolean;
  /** Whether these modules may ride with those: never admin-only code in a file a member can fetch. */
  mayShare: (small: readonly string[], into: readonly string[]) => boolean;
}

const GROUP = "group:";

export function sharedChunkPlan(input: SharedPlanInput): Map<string, string> {
  const { ids, groupOf, entries, bootChunk, label } = input;
  // Read once: the walks below ask for every module many times over.
  const modules = new Map(ids.map((id) => [id, input.module(id)]));
  const module = (id: string) => modules.get(id) ?? null;
  const members = new Map<string, string[]>();
  for (const id of ids) {
    const g = groupOf(id);
    if (g) members.set(g, [...(members.get(g) ?? []), id]);
  }

  /** Everything loaded with these modules: their imports, and the whole of any named chunk reached on the way. */
  const closure = (start: readonly string[]): Set<string> => {
    const seen = new Set<string>();
    const whole = new Set<string>();
    const stack = [...start];
    while (stack.length) {
      const id = stack.pop() as string;
      if (seen.has(id)) continue;
      seen.add(id);
      const g = groupOf(id);
      if (g && !whole.has(g)) {
        whole.add(g);
        stack.push(...members.get(g)!);
      }
      for (const dep of module(id)?.imports ?? []) stack.push(dep);
    }
    return seen;
  };

  const boot = closure(entries);
  // Each thing that loads later: a lazily imported module outside every group, or a named chunk.
  const loads = new Map<string, Set<string>>();
  for (const id of ids) if (!groupOf(id) && !boot.has(id) && (module(id)?.lazyImporters.length ?? 0) > 0) loads.set(id, closure([id]));
  members.forEach((of, g) => {
    if (!of.every((id) => boot.has(id))) loads.set(GROUP + g, closure(of));
  });

  // A key page a group rule named loads under its group's name: the root strip, which every page draws, has a file of its own.
  const keyPages = input.keyPages.map((id) => (groupOf(id) ? GROUP + groupOf(id) : id));

  const loadersOf = new Map<string, string[]>();
  loads.forEach((reach, by) => reach.forEach((id) => {
    if (!boot.has(id)) loadersOf.set(id, [...(loadersOf.get(id) ?? []), by]);
  }));

  /*
   * What is certain to be loaded before a lazy piece asks: what every one of its importers' loaders already loaded. A
   * named chunk can be pulled in by anything, so nothing but the first page is certain for one. Worked down from "everything"
   * until it settles.
   */
  const at = new Map(ids.map((id, i) => [id, i]));
  const flags = (of: Iterable<string>): Uint8Array => {
    const out = new Uint8Array(ids.length);
    for (const id of Array.from(of)) if (at.has(id)) out[at.get(id)!] = 1;
    return out;
  };
  const reach = new Map(Array.from(loads, ([by, of]) => [by, flags(of)] as const));
  const nothing = new Uint8Array(ids.length);
  // null stands for "everything": a piece nothing has asked for yet.
  const certain = new Map<string, Uint8Array | null>(Array.from(loads.keys(), (by) => [by, by.startsWith(GROUP) ? nothing : null] as const));
  for (let changed = true; changed; ) {
    changed = false;
    for (const piece of Array.from(loads.keys())) {
      if (piece.startsWith(GROUP)) continue;
      const lazyImporters = module(piece)?.lazyImporters ?? [];
      let held: Uint8Array | null = null;
      // Asked for by the first page itself: only the first page is certain.
      if (lazyImporters.some((by) => boot.has(by))) held = nothing;
      else {
        for (const by of Array.from(new Set(lazyImporters.flatMap((importer) => loadersOf.get(importer) ?? [])))) {
          const before = certain.get(by);
          if (!before) continue;
          const loaded = reach.get(by)!;
          const next = new Uint8Array(ids.length);
          for (let i = 0; i < next.length; i++) next[i] = (before[i] || loaded[i]) && (!held || held[i]) ? 1 : 0;
          held = next;
        }
      }
      const was = certain.get(piece);
      if (held && (!was || held.some((v, i) => v !== was[i]))) {
        certain.set(piece, held);
        changed = true;
      }
    }
  }

  const importers = new Map<string, string[]>();
  for (const id of ids) for (const dep of module(id)?.imports ?? []) importers.set(dep, [...(importers.get(dep) ?? []), id]);

  const plan = new Map<string, string>();
  const chunkOf = (id: string) => groupOf(id) ?? plan.get(id);
  const free = ids.filter((id) => !groupOf(id) && !entries.includes(id));
  for (const id of free) if (boot.has(id)) plan.set(id, bootChunk(id));

  // Only one named chunk imports it: ride there, until nothing more moves.
  const lazyFree = free.filter((id) => !boot.has(id) && loadersOf.has(id));
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of lazyFree) {
      if (plan.has(id) || loads.has(id)) continue;
      // An importer nothing loads was shaken out of the graph; it does not count.
      const by = new Set((importers.get(id) ?? []).filter((m) => loadersOf.has(m)).map(chunkOf));
      const [only] = Array.from(by);
      if (by.size !== 1 || !only) continue;
      plan.set(id, only);
      changed = true;
    }
  }

  const sets = new Map<string, string[]>();
  for (const id of lazyFree) {
    if (plan.has(id)) continue;
    const by = (loadersOf.get(id) ?? []).filter((x) => {
      const held = certain.get(x);
      return held && !held[at.get(id)!];
    });
    const loaders = loadersOf.get(id)!;
    // One page's own code, and a page or piece that nothing else holds, stay with the bundler.
    if (loaders.length === 1 && !loaders[0]!.startsWith(GROUP)) continue;
    // One loader left once the certain ones are out would be a page's own file, which only the bundler can add to.
    const key = [...(by.length > 1 ? by : loaders)].sort().join("\n");
    sets.set(key, [...(sets.get(key) ?? []), id]);
  }
  const taken = new Set<string>([...Array.from(members.keys()), ...Array.from(plan.values())]);
  const shared = new Map<string, string[]>();
  sets.forEach((of) => {
    // A lazy piece that others also import statically keeps its own file.
    if (of.length === 1 && loads.has(of[0]!)) return;
    const base = label(of.find((id) => loads.has(id)) ?? of[0]!);
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
    taken.add(name);
    shared.set(name, of);
    for (const id of of) plan.set(id, name);
  });

  /*
   * NO LOOPS. Leaving out what is certain to be loaded can give a module and the thing it imports two different sets, and a
   * third module between them: chunk A imports B and B imports A. Such chunks become one.
   */
  const merge = (from: string, into: string) => {
    for (const id of shared.get(from)!) plan.set(id, into);
    shared.get(into)?.push(...shared.get(from)!);
    shared.delete(from);
  };
  // The file a module lands in: its chunk, or for one left to the bundler the page that alone loads it.
  const fileOf = (id: string): string => {
    const named = chunkOf(id);
    if (named) return named;
    return loads.has(id) ? id : (loadersOf.get(id) ?? [id])[0]!;
  };
  const chunkImports = (): Map<string, Set<string>> => {
    const graph = new Map<string, Set<string>>();
    for (const id of ids) {
      if (!boot.has(id) && !loadersOf.has(id)) continue;
      const file = fileOf(id);
      const to = graph.get(file) ?? new Set<string>();
      for (const dep of module(id)?.imports ?? []) if (fileOf(dep) !== file) to.add(fileOf(dep));
      graph.set(file, to);
    }
    return graph;
  };
  for (;;) {
    const graph = chunkImports();
    const loop = chunkCycles(Array.from(graph, ([fileName, to]) => ({ fileName, imports: Array.from(to) }))).find((l) => l.filter((f) => shared.has(f)).length > 1);
    if (!loop) break;
    const [into, ...rest] = loop.filter((f) => shared.has(f));
    for (const from of rest) merge(from, into!);
  }

  /*
   * A SMALL FILE JOINS ONE THAT IS ALWAYS LOADED WITH IT. Every file costs whole 4 KB blocks of the size budget, so a few
   * hundred bytes of their own cost what 4 KB do. When everything that loads a small chunk also loads another, the small
   * one rides there: no page fetches a file it did not fetch, and the pages that load only the other gain at most
   * `smallBytes` of source. It goes only where the other chunk's loaders already hold all it imports, so no page gains
   * an import. The least widely loaded such chunk takes it.
   */
  /** Whether one chunk reaches another through a third: made one, the two would then import and be imported by it. */
  const reachesPast = (graph: ReadonlyMap<string, ReadonlySet<string>>, from: string, to: string): boolean => {
    const seen = new Set<string>();
    const stack = Array.from(graph.get(from) ?? []).filter((f) => f !== to);
    while (stack.length) {
      const file = stack.pop() as string;
      if (file === to) return true;
      if (seen.has(file)) continue;
      seen.add(file);
      stack.push(...Array.from(graph.get(file) ?? []));
    }
    return false;
  };
  const loadersOfChunk = (of: readonly string[]) => new Set(of.flatMap((id) => loadersOf.get(id) ?? []));
  const weigh = (of: readonly string[]) => of.reduce((n, id) => n + input.size(id), 0);
  for (const [name] of Array.from(shared).sort((a, b) => weigh(a[1]) - weigh(b[1]) || a[0].localeCompare(b[0]))) {
    const of = shared.get(name)!;
    if (weigh(of) >= input.smallBytes || of.some((id) => loads.has(id))) continue;
    const by = loadersOfChunk(of);
    const homes = Array.from(shared)
      .filter(([other]) => other !== name)
      .map(([other, its]) => ({ other, its, loaders: loadersOfChunk(its) }))
      .filter(({ its, loaders }) => Array.from(by).every((x) => loaders.has(x)) && keyPages.every((x) => by.has(x) || !loaders.has(x)) && input.mayShare(of, its))
      .filter(({ other, loaders }) =>
        of.flatMap((id) => module(id)?.imports ?? []).every((dep) => {
          const file = chunkOf(dep);
          if (boot.has(dep) || file === name || file === other) return true;
          const has = new Set(loadersOf.get(dep) ?? []);
          return Array.from(loaders).every((x) => has.has(x));
        }),
      )
      .sort((a, b) => a.loaders.size - b.loaders.size || a.other.localeCompare(b.other));
    // And never where something it imports already imports that chunk back.
    const graph = homes.length ? chunkImports() : null;
    const home = homes.find(({ other }) => !reachesPast(graph!, name, other));
    if (home) merge(name, home.other);
  }

  /*
   * AND WHAT IS LEFT OF THE SMALL FILES SHARE ONE WITH EACH OTHER (`pool`), up to twice `smallBytes`. Here a page may gain a
   * neighbour it does not draw, a few KB of it at most. No key page's own loads change, and `mayShare` still keeps admin-only
   * code, the garden's, the microphone and the companion to files of their own.
   */
  const small = Array.from(shared.keys()).filter((name) => {
    const of = shared.get(name)!;
    return weigh(of) < input.smallBytes && of.every((id) => input.pool(id) && !loads.has(id));
  }).sort();
  for (const name of small) {
    const of = shared.get(name)!;
    const by = loadersOfChunk(of);
    const graph = chunkImports();
    const into = small.find((other) => {
      const its = other < name ? shared.get(other) : undefined;
      if (!its || weigh(its) + weigh(of) > 2 * input.smallBytes || !input.mayShare(of, its)) return false;
      const loaders = loadersOfChunk(its);
      return keyPages.every((x) => by.has(x) === loaders.has(x)) && !reachesPast(graph, name, other) && !reachesPast(graph, other, name);
    });
    if (into) merge(name, into);
  }
  return plan;
}

/** What chunkCycles reads of a built chunk. */
export interface ImportingChunk {
  fileName: string;
  imports: readonly string[];
}

/**
 * Chunks that statically import each other, each loop as the files on it. In a loop one chunk runs before the code it
 * imports exists: a page that dies on open, and only on the route that enters the loop from the wrong side. Without a loop,
 * every module runs after everything it imports, which is all this app relies on.
 */
export function chunkCycles(chunks: readonly ImportingChunk[]): string[][] {
  const byFile = new Map(chunks.map((c) => [c.fileName, c]));
  const done = new Set<string>();
  const path: string[] = [];
  const found: string[][] = [];
  const walk = (file: string): void => {
    const at = path.indexOf(file);
    if (at >= 0) {
      found.push(path.slice(at));
      return;
    }
    if (done.has(file)) return;
    path.push(file);
    for (const dep of byFile.get(file)?.imports ?? []) walk(dep);
    path.pop();
    done.add(file);
  };
  for (const c of chunks) walk(c.fileName);
  return found;
}

/** What barrelReader reads of a module: its code, and the resolved ids of what it imports. */
export interface BarrelModule {
  code: string;
  imports: readonly string[];
}

const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
const NAMED_REEXPORT = /export\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;

/** A module id as a specifier could end: no query, no extension, no /index. */
const bare = (id: string) => id.split("?")[0]!.replace(/\\/g, "/").replace(/\.[cm]?[jt]sx?$/, "").replace(/\/index$/, "");
/** Which of these resolved ids a specifier names. A package's own entry file is told by its folder. */
function named(specifier: string, among: readonly string[]): string | undefined {
  const tail = specifier.replace(/^@(?:shared)?\//, "").replace(/^(?:\.{1,2}\/)+/, "").replace(/\.[cm]?[jt]sx?$/, "").replace(/\/index$/, "");
  return among.find((id) => bare(id).endsWith(`/${tail}`)) ?? among.find((id) => /node_modules/.test(id) && id.replace(/\\/g, "/").includes(`/node_modules/${specifier}/`));
}

/** What each name a barrel re-exports by name is the file of, or null when it re-exports none (not a barrel). */
function filesBehind(barrel: BarrelModule): Map<string, string> | null {
  const out = new Map<string, string>();
  let any = false;
  for (const line of Array.from(barrel.code.matchAll(NAMED_REEXPORT))) {
    any = true;
    const file = named(line[2]!, barrel.imports);
    if (file) for (const part of line[1]!.split(",")) out.set((part.trim().split(/\s+as\s+/).pop() ?? "").trim(), file);
  }
  return any ? out : null;
}

/**
 * The imports of a module, with each barrel (an index file that only re-exports) replaced by the files behind the names this
 * module takes from it. A barrel names every piece of its folder and a page draws one, so counting the barrel's own imports
 * would put the whole folder on that page. Only a barrel the bundler may leave out (`effectFree`) is looked through: any other
 * is loaded whatever is taken from it. Where the names cannot be followed (`import *`, `export *`), the barrel itself stays.
 */
export function barrelReader(read: (id: string) => BarrelModule | null, effectFree: (id: string) => boolean): (module: BarrelModule) => string[] {
  const known = new Map<string, Map<string, string> | null>();
  const behind = (id: string) => {
    if (!known.has(id)) {
      const module = effectFree(id) ? read(id) : null;
      known.set(id, module && filesBehind(module));
    }
    return known.get(id)!;
  };
  return (module) => {
    const out = new Set(module.imports);
    for (const m of Array.from(module.code.matchAll(NAMED_IMPORT))) {
      const barrel = m[1] === undefined ? undefined : named(m[2]!, module.imports);
      const files = barrel && behind(barrel);
      if (!barrel || !files) continue;
      const taken = m[1]!.split(",").map((part) => part.trim().split(/\s+as\s+/)[0]!.trim()).filter(Boolean).map((name) => files.get(name));
      if (taken.some((file) => !file)) continue;
      out.delete(barrel);
      for (const file of taken) out.add(file!);
    }
    return Array.from(out);
  };
}
