/**
 * THE SYSTEM REGISTRY'S READER: every item the code already knows, read from the code.
 *
 * Each kind is read from the catalog that owns it (shared/modules.ts, shared/gameVariables.ts, shared/adminActs.ts and
 * the rest), and routes and jobs are read from the server's sources with the TypeScript parser, the way
 * shared/adminActs.test.ts reads them. Nothing here is typed by hand: what a person writes lives in
 * scripts/registry/words/ and is joined in by model.ts.
 *
 * WHAT IT READS, AND NOTHING ELSE: source files under server/, shared/ and client/src, and
 * server/permissionMatrix.snapshot.json. It opens no database and reads no environment variable; build.ts empties
 * the environment before this file is loaded, so a catalog that read one would read nothing.
 *
 * WHAT IT CANNOT SEE, said once here and once on each entry that it touches:
 *   - a door, a notice, a setting or a vote that a handler reaches through another file is not seen, except value,
 *     which is followed across files by name (below);
 *   - which page calls a route, where the client builds the path from pieces;
 *   - "not-seen" on value means the scan found no path to the ledger. It never means the route cannot move value.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { valueOfRoute, valueProblems, type AgentTier, type Item, type Kind, type Problem, type Rel, type ValueFacts, type ValueTables, type Who } from "./model";

import { ADMIN_ACTS, actClass, actHref, actModule, actReason, actConsequence, type AdminAct } from "../../shared/adminActs";
import { ADMIN_TABS } from "../../shared/adminTabs";
import { ALL_CAPABILITIES, CAPABILITY_LABELS, TRANSFERABLE, DENIABLE, BADGE_GRANTABLE } from "../../shared/capabilities";
import { CAPABILITY_CONSEQUENCE } from "../../shared/draftKinds";
import { MODULES } from "../../shared/modules";
import { VARIABLES } from "../../shared/gameVariables";
import { SEEDS } from "../../shared/guilds";
import { NOTIFICATION_KINDS } from "../../shared/notificationKinds";
import { NOTIFICATION_KIND_WORDS } from "../../shared/notificationKindWords";
import { SUBJECT_THRESHOLDS, SUBJECT_SETTING_KEYS, SUBJECT_FOR_ITEM_KIND } from "../../shared/ballotSubjects";
import { KIND_FOR_SUBJECT } from "../../shared/governanceKinds";
import { LAUNCH_REQUIREMENTS } from "../../shared/launchRequirements";
import { PAGE_TITLES, EXACT_TITLES } from "../../shared/pageTitles";
import { FIND_PAGES } from "../../shared/findPages";
import { POWERS } from "../../server/lib/capabilityRegistry";
import { ROUTE_POWERS } from "../../server/lib/operatorRoutes";
import { MCP_TOOLS } from "../../server/lib/agentMcp";
import { AWAITING_INSTRUCTION_CHECK, CLOSED_NOW, OPENED_BY_RULING, VALUE_DECIDED_BY_HAND, VALUE_ROUTES_DERIVED } from "../../shared/valueRoutes";

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join("/");

/** Something the reader met and could not read. Each one fails the check by name (rule 6). */
export interface Unread {
  file: string;
  what: string;
}

// ── Source files ───────────────────────────────────────────────────────────

function walk(dir: string, keep: (f: string) => boolean): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== "testkit") out.push(...walk(f, keep));
    } else if (keep(f)) out.push(f);
  }
  return out.sort();
}

const isSource = (f: string) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f) && !/\.e2e\.test\.ts$/.test(f) && !/\.d\.ts$/.test(f);

interface Parsed {
  file: string;
  sf: ts.SourceFile;
  /** Functions and constants this file declares, at any depth, by name. */
  decls: Map<string, ts.Node[]>;
  /** `const NAME = "literal"` (or a template of other constants) in this file. */
  consts: Map<string, ts.Expression>;
  /** `const NAME = { key: "literal", ... }` in this file. */
  objects: Map<string, ts.ObjectLiteralExpression>;
}

const unwrap = (e: ts.Expression): ts.Expression => (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e) ? unwrap(e.expression) : e);

const PARSED = new Map<string, Parsed>();

function parse(abs: string): Parsed {
  const hit = PARSED.get(abs);
  if (hit) return hit;
  const text = fs.readFileSync(abs, "utf8");
  const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, abs.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const decls = new Map<string, ts.Node[]>();
  const consts = new Map<string, ts.Expression>();
  const objects = new Map<string, ts.ObjectLiteralExpression>();
  const add = (name: string, node: ts.Node) => {
    if (!decls.has(name)) decls.set(name, []);
    decls.get(name)!.push(node);
  };
  const visit = (n: ts.Node) => {
    if (ts.isFunctionDeclaration(n) && n.name) add(n.name.text, n);
    else if (ts.isMethodDeclaration(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) add(n.name.text, n);
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const init = unwrap(n.initializer);
      // Callable only when it holds a function (or a function made by a call, like `decide("confirmed")`'s maker).
      // A constant that holds a call's RESULT is not something a later `name(...)` reaches: counting it once sent
      // every handler through `const r = await runNightlyPosting(...)` to the ledger.
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) add(n.name.text, n);
      if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init) || ts.isTemplateExpression(init)) consts.set(n.name.text, init);
      if (ts.isObjectLiteralExpression(init)) objects.set(n.name.text, init);
    } else if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)) && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) add(n.name.text, n);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const p = { file: rel(abs), sf, decls, consts, objects };
  PARSED.set(abs, p);
  return p;
}

const SERVER_FILES = () => walk(path.join(ROOT, "server"), isSource);
const SHARED_FILES = () => walk(path.join(ROOT, "shared"), isSource);

