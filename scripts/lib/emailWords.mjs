/**
 * THE EMAIL-WORDS READER (the email-words work, PR 1; docs/I18N.md, "Email words").
 *
 * One reader of the source of every file that writes words a recipient reads in an email, for the gate
 * (server/lib/comms/emailWords.gate.test.ts) and the pending baseline it holds (scripts/email-words-pending-baseline.json).
 * It does not run anything. It finds the string literals in a file that read as English a person would read:
 *
 *   - a string, a template or a no-substitution template whose text, once HTML tags and `${...}` are taken out, holds two
 *     words of three letters or more, or one capitalised word of four letters or more;
 *   - NOT a machine string: an import path, a property key, a comparison operand, an argument to a log call or to
 *     `new Error`, a `throw`, a type, a tagged template (SQL), a regular-expression argument, a `case` label, a header or a
 *     CSS declaration, and anything on a line (or the line above) that says `email-words-ok: <reason>`.
 *
 * It counts LITERALS, where they are written, not sentences: a sentence a helper joins from three pieces is three entries.
 * That is deliberate. The baseline only ever shrinks, a piece that leaves the list is a piece that went through the
 * recipient's language, and a NEW piece fails by its own text.
 *
 * WHAT IT CANNOT SEE, said here so nobody reads a clean result as more than it is: English held in a JSON file, a database
 * row, a one-word label ("Yes"), a lower-case fragment shorter than two words, text assembled from a character array, and
 * English that arrives as a value from a file this reader was not pointed at. The gate names the files it reads.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const norm = (s) => s.replace(/\s+/g, " ").trim();

/** Property names whose string value is machinery, never read by a person. */
const MACHINE_KEYS = new Set([
  "className", "class", "id", "key", "href", "src", "to", "path", "type", "icon", "slug", "role", "style", "variant", "size", "color",
  "name", "htmlFor", "method", "mode", "kind", "module", "capability", "action", "event", "status", "tab", "field", "scope", "tone",
  "emoji", "font", "fontFamily", "locale", "lang", "currency", "unit", "token", "selector", "route", "url", "endpoint", "origin",
  "templateKey", "template", "key", "reason", "code", "purpose", "label_key", "idempotencyKey", "dedupeKey", "table", "column", "sql",
]);

/** Calls whose string arguments are plumbing, not words: logging, comparison, parsing, lookup. */
const PLUMBING = new Set([
  "console", "log", "warn", "error", "info", "debug", "includes", "startsWith", "endsWith", "indexOf", "test", "match", "matchAll",
  "replace", "replaceAll", "split", "join", "has", "get", "set", "RegExp", "Symbol", "require", "import", "assert", "fetch", "query",
  "execute", "getAttribute", "setAttribute", "localeCompare", "Date", "toLocaleString", "toLocaleDateString", "toLocaleTimeString",
  "NumberFormat", "DateTimeFormat", "ListFormat", "PluralRules", "RelativeTimeFormat", "padStart", "padEnd", "repeat", "charAt",
  "concat", "stringify", "parse", "from", "keys", "delete", "append", "createHash", "createHmac", "update", "digest", "toString",
  "signLink", "verifyLink", "refusalWords", "refuse", "refuseWith", "emit", "on", "off", "refusal", "hkdfSync", "randomBytes", "env", "Intl",
]);

const COMPARE = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken,
]);

/** The text a person would read in a piece of source text: tags and `${...}` taken out, entities as one letter. */
export function readableText(raw) {
  return norm(
    String(raw)
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&(?:nbsp|zwnj|amp|lt|gt|quot|#\d+);/g, " ")
      .replace(/\$\{[^}]*\}/g, " "),
  );
}

