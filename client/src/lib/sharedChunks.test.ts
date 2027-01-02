import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { EFFECT_FREE, barrelReader, chunkCycles, sharedChunkPlan, type SharedPlanInput } from "./sharedChunks";

/** A small graph: each module's imports, and what it loads with import(). Everything weighs 5000 unless `size` says. */
function plan(graph: Record<string, { imports?: string[]; lazy?: string[] }>, over: Partial<SharedPlanInput> & { groups?: Record<string, string>; sizes?: Record<string, number> } = {}) {
  const ids = Object.keys(graph);
  const { groups = {}, sizes = {}, ...rest } = over;
  return sharedChunkPlan({
    ids,
    module: (id) => ({ imports: graph[id]?.imports ?? [], lazyImporters: ids.filter((by) => graph[by]!.lazy?.includes(id)) }),
    groupOf: (id) => groups[id],
    entries: ["main"],
    bootChunk: () => "boot",
    label: (id) => id,
    size: (id) => sizes[id] ?? 5000,
    smallBytes: 1000,
    keyPages: [],
    pool: () => false,
    mayShare: () => true,
    ...rest,
  });
}

describe("sharedChunkPlan", () => {
  it("puts what the first page loads in the boot chunk, and leaves one page's own code to the bundler", () => {
    const p = plan({ main: { imports: ["app"], lazy: ["A", "B"] }, app: {}, A: { imports: ["onlyA", "app"] }, B: {}, onlyA: {} });
    expect(p.get("app")).toBe("boot");
    expect(p.has("onlyA")).toBe(false);
    expect(p.has("A")).toBe(false);
  });

  it("gives modules that the same pages load one file", () => {
    const p = plan({ main: { lazy: ["A", "B", "C"] }, A: { imports: ["x", "y", "z"] }, B: { imports: ["x", "y", "z"] }, C: { imports: ["z"] }, x: {}, y: {}, z: {} });
    expect(p.get("x")).toBeDefined();
    expect(p.get("x")).toBe(p.get("y"));
    expect(p.get("z")).not.toBe(p.get("x"));
  });

  it("keeps a library a named chunk imports out of the one page that also draws it", () => {
    // The shape Vite 8 got wrong: "lib" lands in A's file, and the group then imports the whole of A.
    const p = plan({ main: { lazy: ["A", "B"] }, A: { imports: ["lib", "member"] }, B: { imports: ["member"] }, member: { imports: ["lib"] }, lib: {} }, { groups: { member: "smallui" } });
    expect(p.get("lib")).toBeDefined();
  });

  it("lets a module only one named chunk imports ride in it", () => {
    const p = plan({ main: { lazy: ["A", "B"] }, A: { imports: ["member"] }, B: { imports: ["member"] }, member: { imports: ["helper"] }, helper: {} }, { groups: { member: "smallui" } });
    expect(p.get("helper")).toBe("smallui");
  });

  it("makes one chunk of two that would import each other", () => {
    // piece is lazy and its importer A already holds a, b and c, so the three do not have the same loaders on paper.
    const graph = {
      main: { lazy: ["A", "B", "D"] },
      A: { imports: ["a"], lazy: ["piece"] },
      B: { imports: ["a"] },
      D: { imports: ["c", "b"], lazy: ["piece"] },
      piece: { imports: ["b"] },
      a: { imports: ["b"] },
      b: { imports: ["c"] },
      c: {},
    };
    const p = plan(graph);
    const file = (id: string) => p.get(id) ?? id;
    const files = Array.from(new Set(Object.keys(graph).map(file)));
    const chunks = files.map((f) => ({ fileName: f, imports: Array.from(new Set(Object.entries(graph).filter(([id]) => file(id) === f).flatMap(([, m]) => ("imports" in m ? m.imports : []).map(file)))).filter((x) => x !== f) }));
    expect(chunkCycles(chunks)).toEqual([]);
  });

  const small = { main: { lazy: ["A", "B", "Key"] }, A: { imports: ["tiny", "big"] }, B: { imports: ["tiny", "big"] }, Key: { imports: ["big"] }, tiny: {}, big: {} };
  it("puts a small chunk in one that everything loading it already loads", () => {
    const p = plan(small, { sizes: { tiny: 200 } });
    expect(p.get("tiny")).toBe(p.get("big"));
  });
  it("but not where a key page would gain it, nor where mayShare refuses", () => {
    const key = plan(small, { sizes: { tiny: 200 }, keyPages: ["Key"] });
    expect(key.get("tiny")).not.toBe(key.get("big"));
    // The same for a key page a group rule named, which loads under its group's name.
    const named = plan(small, { sizes: { tiny: 200 }, keyPages: ["Key"], groups: { Key: "strip" } });
    expect(named.get("tiny")).not.toBe(named.get("big"));
    const refused = plan(small, { sizes: { tiny: 200 }, mayShare: () => false });
    expect(refused.get("tiny")).not.toBe(refused.get("big"));
  });
  it("pools the small leftovers it is told to, and no others", () => {
    const graph = { main: { lazy: ["A", "B", "C"] }, A: { imports: ["s", "t"] }, B: { imports: ["s"] }, C: { imports: ["t"] }, s: {}, t: {} };
    const sizes = { s: 200, t: 200 };
    const pooled = plan(graph, { sizes, pool: () => true });
    expect(pooled.get("s")).toBe(pooled.get("t"));
    const apart = plan(graph, { sizes });
    expect(apart.get("s")).not.toBe(apart.get("t"));
  });
});

