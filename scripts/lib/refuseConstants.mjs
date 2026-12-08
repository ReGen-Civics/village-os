/**
 * THE ENGLISH BEHIND A NAMED CONSTANT (phase 2b, hand-work lane).
 *
 * A refusal whose `error` is a constant (`error: REVIEW_WORDS.notFound`, `error: NO_SIGNING_KEY_SENTENCE`) is real prose a member reads, and
 * the codemod used to list it and stop. The rewrite keeps the constant at the call, `refuse(res, 404, "review.notFound", REVIEW_WORDS.notFound)`,
 * so the English is still written in one place on the server (the constant) and the client holds the same sentence under the code. For both
 * sides to be checked, something has to read the constant WITHOUT running the server: this module reads the source, never imports it.
 *
 * It evaluates, from the syntax tree, only what is safe to evaluate: a string, a template whose parts are themselves constants, `+` of two
 * of those, a number, an object literal's property and `as const`. Anything else (a function, a call, a loop variable, a spread, a name it
 * cannot find, a name two files declare differently) answers null, and the caller lists the site instead of guessing.
 *
 * Used by scripts/i18n-refuse-codemod.mjs (to know the English it mints a client message for) and by the gate
 * client/src/lib/serverWords/serverWords.test.ts (to know the English the server sends); the gate also checks this reader against the real
 * constants it can import (OPEN_WORDS and ACCOUNT_WORDS), so a wrong reading shows as a failing test instead of two sides agreeing on a mistake.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const KIND = (n) => ts.SyntaxKind[n.kind];

function strip(e) {
  for (;;) {
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression?.(e) || ts.isTypeAssertionExpression?.(e)) e = e.expression;
    else if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === "freeze" && e.arguments.length === 1) e = e.arguments[0];
    else return e;
  }
}

/** `makeResolver(root)`: `.english(absFile, "NAME.key")` is the string the expression comes to in that file, or null. */
export function makeResolver(root, read = (f) => fs.readFileSync(f, "utf8")) {
  const parsed = new Map();

  function parse(file) {
    if (parsed.has(file)) return parsed.get(file);
    const entry = { sf: null, decls: new Map(), nested: new Map(), imports: new Map(), reexports: [] };
    parsed.set(file, entry);
    let text;
    try {
      text = read(file);
    } catch {
      return entry;
    }
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    entry.sf = sf;
    // A constant declared inside a function (an UPPER_CASE name, so no local variable is mistaken for one) is read too, when the file declares that name once.
    const nest = (n, top) => {
      if (ts.isVariableDeclaration(n) && !top && ts.isIdentifier(n.name) && n.initializer && /^[A-Z][A-Z0-9_]*$/.test(n.name.text)) (entry.nested.get(n.name.text) ?? entry.nested.set(n.name.text, []).get(n.name.text)).push(n.initializer);
      ts.forEachChild(n, (c) => nest(c, false));
    };
    for (const st of sf.statements) ts.forEachChild(st, (c) => nest(c, false));
    for (const st of sf.statements) {
      if (ts.isVariableStatement(st)) {
        for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer) entry.decls.set(d.name.text, d.initializer);
      } else if (ts.isImportDeclaration(st) && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings)) {
        for (const e of st.importClause.namedBindings.elements) entry.imports.set(e.name.text, { spec: st.moduleSpecifier.text, name: (e.propertyName ?? e.name).text });
      } else if (ts.isExportDeclaration(st) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
        entry.reexports.push({ spec: st.moduleSpecifier.text, names: st.exportClause && ts.isNamedExports(st.exportClause) ? st.exportClause.elements.map((e) => ({ as: e.name.text, name: (e.propertyName ?? e.name).text })) : null });
      }
    }
    return entry;
  }

  function moduleFile(from, spec) {
    if (!spec.startsWith(".")) return null;
    const base = path.resolve(path.dirname(from), spec.replace(/\.(?:js|mjs)$/, ""));
    for (const c of [base + ".ts", base + ".tsx", path.join(base, "index.ts")]) {
      try {
        if (fs.statSync(c).isFile()) return c;
      } catch {
        /* next */
      }
    }
    return null;
  }

  /** Where `name` is declared as seen from `file`: { file, init } or null. */
  function lookup(file, name, depth = 0) {
    if (depth > 6) return null;
    const p = parse(file);
    if (p.decls.has(name)) return { file, init: p.decls.get(name) };
    const imp = p.imports.get(name);
    if (!imp && p.nested.get(name)?.length === 1) return { file, init: p.nested.get(name)[0] };
    if (imp) {
      const target = moduleFile(file, imp.spec);
      return target ? lookup(target, imp.name, depth + 1) : null;
    }
    for (const r of p.reexports) {
      const hit = r.names ? r.names.find((n) => n.as === name) : { name };
      if (!hit) continue;
      const target = moduleFile(file, r.spec);
      const found = target ? lookup(target, hit.name, depth + 1) : null;
      if (found) return found;
    }
    return null;
  }

  /** An object is carried as { obj: Map key -> node, file } so a property is read only when asked for. */
  function evaluate(file, node, depth = 0) {
    if (depth > 12) return null;
    const e = strip(node);
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isNumericLiteral(e)) return Number(e.text);
    if (ts.isTemplateExpression(e)) {
      let out = e.head.text;
      for (const span of e.templateSpans) {
        const v = evaluate(file, span.expression, depth + 1);
        if (typeof v !== "string" && typeof v !== "number") return null;
        out += String(v) + span.literal.text;
      }
      return out;
    }
    if (ts.isBinaryExpression(e)) {
      const a = evaluate(file, e.left, depth + 1);
      const b = evaluate(file, e.right, depth + 1);
      const op = e.operatorToken.kind;
      if (typeof a === "string" && typeof b === "string" && op === ts.SyntaxKind.PlusToken) return a + b;
      if ((typeof a === "string" || typeof a === "number") && (typeof b === "string" || typeof b === "number") && op === ts.SyntaxKind.PlusToken) return String(a) + String(b);
      if (typeof a === "number" && typeof b === "number") {
        if (op === ts.SyntaxKind.PlusToken) return a + b;
        if (op === ts.SyntaxKind.MinusToken) return a - b;
        if (op === ts.SyntaxKind.AsteriskToken) return a * b;
        if (op === ts.SyntaxKind.SlashToken) return a / b;
      }
      return null;
    }
    if (ts.isObjectLiteralExpression(e)) {
      const obj = new Map();
      for (const p of e.properties) {
        if (!ts.isPropertyAssignment(p)) return null;
        const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) || ts.isNumericLiteral(p.name) ? p.name.text : null;
        if (key === null) return null;
        obj.set(key, p.initializer);
      }
      return { obj, file };
    }
    if (ts.isIdentifier(e)) {
      const found = lookup(file, e.text);
      return found ? evaluate(found.file, found.init, depth + 1) : null;
    }
    if (ts.isPropertyAccessExpression(e) || (ts.isElementAccessExpression(e) && ts.isStringLiteral(e.argumentExpression))) {
      const base = evaluate(file, e.expression, depth + 1);
      const key = ts.isPropertyAccessExpression(e) ? e.name.text : e.argumentExpression.text;
      if (!base || typeof base !== "object" || !base.obj.has(key)) return null;
      return evaluate(base.file, base.obj.get(key), depth + 1);
    }
    return null;
  }

  return {
    /** The English `exprText` comes to in `file` (absolute), or null when it is not a plain constant. */
    english(file, exprText) {
      if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(exprText.trim())) return null;
      const sf = ts.createSourceFile("expr.ts", `(${exprText});`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      const st = sf.statements[0];
      if (!st || !ts.isExpressionStatement(st)) return null;
      const v = evaluate(file, st.expression);
      return typeof v === "string" ? v : null;
    },
    /** What a plain constant comes to: "string", "number", or null when it is neither (or is not a plain constant). */
    kind(file, exprText) {
      if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(exprText.trim())) return null;
      const sf = ts.createSourceFile("expr.ts", `(${exprText});`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      const st = sf.statements[0];
      if (!st || !ts.isExpressionStatement(st)) return null;
      const v = evaluate(file, st.expression);
      return typeof v === "string" ? "string" : typeof v === "number" ? "number" : null;
    },
    describe: KIND,
  };
}
