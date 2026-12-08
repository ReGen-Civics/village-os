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
}

function fakeRes(sent: Sent) {
  const res: any = {
    status(n: unknown) {
      sent.status = n;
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

/** `X.status(S).json(O)`: the receiver, S, and O. */
function statusJson(n: ts.Node): { recv: string; status: ts.Expression; body: ts.Expression } | null {
  if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== "json" || n.arguments.length !== 1) return null;
  const inner = n.expression.expression;
  if (!ts.isCallExpression(inner) || !ts.isPropertyAccessExpression(inner.expression) || inner.expression.name.text !== "status" || inner.arguments.length !== 1) return null;
  return { recv: inner.expression.expression.getText(), status: inner.arguments[0], body: n.arguments[0] };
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
  } else if (helper === "refuseWith") {
    if (args.length !== 3) return ["refuseWith(res, status, outcome) takes three arguments here"];
    if (args[0].getText() !== old.recv) out.push(`receiver changed: ${old.recv} -> ${args[0].getText()}`);
    if (args[1].getText() !== old.status.getText()) out.push(`STATUS CHANGED: ${old.status.getText()} -> ${args[1].getText()}`);
    // The old body must be exactly `{ error: <carrier>.error }` for the carrier the new call hands on.
    const b = old.body;
    const only = ts.isObjectLiteralExpression(b) && b.properties.length === 1 ? b.properties[0] : null;
    if (!only || !ts.isPropertyAssignment(only) || only.name.getText() !== "error" || only.initializer.getText() !== `${args[2].getText()}.error`) out.push(`the old body was not { error: ${args[2].getText()}.error }`);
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
      if (JSON.stringify(after.body) !== JSON.stringify(expected)) out.push(`body differs: ${JSON.stringify(after.body)} vs ${JSON.stringify(expected)}`);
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

async function checkObject(u: Unit): Promise<string[]> {
  if (!ts.isObjectLiteralExpression(u.before) || !ts.isObjectLiteralExpression(u.after)) return ["not an object turned into an object"];
  const out: string[] = [];
  const spreads = u.after.properties.filter((p): p is ts.SpreadAssignment => ts.isSpreadAssignment(p) && ts.isCallExpression(p.expression) && p.expression.expression.getText() === "refusalWords");
  if (spreads.length !== 1) return ["the new object does not carry exactly one ...refusalWords(...)"];
  const code = (spreads[0].expression as ts.CallExpression).arguments[0];
  if (!ts.isStringLiteral(code) || !CODE.test(code.text)) out.push("the code is not a literal of the form area.slug");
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

export interface Verdict {
  problems: string[];
  checked: { call: number; handedOn: number; outcome: number; import: number; newImport: number };
}

/** Verify one file's rewrite: the text before and the text after. */
export async function verifyRewrite(before: string, after: string, name: string): Promise<Verdict> {
  const a = parse(before.replace(/\r\n/g, "\n"), name);
  const b = parse(after.replace(/\r\n/g, "\n"), name);
  const units: Unit[] = [];
  const problems: string[] = [];
  const checked = { call: 0, handedOn: 0, outcome: 0, import: 0, newImport: 0 };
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

describe.skipIf(!base)("every refusal this branch rewrote keeps its status and its other fields (git diff against origin/main)", () => {
  it("is faithful in each changed server file", async () => {
    const changed = git("diff", "--name-only", "--diff-filter=M", base as string, "HEAD", "--", "server")
      .split("\n")
      .filter((f) => /\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && f !== "server/lib/refuse.ts");
    const totals = { files: 0, call: 0, handedOn: 0, outcome: 0, import: 0, newImport: 0 };
    const problems: string[] = [];
    for (const f of changed) {
      const before = git("show", `${base}:${f}`);
      const after = fs.readFileSync(path.join(ROOT, f), "utf8");
      const v = await verifyRewrite(before, after, f);
      totals.files++;
      for (const k of ["call", "handedOn", "outcome", "import", "newImport"] as const) totals[k] += v.checked[k];
      problems.push(...v.problems);
    }
    console.log(`refuse-rewrite verifier: ${JSON.stringify(totals)} against ${base?.slice(0, 9)}; ${problems.length} problem(s)`);
    expect(problems).toEqual([]);
  }, 600_000);

  it("CONTROL: a rewritten route with one status changed, and one with a sentence edited, go red", async () => {
    const changed = git("diff", "--name-only", "--diff-filter=M", base as string, "HEAD", "--", "server").split("\n").filter((f) => /\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f) && f !== "server/lib/refuse.ts");
    const file = changed.find((f) => f !== "server/index.ts" && /refuse\(res, \d{3}, /.test(fs.readFileSync(path.join(ROOT, f), "utf8")));
    expect(file, "a rewritten route to mutate").toBeTruthy();
    const before = git("show", `${base}:${file}`);
    const after = fs.readFileSync(path.join(ROOT, file as string), "utf8");
    expect((await verifyRewrite(before, after, file as string)).problems).toEqual([]);
    const status = after.replace(/refuse\(res, (\d{3}), /, (_m, n) => `refuse(res, ${n === "400" ? "409" : "400"}, `);
    expect((await verifyRewrite(before, status, file as string)).problems.join("\n")).toMatch(/STATUS CHANGED/);
    const sentence = after.replace(/(refuse\(res, \d{3}, "[^"]+", ")/, "$1X");
    expect((await verifyRewrite(before, sentence, file as string)).problems.join("\n")).toMatch(/BODY DIFFERS/);
  }, 600_000);
});