/** Every constant named once across server/ and shared/, for a path or a job name passed through one. */
let GLOBAL_CONSTS: Map<string, { expr: ts.Expression; from: Parsed }[]> | null = null;
function globalConsts() {
  if (GLOBAL_CONSTS) return GLOBAL_CONSTS;
  GLOBAL_CONSTS = new Map();
  for (const f of [...SERVER_FILES(), ...SHARED_FILES()]) {
    const p = parse(f);
    for (const [name, expr] of p.consts) {
      if (!GLOBAL_CONSTS.has(name)) GLOBAL_CONSTS.set(name, []);
      GLOBAL_CONSTS.get(name)!.push({ expr, from: p });
    }
  }
  return GLOBAL_CONSTS;
}

let GLOBAL_OBJECTS: Map<string, { obj: ts.ObjectLiteralExpression; from: Parsed }[]> | null = null;
function globalObjects() {
  if (GLOBAL_OBJECTS) return GLOBAL_OBJECTS;
  GLOBAL_OBJECTS = new Map();
  for (const f of [...SERVER_FILES(), ...SHARED_FILES()]) {
    const p = parse(f);
    for (const [name, obj] of p.objects) {
      if (!GLOBAL_OBJECTS.has(name)) GLOBAL_OBJECTS.set(name, []);
      GLOBAL_OBJECTS.get(name)!.push({ obj, from: p });
    }
  }
  return GLOBAL_OBJECTS;
}

/** A string an expression names, resolving constants in its own file first and then a constant named once anywhere. */
function stringOf(expr: ts.Expression, p: Parsed, depth = 0): string | null {
  if (depth > 24) return null;
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) return stringOf(expr.expression, p, depth + 1);
  // `MOON_ROUTES.myMoon`: a property of an object constant, in this file or named once anywhere.
  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
    const objName = expr.expression.text;
    const prop = expr.name.text;
    const candidates = [...(p.objects.has(objName) ? [{ obj: p.objects.get(objName)!, from: p }] : (globalObjects().get(objName) ?? []))];
    const values = new Set<string>();
    for (const c of candidates) {
      for (const pr of c.obj.properties) {
        if (ts.isPropertyAssignment(pr) && (ts.isIdentifier(pr.name) || ts.isStringLiteral(pr.name)) && pr.name.text === prop) {
          const v = stringOf(pr.initializer, c.from, depth + 1);
          if (v !== null) values.add(v);
        }
      }
    }
    return values.size === 1 ? [...values][0] : null;
  }
  if (ts.isIdentifier(expr)) {
    const own = p.consts.get(expr.text);
    if (own) return stringOf(own, p, depth + 1);
    const all = (globalConsts().get(expr.text) ?? []).map((c) => stringOf(c.expr, c.from, depth + 1));
    const values = new Set(all.filter((v): v is string => v !== null));
    return values.size === 1 ? [...values][0] : null;
  }
  if (ts.isTemplateExpression(expr)) {
    let out = expr.head.text;
    for (const span of expr.templateSpans) {
      const v = stringOf(span.expression, p, depth + 1);
      if (v === null) return null;
      out += v + span.literal.text;
    }
    return out;
  }
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const a = stringOf(expr.left, p, depth + 1);
    const b = stringOf(expr.right, p, depth + 1);
    return a !== null && b !== null ? a + b : null;
  }
  return null;
}

const calleeName = (c: ts.CallExpression): string | null => {
  const e = c.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  return null;
};

/** The names a node calls. */
function calledNames(node: ts.Node): Set<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const name = calleeName(n);
      if (name) out.add(name);
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return out;
}

/** A handler with the helpers it calls from its own file folded in, three calls deep (the acts test's own rule). */
function fold(root: ts.Node, p: Parsed): ts.Node[] {
  const nodes = [root];
  const seen = new Set<string>();
  let frontier = [root];
  for (let depth = 0; depth < 3; depth++) {
    const next: ts.Node[] = [];
    for (const n of frontier) {
      for (const name of calledNames(n)) {
        if (seen.has(name)) continue;
        seen.add(name);
        for (const d of p.decls.get(name) ?? []) if (d.getEnd() - d.getStart() < 6000 && d !== root) next.push(d);
      }
    }
    if (!next.length) break;
    nodes.push(...next);
    frontier = next;
  }
  return nodes;
}

// ── Value: does it reach the ledger? ──────────────────────────────────────

/**
 * The ledger's doors, read from the ledger itself: every function server/lib/ledger.ts exports whose name starts with
 * `post` (postTransfer, postTransferPair, postTransferOn and the named legs beside them). A list typed here went
 * stale before it was finished: postTransferOn carried the org redemptions and the quest owed pay while the house
 * rule named only the first two.
 */
let LEDGER_DOORS: Set<string> | null = null;
export function ledgerDoors(): Set<string> {
  if (LEDGER_DOORS) return LEDGER_DOORS;
  const p = parse(path.join(ROOT, "server", "lib", "ledger.ts"));
  LEDGER_DOORS = new Set();
  for (const st of p.sf.statements) {
    const exported = ts.canHaveModifiers(st) && (ts.getModifiers(st) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (exported && ts.isFunctionDeclaration(st) && st.name && /^post[A-Z]/.test(st.name.text)) LEDGER_DOORS.add(st.name.text);
  }
  return LEDGER_DOORS;
}

/**
 * Names too common to follow as a method: `x.get(...)` on one object says nothing about a `get` declared elsewhere.
 * A value path that runs only through one of these is the case "not-seen" exists to admit.
 */
const GENERIC = new Set(["get", "set", "run", "then", "catch", "map", "filter", "forEach", "push", "query", "execute", "json", "send", "status", "end", "next", "call", "apply", "bind", "resolve", "reject", "all", "find", "reduce", "some", "every", "has", "add", "delete", "insert", "update", "list", "load", "save", "handler", "fn", "cb", "default", "toString", "write", "read", "open", "close", "start", "stop", "create", "remove", "replace", "upsert", "record", "log", "emit", "on",
  // The built-in methods of arrays, strings, maps, sets, promises and objects: `rows.reverse()` is never the one
  // declaration in the code that happens to be called `reverse`.
  "reverse", "sort", "slice", "splice", "concat", "join", "includes", "indexOf", "lastIndexOf", "keys", "values", "entries", "flat", "flatMap", "at", "shift", "unshift", "pop", "fill", "findIndex", "findLast", "trim", "split", "startsWith", "endsWith", "padStart", "padEnd", "toLowerCase", "toUpperCase", "match", "matchAll", "test", "exec", "replaceAll", "finally", "assign", "freeze", "from", "of", "parse", "stringify", "clear", "valueOf", "localeCompare", "normalize", "repeat", "substring", "charAt", "toFixed", "getTime", "toISOString"]);

interface Target {
  node: ts.Node;
  p: Parsed;
}

const IMPORTS = new Map<Parsed, { named: Map<string, { file: string; name: string }>; ns: Map<string, string> }>();

function resolveModule(fromAbs: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromAbs), spec);
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), base.replace(/\.(m?js)$/, ".ts")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile() && /\.(ts|tsx)$/.test(c)) return c;
  }
  return null;
}

