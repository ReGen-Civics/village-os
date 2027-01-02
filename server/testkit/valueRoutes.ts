/**
 * WHICH ROUTES CAN MOVE VALUE, READ FROM THE HANDLERS, for tests only.
 *
 * Every movement of value goes through the ledger's own posting functions (server/lib/ledger.ts: `postTransfer`,
 * `postTransferPair` and the legs built on them; CLAUDE.md: "No raw ledger writes, ever"). So a route can move value
 * when its handler can reach one of them. This reads that off the source for every route `deriveRoutes` finds
 * (server/testkit/getRoutes.ts, the reader the permission matrix is built from). It is no second route parser.
 *
 * TWO READINGS, and the gap between them is the point.
 *
 *   FOLLOWED  A call is followed the way the language would resolve it: a function the same file declares in a scope
 *             the call can see; a function the file imports from a relative module (one re-export followed); a whole
 *             module imported with `import * as`; and, for a route module, a name it neither declares nor imports,
 *             which server/index.ts handed in when it registered the module, so it is read there by the same name.
 *             Every call it can resolve is followed, however deep, until nothing new is found. The shortest chain of
 *             names from the handler to the posting function is kept as evidence.
 *
 *   BY NAME   What the follower could NOT resolve is not dropped. Every function the server declares (a declaration,
 *             a function held in a constant, a method, a function held in an object's property) is read the same
 *             way, and the ones whose body reaches the ledger are named; an object property that hands such a
 *             function on under another name (`{ pay: payAccepted }`) names that property too. Then a call the
 *             follower could not resolve (`deps.settle(...)`, `repo.pay(...)`, a function handed in by a parameter),
 *             in the handler or in anything the handler calls, is checked against those names, and against the
 *             number of arguments each such function takes: `list.reverse()` with none is not `reverse(pool, input)`.
 *             Only a call is checked: a name read as data calls nothing. A call of a function's own parameter is
 *             the callback its callers wrote, and each caller is read where it writes it, so it is not checked
 *             again where it is called.
 *
 * A route the FOLLOWED reading finds moves value. A route where only an unresolved call names such a function is
 * UNDECIDED. The test that uses this fails on an undecided route until a person reads it and lists it, either way,
 * with the file and line that decides it. A reader that cannot follow a call says so; it never passes it.
 *
 * WHAT NEITHER READING SEES, said so nobody reads more into the result than is there:
 *
 *   - a route whose path the route reader could not read (`unresolved` from `deriveRoutes`, reported here too);
 *   - a function built at run time, or reached through a computed name (`obj[key]()`) and called under a name no
 *     function that reaches the ledger has;
 *   - a function handed on as a property read (`retry(deps.settle)`) and called where it arrives under another name.
 *
 * A call inside shared/ is decided without being followed: shared/ never imports server code, so nothing there can
 * reach the ledger, and server/valueRoutes.test.ts holds that over every file in shared/.
 *
 * And what neither reading is about at all:
 *
 *   - a route mounted with `app.use` or `app.all` (middleware and catch-alls, never one route);
 *   - value that moves with no posting at all: a record that cash left the bank is a person's act, and the ledger
 *     never hears of it.
 *
 * Reads files and needs no database. Pure apart from reading the tree.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { deriveRoutes, type UnresolvedMethodRoute } from "./getRoutes";

const LEDGER_FILE = "server/lib/ledger.ts";
const COMPOSITION_ROOT = "server/index.ts";
const VERBS = new Set(["get", "post", "put", "patch", "delete"]);

export interface ValueRoute {
  method: string;
  path: string;
  file: string;
  line: number;
  /** The names that lead from the handler to the ledger, the posting function last. */
  via: string[];
}

export interface UndecidedRoute {
  method: string;
  path: string;
  file: string;
  line: number;
  /** The names in the handler that reach the ledger by name, through a call the follower could not resolve. */
  names: string[];
  /** For each name, the functions that lead from the handler to the one that makes the unresolved call, and its file and line. */
  where: Record<string, string>;
}

interface Source {
  sf: ts.SourceFile;
  /** Every `app.<verb>(path, ...)` registration, by the line it starts on. */
  registrations: Map<number, ts.CallExpression>;
}

