#!/usr/bin/env node
/**
 * Hardcoded English ratchet (internal spec i18n, US6.1; §8 R13, R14).
 *
 * Every user-facing string goes through Lingui (`<Trans>`, `t`, `msg`) so it
 * can be translated. This counts, per file, the English that does not, and
 * fails when any file's count rises above its committed baseline. Old strings
 * never block anyone; only NEW untranslated English does. The extraction PRs
 * bring files down, and `--update-baseline` only ever lowers.
 *
 * WHAT COUNTS, one per sentence:
 *   jsx-text        JSX text with a letter in it, once per element (a sentence
 *                   split by `{name}` is one sentence, not two)
 *   prop            a literal in a copy prop (placeholder, title, aria-label,
 *                   alt, label, ...), a template sentence counted once
 *   call            the first argument of toast*, confirm, alert, prompt
 *   plural-hack     `n === 1 ? "" : "s"`: English-only plurals
 *   module-scope-t  `t` at module scope, evaluated once at import, so it never
 *                   switches language (use `msg` and render with i18n._)
 *   constant        a sentence or label held as a string literal anywhere else:
 *                   an object property (`label: "About"`), an array element, a
 *                   ternary or `||` branch, a `return`, an argument to `setError`
 *                   or `refusal`, a `new Error(...)`. It is counted where it is
 *                   WRITTEN, because that is the place that has to change: wrap
 *                   it in `msg` and render it with `i18n._`, or in `t` where a
 *                   `useLingui()` is in scope (7 Dec 2026, Rye: "we shouldn't
 *                   have any of these"). Prose-shaped only: it starts with a
 *                   capital and holds a lower-case letter, and is either two or
 *                   more words or one capitalised word. Data that must stay
 *                   English (a stored difficulty, a lookup key, a brand name)
 *                   takes `i18n-ok: <reason>`.
 * Exempt: anything inside a Lingui macro, matched by IMPORT BINDING (a Trans
 * from anywhere else gets no exemption), and a hit with `i18n-ok: <reason>`
 * on its line or the line above.
 *
 * WHAT IT DOES NOT SEE (say so, rather than claim coverage):
 *   - a constant that starts in lower case (`"or"`, `"of the village"`) or with
 *     a variable (`${n} members` counts only when two plain words follow);
 *   - server-sent text, emails and notifications (P2 and P3);
 *   - village wording defaults in shared/pageContent and shared/comms, which
 *     are village-editable text, translated per village (P3), not Lingui
 *     messages.
 *
 *   node scripts/check-i18n-ratchet.mjs                          # check
 *   node scripts/check-i18n-ratchet.mjs --update-baseline        # lower only
 *   node scripts/check-i18n-ratchet.mjs --update-baseline --force
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
};
const ROOT = path.resolve(arg("--root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const BASELINE_PATH = path.join(ROOT, "scripts", "i18n-ratchet-baseline.json");
const CONSTANTS_BASELINE_PATH = path.join(ROOT, "scripts", "i18n-constants-baseline.json");
const SCAN = ["client/src"];

const LINGUI_MODULES = new Set(["@lingui/react/macro", "@lingui/core/macro", "@lingui/macro", "@lingui/react"]);
const COPY_PROPS = new Set([
  "placeholder", "title", "alt", "label", "description", "aria-label", "aria-description",
  "aria-placeholder", "aria-valuetext", "aria-roledescription", "tooltip", "helperText", "emptyText",
]);
const CALLS = new Set(["toast", "alert", "confirm", "prompt"]);
const LETTER = /[A-Za-z]/;

function isStringish(n) {
  return ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);
}
function textOf(n) {
  if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ");
  return n.text;
}
function isFunctionLike(n) {
  return ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
}


/** Property names whose string value is machinery, never read by a person. */
const MACHINE_KEYS = new Set([
  "className", "class", "id", "key", "href", "src", "to", "path", "type", "icon", "slug", "role", "style", "variant",
  "size", "color", "fill", "stroke", "d", "viewBox", "xmlns", "rel", "target", "name", "htmlFor", "autoComplete",
  "inputMode", "method", "mode", "kind", "module", "capability", "action", "event", "status", "tab", "field", "scope",
  "tone", "emoji", "font", "fontFamily", "locale", "lang", "currency", "unit", "token", "selector", "testid", "route",
  "url", "endpoint", "Authorization", "Content-Type", "Accept", "ariaLabelledBy", "value", "defaultValue",
]);
/** Calls whose string arguments are plumbing: network, storage, DOM, logging, comparison. */
const PLUMBING_CALLS = new Set([
  "require", "fetch", "apiRequest", "api", "useState", "useRef", "addEventListener", "removeEventListener",
  "querySelector", "querySelectorAll", "getElementById", "getItem", "setItem", "removeItem", "createElement", "emit",
  "on", "off", "cn", "clsx", "cva", "log", "warn", "error", "info", "debug", "RegExp", "Symbol", "has", "get", "set",
  "includes", "startsWith", "endsWith", "indexOf", "test", "match", "replace", "replaceAll", "split", "join", "localeCompare", "Date",
  "Intl", "format", "toLocaleString", "toLocaleDateString", "toLocaleTimeString", "NumberFormat", "DateTimeFormat",
  "invalidate", "invalidateQueries", "setQueryData", "getQueryData", "navigate", "setLocation", "useRoute", "lazy",
  "import", "dispatchEvent", "CustomEvent", "Event", "postMessage", "assert", "stringify", "parse", "getAttribute",
  "setAttribute", "removeAttribute", "toggleAttribute", "closest", "matches", "append", "delete", "keys", "from",
  "useQuery", "useMutation", "queryKey", "forEach", "record", "recordEvent", "track", "t", "msg", "plural", "select",
  "defineMessage", "_", "toFixed", "padStart", "padEnd", "repeat", "charAt", "concat", "lang", "setItemSafe",
]);
const PROSE_START = /^[A-Z][^\n]*[a-z]/;
const ONE_WORD = /^[A-Z][a-z]{2,}$/;
const PLAIN_PROSE_TEMPLATE = /^[#A-Za-z0-9 ,.'’!?:;&%$+]+$/;

/** True when a literal's text reads like English a person would read. */
export function looksLikeProse(raw, isTemplate) {
  const s = raw.replace(/\s+/g, " ").trim();
  if (s.length < 3 || /^https?:/.test(s)) return false;
  if (PROSE_START.test(s)) return /\s/.test(s) ? !/[{}<>=\[\]@\\/_]/.test(s.slice(0, 40)) || /\s[a-z]{3,}\s/.test(s) : ONE_WORD.test(s);
  if (isTemplate && s.startsWith("#") && PLAIN_PROSE_TEMPLATE.test(s)) {
    return s.split(/[^A-Za-z]+/).filter((w) => w.length >= 3).length >= 2;
  }
  return false;
}

/** The copy in one source file that bypasses Lingui. */
export function copyHits(text, fileName) {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = text.split("\n");
  const lingui = new Set();
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && LINGUI_MODULES.has(st.moduleSpecifier.text)) {
      const nb = st.importClause?.namedBindings;
      if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) lingui.add(el.name.text);
    }
  }
  const isLinguiName = (n) => n && ts.isIdentifier(n) && lingui.has(n.text);
  const isMacro = (n) =>
    (ts.isJsxElement(n) && isLinguiName(n.openingElement.tagName)) ||
    (ts.isJsxSelfClosingElement(n) && isLinguiName(n.tagName)) ||
    (ts.isTaggedTemplateExpression(n) && (isLinguiName(n.tag) || (ts.isPropertyAccessExpression(n.tag) && n.tag.name.text === "t"))) ||
    (ts.isCallExpression(n) && isLinguiName(n.expression));
  // `const { t } = useLingui()` binds `t` locally; it is Lingui's only when useLingui is.
  const tFromUseLingui = (n) => lingui.has("useLingui") && ts.isTaggedTemplateExpression(n) && ts.isIdentifier(n.tag) && n.tag.text === "t";

  const hits = [];
  const waived = (node) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    return /i18n-ok:/.test(lines[line] ?? "") || /i18n-ok:/.test(lines[line - 1] ?? "");
  };
  const hit = (node, kind, snippet) => {
    if (waived(node)) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    hits.push({ kind, line, text: String(snippet).replace(/\s+/g, " ").trim().slice(0, 60) });
  };
  const seenElements = new Set();

  const visit = (node, inMacro, inFunction) => {
    if (isMacro(node)) {
      // A Lingui `t` with no enclosing function runs once, at import.
      const isT = ts.isTaggedTemplateExpression(node) && ts.isIdentifier(node.tag) && node.tag.text === "t" && lingui.has("t");
      if (isT && !inFunction) hit(node, "module-scope-t", node.getText(sf));
      inMacro = true;
    } else if (tFromUseLingui(node)) {
      inMacro = true;
    }
    if (!inMacro) {
      if (ts.isJsxText(node) && LETTER.test(node.text)) {
        const owner = node.parent;
        if (!seenElements.has(owner)) {
          seenElements.add(owner);
          hit(node, "jsx-text", node.text);
        }
      } else if (ts.isJsxAttribute(node) && COPY_PROPS.has(node.name.getText(sf)) && node.initializer) {
        const init = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
        const branches = init && ts.isConditionalExpression(init) ? [init.whenTrue, init.whenFalse] : [init];
        if (branches.some((b) => b && isStringish(b) && LETTER.test(textOf(b)))) {
          hit(node, "prop", node.getText(sf));
          return;
        }
      } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
        const callee = node.expression;
        const name = ts.isIdentifier(callee)
          ? callee.text
          : ts.isPropertyAccessExpression(callee)
            ? ts.isIdentifier(callee.expression) && (callee.expression.text === "toast" || callee.expression.text === "window")
              ? callee.expression.text === "toast" ? "toast" : callee.name.text
              : null
            : null;
        const first = node.arguments[0];
        if (name && CALLS.has(name) && isStringish(first) && LETTER.test(textOf(first))) hit(node, "call", first.getText(sf));
      } else if (ts.isConditionalExpression(node)) {
        const lit = (n) => (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text : null);
        const a = lit(node.whenTrue);
        const b = lit(node.whenFalse);
        const pair = [a, b].sort().join("|");
        if ((pair === "|s" || pair === "|es") && /[!=]==?\s*1\b/.test(node.condition.getText(sf))) hit(node, "plural-hack", node.getText(sf));
      }
    }
    ts.forEachChild(node, (child) => visit(child, inMacro, inFunction || isFunctionLike(node)));
  };
  visit(sf, false, false);

  // ---- constants: prose held in a literal, counted where it is written ----
  const inLinguiScope = (n) => {
    for (let p = n.parent; p; p = p.parent) {
      if (isMacro(p) || (ts.isTaggedTemplateExpression(p) && ts.isIdentifier(p.tag) && ["t", "msg", "defineMessage", "plural"].includes(p.tag.text))) return true;
      if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && ["t", "msg", "defineMessage", "plural", "select"].includes(p.expression.text)) return true;
      if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && ["_", "t"].includes(p.expression.name.text) && /i18n/i.test(p.expression.expression.getText(sf))) return true;
      if (ts.isJsxAttribute(p) && COPY_PROPS.has(p.name.getText(sf))) return true; // counted as `prop`
      if (ts.isCallExpression(p)) {
        const c = p.expression;
        const nm = ts.isIdentifier(c) ? c.text : ts.isPropertyAccessExpression(c) && ts.isIdentifier(c.expression) && (c.expression.text === "toast" || c.expression.text === "window") ? (c.expression.text === "toast" ? "toast" : c.name.text) : "";
        if (CALLS.has(nm)) return true; // counted as `call`
      }
      if (ts.isTypeNode(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
    }
    return false;
  };
  const constantContext = (n) => {
    const p = n.parent;
    if (!p) return false;
    if (ts.isLiteralTypeNode(p) || ts.isCaseClause(p) || ts.isTemplateSpan(p)) return false;
    if (ts.isBinaryExpression(p)) {
      const k = p.operatorToken.kind;
      if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(k)) return false;
      if (k === ts.SyntaxKind.PlusToken) return true;
      return true;
    }
    if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return false;
    if (ts.isPropertyAssignment(p)) {
      if (p.name === n) return false;
      const k = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : null;
      return !(k && MACHINE_KEYS.has(k));
    }
    if (ts.isJsxAttribute(p)) { const k = p.name.getText(sf); return !(MACHINE_KEYS.has(k) || /^(data-|on[A-Z])/.test(k)); }
    if (ts.isCallExpression(p)) {
      const c = p.expression;
      const nm = ts.isIdentifier(c) ? c.text : ts.isPropertyAccessExpression(c) ? c.name.text : "";
      return !PLUMBING_CALLS.has(nm);
    }
    if (ts.isNewExpression(p)) return p.expression.getText(sf) === "Error";
    if (ts.isAsExpression(p) || ts.isParenthesizedExpression(p) || ts.isNonNullExpression(p) || ts.isSatisfiesExpression(p)) return constantContext(p);
    return ts.isArrayLiteralExpression(p) || ts.isReturnStatement(p) || ts.isConditionalExpression(p) || ts.isJsxExpression(p) ||
      ts.isVariableDeclaration(p) || ts.isArrowFunction(p) || ts.isBindingElement(p) || ts.isParameter(p) || ts.isSpreadElement(p) || ts.isShorthandPropertyAssignment(p);
  };
  const constants = (node) => {
    const isLit = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
    if (isLit || ts.isTemplateExpression(node)) {
      const raw = isLit ? node.text : [node.head.text, ...node.templateSpans.map((x) => x.literal.text)].join("#");
      if (looksLikeProse(raw, !isLit) && constantContext(node) && !inLinguiScope(node)) hit(node, "constant", raw);
    }
    ts.forEachChild(node, constants);
  };
  constants(sf);
  return hits;
}