/** True when a piece of text reads like English a person would read in an email. */
export function looksLikeEmailProse(raw) {
  const s = readableText(raw);
  if (s.length < 5 || /^https?:/.test(s)) return false;
  // A CSS declaration, a header, a path or a dotted name is machinery.
  if (/^[\w-]+\s*:\s*[^ ]+;?$/.test(s) || /[;{}]\s*[\w-]+\s*:/.test(s) && !/[.?!]/.test(s)) return false;
  if (/^[\w./:#@=?&%-]+$/.test(s)) return false;
  // A header, a MIME type, a CSS rule, a font stack or a calendar property is machinery.
  if (/!important|@media|\bsans-serif\b|\bserif\b|\bno-store\b|\bnofollow\b|default-src|filename=|charset=|^(text|application|image)\/[\w.+-]+|PRODID|DTSTART|DTEND|ATTENDEE|^\[data-/i.test(s)) return false;
  if (/\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|CREATE TABLE|ALTER TABLE)\b/.test(s)) return false;
  const words = s.match(/[A-Za-z][A-Za-z'’]{2,}/g) ?? [];
  // Two words with a space between them: `invoice-mail: : :` and `a:b:c` are keys and log lines, not sentences.
  if (words.length >= 2) return /[A-Za-z'’]{2,}[ ]+[A-Za-z'’]{2,}/.test(s);
  return words.length === 1 && /^[A-Z][a-z’']{3,}[.!?]?$/.test(s);
}

function textOfLiteral(n) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.map((s) => `\${} ${s.literal.text}`)].join("");
  return null;
}

/** The first 48 characters of the readable text: how a literal is named on the baseline and in a failure. */
export const entryOf = (raw) => readableText(raw).slice(0, 48);

/** True when the literal sits where its text is machinery. */
function inMachineContext(node, sf) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p) || ts.isLiteralTypeNode(p) || ts.isCaseClause(p)) return true;
  if (ts.isEnumMember(p) || ts.isTypeAliasDeclaration(p) || ts.isInterfaceDeclaration(p) || ts.isTypeNode(p)) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p)) && p.name === node) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true;
  if (ts.isBinaryExpression(p) && COMPARE.has(p.operatorToken.kind)) return true;
  if (ts.isTaggedTemplateExpression(p)) return true;
  if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && MACHINE_KEYS.has(p.name.text)) return true;
  if (ts.isPropertyAssignment(p) && ts.isStringLiteral(p.name) && MACHINE_KEYS.has(p.name.text)) return true;
  // new Error("..."), throw "...", and the argument of a plumbing call.
  if ((ts.isNewExpression(p) || ts.isCallExpression(p)) && p.arguments?.includes(node)) {
    const callee = p.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : null;
    if (ts.isNewExpression(p) && ts.isIdentifier(callee) && /Error$/.test(callee.text)) return true;
    if (name && PLUMBING.has(name)) return true;
    if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "console") return true;
  }
  if (ts.isThrowStatement(p)) return true;
  // A literal in an array that feeds a lookup (`["a", "b"].includes(x)`).
  if (ts.isArrayLiteralExpression(p) && ts.isPropertyAccessExpression(p.parent) && ["includes", "indexOf", "join"].includes(p.parent.name.text)) return true;
  return false;
}

/**
 * The prose literals of one source file: `{ line, text, entry }` each, in source order.
 * A literal on a line (or the line below a line) carrying `email-words-ok: <reason>` is left out; the reason is read in review.
 */