interface Fn {
  file: string;
  name: string;
  node: ts.Node;
  scope: ts.Node;
  /** It registers routes itself (a module's `register`), so its text holds every handler and is never followed. */
  registers: boolean;
}

interface Ref {
  name: string;
  /** `ns` in `ns.name` when reached through a plain identifier; "" for a bare name; null for anything else. */
  qualifier: string | null;
  node: ts.Node;
}

interface FileFacts {
  source: Source;
  fns: Map<string, Fn[]>;
  named: Map<string, { file: string; exported: string }>;
  namespaces: Map<string, string>;
  reexports: Array<{ file: string; names: Map<string, string> | "all" }>;
}

const isFunctionLike = (n: ts.Node | undefined): n is ts.ArrowFunction | ts.FunctionExpression => !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n));

function unwrap(n: ts.Expression | undefined): ts.Expression | undefined {
  let at = n;
  while (at && (ts.isParenthesizedExpression(at) || ts.isAsExpression(at) || ts.isSatisfiesExpression(at))) at = at.expression;
  return at;
}

/** How many arguments a function takes: the least it needs, the most it reads, and whether it takes any more. */
interface Arity {
  least: number;
  most: number;
  rest: boolean;
}

function arityOf(n: ts.Node): Arity | null {
  const fn = ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || isFunctionLike(n) ? n : null;
  if (!fn) return null;
  const ps = fn.parameters.filter((x) => !(ts.isIdentifier(x.name) && x.name.text === "this"));
  return { least: ps.filter((x) => !x.initializer && !x.questionToken && !x.dotDotDotToken).length, most: ps.length, rest: ps.some((x) => !!x.dotDotDotToken) };
}

const fits = (a: Arity | null, args: number | null): boolean => !a || args === null || (args >= a.least && (a.rest || args <= a.most));

/** How many arguments a reference is called with where it is read: undefined when it is not called there, null when a spread hides the count. */
function argsAt(id: ts.Node): number | null | undefined {
  const callee = ts.isPropertyAccessExpression(id.parent) && id.parent.name === id ? id.parent : id;
  const call = callee.parent;
  if (!call || !ts.isCallExpression(call) || call.expression !== callee) return undefined;
  return call.arguments.some((a) => ts.isSpreadElement(a)) ? null : call.arguments.length;
}

/** Whether a bare name is a parameter of a function around it, destructured or not: a callback whose value is written where it is called from. */
function isOwnParameter(id: ts.Identifier): boolean {
  const named = (b: ts.BindingName): boolean => (ts.isIdentifier(b) ? b.text === id.text : b.elements.some((e) => !ts.isOmittedExpression(e) && named(e.name)));
  for (let at: ts.Node | undefined = id.parent; at; at = at.parent) {
    if (ts.isFunctionLike(at) && at.parameters.some((p) => named(p.name))) return true;
  }
  return false;
}

function scopeOf(n: ts.Node): ts.Node {
  let at = n.parent;
  while (at && !ts.isSourceFile(at) && !ts.isBlock(at) && !ts.isModuleBlock(at) && !ts.isCaseBlock(at) && !ts.isFunctionLike(at)) at = at.parent;
  return at ?? n.getSourceFile();
}

const isAppRoute = (c: ts.Node): c is ts.CallExpression =>
  ts.isCallExpression(c) &&
  ts.isPropertyAccessExpression(c.expression) &&
  VERBS.has(c.expression.name.text) &&
  ts.isIdentifier(c.expression.expression) &&
  c.expression.expression.text === "app" &&
  c.arguments.length >= 2;

function registersRoutes(n: ts.Node): boolean {
  let found = false;
  const visit = (c: ts.Node) => {
    if (found) return;
    if (isAppRoute(c)) found = true;
    else ts.forEachChild(c, visit);
  };
  ts.forEachChild(n, visit);
  return found;
}

/** Whether an identifier stands in a place that names nothing it uses: a declaration's own name, a type, a key. */
function isDeclarationName(n: ts.Identifier): boolean {
  const p = n.parent;
  if ((ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p) || ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isClassDeclaration(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p) || ts.isEnumDeclaration(p) || ts.isImportSpecifier(p) || ts.isExportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p)) && (p as { name?: ts.Node }).name === n) return true;
  if (ts.isBindingElement(p) && p.propertyName === n) return true;
  if (ts.isImportSpecifier(p) || ts.isExportSpecifier(p)) return true;
  return false;
}