describe("chunkCycles", () => {
  it("names the files on a loop, and finds none in a tree", () => {
    expect(chunkCycles([{ fileName: "a", imports: ["b"] }, { fileName: "b", imports: ["c"] }, { fileName: "c", imports: ["b"] }])).toEqual([["b", "c"]]);
    expect(chunkCycles([{ fileName: "a", imports: ["b", "c"] }, { fileName: "b", imports: ["c"] }, { fileName: "c", imports: [] }])).toEqual([]);
  });
});

describe("barrelReader", () => {
  const files: Record<string, { code: string; imports: string[] }> = {
    "/r/client/src/kit/index.ts": { code: 'export{default as Moon,phase}from"./Moon";export{Fern}from"./Fern";', imports: ["/r/client/src/kit/Moon.tsx", "/r/client/src/kit/Fern.tsx"] },
  };
  const barrel = "/r/client/src/kit/index.ts";
  const read = (id: string) => files[id] ?? null;
  it("counts only the files behind the names taken", () => {
    const importsOf = barrelReader(read, () => true);
    expect(importsOf({ code: 'import{Moon as M,phase}from"@/kit";', imports: [barrel, "/r/other.ts"] })).toEqual(["/r/other.ts", "/r/client/src/kit/Moon.tsx"]);
  });
  it("keeps the barrel for a namespace import, an unknown name, or a file with effects of its own", () => {
    const importsOf = barrelReader(read, () => true);
    expect(importsOf({ code: 'import*as K from"@/kit";', imports: [barrel] })).toEqual([barrel]);
    expect(importsOf({ code: 'import{Nope}from"@/kit";', imports: [barrel] })).toEqual([barrel]);
    expect(barrelReader(read, () => false)({ code: 'import{Moon}from"@/kit";', imports: [barrel] })).toEqual([barrel]);
  });
});

describe("EFFECT_FREE", () => {
  const root = path.resolve(import.meta.dirname, "../../..");
  const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  const covered = ["shared", "client/src/components/natural", "client/src/components/journey/nature"].flatMap(files).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));

  it("covers the folders it says and nothing beside them", () => {
    expect(covered.length).toBeGreaterThan(500);
    for (const f of covered) expect(EFFECT_FREE.test(`/${f}`), f).toBe(true);
    for (const f of ["/client/src/main.tsx", "/client/src/i18n/i18n.ts", "/client/src/components/Layout.tsx", "/node_modules/x/shared/a.ts"]) expect(EFFECT_FREE.test(f), f).toBe(false);
  });

  it("holds every file there to defining things: a top-level statement touches only what the file itself declares", () => {
    const wrong: string[] = [];
    for (const f of covered) {
      const src = ts.createSourceFile(f, fs.readFileSync(path.join(root, f), "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const own = new Set<string>();
      for (const s of src.statements) if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) own.add(d.name.text);
      /** What a statement writes to: the name at the root of `X.push(...)`, `X[k] = v`, `X.y.set(...)`. */
      const rootName = (e: ts.Expression): string => (ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isCallExpression(e) ? rootName(e.expression) : "?");
      const fine = (s: ts.Node): boolean => {
        if (ts.isBlock(s)) return s.statements.every(fine);
        if (ts.isForOfStatement(s) || ts.isForStatement(s)) return fine(s.statement);
        if (ts.isIfStatement(s)) return fine(s.thenStatement) && (!s.elseStatement || fine(s.elseStatement));
        if (ts.isThrowStatement(s) || ts.isVariableStatement(s)) return true;
        if (!ts.isExpressionStatement(s)) return false;
        const e = s.expression;
        return ts.isCallExpression(e) ? own.has(rootName(e.expression)) : ts.isBinaryExpression(e) && own.has(rootName(e.left));
      };
      for (const s of src.statements) {
        if (ts.isImportDeclaration(s)) {
          // A bare import is there for its effect. A stylesheet's stays with the component that is used.
          if (!s.importClause && !/\.css["']$/.test(s.moduleSpecifier.getText())) wrong.push(`${f}: ${s.getText()}`);
        } else if (ts.isExpressionStatement(s) || ts.isIfStatement(s) || ts.isForOfStatement(s) || ts.isForStatement(s) || ts.isBlock(s)) {
          if (!fine(s)) wrong.push(`${f}: ${s.getText().slice(0, 120)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
