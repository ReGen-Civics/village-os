import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { refusalWords, refuse, refuseWith } from "./refuse";

/**
 * THE REFUSAL REWRITE VERIFIER (phase 2b of the no-hard-coded-English effort).
 *
 * The codemod (scripts/i18n-refuse-codemod.mjs) turns `res.status(N).json({ error: "English" })` into `refuse(res, N, code, ...)`,
 * a library's `{ ok: false, error: "English" }` into `{ ok: false, ...refusalWords(...) }` and a handed-on `json({ error: r.error })`
 * into `refuseWith(res, N, r)`. The promise is that the status and every field other than `error` stay as they were, `error` stays
 * the same sentence, and only `code` (and `values`) are added. This test CHECKS the promise instead of trusting the tool, with an
 * instrument that does not share the codemod's reading of the source:
 *
 *   1. It parses the OLD file (the merge base with origin/main) and the NEW file and walks the two syntax trees side by side. Every
 *      place where the trees stop matching is a "unit"; a unit that is not one of the four recognised rewrites (the call, the
 *      outcome object, the handed-on refusal, the helper import) FAILS the file, so a hand edit or a changed line cannot hide.
 *   2. Each unit is checked twice. STATICALLY, the status expression of a call must be the very same text before and after (a
 *      ternary status is proven by its text, because no one evaluation could take both branches). DYNAMICALLY, both expressions
 *      are evaluated with the real helpers from ./refuse against a fake `res`, every name they do not define bound to a recording
 *      stand-in that prints as its own path (so `Only ${n} left` and `Only {n} left` filled from { n } both come out "Only n left"),
 *      and the status and body are compared: the new body is the old body plus `code` (and `values`) and nothing else.
 *
 * The first describe proves the verifier can go red (a changed status, a dropped field, a changed sentence, swapped values, a
 * handed-on refusal of another variable, an unknown import). The second runs it over `git diff` of this branch against the merge
 * base with origin/main: it is skipped where origin/main is not available (a shallow checkout) and always runs in a lane's worktree.
 */

// --- the evaluation: free names are stand-ins that print as their path -------------------------------------------------

const PATH = Symbol("path");
function stand(pathName: string): any {
  const target = function () {};
  const proxy: any = new Proxy(target, {
    get(_t, prop) {
      if (prop === PATH) return pathName;
      if (prop === Symbol.toPrimitive) return () => pathName;
      if (prop === "toString" || prop === "valueOf" || prop === "toJSON") return () => pathName;
      if (prop === "then") return undefined;
      if (prop === Symbol.iterator) return function* () {};
      if (typeof prop === "symbol") return undefined;
      return stand(`${pathName}.${prop}`);
    },
    apply(_t, _this, args) {
      return stand(`${pathName}(${args.map((a) => String(a)).join(",")})`);
    },
    has: () => true,
  });
  return proxy;
}