class Reader {
  private readonly facts = new Map<string, FileFacts | null>();
  private readonly refsOf = new Map<ts.Node, Ref[]>();

  constructor(private readonly root: string) {}

  private moduleFile(from: string, spec: string): string | null {
    if (!spec.startsWith(".")) return null;
    const base = path.posix.join(path.posix.dirname(from), spec);
    return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((rel) => fs.existsSync(path.join(this.root, rel))) ?? null;
  }

  source(rel: string): Source {
    const sf = ts.createSourceFile(rel, fs.readFileSync(path.join(this.root, rel), "utf8"), ts.ScriptTarget.Latest, true);
    const registrations = new Map<number, ts.CallExpression>();
    const visit = (n: ts.Node) => {
      if (isAppRoute(n)) registrations.set(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, n);
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return { sf, registrations };
  }

  file(rel: string): FileFacts | null {
    if (this.facts.has(rel)) return this.facts.get(rel) ?? null;
    if (!fs.existsSync(path.join(this.root, rel))) {
      this.facts.set(rel, null);
      return null;
    }
    const source = this.source(rel);
    const fns = new Map<string, Fn[]>();
    const add = (name: string, node: ts.Node, declaredAt: ts.Node) => fns.set(name, [...(fns.get(name) ?? []), { file: rel, name, node, scope: scopeOf(declaredAt), registers: registersRoutes(node) }]);
    const visit = (n: ts.Node) => {
      if (ts.isFunctionDeclaration(n) && n.name && n.body) add(n.name.text, n, n);
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && isFunctionLike(unwrap(n.initializer))) add(n.name.text, n.initializer!, n.parent);
      ts.forEachChild(n, visit);
    };
    visit(source.sf);
    const named = new Map<string, { file: string; exported: string }>();
    const namespaces = new Map<string, string>();
    const reexports: FileFacts["reexports"] = [];
    for (const stmt of source.sf.statements) {
      if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
        const target = this.moduleFile(rel, stmt.moduleSpecifier.text);
        const bindings = stmt.importClause?.namedBindings;
        if (!target || !bindings) continue;
        if (ts.isNamespaceImport(bindings)) namespaces.set(bindings.name.text, target);
        else for (const el of bindings.elements) named.set(el.name.text, { file: target, exported: el.propertyName?.text ?? el.name.text });
      }
      if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        const target = this.moduleFile(rel, stmt.moduleSpecifier.text);
        if (!target) continue;
        if (!stmt.exportClause) reexports.push({ file: target, names: "all" });
        else if (ts.isNamedExports(stmt.exportClause)) reexports.push({ file: target, names: new Map(stmt.exportClause.elements.map((el) => [el.name.text, el.propertyName?.text ?? el.name.text])) });
      }
    }
    const made = { source, fns, named, namespaces, reexports };
    this.facts.set(rel, made);
    return made;
  }

  /** Every name a piece of code refers to as a value: what it calls and what it hands on. Types are left out. */
  refs(node: ts.Node): Ref[] {
    const hit = this.refsOf.get(node);
    if (hit) return hit;
    const out: Ref[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isTypeNode(n)) return;
      if (ts.isIdentifier(n)) {
        const p = n.parent;
        if (ts.isPropertyAccessExpression(p) && p.name === n) out.push({ name: n.text, qualifier: ts.isIdentifier(p.expression) ? p.expression.text : null, node: n });
        else if (!isDeclarationName(n)) out.push({ name: n.text, qualifier: "", node: n });
        return;
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
    this.refsOf.set(node, out);
    return out;
  }

  private exported(rel: string, name: string, hops = 0): Fn[] {
    const facts = this.file(rel);
    if (!facts) return [];
    const own = (facts.fns.get(name) ?? []).filter((f) => ts.isSourceFile(f.scope));
    if (own.length || hops >= 2) return own;
    for (const re of facts.reexports) {
      const inner = re.names === "all" ? name : re.names.get(name);
      if (!inner) continue;
      const found = this.exported(re.file, inner, hops + 1);
      if (found.length) return found;
    }
    return [];
  }

  resolve(rel: string, ref: Ref): Fn[] {
    const facts = this.file(rel);
    if (!facts || ref.qualifier === null) return [];
    if (ref.qualifier) {
      const ns = facts.namespaces.get(ref.qualifier);
      return ns ? this.exported(ns, ref.name) : [];
    }
    const ancestors = new Set<ts.Node>();
    for (let at: ts.Node | undefined = ref.node; at; at = at.parent) ancestors.add(at);
    const local = (facts.fns.get(ref.name) ?? []).filter((f) => ancestors.has(f.scope));
    if (local.length) return local;
    const imported = facts.named.get(ref.name);
    if (imported) return this.exported(imported.file, imported.exported);
    if (rel !== COMPOSITION_ROOT && rel.startsWith("server/routes/")) {
      const root = this.file(COMPOSITION_ROOT);
      if (!root) return [];
      const there = root.fns.get(ref.name) ?? [];
      if (there.length) return there;
      const viaRoot = root.named.get(ref.name);
      if (viaRoot) return this.exported(viaRoot.file, viaRoot.exported);
    }
    return [];
  }
}