export function emailProse(text, fileName = "file.ts") {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = text.split("\n");
  const out = [];
  const visit = (node) => {
    const isLit = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node);
    if (isLit) {
      const raw = textOfLiteral(node);
      if (raw !== null && !inMachineContext(node, sf) && looksLikeEmailProse(raw)) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
        const waived = /email-words-ok:/.test(lines[line] ?? "") || /email-words-ok:/.test(lines[line - 1] ?? "");
        if (!waived) out.push({ line: line + 1, text: readableText(raw), entry: entryOf(raw) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** Entries counted: `{ entry: n }` for a list of prose literals. */
export function countEntries(prose) {
  const counts = {};
  for (const p of prose) counts[p.entry] = (counts[p.entry] ?? 0) + 1;
  return counts;
}

/**
 * Does a file reach the post office door or build an email document? Names the signal, or null. Used to find a producer nobody listed.
 * `import { post } from "./postOffice"`, a `post(` call on the comms post office, `composeEmail`, `renderTemplate`, `renderLetterFrame`,
 * or a type the door takes (`OutgoingEmail`).
 */
export function producerSignal(text) {
  const signals = [
    [/\bimport\s*\{[^}]*\bpost\b[^}]*\}\s*from\s*["'][^"']*postOffice["']/, "imports post() from the post office"],
    [/\bpost\(\s*(?:deps|d|ctx)\.(?:postOffice|commsPostOffice)\b/, "calls post() on the comms post office"],
    [/\bcomposeEmail\s*\(/, "calls composeEmail"],
    [/\brenderTemplate\s*\(/, "calls renderTemplate"],
    [/\brenderLetterFrame\s*\(/, "calls renderLetterFrame"],
    [/\bOutgoingEmail\b/, "builds an OutgoingEmail"],
    [/\bpostEmail\s*\(/, "calls postEmail"],
  ];
  for (const [re, why] of signals) if (re.test(text)) return why;
  return null;
}

// ── Scoped reading: only some declarations of a file ────────────────────────

/** The names a file declares at its top level (functions, constants, classes), for a scope that names some of them. */
export function declaredNames(text, fileName = "file.ts") {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const names = new Set();
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.name) names.add(st.name.text);
    else if (ts.isClassDeclaration(st) && st.name) names.add(st.name.text);
    else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text);
  }
  return names;
}

/** The prose literals inside the named top-level declarations of a file, and the names that are not there. */
export function emailProseIn(text, fileName, only) {
  if (!only) return { prose: emailProse(text, fileName), missing: [] };
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const want = new Set(only);
  const found = new Set();
  const lines = text.split("\n");
  const prose = [];
  const visit = (node) => {
    const isLit = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node);
    if (isLit) {
      const raw = textOfLiteral(node);
      if (raw !== null && !inMachineContext(node, sf) && looksLikeEmailProse(raw)) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
        if (!/email-words-ok:/.test(lines[line] ?? "") && !/email-words-ok:/.test(lines[line - 1] ?? "")) prose.push({ line: line + 1, text: readableText(raw), entry: entryOf(raw) });
      }
    }
    ts.forEachChild(node, visit);
  };
  for (const st of sf.statements) {
    const names = ts.isFunctionDeclaration(st) && st.name ? [st.name.text] : ts.isVariableStatement(st) ? st.declarationList.declarations.filter((d) => ts.isIdentifier(d.name)).map((d) => d.name.text) : [];
    const hit = names.filter((n) => want.has(n));
    if (hit.length) {
      hit.forEach((n) => found.add(n));
      visit(st);
    }
  }
  return { prose, missing: only.filter((n) => !found.has(n)) };
}

// ── The gate: measure, then judge ───────────────────────────────────────────


/** Every non-test source file under server/ and shared/, as repo-relative paths with forward slashes. */
export function sourceFilesOf(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(path.relative(root, full).split(path.sep).join("/"));
    }
  };
  for (const top of ["server", "shared"]) if (fs.existsSync(path.join(root, top))) walk(path.join(root, top));
  return out.sort();
}

/** The families a scope names for recipient-facing files, in order. */
export const familiesOf = (scope) => Object.keys(scope.recipient);

/** The file lists of a scope, by kind: where each file stands. */
export function placesOf(scope) {
  const places = new Map();
  const put = (file, place) => {
    const at = places.get(file) ?? [];
    at.push(place);
    places.set(file, at);
  };
  for (const [family, files] of Object.entries(scope.recipient)) for (const f of Object.keys(files)) put(f, `recipient (${family})`);
  for (const kind of ["adminOnly", "alreadyBilingual", "notEmailText"]) for (const f of Object.keys(scope[kind] ?? {})) put(f, kind);
  return places;
}

/**
 * Measure a tree: for each recipient-facing file in the scope, its prose literals counted by entry; and every file that reaches the
 * post office or builds an email and is on no list, with the literals it holds. `registry` holds the entries read from tables
 * (the default templates and the reason lines), by pseudo-file name, `{ "(template defaults)": ["gathering.confirm", ...] }`.
 */
