/**
 * EVERY WINDOW ADMIN OPENS CAN BE READ AT NIGHT (24 Dec 2026). At night a window is a sand page held up in the dark
 * (index.css, "DIALOGUE IS SAND"): its own rule gives it the day's ink, edge, accent and warning. An ink that reads anything
 * else keeps the night's pale gold, salmon or green, and pale on sand is 1.3 to 1.9 to 1. The words most often written that
 * way are the ones that must not be missed: a power left with nobody, why a role did not save, who may set pay.
 *
 * So this reads the inks inside every window: what stands in it, and what each component it draws draws in turn. Which inks
 * are unsafe is worked out from index.css, never listed here. The cure is in the words (`text-foreground`,
 * `text-destructive`). A window that keeps the night on purpose says `data-scene`, and is left out.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "..", "..");
const has = (f: string) => fs.existsSync(path.join(SRC, f));
const read = (f: string) => fs.readFileSync(path.join(SRC, f), "utf8");

/* ---------- Which inks a window's own rule does not reach ---------- */

const css = read("index.css").replace(/\/\*[\s\S]*?\*\//g, "");
/** The names the sand rule sets: an ink that reads one of these is the day's in a window. */
const SAND = new Set(Array.from(/\{([^{}]*--dialogue-ground[^{}]*)\}/.exec(css)![1].matchAll(/(--[a-z-]+):/g), (m) => m[1]));
const unsafe = new Set<string>();
for (const [, selector, value] of css.matchAll(/([^{}]*data-mode="dark"[^{}]*)\{\s*color:\s*var\((--[a-z-]+)/g)) {
  // `.bg-amber.text-foreground` is a fill with its own ink on it, not an ink on the window.
  if (!SAND.has(value) && !selector.includes(".bg-")) for (const [, c] of selector.matchAll(/\.(text-[a-z0-9-]+)/g)) unsafe.add(c);
}
// The same, where the ink's own token reads a night value (`--color-open: var(--sheet-open, ...)`).
for (const [, name, value] of css.matchAll(/--color-([a-z-]+):\s*var\((--sheet-[a-z-]+)/g)) if (!SAND.has(value)) unsafe.add(`text-${name}`);
const INK = new RegExp(`(?<![\\w:/-])(${Array.from(unsafe).sort((a, b) => b.length - a.length).join("|")})(?![\\w-])`, "g");

/* ---------- What a window draws ---------- */

const trees = new Map<string, ts.SourceFile>();
const tree = (f: string) => trees.get(f) ?? trees.set(f, ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)).get(f)!;
const fileOf = (from: string, spec: string): string | null => {
  const b = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : null;
  return b ? [`${b}.tsx`, `${b}.ts`, `${b}/index.ts`, `${b}/index.tsx`, b].find((p) => /\.tsx?$/.test(p) && has(p)) ?? null : null;
};
type Declared = { file: string; node: ts.Node } | null;
const known = new Map<string, Declared>();
/** What a name stands for: its declaration in this file, or the one its import or its lazy() leads to. */
function declared(file: string, name: string, deep = 0): Declared {
  const key = `${file}|${name}`;
  if (known.has(key) || deep > 6) return known.get(key) ?? null;
  known.set(key, null);
  const find = (): Declared => {
    for (const s of tree(file).statements) {
      if (ts.isFunctionDeclaration(s) && (s.name?.text === name || (name === "default" && s.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)))) return { file, node: s };
      if (ts.isExportAssignment(s) && name === "default") return ts.isIdentifier(s.expression) ? declared(file, s.expression.text, deep + 1) : { file, node: s.expression };
      if (ts.isVariableStatement(s)) {
        const d = s.declarationList.declarations.find((x) => x.name.getText() === name && x.initializer);
        if (!d) continue;
        const [, spec] = /\blazy\w*\([\s\S]*?import\(\s*["']([^"']+)["']/.exec(d.initializer!.getText()) ?? [];
        const to = spec ? fileOf(file, spec) : null;
        return to ? declared(to, /default:\s*\w+\.(\w+)/.exec(d.initializer!.getText())?.[1] ?? "default", deep + 1) : { file, node: d.initializer! };
      }
      if ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier)) {
        const to = fileOf(file, s.moduleSpecifier.text);
        if (!to) continue;
        const named = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
        const as = ts.isImportDeclaration(s) && s.importClause?.name?.text === name ? "default" : named && (ts.isNamedImports(named) || ts.isNamedExports(named)) ? (named.elements as ts.NodeArray<ts.ImportSpecifier | ts.ExportSpecifier>).filter((e) => e.name.text === name).map((e) => (e.propertyName ?? e.name).text)[0] : undefined;
        if (as) return declared(to, as, deep + 1);
        if (ts.isExportDeclaration(s) && !s.exportClause) { const d = declared(to, name, deep + 1); if (d) return d; }
      }
    }
    return null;
  };
  const out = find();
  known.set(key, out);
  return out;
}
const line = (file: string, n: ts.Node) => `${file}:${tree(file).getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
/** Every unsafe ink a piece of a page draws, its components' and its constants' included. A drawing (svg) is not words. */
function inks(file: string, node: ts.Node, seen: Set<ts.Node>, out: Set<string>): void {
  const see = (n: ts.Node) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "svg") return;
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) for (const [, c] of n.text.matchAll(INK)) {
      // `bg-dash-gold text-dash-gold-ink`: an ink named for the fill it stands on, whatever the window's ground.
      if (!c.endsWith("-ink") || !n.text.includes(c.replace(/^text-(.*)-ink$/, "bg-$1 "))) out.add(`${c} at ${line(file, n)}`);
    }
    const name = (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^[A-Z]\w*$/.test(n.tagName.getText()) ? n.tagName.getText() : ts.isIdentifier(n) && /^[A-Z][A-Z_]+$/.test(n.text) ? n.text : null;
    const is = name ? declared(file, name) : null;
    if (is && !seen.has(is.node)) { seen.add(is.node); inks(is.file, is.node, seen, out); }
    ts.forEachChild(n, see);
  };
  see(node);
}
const attr = (o: ts.JsxOpeningLikeElement, name: string) => o.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name)?.getText() ?? "";
const isWindow = (o: ts.JsxOpeningLikeElement) => /^(?:Dialog|AlertDialog|Sheet|Popover|Drawer)Content$/.test(o.tagName.getText()) || /["'](?:alert)?dialog["']/.test(attr(o, "role"));

/** Every window in a set of files: where it stands, and the unsafe inks inside it. */
function windowsIn(files: string[]): Array<{ at: string; inks: string[] }> {
  const out: Array<{ at: string; inks: string[] }> = [];
  for (const f of files) {
    if (!/dialog|Dialog|SheetContent|PopoverContent|DrawerContent/.test(read(f))) continue;
    const see = (n: ts.Node) => {
      const o = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
      if (o && isWindow(o) && !attr(o, "data-scene")) {
        const bad = new Set<string>();
        inks(f, n, new Set(), bad);
        out.push({ at: line(f, n), inks: Array.from(bad) });
      }
      ts.forEachChild(n, see);
    };
    see(tree(f));
  }
  return out;
}

/** Everything Admin draws: its imports, followed. The pages it draws whole are the members' own, and the site's frame is not here. */
function drawnByAdmin(): string[] {
  const seen = new Set<string>();
  const own = (fs.readdirSync(path.join(SRC, "components/admin"), { recursive: true }) as string[]).map((f) => `components/admin/${f.replace(/\\/g, "/")}`).filter((f) => /\.tsx$/.test(f) && !/\.test\./.test(f));
  const queue = ["pages/Admin.tsx", ...own];
  for (let f = queue.pop(); f; f = queue.pop()) {
    if (seen.has(f) || (f.startsWith("pages/") && f !== "pages/Admin.tsx") || /components\/(?:Layout|NotificationBell)\.tsx$|^components\/ui\//.test(f)) continue;
    seen.add(f);
    for (const m of read(f).matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) { const t = fileOf(f, m[1]); if (t) queue.push(t); }
  }
  return Array.from(seen).filter((f) => f.endsWith(".tsx"));
}

describe("the windows Admin opens, at night", () => {
  const windows = windowsIn(drawnByAdmin());

  it("knows the inks a window's own rule does not reach, from the stylesheet", () => {
    // The day's own inks are safe; the night's gold, salmon and green are not.
    for (const c of ["text-amber-900", "text-amber-ink", "text-coral", "text-teal-deep", "text-open"]) expect(Array.from(unsafe), c).toContain(c);
    for (const c of ["text-foreground", "text-muted-foreground", "text-destructive"]) expect(Array.from(unsafe), c).not.toContain(c);
  });

  it("finds the windows, and looks inside what they draw", () => {
    expect(windows.length).toBeGreaterThan(15);
    for (const f of ["components/admin/PowerGroupDialogs.tsx", "components/roleEdit/RoleEditor.tsx", "components/power/SetupWalk.tsx"]) expect(windows.some((w) => w.at.startsWith(f)), f).toBe(true);
    // CONTROL: a panel two components deep in the role editor's window is read, so its words count as the window's.
    const seen = new Set<ts.Node>();
    inks("components/roleEdit/RoleEditor.tsx", tree("components/roleEdit/RoleEditor.tsx"), seen, new Set());
    expect(Array.from(seen).some((n) => n.getSourceFile().fileName === "components/roleEdit/HistoryPanel.tsx")).toBe(true);
  });

  it("writes nothing in an ink the window does not turn to the day's", () => {
    expect(windows.filter((w) => w.inks.length).map((w) => `${w.at} draws ${w.inks.join(", ")}`)).toEqual([]);
  });
});