/** The ledger's posting functions, read from server/lib/ledger.ts: every exported function whose name starts with `post`. */
export function ledgerPosts(root: string): string[] {
  const sf = ts.createSourceFile(LEDGER_FILE, fs.readFileSync(path.join(root, LEDGER_FILE), "utf8"), ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && /^post[A-Z]/.test(stmt.name.text) && stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) out.push(stmt.name.text);
  }
  return out.sort();
}

export interface ValueRouteScan {
  /** The ledger's posting functions the scan started from. */
  posts: string[];
  /** Routes whose handler reaches the ledger by calls the follower resolved, each with its chain. */
  moves: ValueRoute[];
  /** Routes whose handler names a function that reaches the ledger by name, through a call the follower could not resolve. */
  undecided: UndecidedRoute[];
  /** Registrations whose path the route reader could not read. */
  unreadPaths: UnresolvedMethodRoute[];
  /** How many routes were read. */
  routes: number;
  /** The names a call the follower could not resolve is checked against. */
  valueNames: string[];
  /** Whether a function of this name was read, and whether any function of the name reaches the ledger. */
  reach(name: string): "reaches" | "does not" | "never read";
}

/** Every server source file a handler's code can live in, tests and test helpers left out. */
function serverFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.isDirectory()) {
        if (e.name === "testkit" || e.name === "node_modules" || e.name === "fixtures") continue;
        walk(path.join(dir, e.name), `${rel}/${e.name}`);
      } else if (e.name.endsWith(".ts") && !/\.(test|spec)\.ts$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(`${rel}/${e.name}`);
    }
  };
  walk(path.join(root, "server"), "server");
  return out;
}