function importsOf(p: Parsed) {
  const hit = IMPORTS.get(p);
  if (hit) return hit;
  const abs = path.join(ROOT, p.file);
  const named = new Map<string, { file: string; name: string }>();
  const ns = new Map<string, string>();
  for (const st of p.sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier) || !st.importClause) continue;
    const file = resolveModule(abs, st.moduleSpecifier.text);
    if (!file) continue;
    const b = st.importClause.namedBindings;
    if (b && ts.isNamespaceImport(b)) ns.set(b.name.text, file);
    if (b && ts.isNamedImports(b)) for (const el of b.elements) named.set(el.name.text, { file, name: (el.propertyName ?? el.name).text });
  }
  const out = { named, ns };
  IMPORTS.set(p, out);
  return out;
}

let UNIQUE: Map<string, Target[]> | null = null;
/** Every declaration by name across server/ and shared/, so a method named once anywhere can be followed. */
function declsByName(): Map<string, Target[]> {
  if (UNIQUE) return UNIQUE;
  UNIQUE = new Map();
  for (const f of [...SERVER_FILES(), ...SHARED_FILES()]) {
    const p = parse(f);
    for (const [name, nodes] of p.decls) for (const node of nodes) (UNIQUE.get(name) ?? UNIQUE.set(name, []).get(name)!).push({ node, p });
  }
  return UNIQUE;
}

/** What one call leads to: its declaration in this file, through the import it came from, or the one declaration of a method's name. */
function targetsOf(c: ts.CallExpression, p: Parsed): Target[] {
  const e = c.expression;
  if (ts.isIdentifier(e)) {
    const own = p.decls.get(e.text);
    if (own) return own.map((node) => ({ node, p }));
    const imp = importsOf(p).named.get(e.text);
    if (imp) {
      const q = parse(imp.file);
      return (q.decls.get(imp.name) ?? []).map((node) => ({ node, p: q }));
    }
    return [];
  }
  if (ts.isPropertyAccessExpression(e)) {
    const name = e.name.text;
    if (ts.isIdentifier(e.expression)) {
      const nsFile = importsOf(p).ns.get(e.expression.text);
      if (nsFile) {
        const q = parse(nsFile);
        return (q.decls.get(name) ?? []).map((node) => ({ node, p: q }));
      }
    }
    if (GENERIC.has(name)) return [];
    const all = declsByName().get(name) ?? [];
    return all.length === 1 ? all : [];
  }
  return [];
}

const REACHES = new Map<ts.Node, boolean>();
const VISITING = new Set<ts.Node>();
/** For a node that reaches the ledger: the call that led there, and the declaration it named, to print the chain. */
const VIA = new Map<ts.Node, { call: string; file: string; next: ts.Node | null }>();

/** Does this code reach `postTransfer` or `postTransferPair`, following each call to the declaration it names? */
function reaches(node: ts.Node, p: Parsed): boolean {
  const memo = REACHES.get(node);
  if (memo !== undefined) return memo;
  if (VISITING.has(node)) return false;
  VISITING.add(node);
  let found = false;
  const visit = (n: ts.Node) => {
    if (found) return;
    if (ts.isCallExpression(n)) {
      const name = calleeName(n);
      if (name && ledgerDoors().has(name)) {
        found = true;
        VIA.set(node, { call: name, file: "server/lib/ledger.ts", next: null });
        return;
      }
      for (const t of targetsOf(n, p)) {
        if (t.node !== node && reaches(t.node, t.p)) {
          found = true;
          VIA.set(node, { call: name ?? "?", file: t.p.file, next: t.node });
          return;
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  VISITING.delete(node);
  REACHES.set(node, found);
  return found;
}

function movesValue(nodes: readonly ts.Node[], p: Parsed): "yes" | "not-seen" {
  return nodes.some((n) => reaches(n, p)) ? "yes" : "not-seen";
}

/** The calls from a handler to the ledger door, as `name (file)`, for a person to check a "yes" in seconds. */
function valueChain(nodes: readonly ts.Node[]): string[] {
  let at: ts.Node | null | undefined = nodes.find((n) => REACHES.get(n));
  const out: string[] = [];
  while (at && out.length < 12) {
    const v = VIA.get(at);
    if (!v) break;
    out.push(`${v.call} (${v.file})`);
    at = v.next;
  }
  return out;
}

// ── What a handler's own text says ────────────────────────────────────────

const CAPS = new Set<string>(ALL_CAPABILITIES);
const MODULE_IDS = new Set(MODULES.map((m) => m.id));
const NOTICE_TYPES = new Set(Object.keys(NOTIFICATION_KINDS));
const DIAL_KEYS = new Set(VARIABLES.map((v) => v.key));
const DOOR_CALL = /capab|mayAct|mayStillSee|holder|guard|door|gate|keeper|reviewer|mayLook/i;
const MODULE_CALL = /requireModule|moduleOn|isModuleOn|moduleLive|requireVendor/;
const SIGNED_IN_CALL = /^(authedUser|requireAuth|requireUser|signedIn|requireSignedIn|sessionUser|currentUser)$/;
const SUBJECT_PROPS = new Set(["subjectType", "subject_type"]);

interface Said {
  powers: Set<string>;
  modules: Set<string>;
  admin: boolean;
  founder: boolean;
  signedIn: boolean;
  notices: Set<string>;
  dials: Set<string>;
  subjects: Set<string>;
}

function said(nodes: readonly ts.Node[], p: Parsed, subjects: ReadonlySet<string>): Said {
  const s: Said = { powers: new Set(), modules: new Set(), admin: false, founder: false, signedIn: false, notices: new Set(), dials: new Set(), subjects: new Set() };
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const name = calleeName(n) ?? "";
      if (name === "isAdmin" || name === "requireAdmin") s.admin = true;
      if (/^(isFounder|requireFounder|founderOnly)$/.test(name)) s.founder = true;
      if (SIGNED_IN_CALL.test(name)) s.signedIn = true;
      for (const a of n.arguments) {
        const v = stringOf(a, p);
        if (v === null) continue;
        if (DOOR_CALL.test(name) && CAPS.has(v)) s.powers.add(v);
        if (MODULE_CALL.test(name) && MODULE_IDS.has(v)) s.modules.add(v);
      }
    }
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) {
      const key = n.name.text;
      const v = stringOf(n.initializer, p);
      if (v !== null && key === "type" && NOTICE_TYPES.has(v)) s.notices.add(v);
      if (v !== null && SUBJECT_PROPS.has(key) && subjects.has(v)) s.subjects.add(v);
    }
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && DIAL_KEYS.has(n.text)) s.dials.add(n.text);
    ts.forEachChild(n, visit);
  };
  for (const n of nodes) visit(n);
  return s;
}