function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "__tests__" || e.name === "test" || e.name === "locales") continue;
      walk(p, out);
    } else if (/\.(tsx?)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts")) {
      out.push(p);
    }
  }
  return out;
}

export function measure(root = ROOT) {
  const counts = {};
  const details = {};
  for (const rel of SCAN) {
    for (const file of walk(path.join(root, rel), [])) {
      const key = path.relative(root, file).split(path.sep).join("/");
      const hits = copyHits(fs.readFileSync(file, "utf8"), file);
      if (hits.length) {
        counts[key] = hits.length;
        details[key] = hits;
      }
    }
  }
  return { counts, details };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { details } = measure();
  // Two baselines, one per plane: the sentences in markup and calls, and the constants. They are
  // separate files so the constants' count is born as a NEW file and never raises the old one
  // (scripts/check-ratchet-baselines.mjs: a baseline only falls).
  const planes = [
    { name: "copy", path: BASELINE_PATH, keep: (h) => h.kind !== "constant" },
    { name: "constants", path: CONSTANTS_BASELINE_PATH, keep: (h) => h.kind === "constant" },
  ].map((pl) => {
    const counts = {};
    const hits = {};
    for (const [f, hs] of Object.entries(details)) {
      const mine = hs.filter(pl.keep);
      if (mine.length) {
        counts[f] = mine.length;
        hits[f] = mine;
      }
    }
    const baseline = fs.existsSync(pl.path) ? JSON.parse(fs.readFileSync(pl.path, "utf8")) : {};
    const total = Object.values(counts).reduce((a, c) => a + c, 0);
    const rises = Object.keys(counts).filter((f) => counts[f] > (baseline[f] ?? 0)).sort();
    return { ...pl, counts, hits, baseline, total, rises };
  });

  if (process.argv.includes("--update-baseline")) {
    const rose = planes.filter((pl) => pl.rises.length);
    if (rose.length && !process.argv.includes("--force")) {
      console.error("::error::--update-baseline only lowers. These files rose; wrap the new strings in Lingui, or rerun with --force if a raise is deliberate:");
      for (const pl of rose) for (const f of pl.rises) console.error(`  ${f}: ${pl.baseline[f] ?? 0} -> ${pl.counts[f]}  (${pl.name})`);
      process.exit(1);
    }
    for (const pl of planes) {
      const sorted = Object.fromEntries(Object.keys(pl.counts).sort().map((k) => [k, pl.counts[k]]));
      // An empty plane with no file on disk stays absent, so the last PR can delete the constants baseline.
      if (Object.keys(sorted).length || fs.existsSync(pl.path)) fs.writeFileSync(pl.path, JSON.stringify(sorted, null, 2) + "\n");
      console.log(`i18n ratchet ${pl.name} baseline written: ${Object.keys(sorted).length} file(s), ${pl.total} untranslated string(s).`);
    }
    process.exit(0);
  }

  const rose = planes.filter((pl) => pl.rises.length);
  if (rose.length) {
    const files = new Set(rose.flatMap((pl) => pl.rises));
    console.error(`::error::New hardcoded English in ${files.size} file(s). Wrap it with <Trans>, t or msg from @lingui/react/macro (spec i18n US6.1):`);
    for (const pl of rose) {
      for (const f of pl.rises) {
        console.error(`  ${f}: ${pl.baseline[f] ?? 0} -> ${pl.counts[f]}  (${pl.name})`);
        for (const h of pl.hits[f]) console.error(`    ${f}:${h.line}  ${h.kind}  ${h.text}`);
      }
    }
    process.exit(1);
  }
  const total = planes.reduce((a, pl) => a + pl.total, 0);
  const fileCount = new Set(planes.flatMap((pl) => Object.keys(pl.counts))).size;
  const falls = planes.flatMap((pl) => Object.keys(pl.baseline).filter((f) => (pl.counts[f] ?? 0) < pl.baseline[f]));
  console.log(`i18n ratchet passed. ${total} untranslated string(s) in ${fileCount} file(s), none above baseline (${planes.map((pl) => `${pl.name} ${pl.total}`).join(", ")}).`);
  if (falls.length) console.log(`  ${falls.length} file(s) fell below their baseline; lower it with --update-baseline.`);
}