/** Both readings over every registered route. Sorted by path, then method. */
export function scanValueRoutes(root: string): ValueRouteScan {
  const posts = ledgerPosts(root);
  const seeds = new Set(posts);
  const reader = new Reader(root);
  const { routes, unresolved } = deriveRoutes(root);

  // ── Every function the server declares, with what it calls: resolved, and by name where it could not be. ──
  interface Body {
    file: string;
    name: string;
    node: ts.Node;
  }
  const bodies: Body[] = [];
  /** `{ key: fn }` and `{ fn }`: a function handed on under the property's name. */
  const handoffs: Array<{ file: string; key: string; value: ts.Identifier }> = [];
  for (const rel of serverFiles(root)) {
    const facts = reader.file(rel);
    if (!facts) continue;
    for (const fns of Array.from(facts.fns.values())) for (const f of fns) bodies.push({ file: rel, name: f.name, node: f.node });
    const visit = (n: ts.Node) => {
      if (ts.isMethodDeclaration(n) && n.body && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) bodies.push({ file: rel, name: n.name.text, node: n });
      if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) {
        const v = unwrap(n.initializer);
        if (isFunctionLike(v)) bodies.push({ file: rel, name: n.name.text, node: v });
        else if (v && ts.isIdentifier(v)) handoffs.push({ file: rel, key: n.name.text, value: v });
      }
      if (ts.isShorthandPropertyAssignment(n)) handoffs.push({ file: rel, key: n.name.text, value: n.name });
      ts.forEachChild(n, visit);
    };
    visit(facts.source.sf);
  }

  /** What a piece of code calls: the functions it resolves to, whether it names a posting itself, and the names it could not resolve. */
  /** The file each function lives in, for every function the scan reads or follows into. */
  const fileOf = new Map<ts.Node, string>();
  const calls = new Map<ts.Node, { to: ts.Node[]; posts: boolean; unresolved: Array<{ name: string; args: number | null }> }>();
  const callsOf = (file: string, node: ts.Node) => {
    const hit = calls.get(node);
    if (hit) return hit;
    const to: ts.Node[] = [];
    const left: Array<{ name: string; args: number | null }> = [];
    let posting = false;
    for (const ref of reader.refs(node)) {
      if (seeds.has(ref.name)) posting = true;
      const fns = reader.resolve(file, ref).filter((f) => !f.registers);
      if (fns.length) for (const f of fns) {
        to.push(f.node);
        if (!fileOf.has(f.node)) fileOf.set(f.node, f.file);
      }
      else {
        // Only a CALL the follower could not resolve is checked: a name read as data (`body.act`, a local holding a
        // string) calls nothing. A function handed on under a property's name is caught where it is handed on.
        // A call of the function's own parameter is the callback its callers wrote, and each caller is read where it
        // writes it, so it is not checked again where it is called.
        // And a call inside shared/ is decided: shared/ never imports server code, so nothing there reaches the
        // ledger (server/valueRoutes.test.ts holds that rule over every file in shared/).
        const args = argsAt(ref.node);
        const bareParam = ref.qualifier === "" && ts.isIdentifier(ref.node) && isOwnParameter(ref.node);
        if (args !== undefined && !bareParam && !file.startsWith("shared/")) left.push({ name: ref.name, args });
      }
    }
    const made = { to, posts: posting, unresolved: left };
    calls.set(node, made);
    return made;
  };
  for (const b of bodies) fileOf.set(b.node, b.file);
  for (const b of bodies) callsOf(b.file, b.node);

  // Which functions reach the ledger by resolved calls, to a fixed point.
  const reaches = new Set<ts.Node>(bodies.filter((b) => calls.get(b.node)!.posts).map((b) => b.node));
  for (let grew = true; grew; ) {
    grew = false;
    for (const b of bodies) {
      if (reaches.has(b.node)) continue;
      if (calls.get(b.node)!.to.some((t) => reaches.has(t))) {
        reaches.add(b.node);
        grew = true;
      }
    }
  }
  const byName = new Map<string, Array<Arity | null>>(posts.map((p) => [p, [null]]));
  // Each arity once per name. A shorthand handoff (`{ act }`) hands a name on under ITSELF, and the loop below then
  // appended the name's whole list to itself: it doubled at every such site, 512 entries for `act` on main on
  // 11 Dec 2026, and a few more sites (PR #2489) took it past 2^16 and hung this scan, and with it the CI shard that
  // imports it, for half an hour. A repeated arity answers `fits` the same as one.
  const sameArity = (x: Arity | null, y: Arity | null) => x === y || (!!x && !!y && x.least === y.least && x.most === y.most && x.rest === y.rest);
  const named = (name: string, a: Arity | null) => {
    const have = byName.get(name) ?? [];
    if (!have.some((h) => sameArity(h, a))) byName.set(name, [...have, a]);
  };
  for (const b of bodies) if (reaches.has(b.node)) named(b.name, arityOf(b.node));
  for (const h of handoffs) {
    const fns = reader.resolve(h.file, { name: h.value.text, qualifier: "", node: h.value }).filter((f) => reaches.has(f.node));
    for (const f of fns) named(h.key, arityOf(f.node));
    if (!fns.length && byName.has(h.value.text)) for (const a of byName.get(h.value.text)!) named(h.key, a);
  }

  const direct = (node: ts.Node): string | null => reader.refs(node).find((r) => seeds.has(r.name))?.name ?? null;

  const chainFrom = (file: string, start: ts.Node): string[] | null => {
    const first = direct(start);
    if (first) return [first];
    let frontier: Array<{ file: string; node: ts.Node; chain: string[] }> = [{ file, node: start, chain: [] }];
    const seen = new Set<ts.Node>([start]);
    while (frontier.length) {
      const next: typeof frontier = [];
      for (const at of frontier) {
        for (const ref of reader.refs(at.node)) {
          for (const fn of reader.resolve(at.file, ref)) {
            if (fn.registers || seen.has(fn.node)) continue;
            seen.add(fn.node);
            const chain = [...at.chain, fn.name];
            const hit = direct(fn.node);
            if (hit) return [...chain, hit];
            next.push({ file: fn.file, node: fn.node, chain });
          }
        }
      }
      frontier = next;
    }
    return null;
  };

  /** The names the follower could not resolve, in the handler and in everything it calls, that reach the ledger by name. */
  const nameOf = new Map<ts.Node, string>();
  for (const b of bodies) nameOf.set(b.node, b.name);
  const unresolvedValueNames = (file: string, start: ts.Node): Map<string, string> => {
    const found = new Map<string, string>();
    const seen = new Set<ts.Node>([start]);
    let frontier: Array<{ file: string; node: ts.Node; chain: string[] }> = [{ file, node: start, chain: [] }];
    while (frontier.length) {
      const next: typeof frontier = [];
      for (const at of frontier) {
        const c = callsOf(at.file, at.node);
        for (const u of c.unresolved) {
          if (found.has(u.name) || !(byName.get(u.name) ?? []).some((a) => fits(a, u.args))) continue;
          const sf = at.node.getSourceFile();
          found.set(u.name, `${[...at.chain, "(here)"].join(" > ")} at ${at.file}:${sf.getLineAndCharacterOfPosition(at.node.getStart()).line + 1}`);
        }
        for (const t of c.to) {
          if (seen.has(t)) continue;
          seen.add(t);
          next.push({ file: fileOf.get(t) ?? at.file, node: t, chain: [...at.chain, nameOf.get(t) ?? "?"] });
        }
      }
      frontier = next;
    }
    return found;
  };

  const moves = new Map<string, ValueRoute>();
  const undecided = new Map<string, UndecidedRoute>();
  const unreadPaths: UnresolvedMethodRoute[] = [...unresolved];
  for (const r of routes) {
    const key = `${r.method} ${r.path}`;
    if (moves.has(key)) continue;
    const node = reader.file(r.file)?.source.registrations.get(r.line);
    if (!node) {
      unreadPaths.push({ method: r.method, file: r.file, line: r.line, text: `no registration found at ${r.file}:${r.line}` });
      continue;
    }
    const via = chainFrom(r.file, node);
    if (via) {
      moves.set(key, { method: r.method, path: r.path, file: r.file, line: r.line, via });
      undecided.delete(key);
      continue;
    }
    const found = unresolvedValueNames(r.file, node);
    if (found.size && !undecided.has(key)) undecided.set(key, { method: r.method, path: r.path, file: r.file, line: r.line, names: Array.from(found.keys()).sort(), where: Object.fromEntries(found) });
  }
  const order = (a: { path: string; method: string }, b: { path: string; method: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.method < b.method ? -1 : a.method > b.method ? 1 : 0);
  return { posts, moves: Array.from(moves.values()).sort(order), undecided: Array.from(undecided.values()).sort(order), unreadPaths, routes: routes.length, valueNames: Array.from(byName.keys()).sort(),
    reach: (name) => (byName.has(name) ? "reaches" : bodies.some((b) => b.name === name) ? "does not" : "never read"),
  };
}

/** The source of shared/valueRoutesDerived.ts for a scan's routes: what `scripts/value-routes.ts --write` writes, and what the test compares. */
export function derivedTableSource(moves: readonly ValueRoute[]): string {
  const lines = moves.map((m) => `  ${JSON.stringify(`${m.method} ${m.path}`)}: ${JSON.stringify(m.via.join(" > "))},`);
  return [
    "/**",
    " * WRITTEN BY `npx tsx scripts/value-routes.ts --write`. Never edited by hand.",
    " *",
    " * Every route whose handler reaches a ledger posting by calls the scan resolved (server/testkit/valueRoutes.ts),",
    " * each with the chain of names from the handler to the posting function. shared/valueRoutes.ts says how the",
    " * connector's money rule reads it, and server/valueRoutes.test.ts fails when it differs from the handlers.",
    " */",
    "export const VALUE_ROUTES_DERIVED: Readonly<Record<string, string>> = {",
    ...lines,
    "};",
    "",
  ].join("\n");
}