function saidRelations(s: Said): Rel[] {
  return [
    ...[...s.powers].map((to): Rel => ({ rel: "asks-power", to: `power:${to}` })),
    ...[...s.modules].map((to): Rel => ({ rel: "needs-module", to: `module:${to}` })),
    ...[...s.notices].map((to): Rel => ({ rel: "sends-notice", to: `notice:${to}` })),
    ...[...s.dials].map((to): Rel => ({ rel: "reads-setting", to: `setting:dial.${to}` })),
    ...[...s.subjects].map((to): Rel => ({ rel: "opens-vote", to: `vote:${to}` })),
  ];
}

// ── Routes ─────────────────────────────────────────────────────────────────

const METHODS = new Set(["get", "post", "put", "patch", "delete"]);
const ROUTER_LIKE = /^(app|router|r|api|server|deps|ctx|express)$|App$|Router$/;

export interface ServerRoute {
  key: string;
  method: string;
  path: string;
  file: string;
  nodes: ts.Node[];
  p: Parsed;
}

/** Every route the server registers: server/index.ts and every module under server/routes/. */
export function readRoutes(unread: Unread[]): ServerRoute[] {
  const files = [path.join(ROOT, "server", "index.ts"), ...walk(path.join(ROOT, "server", "routes"), isSource)];
  const out = new Map<string, ServerRoute>();
  for (const f of files) {
    const p = parse(f);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && METHODS.has(n.expression.name.text) && n.arguments.length >= 2) {
        const a0 = n.arguments[0];
        const literal = ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0);
        const receiver = n.expression.expression;
        const recvName = ts.isIdentifier(receiver) ? receiver.text : ts.isPropertyAccessExpression(receiver) ? receiver.name.text : "";
        const value = stringOf(a0, p);
        if (value !== null && value.startsWith("/")) {
          const method = n.expression.name.text.toUpperCase();
          const key = `${method} ${value}`;
          if (!out.has(key)) out.set(key, { key, method, path: value, file: p.file, nodes: [n], p });
        } else if (!literal && ROUTER_LIKE.test(recvName) && value === null && !ts.isArrayLiteralExpression(a0)) {
          const line = p.sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
          unread.push({ file: `${p.file}:${line}`, what: `a route whose path the reader cannot resolve: ${a0.getText(p.sf).slice(0, 80)}` });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(p.sf);
  }
  return [...out.values()];
}

// ── Jobs ───────────────────────────────────────────────────────────────────

export interface ServerJob {
  name: string;
  every: string;
  file: string;
  nodes: ts.Node[];
  p: Parsed;
}

export function readJobs(unread: Unread[]): ServerJob[] {
  const out = new Map<string, ServerJob>();
  for (const f of SERVER_FILES()) {
    const p = parse(f);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && calleeName(n) === "registerJob" && n.arguments.length >= 2) {
        const name = stringOf(n.arguments[0], p);
        if (name === null) {
          const line = p.sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
          unread.push({ file: `${p.file}:${line}`, what: `a job whose name the reader cannot resolve: ${n.arguments[0].getText(p.sf).slice(0, 80)}` });
        } else if (!out.has(name)) out.set(name, { name, every: n.arguments[1].getText(p.sf), file: p.file, nodes: [n], p });
      }
      ts.forEachChild(n, visit);
    };
    visit(p.sf);
  }
  return [...out.values()];
}

// ── Vote subjects ──────────────────────────────────────────────────────────