export function measureTree(root, scope, registry = {}, files = sourceFilesOf(root), read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")) {
  const entries = {};
  const family = {};
  const problems = [];
  for (const [fam, list] of Object.entries(scope.recipient)) {
    for (const [file, only] of Object.entries(list)) {
      family[file] = fam;
      let text;
      try {
        text = read(file);
      } catch {
        problems.push(`${file}: the scope names this file as recipient-facing (${fam}) and it does not exist. Remove it from scripts/email-words-scope.json, or fix the path.`);
        continue;
      }
      const { prose, missing } = emailProseIn(text, file, Array.isArray(only) ? only : null);
      for (const m of missing) problems.push(`${file}: the scope names the declaration \`${m}\` and the file declares no such name.`);
      entries[file] = countEntries(prose);
    }
  }
  for (const [pseudo, list] of Object.entries(registry)) {
    entries[pseudo] = Object.fromEntries(list.map((e) => [e, 1]));
    family[pseudo] = pseudo;
  }
  const places = placesOf(scope);
  const unlisted = [];
  for (const rel of files) {
    if (places.has(rel)) continue;
    let text;
    try {
      text = read(rel);
    } catch {
      continue;
    }
    const signal = producerSignal(text);
    if (!signal) continue;
    const prose = emailProse(text, rel);
    if (prose.length) unlisted.push({ file: rel, signal, count: prose.length, first: prose[0].entry });
  }
  for (const [file, kinds] of places) {
    if (kinds.length > 1) problems.push(`${file}: listed twice in scripts/email-words-scope.json (${kinds.join(" and ")}). A file stands in one place.`);
    if (!entries[file] && !kinds[0].startsWith("recipient")) {
      try {
        read(file);
      } catch {
        problems.push(`${file}: listed as ${kinds[0]} in scripts/email-words-scope.json and it does not exist. Remove the line.`);
      }
    }
  }
  return { entries, family, unlisted, problems };
}

/**
 * Every problem between a measurement and the pending baseline, as sentences naming the file and the text. Empty when they agree.
 * `baseline` is `{ total, files: { file: { entry: count } } }`.
 */
export function gateProblems(measured, baseline) {
  const problems = [...measured.problems];
  for (const u of measured.unlisted) {
    problems.push(
      `${u.file}: a new email producer (${u.signal}) writes ${u.count} English-only literal(s) (first: "${u.first}") and is on no list. ` +
        `Put it through the recipient's language, or add it to scripts/email-words-scope.json under recipient (and run the update), adminOnly, alreadyBilingual or notEmailText with its reason.`,
    );
  }
  const listed = baseline.files ?? {};
  const files = new Set([...Object.keys(measured.entries), ...Object.keys(listed)]);
  for (const file of Array.from(files).sort()) {
    const now = measured.entries[file] ?? null;
    const was = listed[file] ?? null;
    if (now === null) {
      problems.push(`${file}: the pending list names this file and the scope does not read it any more. Remove it from scripts/email-words-pending-baseline.json.`);
      continue;
    }
    for (const [entry, n] of Object.entries(now)) {
      const allowed = was?.[entry] ?? 0;
      if (n > allowed) problems.push(`${file}: "${entry}" is English-only recipient text, ${n} time(s), and the pending list allows ${allowed}. Give it Spanish, or it is new English and has to go through the recipient's language.`);
    }
    for (const [entry, n] of Object.entries(was ?? {})) {
      const have = now[entry] ?? 0;
      if (have < n) problems.push(`${file}: the pending list holds "${entry}" ${n} time(s) and the source has ${have}. It only shrinks: lower it in scripts/email-words-pending-baseline.json (npx tsx scripts/email-words-pending.ts --update).`);
    }
  }
  if (typeof baseline.total === "number" && baseline.total !== Object.values(listed).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0)) {
    problems.push(`The pending list's total (${baseline.total}) is not the sum of its entries. Rewrite it with the update command.`);
  }
  return problems;
}

/** The pending list for a measurement: only the entries that exist now. */
export function baselineOf(measured, note) {
  const files = {};
  let total = 0;
  for (const file of Object.keys(measured.entries).sort()) {
    const m = measured.entries[file];
    const keys = Object.keys(m).sort();
    if (!keys.length) continue;
    files[file] = Object.fromEntries(keys.map((k) => [k, m[k]]));
    total += keys.reduce((a, k) => a + m[k], 0);
  }
  return { note, total, files };
}

/** The sum per family of a measurement, for a report. */
export function familyTotals(measured) {
  const out = {};
  for (const [file, m] of Object.entries(measured.entries)) {
    const fam = measured.family[file] ?? file;
    out[fam] = (out[fam] ?? 0) + Object.values(m).reduce((a, b) => a + b, 0);
  }
  return out;
}