/** What a value comes to once stand-ins are replaced by their path, so two results can be compared. */
function plain(v: unknown): unknown {
  if (typeof v === "function" && (v as any)[PATH] !== undefined) return `<${(v as any)[PATH]}>`;
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

const REAL: Record<string, unknown> = { undefined, NaN, Infinity, Object, Array, JSON, Math, Number, String, Boolean, Date, Error, Promise, Set, Map, RegExp, Symbol, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, refuse, refusalWords, refuseWith };
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<unknown>;

interface Sent {
  status?: unknown;
  body?: unknown;
  /** Each header set on the way, in order: "name=value". */
  headers?: string[];
}

function fakeRes(sent: Sent) {
  const res: any = {
    status(n: unknown) {
      sent.status = n;
      return res;
    },
    set(name: unknown, value: unknown) {
      (sent.headers ??= []).push(`${String(name)}=${String(value)}`);
      return res;
    },
    json(b: unknown) {
      sent.body = b;
      return res;
    },
  };
  return res;
}

/** Evaluate an expression with `res` a recorder, `bound` names given, and every other free name a stand-in. */
async function evaluate(expression: string, bound: Record<string, unknown>): Promise<unknown> {
  const scope = new Proxy(
    {},
    {
      has: (_t, name) => typeof name === "string",
      get: (_t, name) => {
        if (typeof name !== "string") return undefined;
        if (name in bound) return bound[name];
        if (name in REAL) return REAL[name];
        return stand(name);
      },
    },
  );
  const js = ts.transpileModule(`(${expression});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.trim().replace(/;$/, "");
  const fn = new AsyncFunction("__scope", `with (__scope) { return ${js}; }`);
  return fn(scope);
}

// --- the syntax trees ------------------------------------------------------------------------------------------------------

function parse(text: string, name: string): ts.SourceFile {
  return ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function kids(n: ts.Node): ts.Node[] {
  const out: ts.Node[] = [];
  ts.forEachChild(n, (c) => {
    out.push(c);
  });
  return out;
}

interface Unit {
  before: ts.Node;
  after: ts.Node;
  line: number;
}

/** Walk two trees together. A node whose children stop matching is a unit; false means these two nodes themselves differ. */
function align(a: ts.Node, b: ts.Node, units: Unit[], problems: string[], where: string): boolean {
  // The ternary shape: a `X.status(S).json({ error: c ? ... })` that became a ternary of calls is a unit by itself.
  if (ts.isCallExpression(a) && statusJson(a) && ts.isExpression(b) && ts.isConditionalExpression(unparen(b))) {
    units.push({ before: a, after: b, line: a.getSourceFile().getLineAndCharacterOfPosition(a.getStart()).line + 1 });
    return true;
  }
  // The bare-call shape: an object that held only `error` became `refusalWords(code, words)`, which is the same object with `code` added.
  if (ts.isObjectLiteralExpression(a) && ts.isCallExpression(b) && b.expression.getText() === "refusalWords") {
    units.push({ before: a, after: b, line: a.getSourceFile().getLineAndCharacterOfPosition(a.getStart()).line + 1 });
    return true;
  }
  if (a.kind !== b.kind) return false;
  let ca = kids(a);
  let cb = kids(b);
  if (ts.isSourceFile(a) || ts.isBlock(a) || ts.isModuleBlock(a) || ts.isCaseClause(a)) {
    // A new import of the helper is a new statement; it is checked on its own below.
    const added = (n: ts.Node) => ts.isImportDeclaration(n) && /(?:^|\/)refuse$/.test((n.moduleSpecifier as ts.StringLiteral).text);
    if (cb.length > ca.length) {
      const oldImports = new Set(ca.filter(ts.isImportDeclaration).map((n) => (n.moduleSpecifier as ts.StringLiteral).text));
      cb = cb.filter((n) => !(added(n) && !oldImports.has(((n as ts.ImportDeclaration).moduleSpecifier as ts.StringLiteral).text)));
    }
  }
  if (ca.length === 0 && cb.length === 0) return a.getText() === b.getText();
  if (ca.length !== cb.length) {
    // The same kind of node with a different number of parts: this node is where the rewrite happened.
    units.push({ before: a, after: b, line: a.getSourceFile().getLineAndCharacterOfPosition(a.getStart()).line + 1 });
    return true;
  }
  let mismatch = false;
  for (let i = 0; i < ca.length; i++) if (!align(ca[i], cb[i], units, problems, where)) mismatch = true;
  if (mismatch) units.push({ before: a, after: b, line: a.getSourceFile().getLineAndCharacterOfPosition(a.getStart()).line + 1 });
  return true;
}

// --- the four recognised rewrites ------------------------------------------------------------------------------------------

const REFUSE_NAMES = new Set(["refuse", "refusalWords", "refuseWith"]);

/**
 * `X.status(S).json(O)`: the receiver, S, and O. The chain may also carry `.set(...)` calls (a header the answer sends), in any order around
 * `.status(S)`; the receiver the helper takes is then `X.set(...)`, the base with those calls in the order they were written, which is what the
 * codemod writes (`res.status(429).set("Retry-After", "600").json(...)` becomes `refuse(res.set("Retry-After", "600"), 429, ...)`).
 */
function statusJson(n: ts.Node): { recv: string; status: ts.Expression; body: ts.Expression } | null {
  if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== "json" || n.arguments.length !== 1) return null;
  const calls: ts.CallExpression[] = [];
  let base: ts.Expression = n.expression.expression;
  while (ts.isCallExpression(base) && ts.isPropertyAccessExpression(base.expression) && /^(?:status|set)$/.test(base.expression.name.text)) {
    calls.unshift(base);
    base = base.expression.expression;
  }
  const statuses = calls.filter((c) => (c.expression as ts.PropertyAccessExpression).name.text === "status");
  if (statuses.length !== 1 || statuses[0].arguments.length !== 1) return null;
  const sets = calls.filter((c) => (c.expression as ts.PropertyAccessExpression).name.text === "set");
  const recv = base.getText() + sets.map((c) => `.set(${c.arguments.map((a) => a.getText()).join(", ")})`).join("");
  return { recv, status: statuses[0].arguments[0], body: n.arguments[0] };
}

const CODE = /^[a-z]+(\.[a-zA-Z]+)+$/;

async function checkCall(u: Unit): Promise<string[]> {
  const out: string[] = [];
  const old = statusJson(u.before);
  if (!old || !ts.isCallExpression(u.after) || !ts.isIdentifier(u.after.expression)) return ["not a status().json() call turned into a helper call"];
  const helper = u.after.expression.text;
  const args = u.after.arguments;
  if (helper === "refuse") {
    if (args.length < 4 || args.length > 6) return ["refuse(...) with an unexpected number of arguments"];
    if (args[0].getText() !== old.recv) out.push(`receiver changed: ${old.recv} -> ${args[0].getText()}`);
    if (args[1].getText() !== old.status.getText()) out.push(`STATUS CHANGED: ${old.status.getText()} -> ${args[1].getText()}`);
    if (!ts.isStringLiteral(args[2]) || !CODE.test(args[2].text)) out.push("the code is not a literal of the form area.slug");
    if (!ts.isStringLiteral(args[3])) {
      // The English is a constant the call keeps naming (the gate reads it from its declaration): it must be the very expression the old `error` was.
      const was = errorOf(old.body);
      if (was === null || was.getText() !== args[3].getText()) out.push(`the English is ${args[3].getText()} where the old error was ${was?.getText() ?? "not there"}`);
    }
  } else if (helper === "refuseWith") {
    if (args.length < 3 || args.length > 4) return ["refuseWith(res, status, outcome, extra?) takes three or four arguments here"];
    if (args[0].getText() !== old.recv) out.push(`receiver changed: ${old.recv} -> ${args[0].getText()}`);
    if (args[1].getText() !== old.status.getText()) out.push(`STATUS CHANGED: ${old.status.getText()} -> ${args[1].getText()}`);
    // The old body must be `{ error: <carrier>.error, ...others }` for the carrier the new call hands on, and the fourth argument must hold
    // exactly the others, as the same text in the same order (a field of its own named code or values would be overwritten or doubled).
    const b = old.body;
    const props = ts.isObjectLiteralExpression(b) ? [...b.properties] : [];
    const errorProps = props.filter((p) => ts.isPropertyAssignment(p) && p.name.getText() === "error");
    if (errorProps.length !== 1 || (errorProps[0] as ts.PropertyAssignment).initializer.getText() !== `${args[2].getText()}.error`) out.push(`the old body was not { error: ${args[2].getText()}.error, ... }`);
    const others = props.filter((p) => p !== errorProps[0]);
    if (others.some((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && /^(?:code|values)$/.test(p.name.getText()))) out.push("the old body had a code or values field of its own, which the outcome's would replace");
    const carried = args[3] && ts.isObjectLiteralExpression(args[3]) ? args[3].properties.map((p) => p.getText()) : args[3] ? ["(not an object)"] : [];
    if (JSON.stringify(carried) !== JSON.stringify(others.map((p) => p.getText()))) out.push(`the other fields changed: [${others.map((p) => p.getText()).join(" | ")}] -> [${carried.join(" | ")}]`);
    if (out.length) return out;
    // Dynamically: an outcome with no code answers as the old line did; one with a code adds it and nothing else.
    for (const outcome of [{ ok: false, status: 409, error: "Said before" }, { ok: false, status: 409, error: "Said before", code: "a.b", values: { n: 1 } }, { error: undefined }]) {
      const before: Sent = {};
      const after: Sent = {};
      await evaluate(u.before.getText(), { res: fakeRes(before), [args[2].getText()]: outcome });
      await evaluate(u.after.getText(), { res: fakeRes(after), [args[2].getText()]: outcome });
      const expected: Record<string, unknown> = { ...(before.body as object) };
      if ((outcome as { code?: string }).code) Object.assign(expected, { code: (outcome as { code?: string }).code, values: (outcome as { values?: unknown }).values });
      if (JSON.stringify(plain(after.status)) !== JSON.stringify(plain(before.status))) out.push("status differs when evaluated");
      if (JSON.stringify(sortKeys(after.body)) !== JSON.stringify(sortKeys(expected))) out.push(`body differs: ${JSON.stringify(after.body)} vs ${JSON.stringify(expected)}`);
    }
    return out;
  } else return [`unknown helper ${helper}`];
  if (out.length) return out;
  const before: Sent = {};
  const after: Sent = {};
  await evaluate(u.before.getText(), { res: fakeRes(before) });
  await evaluate(u.after.getText(), { res: fakeRes(after) });
  const was = plain(before.body) as Record<string, unknown>;
  const now = { ...(plain(after.body) as Record<string, unknown>) };
  if (JSON.stringify(plain(after.status)) !== JSON.stringify(plain(before.status))) out.push(`status differs when evaluated: ${JSON.stringify(plain(before.status))} vs ${JSON.stringify(plain(after.status))}`);
  if (JSON.stringify(after.headers ?? []) !== JSON.stringify(before.headers ?? [])) out.push(`HEADERS DIFFER: ${JSON.stringify(before.headers ?? [])} vs ${JSON.stringify(after.headers ?? [])}`);
  const code = now.code;
  const values = now.values;
  delete now.code;
  delete now.values;
  if (typeof code !== "string") out.push("no code in the body");
  if (JSON.stringify(sortKeys(now)) !== JSON.stringify(sortKeys(was))) out.push(`BODY DIFFERS (without code and values): ${JSON.stringify(now)} vs ${JSON.stringify(was)}`);
  const english = ts.isStringLiteral(args[3]) ? args[3].text : "";
  const names = [...english.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  const given = values && typeof values === "object" ? Object.keys(values as object).sort() : [];
  if (JSON.stringify([...new Set(names)]) !== JSON.stringify(given)) out.push(`the {names} of the sentence (${names.join(",")}) are not the values given (${given.join(",")})`);
  return out;
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)]));
  return v;
}

const unparen = (e: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(e) ? unparen(e.expression) : e);

/** The `error` initializer of an object literal, or null. */
function errorOf(body: ts.Expression): ts.Expression | null {
  if (!ts.isObjectLiteralExpression(body)) return null;
  const p = body.properties.find((x) => ts.isPropertyAssignment(x) && x.name.getText() === "error");
  return p && ts.isPropertyAssignment(p) ? p.initializer : null;
}

/** The names a call hands over in its `values` argument, when that is an object literal (or absent): null when it is something else. */
function valueNames(arg: ts.Expression | undefined): string[] | null {
  if (arg === undefined || arg.getText() === "undefined") return [];
  if (!ts.isObjectLiteralExpression(arg)) return null;
  return arg.properties.map((p) => (ts.isShorthandPropertyAssignment(p) || ts.isPropertyAssignment(p) ? p.name.getText() : "?")).sort();
}

/**
 * THE TERNARY SHAPE. `X.status(S).json({ error: c ? "A" : "B", ...rest })` became `c ? refuse(X, S, "a.a", "A", ...) : refuse(X, S, "a.b", "B", ...)`.
 * Statically: the two trees have the same shape and the same condition text at each node, every leaf is a `refuse` call whose receiver and status
 * are the old ones' text, whose code is area.slug, whose English is either a literal or the very expression the old branch was, and whose
 * `values` names are the {names} of its sentence. Dynamically: with each condition replaced by true or false, in every combination, the old
 * call and the new expression are evaluated against a recorder, and the status, the headers and the body (without code and values) must match.
 */
async function checkTernary(u: Unit): Promise<string[]> {
  const old = statusJson(u.before);
  if (!old || !ts.isExpression(u.after)) return ["not a status().json() call turned into a ternary"];
  const now = unparen(u.after as ts.Expression);
  const wasError = errorOf(old.body);
  if (!wasError || !ts.isConditionalExpression(unparen(wasError)) || !ts.isConditionalExpression(now)) return ["the ternary shape needs a ternary `error` before and a ternary of calls after"];
  const out: string[] = [];
  const oldConds: ts.Expression[] = [];
  const newConds: ts.Expression[] = [];
  const walk = (o: ts.Expression, n: ts.Expression): void => {
    const a = unparen(o);
    const b = unparen(n);
    if (ts.isConditionalExpression(a)) {
      if (!ts.isConditionalExpression(b)) return void out.push(`a ternary branch of the old error is not a ternary after: ${b.getText().slice(0, 60)}`);
      if (a.condition.getText() !== b.condition.getText()) out.push(`CONDITION CHANGED: ${a.condition.getText()} -> ${b.condition.getText()}`);
      oldConds.push(a.condition);
      newConds.push(b.condition);
      walk(a.whenTrue, b.whenTrue);
      walk(a.whenFalse, b.whenFalse);
      return;
    }
    if (!ts.isCallExpression(b) || !ts.isIdentifier(b.expression) || b.expression.text !== "refuse") return void out.push(`a branch is not a refuse(...) call: ${b.getText().slice(0, 60)}`);
    const args = b.arguments;
    if (args.length < 4 || args.length > 6) return void out.push("refuse(...) with an unexpected number of arguments");
    if (args[0].getText() !== old.recv) out.push(`receiver changed: ${old.recv} -> ${args[0].getText()}`);
    if (args[1].getText() !== old.status.getText()) out.push(`STATUS CHANGED: ${old.status.getText()} -> ${args[1].getText()}`);
    if (!ts.isStringLiteral(args[2]) || !CODE.test(args[2].text)) out.push("the code is not a literal of the form area.slug");
    if (ts.isStringLiteral(args[3])) {
      const names = [...new Set([...args[3].text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
      const given = valueNames(args[4]);
      if (given === null || JSON.stringify(names) !== JSON.stringify(given)) out.push(`the {names} of the sentence (${names.join(",")}) are not the values given (${given?.join(",") ?? "not an object"})`);
    } else if (args[3].getText() !== a.getText()) out.push(`the English is ${args[3].getText()} where the old branch was ${a.getText()}`);
  };
  walk(wasError, now);
  if (out.length) return out;
  if (oldConds.length > 6) return ["more than six conditions in one ternary: split it"];
  const withConditions = (node: ts.Node, conds: ts.Expression[], truth: boolean[]): string => {
    let text = node.getText();
    const base = node.getStart();
    const cuts = conds.map((c, i) => ({ from: c.getStart() - base, to: c.getEnd() - base, to_: String(truth[i]) })).sort((x, y) => y.from - x.from);
    for (const c of cuts) text = text.slice(0, c.from) + c.to_ + text.slice(c.to);
    return text;
  };
  for (let mask = 0; mask < 1 << oldConds.length; mask++) {
    const truth = oldConds.map((_, i) => Boolean(mask & (1 << i)));
    const before: Sent = {};
    const after: Sent = {};
    await evaluate(withConditions(u.before, oldConds, truth), { res: fakeRes(before) });
    await evaluate(withConditions(now, newConds, truth), { res: fakeRes(after) });
    const was = plain(before.body) as Record<string, unknown>;
    const got = { ...(plain(after.body) as Record<string, unknown>) };
    const code = got.code;
    delete got.code;
    delete got.values;
    const at = `(conditions ${truth.join(",")})`;
    if (JSON.stringify(plain(after.status)) !== JSON.stringify(plain(before.status))) out.push(`status differs when evaluated ${at}`);
    if (JSON.stringify(after.headers ?? []) !== JSON.stringify(before.headers ?? [])) out.push(`HEADERS DIFFER ${at}`);
    if (typeof code !== "string") out.push(`no code in the body ${at}`);
    if (JSON.stringify(sortKeys(got)) !== JSON.stringify(sortKeys(was))) out.push(`BODY DIFFERS ${at} (without code and values): ${JSON.stringify(got)} vs ${JSON.stringify(was)}`);
  }
  return [...new Set(out)];
}

async function checkObject(u: Unit): Promise<string[]> {
  if (ts.isObjectLiteralExpression(u.before) && ts.isCallExpression(u.after)) {
    // `{ error: X }` -> `refusalWords(code, X)`: only when `error` was all the object held; then it is checked as `{ ...refusalWords(code, X) }`.
    const others = u.before.properties.filter((p) => !(ts.isPropertyAssignment(p) && p.name.getText() === "error"));
    if (others.length) return [`the old object held other fields than error, which a bare refusalWords(...) would drop: ${others.map((p) => p.getText()).join(" | ")}`];
    const synthetic = ts.createSourceFile("bare.ts", `({ ...${u.after.getText()} })`, ts.ScriptTarget.Latest, true).statements[0] as ts.ExpressionStatement;
    const object = (synthetic.expression as ts.ParenthesizedExpression).expression as ts.ObjectLiteralExpression;
    return checkObject({ before: u.before, after: object, line: u.line });
  }
  if (!ts.isObjectLiteralExpression(u.before) || !ts.isObjectLiteralExpression(u.after)) return ["not an object turned into an object"];
  const out: string[] = [];
  const spreads = u.after.properties.filter((p): p is ts.SpreadAssignment => ts.isSpreadAssignment(p) && ts.isCallExpression(p.expression) && p.expression.expression.getText() === "refusalWords");
  if (spreads.length !== 1) return ["the new object does not carry exactly one ...refusalWords(...)"];
  const code = (spreads[0].expression as ts.CallExpression).arguments[0];
  if (!ts.isStringLiteral(code) || !CODE.test(code.text)) out.push("the code is not a literal of the form area.slug");
  const englishArg = (spreads[0].expression as ts.CallExpression).arguments[1];
  if (englishArg && !ts.isStringLiteral(englishArg)) {
    // A constant the outcome keeps naming: the very expression the old `error` was.
    const wasError = errorOf(u.before);
    if (!wasError || wasError.getText() !== englishArg.getText()) out.push(`the English is ${englishArg.getText()} where the old error was ${wasError?.getText() ?? "not there"}`);
  }
  // Every other property is the same text, in the same order, as before.
  const rest = (o: ts.ObjectLiteralExpression, skip: (p: ts.ObjectLiteralElementLike) => boolean) => o.properties.filter((p) => !skip(p)).map((p) => p.getText());
  const was = rest(u.before, (p) => ts.isPropertyAssignment(p) && p.name.getText() === "error");
  const now = rest(u.after, (p) => p === spreads[0]);
  if (JSON.stringify(was) !== JSON.stringify(now)) out.push(`the other properties changed: [${was.join(" | ")}] -> [${now.join(" | ")}]`);
  const before = (await evaluate(u.before.getText(), {})) as Record<string, unknown>;
  const after = { ...((await evaluate(u.after.getText(), {})) as Record<string, unknown>) };
  const values = after.values;
  delete after.code;
  delete after.values;
  if (JSON.stringify(sortKeys(plain(after))) !== JSON.stringify(sortKeys(plain(before)))) out.push(`OUTCOME DIFFERS (without code and values): ${JSON.stringify(plain(after))} vs ${JSON.stringify(plain(before))}`);
  void values;
  return out;
}

function checkImport(u: Unit): string[] {
  // The unit is the `{ a, b }` of an import that already named the helper, and only a refusal helper may join it.
  if (!ts.isNamedImports(u.before) || !ts.isNamedImports(u.after)) return ["not an import list"];
  const module = (n: ts.Node) => ((n.parent.parent as ts.ImportDeclaration).moduleSpecifier as ts.StringLiteral).text;
  if (!/(?:^|\/)refuse$/.test(module(u.before))) return [`an import of ${module(u.before)} changed`];
  const before = u.before.elements.map((e) => e.getText());
  const after = u.after.elements.map((e) => e.getText());
  const out: string[] = [];
  if (module(u.before) !== module(u.after)) out.push("the import's module changed");
  for (const n of before) if (!after.includes(n)) out.push(`the import lost ${n}`);
  for (const n of after) if (!before.includes(n) && !REFUSE_NAMES.has(n)) out.push(`the import gained ${n}, which is not a refusal helper`);
  return out;
}

/** A file that names none of the helpers cannot have had a refusal rewritten (every rewrite adds one): a version bump in it is somebody else's change. */
export function mentionsRefusalHelper(text: string): boolean {
  return /\b(?:refuse|refusalWords|refuseWith)\b/.test(text);
}

export interface Verdict {
  problems: string[];
  checked: { call: number; handedOn: number; outcome: number; ternary: number; import: number; newImport: number };
}

/** Verify one file's rewrite: the text before and the text after. */
export async function verifyRewrite(before: string, after: string, name: string): Promise<Verdict> {
  const a = parse(before.replace(/\r\n/g, "\n"), name);
  const b = parse(after.replace(/\r\n/g, "\n"), name);
  const units: Unit[] = [];
  const problems: string[] = [];
  const checked = { call: 0, handedOn: 0, outcome: 0, ternary: 0, import: 0, newImport: 0 };
  if (!align(a, b, units, problems, name)) problems.push(`${name}: the two files do not line up at all`);
  // A new import of the helper where there was none.
  const hadImport = a.statements.some((s) => ts.isImportDeclaration(s) && /(?:^|\/)refuse$/.test((s.moduleSpecifier as ts.StringLiteral).text));
  for (const s of b.statements) {
    if (ts.isImportDeclaration(s) && /(?:^|\/)refuse$/.test((s.moduleSpecifier as ts.StringLiteral).text) && !hadImport) {
      checked.newImport++;
      const bad = ((s.importClause?.namedBindings as ts.NamedImports | undefined)?.elements ?? []).filter((e) => !REFUSE_NAMES.has(e.getText()));
      for (const e of bad) problems.push(`${name}: a new import brings ${e.getText()}, which is not a refusal helper`);
    }
  }
  for (const u of units) {
    const at = `${name}:${u.line}`;
    let found: string[];
    if (ts.isNamedImports(u.before)) {
      checked.import++;
      found = checkImport(u);
    } else if (ts.isObjectLiteralExpression(u.before)) {
      checked.outcome++;
      found = await checkObject(u);
    } else if (ts.isCallExpression(u.before) && ts.isExpression(u.after) && ts.isConditionalExpression(unparen(u.after))) {
      checked.ternary++;
      found = await checkTernary(u);
    } else if (ts.isCallExpression(u.before) && ts.isCallExpression(u.after) && ts.isIdentifier(u.after.expression) && u.after.expression.text === "refuseWith") {
      checked.handedOn++;
      found = await checkCall(u);
    } else if (ts.isCallExpression(u.before)) {
      checked.call++;
      found = await checkCall(u);
    } else found = [`a change that is not one of the four recognised rewrites (${ts.SyntaxKind[u.before.kind]}): ${u.before.getText().slice(0, 80)} -> ${u.after.getText().slice(0, 80)}`];
    for (const f of found) problems.push(`${at}: ${f}`);
  }
  return { problems, checked };
}

// --- the verifier can go red --------------------------------------------------------------------------------------------

const HEAD = `import { refuse } from "./lib/refuse";\n`;
const OLD_CALL = `export const f = (res: any, n: number, cash: any) => {\n  if (!cash.ok) return res.status(409).json({ error: \`Only \${n} left of \${cash.slug}\`, field: "amount" });\n};\n`;
const NEW_CALL = (status: string, body: string) => `${HEAD}export const f = (res: any, n: number, cash: any) => {\n  if (!cash.ok) return refuse(res, ${status}, ${body});\n};\n`;
const GOOD = `"cash.onlyLeft", "Only {n} left of {slug}", { n, slug: cash.slug }, { field: "amount" }`;

describe("the verifier can go red, and stays quiet on a faithful rewrite", () => {
  it("passes the faithful rewrite of a call with values and an extra field", async () => {
    const v = await verifyRewrite(`import fs from "node:fs";\n${OLD_CALL}`, `import fs from "node:fs";\n${NEW_CALL("409", GOOD)}`, "x.ts");
    expect(v.problems).toEqual([]);
    expect(v.checked.call).toBe(1);
    expect(v.checked.newImport).toBe(1);
  });

  it("FAILS a changed status", async () => {
    const v = await verifyRewrite(OLD_CALL, NEW_CALL("400", GOOD), "x.ts");
    expect(v.problems.join("\n")).toMatch(/STATUS CHANGED: 409 -> 400/);
  });

  it("FAILS a dropped field and a changed one", async () => {
    const dropped = await verifyRewrite(OLD_CALL, NEW_CALL("409", `"cash.onlyLeft", "Only {n} left of {slug}", { n, slug: cash.slug }`), "x.ts");
    expect(dropped.problems.join("\n")).toMatch(/BODY DIFFERS/);
    const changed = await verifyRewrite(OLD_CALL, NEW_CALL("409", `"cash.onlyLeft", "Only {n} left of {slug}", { n, slug: cash.slug }, { field: "other" }`), "x.ts");
    expect(changed.problems.join("\n")).toMatch(/BODY DIFFERS/);
  });

  it("FAILS a changed sentence and values in the wrong places", async () => {
    const sentence = await verifyRewrite(OLD_CALL, NEW_CALL("409", `"cash.onlyLeft", "Just {n} left of {slug}", { n, slug: cash.slug }, { field: "amount" }`), "x.ts");
    expect(sentence.problems.join("\n")).toMatch(/BODY DIFFERS/);
    const swapped = await verifyRewrite(OLD_CALL, NEW_CALL("409", `"cash.onlyLeft", "Only {n} left of {slug}", { n: cash.slug, slug: n }, { field: "amount" }`), "x.ts");
    expect(swapped.problems.join("\n")).toMatch(/BODY DIFFERS/);
  });

  it("FAILS a value that is named in the sentence and not given, and a code that is not area.slug", async () => {
    const missing = await verifyRewrite(OLD_CALL, NEW_CALL("409", `"cash.onlyLeft", "Only {n} left of {slug}", { n }, { field: "amount" }`), "x.ts");
    expect(missing.problems.join("\n")).toMatch(/BODY DIFFERS|are not the values given/);
    const code = await verifyRewrite(OLD_CALL, NEW_CALL("409", `"onlyLeft", "Only {n} left of {slug}", { n, slug: cash.slug }, { field: "amount" }`), "x.ts");
    expect(code.problems.join("\n")).toMatch(/area\.slug/);
  });

  it("proves a ternary status by its text: a swapped branch fails", async () => {
    const old = `export const f = (res: any, r: any) => res.status(r.error?.includes("cap") ? 409 : 400).json({ error: "Over the cap" });\n`;
    const same = `${HEAD}export const f = (res: any, r: any) => refuse(res, r.error?.includes("cap") ? 409 : 400, "cash.overCap", "Over the cap");\n`;
    const swapped = `${HEAD}export const f = (res: any, r: any) => refuse(res, r.error?.includes("cap") ? 400 : 409, "cash.overCap", "Over the cap");\n`;
    expect((await verifyRewrite(old, same, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, swapped, "x.ts")).problems.join("\n")).toMatch(/STATUS CHANGED/);
  });

  it("checks an outcome object: the other fields stay, the error stays, code and values are all that is added", async () => {
    const old = `export const f = (n: number) => {\n  return { ok: false, status: 400, error: \`Only \${n} left\`, retry: false };\n};\n`;
    const good = `${HEAD}export const f = (n: number) => {\n  return { ok: false, status: 400, ...refusalWords("cash.onlyLeft", "Only {n} left", { n }), retry: false };\n};\n`.replace(`{ refuse }`, `{ refusalWords }`);
    expect((await verifyRewrite(old, good, "x.ts")).problems).toEqual([]);
    const status = good.replace("status: 400", "status: 409");
    expect((await verifyRewrite(old, status, "x.ts")).problems.join("\n")).toMatch(/other properties changed/);
    const text = good.replace("Only {n} left", "Just {n} left");
    expect((await verifyRewrite(old, text, "x.ts")).problems.join("\n")).toMatch(/OUTCOME DIFFERS/);
    const dropped = good.replace(", retry: false", "");
    expect((await verifyRewrite(old, dropped, "x.ts")).problems.join("\n")).toMatch(/other properties changed/);
  });

  it("checks a handed-on refusal: the same status, the same carrier", async () => {
    const old = `import { refuse } from "./lib/refuse";\nexport const f = (res: any, r: any, q: any) => { if (!r.ok) return res.status(r.status).json({ error: r.error }); };\n`;
    const good = old.replace(`res.status(r.status).json({ error: r.error })`, `refuseWith(res, r.status, r)`).replace(`{ refuse }`, `{ refuse, refuseWith }`);
    expect((await verifyRewrite(old, good, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, good.replace("refuseWith(res, r.status, r)", "refuseWith(res, r.status, q)"), "x.ts")).problems.join("\n")).toMatch(/the old body was not/);
    expect((await verifyRewrite(old, good.replace("refuseWith(res, r.status, r)", "refuseWith(res, 400, r)"), "x.ts")).problems.join("\n")).toMatch(/STATUS CHANGED/);
  });

  it("checks a handed-on refusal that carries other fields: they ride in the fourth argument, the same text in the same order", async () => {
    const old = `import { refuse } from "./lib/refuse";\nexport const f = (res: any, r: any) => { if (!r.ok) return res.status(409).json({ error: r.error, ballotId: r.alreadyOpen?.id ?? null, ...(r.field ? { field: r.field } : {}) }); };\n`;
    const good = old.replace(/res\.status\(409\)\.json\(\{ error: r\.error, (.*) \}\)/, "refuseWith(res, 409, r, { $1 })").replace(`{ refuse }`, `{ refuse, refuseWith }`);
    expect((await verifyRewrite(old, good, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, good.replace("ballotId: r.alreadyOpen?.id ?? null", "ballotId: null"), "x.ts")).problems.join("\n")).toMatch(/the other fields changed/);
    expect((await verifyRewrite(old, good.replace("refuseWith(res, 409, r, { ballotId: r.alreadyOpen?.id ?? null, ...(r.field ? { field: r.field } : {}) })", "refuseWith(res, 409, r)"), "x.ts")).problems.join("\n")).toMatch(/the other fields changed/);
    const withCode = old.replace("ballotId:", "code: r.code, ballotId:");
    const goodCode = withCode.replace(/res\.status\(409\)\.json\(\{ error: r\.error, (.*) \}\)/, "refuseWith(res, 409, r, { $1 })").replace(`{ refuse }`, `{ refuse, refuseWith }`);
    expect((await verifyRewrite(withCode, goodCode, "x.ts")).problems.join("\n")).toMatch(/a code or values field of its own/);
  });

  it("FAILS an import that brings anything but a refusal helper, and any change it does not recognise", async () => {
    const withImport = `import { refuse } from "./lib/refuse";\n${OLD_CALL}`;
    const bad = `import { refuse, somethingElse } from "./lib/refuse";\n${NEW_CALL("409", GOOD).replace(HEAD, "")}`;
    expect((await verifyRewrite(withImport, bad, "x.ts")).problems.join("\n")).toMatch(/not a refusal helper/);
    const sneaky = NEW_CALL("409", GOOD).replace("export const f", "export const g");
    expect((await verifyRewrite(OLD_CALL, sneaky, "x.ts")).problems.length).toBeGreaterThan(0);
    const extraLine = NEW_CALL("409", GOOD).replace("};\n", "  console.log(1);\n};\n");
    expect((await verifyRewrite(OLD_CALL, extraLine, "x.ts")).problems.length).toBeGreaterThan(0);
  });
});

// --- the hand-work shapes (the codemod's second pass): each has its own control that goes red -------------------------------------

describe("the ternary shape: one call per branch, the condition and the status unchanged", () => {
  const OLD = `export const f = (res: any, held: boolean, n: number) => {\n  if (n) return res.status(403).json({ error: held ? "Held for members" : "Held for founders", field: "who" });\n};\n`;
  const NEW = (body: string) => `${HEAD}export const f = (res: any, held: boolean, n: number) => {\n  if (n) return ${body};\n};\n`;
  const GOOD = `held ? refuse(res, 403, "x.heldMembers", "Held for members", undefined, { field: "who" }) : refuse(res, 403, "x.heldFounders", "Held for founders", undefined, { field: "who" })`;

  it("passes the faithful rewrite, and counts it as a ternary", async () => {
    const v = await verifyRewrite(OLD, NEW(GOOD), "x.ts");
    expect(v.problems).toEqual([]);
    expect(v.checked.ternary).toBe(1);
  });

  it("FAILS a changed condition, a branch whose status moved, a swapped branch and a dropped field", async () => {
    expect((await verifyRewrite(OLD, NEW(GOOD.replace("held ?", "!held ?")), "x.ts")).problems.join("\n")).toMatch(/CONDITION CHANGED/);
    expect((await verifyRewrite(OLD, NEW(GOOD.replace("refuse(res, 403, \"x.heldFounders\"", "refuse(res, 409, \"x.heldFounders\"")), "x.ts")).problems.join("\n")).toMatch(/STATUS CHANGED/);
    const swapped = GOOD.replace("Held for members", "TMP").replace("Held for founders", "Held for members").replace("TMP", "Held for founders");
    expect((await verifyRewrite(OLD, NEW(swapped), "x.ts")).problems.join("\n")).toMatch(/BODY DIFFERS/);
    expect((await verifyRewrite(OLD, NEW(GOOD.replace(", undefined, { field: \"who\" }) : refuse", ") : refuse")), "x.ts")).problems.join("\n")).toMatch(/BODY DIFFERS/);
  });

  it("FAILS a branch that is not a refuse call, a changed sentence, and values that do not match the sentence", async () => {
    expect((await verifyRewrite(OLD, NEW(GOOD.replace(/ : refuse.*$/, ` : res.status(403).json({ error: "Held for founders", field: "who" })`)), "x.ts")).problems.join("\n")).toMatch(/not a refuse\(\.\.\.\) call/);
    expect((await verifyRewrite(OLD, NEW(GOOD.replace("\"Held for members\"", "\"Held for all\"")), "x.ts")).problems.join("\n")).toMatch(/BODY DIFFERS/);
    const withValues = `export const f = (res: any, held: boolean, n: number) => res.status(400).json({ error: held ? \`Over \${n} bytes\` : "Too short" });\n`;
    const okValues = `${HEAD}export const f = (res: any, held: boolean, n: number) => held ? refuse(res, 400, "x.over", "Over {n} bytes", { n }) : refuse(res, 400, "x.short", "Too short");\n`;
    expect((await verifyRewrite(withValues, okValues, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(withValues, okValues.replace("{ n })", "{ m: n })"), "x.ts")).problems.join("\n")).toMatch(/are not the values given|BODY DIFFERS/);
  });

  it("proves a nested ternary in every combination, a ternary status by its text, and a parenthesised result", async () => {
    const old = `export const f = (res: any, a: boolean, b: boolean, big: boolean) => void res.status(big ? 413 : 400).json({ error: a ? "A one" : b ? "B one" : "C one" });\n`;
    const good = `${HEAD}export const f = (res: any, a: boolean, b: boolean, big: boolean) => void (a ? refuse(res, big ? 413 : 400, "x.aOne", "A one") : b ? refuse(res, big ? 413 : 400, "x.bOne", "B one") : refuse(res, big ? 413 : 400, "x.cOne", "C one"));\n`;
    expect((await verifyRewrite(old, good, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, good.replace("\"B one\"", "\"B two\""), "x.ts")).problems.join("\n")).toMatch(/BODY DIFFERS/);
    expect((await verifyRewrite(old, good.replace("big ? 413 : 400, \"x.cOne\"", "big ? 400 : 413, \"x.cOne\""), "x.ts")).problems.join("\n")).toMatch(/STATUS CHANGED/);
  });

  it("FAILS an English that is another constant than the one the old branch named", async () => {
    const old = `export const f = (res: any, held: boolean) => res.status(404).json({ error: held ? WORDS.held : "Not here" });\n`;
    const good = `${HEAD}export const f = (res: any, held: boolean) => held ? refuse(res, 404, "x.held", WORDS.held) : refuse(res, 404, "x.notHere", "Not here");\n`;
    expect((await verifyRewrite(old, good, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, good.replace("WORDS.held)", "WORDS.other)"), "x.ts")).problems.join("\n")).toMatch(/the English is WORDS\.other where the old branch was WORDS\.held/);
  });
});

describe("the constant shape: the call keeps naming the constant the old error named", () => {
  const OLD = `export const f = (res: any) => res.status(503).json({ error: NO_KEY_SENTENCE });\n`;
  it("passes the same constant, FAILS another one, a literal that is not the sentence, and a changed status", async () => {
    const good = `${HEAD}export const f = (res: any) => refuse(res, 503, "x.noKey", NO_KEY_SENTENCE);\n`;
    expect((await verifyRewrite(OLD, good, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(OLD, good.replace("NO_KEY_SENTENCE", "OTHER_SENTENCE"), "x.ts")).problems.join("\n")).toMatch(/the English is OTHER_SENTENCE where the old error was NO_KEY_SENTENCE/);
    expect((await verifyRewrite(OLD, good.replace("NO_KEY_SENTENCE", "\"No key.\""), "x.ts")).problems.join("\n")).toMatch(/BODY DIFFERS/);
    expect((await verifyRewrite(OLD, good.replace("503", "500"), "x.ts")).problems.join("\n")).toMatch(/STATUS CHANGED/);
  });

  it("holds an outcome that names a constant to the same rule", async () => {
    const old = `export const f = () => {\n  return { ok: false, status: 404, error: WORDS.gone };\n};\n`;
    const good = `export const f = () => {\n  return { ok: false, status: 404, ...refusalWords("x.gone", WORDS.gone) };\n};\n`;
    expect((await verifyRewrite(old, `import { refusalWords } from "./lib/refuse";\n${good}`, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, `import { refusalWords } from "./lib/refuse";\n${good.replace("WORDS.gone)", "WORDS.other)")}`, "x.ts")).problems.join("\n")).toMatch(/the English is WORDS\.other where the old error was WORDS\.gone/);
  });
});

describe("the headers shape: `.set(...)` calls in the chain are kept, as the receiver of the helper", () => {
  const OLD = `export const f = (res: any, hot: boolean) => {\n  if (hot) return res.status(429).set("Retry-After", "600").json({ error: "Too many tries." });\n  res.set("Allow", "POST").status(405).json({ error: "Use POST." });\n};\n`;
  const GOOD = `${HEAD}export const f = (res: any, hot: boolean) => {\n  if (hot) return refuse(res.set("Retry-After", "600"), 429, "x.tooManyTries", "Too many tries.");\n  refuse(res.set("Allow", "POST"), 405, "x.usePost", "Use POST.");\n};\n`;
  it("passes the faithful rewrite", async () => {
    expect((await verifyRewrite(OLD, GOOD, "x.ts")).problems).toEqual([]);
  });
  it("FAILS a dropped header, a changed header value and a changed status", async () => {
    expect((await verifyRewrite(OLD, GOOD.replace("res.set(\"Retry-After\", \"600\")", "res"), "x.ts")).problems.join("\n")).toMatch(/receiver changed/);
    expect((await verifyRewrite(OLD, GOOD.replace("\"600\"", "\"60\""), "x.ts")).problems.join("\n")).toMatch(/receiver changed/);
    expect((await verifyRewrite(OLD, GOOD.replace("405", "400"), "x.ts")).problems.join("\n")).toMatch(/STATUS CHANGED/);
  });
});

describe("the bare-call shape and the files this check leaves alone", () => {
  const OLD = `const TOO_MANY = { error: "That is a lot of checks in a minute." };\n`;
  const GOOD = `import { refusalWords } from "./lib/refuse";\nconst TOO_MANY = refusalWords("x.tooManyChecks", "That is a lot of checks in a minute.");\n`;
  it("passes `{ error }` turned into `refusalWords(code, words)`, and FAILS a changed sentence and a dropped field", async () => {
    expect((await verifyRewrite(OLD, GOOD, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(OLD, GOOD.replace("in a minute", "in an hour"), "x.ts")).problems.join("\n")).toMatch(/OUTCOME DIFFERS/);
    const withField = `const TOO_MANY = { error: "That is a lot of checks in a minute.", retry: 60 };\n`;
    expect((await verifyRewrite(withField, GOOD, "x.ts")).problems.join("\n")).toMatch(/other fields than error/);
  });

  it("verifies a file that names a refusal helper, and leaves a file that names none (a version bump) to its owner", () => {
    expect(mentionsRefusalHelper(`export const PLATFORM_VERSION = "1.4.64";\n`)).toBe(false);
    expect(mentionsRefusalHelper(GOOD)).toBe(true);
    expect(mentionsRefusalHelper(`return refuseWith(res, 409, r);`)).toBe(true);
  });
});

describe("an object a person read and allowed: the same outcome shape, whatever held it", () => {
  it("checks a bare `{ error }` turned into a spread like any outcome, and FAILS a changed sentence", async () => {
    const old = `export const a = () => {\n  return { error: "No such ballot" };\n};\n`;
    const good = `import { refusalWords } from "./lib/refuse";\nexport const a = () => {\n  return { ...refusalWords("ballot.noSuchBallot", "No such ballot") };\n};\n`;
    expect((await verifyRewrite(old, good, "x.ts")).problems).toEqual([]);
    expect((await verifyRewrite(old, good.replace("No such ballot\")", "No ballot\")"), "x.ts")).problems.join("\n")).toMatch(/OUTCOME DIFFERS/);
  });
});

// --- the real thing: this branch against the merge base with origin/main ---------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, "..", "..");
function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
}
function baseRef(): string | null {
  try {
    return git("merge-base", process.env.REFUSE_VERIFY_BASE ?? "origin/main", "HEAD").trim();
  } catch {
    return null;
  }
}

const base = baseRef();

/**
 * Whether this branch wrote a refusal rewrite at all: a line in a changed server file (tests aside) that calls `refuse(res, N, "code", ...)`,
 * `refusalWords(...)` or `refuseWith(...)` and that the merge base does not have. The verifier below is strict on purpose (any unit that is
 * not one of the four rewrites fails the file, so a hand edit cannot hide inside a codemod batch). That strictness belongs to a branch that
 * rewrites refusals. Once the 2b batch landed on main, every other branch (and main itself, whose diff against its own merge base is
 * empty) met it too: an ordinary hand edit to a file that names a helper failed the first test, and the CONTROL found no rewritten route
 * to mutate. A branch that wrote no rewrite has none to verify, so the block is skipped there and says why; a codemod batch still runs it
 * whole. The first describe above (the verifier going red on purpose) runs on every branch.
 */
function branchRewritesRefusals(): boolean {
  if (!base) return false;
  const files = git("diff", "--name-only", "--diff-filter=M", base, "HEAD", "--", "server")
    .split("\n")
    .filter((f) => /\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && f !== "server/lib/refuse.ts");
  const REWRITE = /refuse\(res, \d{3}, "[^"]+", |refusalWords\(|refuseWith\(/;
  for (const f of files) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    if (!REWRITE.test(text)) continue;
    const was = new Set(git("show", `${base}:${f}`).split("\n").map((l) => l.trim()));
    if (text.split("\n").some((l) => REWRITE.test(l) && !was.has(l.trim()))) return true;
  }
  return false;
}
const rewrote = branchRewritesRefusals();
if (base && !rewrote) console.log(`refuse-rewrite verifier: this branch wrote no refusal rewrite against ${base.slice(0, 9)}; nothing to verify`);

describe.skipIf(!base || !rewrote)("every refusal this branch rewrote keeps its status and its other fields (git diff against origin/main)", () => {
  it("is faithful in each changed server file", async () => {
    const changed = git("diff", "--name-only", "--diff-filter=M", base as string, "HEAD", "--", "server")
      .split("\n")
      .filter((f) => /\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && f !== "server/lib/refuse.ts");
    const totals = { files: 0, call: 0, handedOn: 0, outcome: 0, ternary: 0, import: 0, newImport: 0 };
    const problems: string[] = [];
    for (const f of changed) {
      const before = git("show", `${base}:${f}`);
      const after = fs.readFileSync(path.join(ROOT, f), "utf8");
      if (!mentionsRefusalHelper(after)) continue;
      const v = await verifyRewrite(before, after, f);
      totals.files++;
      for (const k of ["call", "handedOn", "outcome", "ternary", "import", "newImport"] as const) totals[k] += v.checked[k];
      problems.push(...v.problems);
    }
    console.log(`refuse-rewrite verifier: ${JSON.stringify(totals)} against ${base?.slice(0, 9)}; ${problems.length} problem(s)`);
    expect(problems).toEqual([]);
  }, 600_000);

  it("CONTROL: a rewritten route with one status changed, and one with a sentence edited, go red", async () => {
    const changed = git("diff", "--name-only", "--diff-filter=M", base as string, "HEAD", "--", "server").split("\n").filter((f) => /\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && f !== "server/lib/refuse.ts");
    // The call to mutate is one this branch wrote: a line the merge base does not have (a call it already had is no rewrite to check).
    const NEW_CALL = /refuse\(res, \d{3}, "[^"]+", "/;
    let file: string | undefined;
    let before = "";
    let after = "";
    let at = -1;
    for (const f of changed.filter((x) => x !== "server/index.ts")) {
      const text = fs.readFileSync(path.join(ROOT, f), "utf8");
      if (!NEW_CALL.test(text)) continue;
      const was = new Set(git("show", `${base}:${f}`).split("\n").map((l) => l.trim()));
      const lines = text.split("\n");
      const i = lines.findIndex((l) => NEW_CALL.test(l) && !was.has(l.trim()));
      if (i < 0) continue;
      file = f;
      before = git("show", `${base}:${f}`);
      after = text;
      at = i;
      break;
    }
    expect(file, "a rewritten route to mutate").toBeTruthy();
    expect((await verifyRewrite(before, after, file as string)).problems).toEqual([]);
    const mutate = (change: (line: string) => string) => {
      const lines = after.split("\n");
      lines[at] = change(lines[at]);
      return lines.join("\n");
    };
    const status = mutate((l) => l.replace(/refuse\(res, (\d{3}), /, (_m, n) => `refuse(res, ${n === "400" ? "409" : "400"}, `));
    expect((await verifyRewrite(before, status, file as string)).problems.join("\n")).toMatch(/STATUS CHANGED/);
    const sentence = mutate((l) => l.replace(/(refuse\(res, \d{3}, "[^"]+", ")/, "$1X"));
    expect((await verifyRewrite(before, sentence, file as string)).problems.join("\n")).toMatch(/BODY DIFFERS/);
  }, 600_000);
});