/** Every subject a ballot can be opened on: the catalogs' keys, and every literal the code puts in a subject field. */
export function readSubjects(): Map<string, string> {
  const found = new Map<string, string>();
  const note = (s: string, where: string) => {
    if (/^[a-z][a-z0-9_]+$/.test(s) && !found.has(s)) found.set(s, where);
  };
  for (const s of Object.keys(SUBJECT_THRESHOLDS)) note(s, "shared/ballotSubjects.ts");
  for (const s of Object.keys(SUBJECT_SETTING_KEYS)) note(s, "shared/ballotSubjects.ts");
  for (const s of Object.values(SUBJECT_FOR_ITEM_KIND)) note(s, "shared/ballotSubjects.ts");
  for (const s of Object.keys(KIND_FOR_SUBJECT)) note(s, "shared/governanceKinds.ts");
  // Only files that open or look up a ballot (server/lib/ballots.ts: openBallot, openBallotFor, ballotsFor). Other
  // records carry a `subjectType` too (an alignment a member signs, a funding interaction, an imported need link),
  // and those are not things a village votes on.
  const BALLOT_CALLS = new Set(["openBallot", "openBallotFor", "ballotsFor"]);
  for (const f of [...SERVER_FILES(), ...SHARED_FILES()]) {
    const p = parse(f);
    const calls: ts.CallExpression[] = [];
    const findCalls = (n: ts.Node) => {
      if (ts.isCallExpression(n) && BALLOT_CALLS.has(calleeName(n) ?? "")) calls.push(n);
      ts.forEachChild(n, findCalls);
    };
    findCalls(p.sf);
    if (!calls.length) continue;
    for (const c of calls) {
      const name = calleeName(c);
      if ((name === "openBallotFor" || name === "ballotsFor") && c.arguments[1]) {
        const v = stringOf(c.arguments[1], p);
        if (v !== null) note(v, p.file);
      }
    }
    const visit = (n: ts.Node) => {
      if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)) && SUBJECT_PROPS.has(n.name.text)) {
        const v = stringOf(n.initializer, p);
        if (v !== null) note(v, p.file);
      }
      ts.forEachChild(n, visit);
    };
    visit(p.sf);
  }
  return found;
}

// ── Pages, and which client files name a route ────────────────────────────

export function readPages(): { pattern: string }[] {
  const text = fs.readFileSync(path.join(ROOT, "client", "src", "App.tsx"), "utf8");
  return [...new Set([...text.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]))].map((pattern) => ({ pattern }));
}

const norm = (s: string) => s.replace(/:[A-Za-z_][A-Za-z0-9_]*/g, ":x").replace(/\?.*$/, "").replace(/\/+$/, "");

/** The client files that name each api path, by its shape (every `${...}` and `:name` read as one segment). */
function clientPaths(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const files = walk(path.join(ROOT, "client", "src"), isSource);
  // A text scan, not a parse: every quoted run that starts with "/" (or with one `${...}` and then "/"), with each
  // `${...}` read as one segment. About a tenth of the time of parsing two thousand client files, and it sees the
  // same literals; a path assembled from pieces is invisible to both.
  const QUOTED = /[`"'](\$\{[^}`]*\})?(\/[A-Za-z0-9_\-./:${}]*)[`"'?]/g;
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    const file = rel(f);
    for (const m of text.matchAll(QUOTED)) {
      let shape = norm(m[2].replace(/\$\{[^}]*\}/g, ":x"));
      if (shape.startsWith("/api/")) shape = shape.slice(4);
      if (shape.length < 2) continue;
      if (!out.has(shape)) out.set(shape, new Set());
      out.get(shape)!.add(file);
    }
  }
  return out;
}

// ── The permission matrix ─────────────────────────────────────────────────

function readMatrix(): Map<string, Record<string, number>> {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "server", "permissionMatrix.snapshot.json"), "utf8")) as { identities: string[]; routes: Record<string, number[]> };
  const out = new Map<string, Record<string, number>>();
  for (const [k, row] of Object.entries(raw.routes)) out.set(k, Object.fromEntries(raw.identities.map((id, i) => [id, row[i]])));
  return out;
}

// ── Value: shared/valueRoutes.ts is the one source for a route ────────────

const VALUE_TABLES: ValueTables = {
  file: "shared/valueRoutes.ts",
  derived: VALUE_ROUTES_DERIVED,
  byHand: VALUE_DECIDED_BY_HAND,
  ruled: OPENED_BY_RULING,
  lists: [
    ["closed-now", CLOSED_NOW],
    ["awaiting-instruction-check", AWAITING_INSTRUCTION_CHECK],
    ["opened-by-ruling", OPENED_BY_RULING.map((o) => o.route)],
  ],
};

/** Each route's scan, kept for the cross-check: its chain to the ledger, or null where the scan finds none. */
const SCANNED = new Map<string, string[] | null>();

/** A route's value fields: the word from shared/valueRoutes.ts, after the registry's own scan is recorded beside it. */
function routeValue(key: string, nodes: readonly ts.Node[], p: Parsed): Pick<Item, "movesValue" | "value"> {
  SCANNED.set(key, movesValue(nodes, p) === "yes" ? valueChain(nodes) : null);
  const value = valueOfRoute(key, VALUE_TABLES);
  return { movesValue: value?.moves ? "yes" : "not-seen", ...(value ? { value } : {}) };
}

// ── The agent's tier, computed by the functions that give an act its class ─

function agentOf(a: Pick<AdminAct, "route">): AgentTier {
  const cls = actClass(a);
  const reason = actReason(a);
  const tier = cls === "read" ? "reads" : cls === "prepare" ? "prepares" : "person-only";
  return { tier, ...(reason ? { list: reason.list, rule: reason.key, why: reason.words } : {}) };
}

// ── Assembly ───────────────────────────────────────────────────────────────

export interface Read {
  items: Item[];
  unread: Unread[];
  counts: Record<string, number>;
  /** Sources the design names that are not on main yet, each with why. */
  notYetSources: { source: string; why: string }[];
  /** Where the registry's scan and shared/valueRoutes.ts disagree, and value routes in no money list or in two. */
  valueProblems: Problem[];
}

const pageOf = (patterns: ReadonlySet<string>, address: string | undefined): string | null => {
  if (!address) return null;
  const bare = address.replace(/[?#].*$/, "");
  return patterns.has(bare) ? `page:${bare}` : null;
};

const T0 = Date.now();
const tick = (label: string) => {
  if (process.argv.includes("--timing")) console.error(`[timing] ${label}: ${Date.now() - T0} ms`);
};

export function readAll(): Read {
  tick("catalogs loaded");
  const unread: Unread[] = [];
  const items: Item[] = [];
  const routes = readRoutes(unread);
  const routeKeys = new Set(routes.map((r) => r.key));
  tick("routes read");
  const subjects = readSubjects();
  const subjectSet = new Set(subjects.keys());
  tick("subjects read");
  const matrix = readMatrix();
  const client = clientPaths();
  tick("client paths read");
  const pages = readPages();
  const pagePatterns = new Set(pages.map((p) => p.pattern));

  // Acts first, so a route can borrow the words and the door of the act that calls it.
  const actsByRoute = new Map<string, AdminAct[]>();
  for (const a of ADMIN_ACTS) {
    if (!a.route) continue;
    const k = `${a.route.method} ${a.route.path}`;
    if (!actsByRoute.has(k)) actsByRoute.set(k, []);
    actsByRoute.get(k)!.push(a);
  }

  for (const a of ADMIN_ACTS) {
    const routeKey = a.route ? `${a.route.method} ${a.route.path}` : null;
    const module = actModule(a);
    const relations: Rel[] = [];
    if (routeKey && routeKeys.has(routeKey)) relations.push({ rel: "calls", to: `route:${routeKey}` });
    const href = actHref(a);
    const page = pageOf(pagePatterns, href);
    if (page) relations.push({ rel: "lives-on", to: page });
    if (module) relations.push({ rel: "needs-module", to: `module:${module}` });
    if (CAPS.has(a.power)) relations.push({ rel: "asks-power", to: `power:${a.power}` });
    if (a.holder) relations.push({ rel: "holder-passes", to: `power:${a.holder}` });
    if (a.id.startsWith("dial.")) relations.push({ rel: "changes", to: `setting:dial.${a.id.slice(5)}` });
    if (a.id.startsWith("key.")) relations.push({ rel: "changes", to: `setting:key.${a.id.slice(4)}` });
    const consequence = actConsequence(a);
    items.push({
      id: `act:${a.id}`,
      kind: "act",
      title: a.title,
      catalogDescription: a.help,
      catalogFile: "shared/adminActs.ts",
      synonyms: [...(a.synonyms ?? [])],
      findAt: href,
      who: { door: a.power, ...(a.holder ? { holder: a.holder } : {}), ...(module ? { module } : {}), readFrom: "the act's own power (shared/adminActs.ts)" },
      agent: agentOf(a),
      relations,
      source: "shared/adminActs.ts",
      status: a.partial ? "partial" : "live",
      place: a.place,
      facts: { actKind: a.kind, ...(a.route ? { route: `${a.route.method} ${a.route.path}`, ...(a.route.params ? { params: a.route.params } : {}) } : {}), ...(a.fields?.length ? { fields: a.fields.map((f) => f.key) } : {}), ...(consequence ? { consequence } : {}), ...(a.parity?.length ? { parity: a.parity } : {}) },
    });
  }

  for (const r of routes) {
    const nodes = fold(r.nodes[0], r.p);
    const s = said(nodes, r.p, subjectSet);
    const acts = actsByRoute.get(r.key) ?? [];
    const first = acts[0];
    const holder = ROUTE_POWERS[r.key];
    const door: Who = first
      ? { door: first.power, ...(first.holder ? { holder: first.holder } : {}), readFrom: `the act ${first.id}` }
      : s.powers.size
        ? { door: [...s.powers][0], powers: [...s.powers].sort(), readFrom: "the handler's text" }
        : { door: s.founder ? "founder" : s.admin ? "admin" : s.signedIn ? "signed-in" : "not read", readFrom: "the handler's text" };
    if (holder) door.holder = holder;
    const mod = [...s.modules][0];
    if (mod) door.module = mod;
    const shape = norm(r.path);
    const callers = [...(client.get(shape.startsWith("/api/") ? shape.slice(4) : shape) ?? [])].sort();
    const relations: Rel[] = [...saidRelations(s)];
    if (holder) relations.push({ rel: "holder-passes", to: `power:${holder}` });
    items.push({
      id: `route:${r.key}`,
      kind: "route",
      // No act: the hand words' title, if they give one, else the id.
      title: first ? first.title : "",
      // A route has words of its own only through an act that calls it. A dial's and a key's shared door is described
      // by the door, not by whichever dial happens to be first.
      ...(acts.length === 1 && first ? { catalogDescription: first.help, catalogFile: "shared/adminActs.ts" } : {}),
      who: door,
      ...(matrix.get(r.key) ? { measured: matrix.get(r.key) } : {}),
      agent: agentOf({ route: { method: r.method as NonNullable<AdminAct["route"]>["method"], path: r.path } }),
      ...routeValue(r.key, nodes, r.p),
      relations,
      source: r.file,
      status: "live",
      facts: { method: r.method, path: r.path, ...(acts.length ? { acts: acts.map((a) => `act:${a.id}`) } : {}), ...(callers.length ? { calledFrom: callers.slice(0, 8) } : {}) },
    });
  }

  tick("routes assembled");
  for (const m of MODULES) {
    const relations: Rel[] = [
      ...(m.requires ?? []).filter((d) => MODULE_IDS.has(d)).map((d): Rel => ({ rel: "depends-on", to: `module:${d}` })),
      ...(m.guild ?? []).map((g): Rel => ({ rel: "needs-step", to: `step:seed.${g}` })),
      ...(m.setupNeeds ?? []).map((n): Rel => ({ rel: "needs-step", to: `step:need.${m.id}.${n.id}` })),
    ];
    items.push({
      id: `module:${m.id}`,
      kind: "module",
      title: m.name,
      catalogDescription: m.description,
      catalogFile: "shared/modules.ts",
      findAt: `/modules/${m.id}`,
      relations,
      source: "shared/modules.ts",
      status: "live",
      facts: { core: !!m.core, tier: m.tier, dataClass: m.dataClass, ...(m.group ? { group: m.group } : {}), ...(m.vendor ? { vendor: (m.vendor as { name?: string }).name ?? true } : {}) },
    });
    for (const n of m.setupNeeds ?? []) {
      items.push({
        id: `step:need.${m.id}.${n.id}`,
        kind: "step",
        title: n.title,
        catalogDescription: n.title,
        catalogFile: "shared/modules.ts",
        findAt: n.fixAt,
        relations: [{ rel: "needs-module", to: `module:${m.id}` }, ...(pageOf(pagePatterns, n.fixAt) ? [{ rel: "done-at" as const, to: pageOf(pagePatterns, n.fixAt)! }] : [])],
        source: "shared/modules.ts",
        facts: { source: "module need", kind: n.kind, ref: n.ref, scope: n.scope, phase: n.phase, need: n.need },
      });
    }
  }

  const powersByCap = new Map(POWERS.map((p) => [p.capability as string, p]));
  const routesByPath = new Map<string, string[]>();
  for (const r of routes) {
    if (!routesByPath.has(r.path)) routesByPath.set(r.path, []);
    routesByPath.get(r.path)!.push(`route:${r.key}`);
  }
  for (const c of ALL_CAPABILITIES) {
    const entry = powersByCap.get(c);
    const relations: Rel[] = (entry?.routes ?? []).flatMap((pth) => (routesByPath.get(pth) ?? []).map((to): Rel => ({ rel: "opens", to })));
    items.push({
      id: `power:${c}`,
      kind: "power",
      title: CAPABILITY_LABELS[c],
      catalogDescription: CAPABILITY_CONSEQUENCE[c],
      catalogFile: "shared/draftKinds.ts",
      relations,
      source: "shared/capabilities.ts",
      facts: { transferable: TRANSFERABLE[c], deniable: DENIABLE[c], badgeGrantable: BADGE_GRANTABLE[c], ...(entry ? { surface: entry.surface, registryTitle: entry.title } : {}) },
    });
  }

  const dialAct = new Map(ADMIN_ACTS.filter((a) => a.id.startsWith("dial.")).map((a) => [a.id.slice(5), a]));
  for (const v of VARIABLES) {
    const act = dialAct.get(v.key);
    items.push({
      id: `setting:dial.${v.key}`,
      kind: "setting",
      title: v.label || v.key,
      catalogDescription: v.description,
      catalogFile: "shared/gameVariables.ts",
      ...(act ? { findAt: actHref(act), agent: agentOf(act) } : {}),
      who: { door: "dial.set", readFrom: "the one dial door (server/lib/dialWrite.ts)" },
      relations: [],
      source: "shared/gameVariables.ts",
      facts: { plane: "dial", category: v.category, type: v.type, ...(v.unit ? { unit: v.unit } : {}), default: v.default, ...(v.min !== undefined ? { min: v.min } : {}), ...(v.max !== undefined ? { max: v.max } : {}), ...(v.ring ? { ring: v.ring } : {}), ...(v.criticality ? { criticality: v.criticality } : {}), ...(v.applyTiming ? { applyTiming: v.applyTiming } : {}) },
    });
  }

  const keyAct = new Map(ADMIN_ACTS.filter((a) => a.id.startsWith("key.")).map((a) => [a.id.slice(4), a]));
  const slotsSeen = new Set<string>();
  for (const seed of SEEDS) {
    const slots = seed.handles.flatMap((h) => (h.store === "village-secret" ? [h.slot] : []));
    items.push({
      id: `step:seed.${seed.id}`,
      kind: "step",
      title: seed.title,
      catalogDescription: seed.consequence,
      catalogFile: "shared/guilds.ts",
      relations: slots.map((s): Rel => ({ rel: "fills", to: `setting:key.${s}` })),
      source: "shared/guilds.ts",
      facts: { source: "setup seed", seedKind: seed.kind, provider: seed.provider.name, need: seed.need, risk: seed.risk, lifespan: seed.lifespan, ...(seed.byHand ? { byHand: true } : {}) },
    });
    for (const slot of slots) {
      if (slotsSeen.has(slot)) continue;
      slotsSeen.add(slot);
      const act = keyAct.get(slot);
      items.push({
        id: `setting:key.${slot}`,
        kind: "setting",
        title: act?.title ?? slot.replace(/_/g, " "),
        catalogDescription: seed.consequence,
        catalogFile: "shared/guilds.ts",
        ...(act ? { findAt: actHref(act), agent: agentOf(act) } : {}),
        who: { door: "admin", holder: "operator.secrets", readFrom: "the sealed-key door (server/lib/secrets.ts)" },
        relations: [],
        source: "shared/guilds.ts",
        facts: { plane: "sealed key", slot, note: "Write-only. A read is masked; the registry never holds a value." },
      });
    }
  }

  // Documents and module configuration: named by literal in the server.
  const docs = new Map<string, Set<string>>();
  const moduleConfigs = new Map<string, Set<string>>();
  for (const f of SERVER_FILES()) {
    const p = parse(f);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const name = calleeName(n);
        if (name === "dbDocument" && n.arguments[1]) {
          const v = stringOf(n.arguments[1], p);
          if (v) (docs.get(v) ?? docs.set(v, new Set()).get(v)!).add(p.file);
        }
        if (name === "moduleConfig" && n.arguments[0]) {
          const v = stringOf(n.arguments[0], p);
          if (v && MODULE_IDS.has(v)) (moduleConfigs.get(v) ?? moduleConfigs.set(v, new Set()).get(v)!).add(p.file);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(p.sf);
  }
  for (const [name, files] of docs) {
    items.push({ id: `setting:doc.${name}`, kind: "setting", title: name, relations: [], source: [...files].sort()[0], facts: { plane: "document", readBy: [...files].sort() } });
  }
  for (const [id, files] of moduleConfigs) {
    items.push({ id: `setting:module.${id}`, kind: "setting", title: `${MODULES.find((m) => m.id === id)?.name ?? id}: its own configuration`, relations: [{ rel: "needs-module", to: `module:${id}` }], source: [...files].sort()[0], facts: { plane: "module config", readBy: [...files].sort() } });
  }

  for (const [type, kind] of Object.entries(NOTIFICATION_KINDS)) {
    const words = NOTIFICATION_KIND_WORDS[type];
    items.push({
      id: `notice:${type}`,
      kind: "notice",
      title: type.replace(/_/g, " "),
      catalogDescription: words?.blurb,
      catalogFile: "shared/notificationKindWords.ts",
      relations: [],
      source: "shared/notificationKinds.ts",
      facts: { group: kind.group, celebrate: kind.celebrate, ...(kind.waits ? { waitsOnYou: true } : {}), ...(kind.wordsInAppOnly ? { inAppOnly: true } : {}) },
    });
  }

  for (const [subject, where] of subjects) {
    const floors = SUBJECT_THRESHOLDS[subject];
    const keys = SUBJECT_SETTING_KEYS[subject];
    const relations: Rel[] = keys ? [keys.unity, keys.quorum].filter((k) => DIAL_KEYS.has(k)).map((k): Rel => ({ rel: "reads-setting", to: `setting:dial.${k}` })) : [];
    items.push({
      id: `vote:${subject}`,
      kind: "vote",
      title: subject.replace(/_/g, " "),
      relations,
      source: where,
      facts: { ...(KIND_FOR_SUBJECT[subject] ? { governanceKind: KIND_FOR_SUBJECT[subject] } : {}), ...(floors ? { floors } : {}) },
    });
  }

  tick("before jobs");
  for (const j of readJobs(unread)) {
    const nodes = fold(j.nodes[0], j.p);
    const s = said(nodes, j.p, subjectSet);
    const mv = movesValue(nodes, j.p);
    const value: ValueFacts | undefined = mv === "yes" ? { from: "the registry's scan of the job's code (shared/valueRoutes.ts covers routes only)", moves: true, chain: valueChain(nodes).join(" > ") } : undefined;
    items.push({ id: `job:${j.name}`, kind: "job", title: j.name, movesValue: mv, ...(value ? { value } : {}), relations: saidRelations(s), source: j.file, facts: { every: j.every } });
  }

  for (const t of MCP_TOOLS) {
    const relations: Rel[] = (t.routes ?? []).flatMap((r) => (routeKeys.has(r) ? [{ rel: "calls" as const, to: `route:${r}` }] : []));
    items.push({ id: `tool:${t.name}`, kind: "tool", title: t.title, catalogDescription: t.description, catalogFile: "server/lib/agentMcp.ts", relations, source: "server/lib/agentMcp.ts", facts: { scope: t.scope, toolKind: t.kind, ...(t.destructive ? { destructive: true } : {}), ...(t.writesAtOnce ? { writesAtOnce: true } : {}), routes: t.routes } });
  }

  for (const req of LAUNCH_REQUIREMENTS) {
    const page = pageOf(pagePatterns, req.fixAt);
    items.push({
      id: `requirement:${req.id}`,
      kind: "requirement",
      title: req.title,
      catalogDescription: req.why,
      catalogFile: "shared/launchRequirements.ts",
      findAt: req.fixAt,
      relations: page ? [{ rel: "done-at", to: page }] : [],
      source: "shared/launchRequirements.ts",
      facts: { group: req.group, severity: req.severity, provedBy: req.checkKey, fixLabel: req.fixLabel },
    });
  }

  const findByPath = new Map(FIND_PAGES.map((p) => [p.path, p]));
  for (const pg of pages) {
    const find = findByPath.get(pg.pattern);
    const title = find?.title ?? PAGE_TITLES[pg.pattern] ?? EXACT_TITLES[pg.pattern] ?? pg.pattern;
    const relations: Rel[] = [];
    if (find?.module && MODULE_IDS.has(find.module)) relations.push({ rel: "needs-module", to: `module:${find.module}` });
    for (const c of find?.anyOf ?? []) relations.push({ rel: "asks-power", to: `power:${c}` });
    items.push({
      id: `page:${pg.pattern}`,
      kind: "page",
      title,
      ...(find?.help ? { catalogDescription: find.help, catalogFile: "shared/findPages.ts" } : {}),
      ...(find?.synonyms?.length ? { synonyms: [...find.synonyms] } : {}),
      findAt: pg.pattern,
      ...(find ? { who: { door: find.audience, ...(find.module ? { module: find.module } : {}), readFrom: "the find table (shared/findPages.ts)" } } : {}),
      relations,
      source: "client/src/App.tsx",
    });
  }

  tick("all read");
  const counts: Record<string, number> = {};
  for (const it of items) counts[it.kind] = (counts[it.kind] ?? 0) + 1;
  counts["route under /api/"] = routes.filter((r) => r.path.startsWith("/api/")).length;
  counts["admin tab"] = ADMIN_TABS.length;

  return {
    items,
    unread,
    counts,
    valueProblems: valueProblems(SCANNED, VALUE_TABLES),
    notYetSources: [
      { source: "the road lane's requirement view", why: "it places every requirement, seed, module need and wizard field on one of the fourteen stones; until it is on main the launch file lists them by their own groups and there are no stone entries" },
      { source: "the wizard's steps and fields", why: "they are read through the requirement view, which is not on main yet" },
      { source: "the garden scoreboard's inputs", why: "they are on the frame lane's branch; the registry reads the code itself until then" },
      { source: "the frame lane's route homes as acts", why: "the 206 admin functions it found become acts when that import lands, and their routes then take the acts' words" },
      { source: "the brand identity fields", why: "shared/gameConfig.ts holds them as one nested object with no list a reader can walk yet" },
    ],
  };
}

export const KIND_ORDER: readonly Kind[] = ["module", "page", "route", "setting", "power", "act", "notice", "vote", "job", "tool", "rule", "stone", "requirement", "step"];
