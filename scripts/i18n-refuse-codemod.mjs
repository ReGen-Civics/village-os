#!/usr/bin/env node
/**
 * THE REFUSAL CODEMOD (phase 2b of the no-hard-coded-English effort; docs/I18N.md, "Words the server writes").
 *
 * Phase 2a gave the server one helper, `refuse(res, status, code, english, values?)` (server/lib/refuse.ts), and the
 * client one table of messages, one per code (client/src/lib/serverWords/). About 2,300 refusals in server/ still say
 * `res.status(400).json({ error: "English" })` with no code, so a member reads them in English whatever the language
 * and Edit words cannot find them. This script rewrites them, deterministically, and writes the client message for each.
 *
 *   node scripts/i18n-refuse-codemod.mjs                       dry run over all of server/: counts, nothing written
 *   node scripts/i18n-refuse-codemod.mjs --family session      only that family's sites (the report and the edits)
 *   node scripts/i18n-refuse-codemod.mjs --files server/lib/   only files whose path contains that text (repeatable)
 *   node scripts/i18n-refuse-codemod.mjs --apply ...           rewrite the files and append the client messages
 *   node scripts/i18n-refuse-codemod.mjs --forwarders --apply  also `json({ error: r.error })` -> `refuseWith(res, S, r)`
 *   node scripts/i18n-refuse-codemod.mjs --forwarders-from economy --apply   only where `r` came from a call into ./lib/economy
 *   node scripts/i18n-refuse-codemod.mjs --only-forwarders ...  leave every other site alone (the handed-on pass on its own)
 *   node scripts/i18n-refuse-codemod.mjs --extra --apply       also a body with more fields: they go in refuse's `extra`
 *   node scripts/i18n-refuse-codemod.mjs --string-values --apply   wrap every `values` entry in String(...) (when tsc says a value is not a string or number)
 *   node scripts/i18n-refuse-codemod.mjs --allow-file x.json   "server/file.ts:line" of objects a person read and judged to be refusals a member
 *                                                              reads (a bare `{ error }`, a table of refusals, a body held in a constant, a body with a spread
 *                                                              that was read and holds no code): they take the same `...refusalWords(...)` spread as an outcome
 *   node scripts/i18n-refuse-codemod.mjs --forward-file x.json "server/file.ts:line" of handed-on refusals whose carrier a person traced to an outcome
 *                                                              that carries a code (with --only-forwarders --extra; other fields go in refuseWith's `extra`)
 *   node scripts/i18n-refuse-codemod.mjs --json out.json       the report as JSON too
 *
 * ALSO REWRITTEN (the hand-work pass; each has its own shape in server/lib/refuseRewrite.verify.test.ts):
 *   `error: REVIEW_WORDS.notFound` (a constant that reads to a plain string, scripts/lib/refuseConstants.mjs)  ->  `refuse(res, 404, "review.notFound", REVIEW_WORDS.notFound)`
 *   `error: c ? "A" : "B"` (every branch words)       ->  `c ? refuse(res, N, "x.a", "A") : refuse(res, N, "x.b", "B")`
 *   `res.status(429).set("Retry-After", "600").json({ error: "..." })`  ->  `refuse(res.set("Retry-After", "600"), 429, "x.y", "...")`
 *   `res.status(r.status).json({ error: r.error, ballotId })` (--extra with --forwarders-from / --forward-file)  ->  `refuseWith(res, r.status, r, { ballotId })`
 *   a status that only reads (a name, a property, a ternary) is kept as written; one that calls anything stays listed.
 *   node scripts/i18n-refuse-codemod.mjs --normalize           rewrite every family file sorted and without a repeated code
 *                                                              (what to run after a merge that kept both sides of common.ts)
 *
 * WHAT IS REWRITTEN, and nothing else:
 *   `X.status(N).json({ error: "English" })`   ->  `refuse(res, N, "area.slug", "English")`
 *   `X.status(N).json({ error: `Only ${n} left` })` -> `refuse(res, N, "area.slug", "Only {n} left", { n })`
 *   `{ ok: false, status: 400, error: "English" }` (an outcome a library returns, the shape 2a uses in lib/gratitude.ts)
 *                                              ->  `{ ok: false, status: 400, ...refusalWords("area.slug", "English") }`
 * The status and the `error` text come out byte for byte as they went in (`{n}` is filled from `values` by fillWords);
 * only `code` (and `values`) are added. The client message and its context are appended to
 * client/src/lib/serverWords/families/<family>.ts, one file per family so two lanes never edit the same file.
 *
 * THE CODE is `area.slug`: the area is the family (the first word of the file's name; for server/index.ts the first
 * segment of the route's path), the slug is the first few words of the sentence. The SAME sentence anywhere gets ONE
 * code and ONE client message: a sentence already in the table keeps its code, and a sentence that two families both
 * say is minted once, under the family `common`. Two causes that deliberately say the same vague thing keep ONE code
 * (a vague refusal leaks nothing because it is the same words); this script never splits one.
 *
 * WHAT IT WILL NOT GUESS (listed in the report, by kind, never rewritten; a person reads each):
 *   constant-english    the English comes from a constant the reader cannot read (a function, a call, a name declared inside a function): `error: DESK_ERRORS.busy(n)`
 *   function-english    the English comes from a function: `error: refusalForMember(r.error)`
 *   ternary-english     a branch of the ternary is not words (a call, a variable, a machine word), or the ternary is in an outcome, not in a `res` body
 *   dynamic-error       the text is a variable (`e.message`): not words this file writes
 *   typed-code-collision  the outcome's declared type has a `code` of its own (CashTransferResult's "raced")
 *   message-field       the body also carries English in `message` (`{ error: "auth_required", message: "Sign in" }`)
 *   extra-fields        the body has other fields the helper would not carry (rewritten with --extra)
 *   english-in-value    a ${value} holds English words ("already ${status}", `${n === 1 ? "" : "s"}`)
 *   value-may-be-english  a ${value} is named like a state word (status, kind, reason...): judge it by hand
 *   status-not-literal  the status is computed by a call; json-chain-unsupported: a chain with anything but .status() and .set()
 *   receiver-not-res / json-no-status / as-cast
 *   outcome-unclear     an object with `error: "English"` that is not clearly a refusal (no `ok: false`, no 4xx status)
 *   code-field-present  the body or outcome already has a `code`, `values` or a spread
 *   braces / quote-brace  the English has `{`, `}` or an apostrophe touching one: ICU would read it as syntax
 *   comment-inside      a comment sits inside the call
 *   name-clash          the file declares its own `refuse`, `refusalWords` or `refuseWith`
 * An `error` that is a machine word (`auth_required`, `not_holder`) is not prose and is left alone (counted, not listed).
 *
 * server/index.ts: every rewrite stays on the lines it was on (scripts/check-server-index-size.mjs counts lines): a call
 * that spanned three lines is rewritten across three lines, and the file's own `import ... from "./lib/refuse"` is
 * extended in place. Run that guard after every pass.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { makeResolver } from "./lib/refuseConstants.mjs";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const FAMILIES_DIR = path.join(ROOT, "client", "src", "lib", "serverWords", "families");
const SERVER_DIR = path.join(ROOT, "server");
const REFUSE_FILE = path.join(SERVER_DIR, "lib", "refuse");

/** The names the helper exports; a file that declares one of its own is skipped, not patched. */
const HELPERS = ["refuse", "refusalWords", "refuseWith"];

// ---------------------------------------------------------------------------------------------------------------
// Words: what counts as prose, how a file or a route becomes a family, how a sentence becomes a slug.
// ---------------------------------------------------------------------------------------------------------------

/** A sentence a person reads, as opposed to a machine word (`auth_required`, `not_holder`, `refused`). */
export function isProse(s) {
  if (!/[A-Za-z]/.test(s)) return false;
  if (/^[a-z0-9]+(?:[_:.-][a-z0-9]+)*$/.test(s)) return false;
  return /\s/.test(s.trim()) || /^[A-Z][a-z]+[.!]?$/.test(s.trim());
}

/** A trailing plural s folded away, so `/api/quests` and `routes/quest.ts` are one family. */
function singular(w) {
  if (w === "comms") return w;
  if (/[^aeiou]ies$/.test(w)) return w.slice(0, -3) + "y";
  if (/(?:ch|sh|ss|x)es$/.test(w)) return w.slice(0, -2);
  return w.length > 3 && w.endsWith("s") && !/(?:ss|us|is|os|as)$/.test(w) ? w.slice(0, -1) : w;
}

/** `sessionAdvice` -> `session`; `open-proposals` -> `open`. Letters only (a code's first segment is lower-case letters). */
function firstWord(stem) {
  const w = stem.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ")[0] ?? "";
  const camel = w.match(/^[a-z]+|^[A-Z]+(?![a-z])|^[A-Z][a-z]+/)?.[0] ?? w;
  return singular(camel.toLowerCase().replace(/[^a-z]/g, "")) || "misc";
}

/**
 * The family of a file. `server/lib/comms/letters.ts` -> `comms`; `server/lib/sessionAdvice.ts` -> `session`;
 * `server/routes/quests.ts` -> `quest`. server/index.ts has no meaning in its name: `routeArea` says it per route.
 * `overrides` (scripts/i18n-refuse-families.json: { "<stem>": "<family>" }) wins for a file that groups badly.
 */
export function areaOfFile(rel, overrides = {}) {
  const parts = rel.replace(/^server\//, "").replace(/\.tsx?$/, "").split("/");
  const stem = parts[parts.length - 1];
  if (overrides[stem]) return overrides[stem];
  const dir = parts.length > 2 ? parts[1] : null; // lib/comms/x -> comms
  return firstWord(dir ?? stem);
}

/** `/api/admin/players/:id` -> `player`; the first segment after /api/, past `admin`. */
export function routeArea(routePath) {
  const segs = routePath.split("/").filter(Boolean);
  const at = segs[0] === "api" ? 1 : 0;
  let seg = segs[at];
  if ((seg === "admin" || seg === "v1" || seg === "my" || seg === "me") && segs[at + 1]) seg = segs[at + 1];
  if (!seg || seg.startsWith(":")) return "misc";
  return firstWord(seg);
}

const STOP = new Set(["the", "a", "an", "to", "of", "is", "in", "on", "that", "this", "you", "your", "are", "be", "it", "for", "and", "or", "with", "as", "at", "by", "we", "so", "if", "can", "has", "have", "was", "were", "will", "from"]);

/** The first few words of a sentence as a lower-camel slug of letters. A `{name}` adds nothing: it is not what the sentence says. */
export function slugOf(english, words = 5) {
  const ws = english
    .replace(/\{(\w+)\}/g, " ")
    .replace(/['’]/g, "") // "canvas's" is one word, not "canvas" and "s"
    .replace(/\((s|es)\)/g, "$1") // "supporter(s)"
    .split(/[^A-Za-z]+/)
    .map((w) => w.toLowerCase())
    .filter((w) => w && !STOP.has(w));
  const picked = (ws.length ? ws : ["refusal"]).slice(0, words);
  const slug = picked.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join("");
  return slug.slice(0, 40);
}

/** Four letters from the sentence's hash: the last resort when two different sentences share a slug. */
function hashLetters(english) {
  const h = crypto.createHash("sha1").update(english).digest();
  return Array.from(h.subarray(0, 4), (b) => String.fromCharCode(97 + (b % 26))).join("");
}

/** What a value is called in `{name}`: the identifier or property it is read from. */
function valueName(expr) {
  let e = expr;
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) e = e.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  if (ts.isElementAccessExpression(e)) return valueName(e.expression);
  if (ts.isCallExpression(e)) {
    const callee = ts.isPropertyAccessExpression(e.expression) ? e.expression.name.text : ts.isIdentifier(e.expression) ? e.expression.text : "";
    // A wrapper (String(x), JSON.stringify(x), x.toFixed(1)) is named for what it wraps; any other call for what it is called.
    if (/^(?:String|Number|stringify|toFixed|toString|round|floor|ceil|max|min|join|trim|toLowerCase|toUpperCase|replace|slice|substring|replaceAll)$/.test(callee)) {
      const inner = ts.isPropertyAccessExpression(e.expression) && !/^(?:stringify|round|floor|ceil|max|min)$/.test(callee) ? e.expression.expression : e.arguments[0];
      return inner ? valueName(inner) : "value";
    }
    return callee || "value";
  }
  // `err?.message ?? err` is named for what it reads first, so a message is seen to be one.
  if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || e.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return valueName(e.left);
  return "value";
}

const STATE_WORD = /^(?:status|state|kind|type|reason|phase|mode|level|category|action|outcome|result|verb|direction|words?|text|label|phrase|sentence|copy|noun|from|to|problems?|errors?|err|message|msg|details?|why)$|(?:Status|State|Kind|Type|Reason|Phase|Mode|Level|Category|Action|Outcome|Words?|Text|Label|Phrase|Sentence|Problem|Error|Message|Detail|Why)$/;

function hasEnglish(node) {
  let found = false;
  const words = (t) => /[A-Za-z]/.test(t);
  const walk = (n) => {
    if (found) return;
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && words(n.text) && !(n.parent && ts.isElementAccessExpression(n.parent) && n.parent.argumentExpression === n)) found = true;
    else if ((ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) && words(n.text)) found = true;
    ts.forEachChild(n, walk);
  };
  walk(node);
  return found;
}

// ---------------------------------------------------------------------------------------------------------------
// Scanning one source file.
// ---------------------------------------------------------------------------------------------------------------

/** What is in the `error:` initializer: the English as a `{name}` template and the values, or why it cannot be read. */
function readEnglish(init, sf, probe = null) {
  if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) return { english: init.text, values: [], literal: init.getText(sf) };
  if (!ts.isTemplateExpression(init)) return null;
  let english = init.head.text;
  const values = [];
  const used = new Set();
  let wordy = false;
  let englishValue = false;
  for (const span of init.templateSpans) {
    const e = span.expression;
    if (hasEnglish(e)) englishValue = true;
    // A named constant that is not a number (a sentence, a lookup of words, an env name) is English glued into this sentence; a number is a value.
    let core = e;
    while (ts.isCallExpression(core) && ts.isPropertyAccessExpression(core.expression) && /^(?:toLowerCase|toUpperCase|trim|toString)$/.test(core.expression.name.text)) core = core.expression.expression;
    if (probe && ((ts.isIdentifier(core) || ts.isPropertyAccessExpression(core)) && /^[A-Z][A-Z0-9_]*(?:\.\w+)*$/.test(core.getText(sf)) ? probe(core.getText(sf)) !== "number" : ts.isElementAccessExpression(core) && ts.isIdentifier(core.expression) && /^[A-Z][A-Z0-9_]*$/.test(core.expression.text))) englishValue = true;
    let name = valueName(e).replace(/[^A-Za-z0-9_]/g, "_");
    if (/^\d/.test(name)) name = "value" + name;
    if (STATE_WORD.test(name)) wordy = true;
    let unique = name;
    for (let i = 2; used.has(unique); i++) unique = name + i;
    used.add(unique);
    values.push({ name: unique, text: e.getText(sf) });
    english += `{${unique}}` + span.literal.text;
  }
  return { english, values, literal: init.getText(sf), wordy, englishValue };
}

/** `ok: false` or a 4xx/5xx `status: <number>`: the shapes of an outcome a library returns when it refuses. */
function refusalShaped(obj) {
  for (const p of obj.properties) {
    if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name)) continue;
    let v = p.initializer;
    while (ts.isAsExpression(v) || ts.isParenthesizedExpression(v)) v = v.expression;
    if (p.name.text === "ok" && v.kind === ts.SyntaxKind.FalseKeyword) return true;
    if (p.name.text === "status" && ts.isNumericLiteral(v) && Number(v.text) >= 400) return true;
  }
  return false;
}

/** A status expression that only reads: a number, a name, a property, a ternary or a comparison of those. Never a call, an assignment or an await. */
function pureExpr(e) {
  if (ts.isNumericLiteral(e) || ts.isIdentifier(e) || ts.isStringLiteral(e)) return true;
  if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) return pureExpr(e.expression);
  if (ts.isPropertyAccessExpression(e)) return pureExpr(e.expression);
  if (ts.isConditionalExpression(e)) return pureExpr(e.condition) && pureExpr(e.whenTrue) && pureExpr(e.whenFalse);
  if (ts.isBinaryExpression(e)) return e.operatorToken.kind >= ts.SyntaxKind.FirstBinaryOperator && !(e.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && e.operatorToken.kind <= ts.SyntaxKind.LastAssignment) && pureExpr(e.left) && pureExpr(e.right);
  return false;
}

function propNames(obj) {
  return obj.properties.map((p) => (ts.isSpreadAssignment(p) ? "..." : p.name ? (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : p.name.getText()) : "?"));
}

/** The /api/ route a node sits inside (`app.get("/api/x", ...)`), or null. */
function enclosingRoute(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && /^(?:get|post|put|patch|delete|use|all)$/.test(n.expression.name.text)) {
      const first = n.arguments[0];
      if (first && ts.isStringLiteral(first) && first.text.startsWith("/")) return first.text;
    }
  }
  return null;
}

/** The ranges where a name of our own hides the helper's (a local `refuse`, an import of that name from elsewhere). */
function helperClashes(sf) {
  const ranges = [];
  const scopeOf = (n) => {
    let p = n.parent;
    if (ts.isParameter(n)) return p;
    while (p && !ts.isBlock(p) && !ts.isSourceFile(p) && !ts.isModuleBlock(p) && !ts.isCaseBlock(p) && !ts.isFunctionLike(p)) p = p.parent;
    return p ?? sf;
  };
  const walk = (n) => {
    if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n)) && n.name && ts.isIdentifier(n.name) && HELPERS.includes(n.name.text)) {
      const sc = scopeOf(n);
      ranges.push([sc.getStart(sf), sc.getEnd(), n.name.text]);
    }
    if (ts.isImportSpecifier(n) && HELPERS.includes(n.name.text) && !/(?:^|\/)refuse$/.test(n.parent.parent.parent.moduleSpecifier.text)) ranges.push([0, sf.getEnd(), n.name.text]);
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return ranges;
}

/**
 * Where a handed-on refusal came from: `const r = await refundGrant(...)` above `res.status(...).json({ error: r.error })`,
 * with `refundGrant` imported from "./lib/economy", answers "economy". Null when the carrier is not read from a call to an import.
 */
function originOf(sf, site, carrier) {
  const imports = new Map();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause) continue;
    const stem = st.moduleSpecifier.text.split("/").pop();
    const nb = st.importClause.namedBindings;
    if (nb && ts.isNamedImports(nb)) for (const e of nb.elements) imports.set(e.name.text, stem);
    if (nb && ts.isNamespaceImport(nb)) imports.set(nb.name.text, stem);
    if (st.importClause.name) imports.set(st.importClause.name.text, stem);
  }
  let best = null;
  const walk = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === carrier && n.getStart(sf) < site.start && (!best || n.getStart(sf) > best.getStart(sf))) best = n;
    ts.forEachChild(n, walk);
  };
  walk(sf);
  let init = best?.initializer;
  while (init && (ts.isAwaitExpression(init) || ts.isParenthesizedExpression(init) || ts.isAsExpression(init))) init = init.expression;
  if (!init || !ts.isCallExpression(init)) return null;
  let callee = init.expression;
  while (ts.isPropertyAccessExpression(callee)) callee = callee.expression;
  return ts.isIdentifier(callee) ? (imports.get(callee.text) ?? null) : null;
}

/**
 * Every refusal-shaped `error:` in one file: { sites, skipped, machine }.
 *   sites    rewritable: { kind: "res" | "outcome" | "forward", start, end, status, english, values, extra, area, line }
 *   skipped  { reason, line, english? }
 *   machine  how many `error: "snake_case"` words were left alone as not prose
 */
export function scanSource(text, rel, opts = {}) {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const sites = [];
  const skipped = [];
  let machine = 0;
  const fileArea = areaOfFile(rel, opts.overrides);
  const isIndex = rel === "server/index.ts";
  const clashes = helperClashes(sf);
  // Types of this file that already have a `code` of their own (CashTransferResult's "raced" | "already_paid"): an outcome returned as one cannot also carry ours.
  const codeTypes = new Set();
  for (const st of sf.statements) if ((ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st)) && /\bcode\??\s*:/.test(st.getText(sf))) codeTypes.add(st.name.text);
  const typedCode = (node) => {
    for (let n = node.parent; n; n = n.parent) {
      if (ts.isFunctionLike(n) && n.type) {
        const t = n.type.getText(sf);
        return /\bcode\??\s*:/.test(t) || [...codeTypes].some((name) => new RegExp(`\\b${name}\\b`).test(t));
      }
    }
    return false;
  };
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const skip = (reason, n, english) => skipped.push({ reason, line: lineOf(n), ...(english === undefined ? {} : { english }) });

  const visit = (n) => {
    if (ts.isPropertyAssignment(n) && ((ts.isIdentifier(n.name) && n.name.text === "error") || (ts.isStringLiteral(n.name) && n.name.text === "error"))) {
      handle(n);
    }
    ts.forEachChild(n, visit);
  };

  /** The sibling `.set(...)` calls of a `res` chain, as source text, or null when the chain holds anything but `.status(N)` and `.set(...)`. */
  function resChain(call) {
    // `call` is `<chain>.json(obj)`; walk the chain down to its base identifier.
    const calls = [];
    let cur = call.expression.expression;
    while (ts.isCallExpression(cur) && ts.isPropertyAccessExpression(cur.expression)) {
      calls.unshift(cur);
      cur = cur.expression.expression;
    }
    if (!calls.length) return { reason: "json-no-status" };
    if (!(ts.isIdentifier(cur) && cur.text === "res")) return { reason: "receiver-not-res" };
    const statuses = calls.filter((c) => c.expression.name.text === "status");
    const sets = calls.filter((c) => c.expression.name.text === "set");
    if (statuses.length !== 1 || statuses.length + sets.length !== calls.length) return { reason: statuses.length ? "json-chain-unsupported" : "json-no-status" };
    if (statuses[0].arguments.length !== 1 || !pureExpr(statuses[0].arguments[0])) return { reason: "status-not-literal" };
    return { status: statuses[0].arguments[0].getText(sf), recv: sets.length ? "res" + sets.map((c) => `.set(${c.arguments.map((a) => a.getText(sf)).join(", ")})`).join("") : "res", start: cur.getStart(sf), end: call.getEnd() };
  }

  const probe = opts.probe ? (expr) => opts.probe(rel, expr) : null;

  /** `error: CONSTANT` or `error: TABLE.key` that reads to a plain string: the English is the constant's, the call keeps naming it. */
  function constantRead(init) {
    if (!opts.resolve) return null;
    const txt = init.getText(sf);
    if (!/^[A-Z][A-Z0-9_]*(?:\.[A-Za-z_]\w*)*$/.test(txt)) return null;
    const english = opts.resolve(rel, txt);
    return english === null ? null : { english, values: [], literal: txt, constant: txt };
  }

  /** A ternary whose every branch is words (a literal, a template or a plain constant): its tree, or null. */
  function treeOf(e) {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isConditionalExpression(e)) {
      const yes = treeOf(e.whenTrue);
      const no = yes && treeOf(e.whenFalse);
      return yes && no ? { cond: e.condition.getText(sf), yes, no } : null;
    }
    const leaf = readEnglish(e, sf, probe) ?? constantRead(e);
    return leaf ? { leaf } : null;
  }
  const leavesOf = (t) => (t.leaf ? [t.leaf] : [...leavesOf(t.yes), ...leavesOf(t.no)]);

  function handle(prop) {
    const obj = prop.parent;
    const init = prop.initializer;
    const allowed = opts.allow?.has(`${rel}:${lineOf(prop)}`) === true;
    // `error: r.error` is a refusal handed on, not words.
    if (ts.isPropertyAccessExpression(init) && init.name.text === "error" && ts.isIdentifier(init.expression)) {
      const call = obj.parent;
      if (ts.isCallExpression(call) && call.arguments[0] === obj && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "json") {
        const inner = call.expression.expression;
        // Other fields ride along in refuseWith's `extra` (--extra); a `code` or `values` of their own, or a spread that could hold one, stays as it was.
        const others = obj.properties.filter((p) => p !== prop);
        const carriesOthers = others.every((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && !["code", "values"].includes(p.name.getText(sf)) ? true : ts.isSpreadAssignment(p) && ts.isParenthesizedExpression(p.expression));
        const forwardable = others.length === 0 || (opts.extra && carriesOthers && !/\/\/|\/\*/.test(text.slice(call.getStart(sf), call.getEnd())));
        if (forwardable && ts.isCallExpression(inner) && ts.isPropertyAccessExpression(inner.expression) && inner.expression.name.text === "status" && ts.isIdentifier(inner.expression.expression) && inner.expression.expression.text === "res" && inner.arguments.length === 1) {
          sites.push({ kind: "forward", start: inner.expression.expression.getStart(sf), end: call.getEnd(), status: inner.arguments[0].getText(sf), carrier: init.expression.text, extra: others.length ? `{ ${others.map((p) => p.getText(sf)).join(", ")} }` : null, line: lineOf(prop), origin: null });
          return;
        }
      }
    }
    let read = readEnglish(init, sf, probe) ?? constantRead(init);
    let tree = null;
    if (!read && ts.isConditionalExpression(init)) {
      tree = treeOf(init);
      if (tree && !leavesOf(tree).every((l) => isProse(l.english.replace(/\{\w+\}/g, "x")))) tree = null;
      if (tree) read = { ...leavesOf(tree)[0], tree };
    }
    if (!read) {
      // Not a literal. English from a ternary's branches, a constant or a function: listed.
      if (hasEnglish(init)) skip("ternary-english", prop, init.getText(sf).slice(0, 60));
      else if (/^[A-Z][A-Z0-9_]+(?:\.|$)/.test(init.getText(sf))) skip("constant-english", prop, init.getText(sf).slice(0, 60));
      else if (ts.isCallExpression(init)) skip("function-english", prop, init.getText(sf).slice(0, 60));
      else skip("dynamic-error", prop, init.getText(sf).slice(0, 60));
      return;
    }
    if (!tree && !isProse(read.english.replace(/\{\w+\}/g, "x"))) {
      machine++;
      return;
    }
    const english = read.english;
    const call = obj.parent;
    const names = propNames(obj);
    // The context the object sits in decides the kind.
    let kind = null;
    let status = null;
    let recv = "res";
    let replaceStart = 0;
    let replaceEnd = 0;
    if (ts.isCallExpression(call) && call.arguments[0] === obj && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "json") {
      const chain = resChain(call);
      if (chain.reason) return skip(chain.reason, prop, english);
      kind = tree ? "ternary" : "res";
      ({ status, recv, start: replaceStart, end: replaceEnd } = chain);
    } else if (tree) {
      return skip("ternary-english", prop, english);
    } else if (ts.isReturnStatement(call) || (ts.isParenthesizedExpression(call) && ts.isArrowFunction(call.parent) && call.parent.body === call)) {
      if (!refusalShaped(obj) && !allowed) return skip("outcome-unclear/return-not-ok-false", prop, english);
      kind = "outcome";
      replaceStart = prop.getStart(sf);
      replaceEnd = prop.getEnd();
    } else if (ts.isPropertyAssignment(call) && call.name.getText(sf) === "body" && ts.isObjectLiteralExpression(call.parent) && refusalShaped(call.parent)) {
      // A door's refusal, `{ status: 403, body: { error } }`: the body is sent as it stands (lib/holderDoor.ts).
      kind = "outcome";
      replaceStart = prop.getStart(sf);
      replaceEnd = prop.getEnd();
    } else if (ts.isAsExpression(call) || ts.isSatisfiesExpression?.(call)) {
      return skip("as-cast", prop, english);
    } else {
      const holder = ts.isPropertyAssignment(call) ? `property-${call.name.getText(sf)}` : ts.SyntaxKind[call.kind].replace(/Expression$|Declaration$|Statement$/, "").toLowerCase();
      if (!allowed) return skip(`outcome-unclear/${holder.replace(/^property-(?!body$).*/, "property-other")}`, prop, english);
      // A person read this object and says it is a refusal a member reads (--allow-file): its words take the spread, its other fields stay.
      kind = "outcome";
      replaceStart = prop.getStart(sf);
      replaceEnd = prop.getEnd();
    }
    // Only the helper this rewrite would call can clash: a file's own `refuse` does not stop an outcome from taking `refusalWords`.
    const needs = kind === "outcome" ? "refusalWords" : "refuse";
    if (clashes.some(([a, b, name]) => name === needs && prop.getStart(sf) >= a && prop.getEnd() <= b)) return skip("name-clash", prop, english);
    const leaves = tree ? leavesOf(tree) : [read];
    for (const leaf of leaves) {
      if (/[{}]/.test(leaf.english.replace(/\{\w+\}/g, "")) || /\{\w*\{|\}\w*\}/.test(leaf.english)) return skip("braces", prop, leaf.english);
      if (/'\{|\}'/.test(leaf.english)) return skip("quote-brace", prop, leaf.english);
      if (leaf.englishValue && !allowed) return skip("english-in-value", prop, leaf.english);
      if (leaf.wordy && !allowed) return skip("value-may-be-english", prop, leaf.english);
    }
    if (names.includes("message") && kind !== "outcome") return skip("message-field", prop, english);
    // A spread may hold a `code`: only a person who read what it spreads (--allow-file) lets it stay beside the words.
    if (names.some((x) => x === "code" || x === "values" || (x === "..." && !allowed))) return skip("code-field-present", prop, english);
    if (kind === "outcome" && typedCode(prop)) return skip("typed-code-collision", prop, english);
    const others = obj.properties.filter((p) => p !== prop);
    let extra = null;
    if (kind !== "outcome" && others.length) {
      if (!opts.extra) return skip("extra-fields", prop, english);
      extra = `{ ${others.map((p) => p.getText(sf)).join(", ")} }`;
    }
    // A comment inside the replaced range would be lost: leave the call to a person.
    let range = text.slice(replaceStart, replaceEnd);
    for (const leaf of leaves) range = range.replace(leaf.literal, "");
    if (/\/\/|\/\*/.test(range)) return skip("comment-inside", prop, english);
    const route = isIndex ? enclosingRoute(prop) : null;
    const area = isIndex ? (route ? routeArea(route) : "misc") : fileArea;
    const site = { kind, start: replaceStart, end: replaceEnd, status, recv, english, values: read.values, constant: read.constant ?? null, extra, area, line: lineOf(prop), where: isIndex && route ? route : rel };
    if (tree) {
      const parent = call.parent;
      Object.assign(site, { tree, leaves, parens: !(ts.isReturnStatement(parent) || ts.isExpressionStatement(parent) || (ts.isArrowFunction(parent) && parent.body === call)) });
    }
    sites.push(site);
  }
  visit(sf);
  for (const st of sites) if (st.kind === "forward") st.origin = originOf(sf, st, st.carrier);
  return { sites, skipped, machine };
}

// ---------------------------------------------------------------------------------------------------------------
// The client table: families/<family>.ts, one file per family.
// ---------------------------------------------------------------------------------------------------------------

const ENTRY = /^\s*("(?:[^"\\]|\\.)+"):\s*msg\(\{\s*message:\s*("(?:[^"\\]|\\.)*"),\s*context:\s*("(?:[^"\\]|\\.)*")\s*\}\),?\s*(\/\/.*)?$/;

/** The entries of one family file: Map code -> { message, context }. */
export function readFamily(file) {
  const out = new Map();
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = ENTRY.exec(line);
    // A line may end in a comment (`// village-ok: ...` names why a word is there); it is kept with its entry, or a rewrite would drop the line.
    if (m) out.set(JSON.parse(m[1]), { message: JSON.parse(m[2]), context: JSON.parse(m[3]), ...(m[4] ? { note: m[4] } : {}) });
  }
  return out;
}

const HEADER = (family) => `/**
 * The words of the "${family}" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's \`refuse(...)\` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
`;

export function familyText(family, entries) {
  const lines = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([code, e]) => `  ${JSON.stringify(code)}: msg({ message: ${JSON.stringify(e.message)}, context: ${JSON.stringify(e.context)} }),${e.note ? ` ${e.note}` : ""}`);
  return `${HEADER(family)}${lines.join("\n")}\n};\n`;
}

/** Every family on disk: Map family -> Map code -> entry. */
export function readTable(dir = FAMILIES_DIR) {
  const families = new Map();
  if (!fs.existsSync(dir)) return families;
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts")).sort()) families.set(f.replace(/\.ts$/, ""), readFamily(path.join(dir, f)));
  return families;
}

/** The English a server call already sends, by literal, in files that use the helper: so a sentence coded by hand keeps its code. */
export function existingServerCodes(files) {
  const byEnglish = new Map();
  const STR = String.raw`"((?:[^"\\\n]|\\.)*)"`;
  const re = new RegExp(String.raw`\b(?:refuse\(\s*res\s*,\s*\d{3}|refusalWords\()\s*,?\s*"([A-Za-z][\w.]*)"\s*,\s*${STR}`, "g");
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    if (!text.includes("refus")) continue;
    for (const m of text.matchAll(re)) {
      try {
        byEnglish.set(JSON.parse(`"${m[2]}"`), m[1]);
      } catch {
        /* unreadable literal: the gate says so */
      }
    }
  }
  return byEnglish;
}

// ---------------------------------------------------------------------------------------------------------------
// Minting codes, then editing text.
// ---------------------------------------------------------------------------------------------------------------

function humanArea(where) {
  const stem = where.replace(/^server\//, "").replace(/\.tsx?$/, "").split("/").pop() ?? where;
  if (where.startsWith("/")) return routeArea(where);
  if (where === "server/index.ts") return "the app";
  return stem.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").toLowerCase();
}

/** A sentence with its `{name}`s replaced by their positions: `unknown token "{slug}"` and `unknown token "{tokenSlug}"` are one sentence. */
export function normKey(english) {
  let i = 0;
  return english.replace(/\{\w+\}/g, () => `{${i++}}`);
}

/** The names of a sentence's `{name}`s, in order. */
function placeholderNames(english) {
  return [...english.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
}

/**
 * The code and the client entry of every distinct sentence among `all` (the sites of the WHOLE tree, so the answer does not
 * depend on which family a lane runs). `known` is english -> code from the table and the calls already written.
 *
 * One sentence is ONE code even when two files name its values differently: the first English written (or the one the table
 * already has) is the canonical one, and `canonOf` says, for each English as a site wrote it, which canonical English it becomes.
 */
export function mint(all, known) {
  const planByKey = new Map(); // normKey -> { code, english }
  const taken = new Map(); // code -> normKey
  for (const [e, c] of known) {
    planByKey.set(normKey(e), { code: c, english: e });
    taken.set(c, normKey(e));
  }
  const areasOf = new Map();
  for (const s of all) (areasOf.get(normKey(s.english)) ?? areasOf.set(normKey(s.english), new Set()).get(normKey(s.english))).add(s.area);
  const fresh = new Map(); // code -> { message, context }
  for (const s of all) {
    const key = normKey(s.english);
    if (planByKey.has(key)) continue;
    const area = areasOf.get(key).size > 1 ? "common" : s.area;
    let code = `${area}.${slugOf(s.english, 5)}`;
    for (const words of [7, 9]) {
      if (!taken.has(code) || taken.get(code) === key) break;
      code = `${area}.${slugOf(s.english, words)}`;
    }
    if (taken.has(code) && taken.get(code) !== key) code = `${area}.${slugOf(s.english, 5)}${hashLetters(s.english)[0].toUpperCase()}${hashLetters(s.english).slice(1)}`;
    planByKey.set(key, { code, english: s.english });
    taken.set(code, key);
    fresh.set(code, { message: s.english, context: `server message: ${area === "common" ? "several places" : humanArea(s.where)}` });
  }
  const codeOf = new Map();
  const canonOf = new Map();
  for (const s of all) {
    const plan = planByKey.get(normKey(s.english));
    codeOf.set(s.english, plan.code);
    canonOf.set(s.english, plan.english);
  }
  return { codeOf, canonOf, fresh };
}

/** The site as the canonical English says it: the same values, under the canonical names. */
export function canonicalSite(site, canonical) {
  if (canonical === site.english) return site;
  const names = placeholderNames(canonical);
  return { ...site, english: canonical, values: site.values.map((v, i) => ({ name: names[i] ?? v.name, text: v.text })) };
}

/** The same number of lines out as in: the new call's arguments take the old range's line breaks. */
function lineNeutral(args, oldText, indent) {
  const n = (oldText.match(/\n/g) ?? []).length;
  if (n === 0) return args.join(", ");
  let out = args[0];
  for (let i = 1; i < args.length; i++) out += (i <= n ? ",\n" + indent + "  " : ", ") + args[i];
  const left = n - Math.max(0, Math.min(n, args.length - 1));
  return out + "\n".repeat(left);
}

/** `--string-values` wraps each value in String(...), which says what a template says (`${undefined}` is "undefined") and always type-checks. */
let stringValues = false;
function valuesText(values) {
  const one = (v) => {
    const text = stringValues && !/^String\(/.test(v.text) ? `String(${v.text})` : v.text;
    return v.name === text ? v.name : `${v.name}: ${text}`;
  };
  return `{ ${values.map(one).join(", ")} }`;
}

/** The new text for one site. */
export function rewriteOf(site, code, text) {
  const old = text.slice(site.start, site.end);
  const lineStart = text.lastIndexOf("\n", site.start) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? "";
  if (site.kind === "forward") return "refuseWith(" + lineNeutral(["res", site.status, site.carrier, ...(site.extra ? [site.extra] : [])], old, indent) + ")";
  const english = site.constant ?? JSON.stringify(site.english);
  if (site.kind === "outcome") {
    const args = [JSON.stringify(code), english, ...(site.values.length ? [valuesText(site.values)] : [])];
    return "...refusalWords(" + lineNeutral(args, old, indent) + ")";
  }
  const args = [site.recv ?? "res", site.status, JSON.stringify(code), english];
  if (site.values.length || site.extra) args.push(site.values.length ? valuesText(site.values) : "undefined");
  if (site.extra) args.push(site.extra);
  return "refuse(" + lineNeutral(args, old, indent) + ")";
}

/**
 * A ternary's refusal, one call per branch: `res.status(N).json({ error: c ? "A" : "B" })` becomes
 * `c ? refuse(res, N, "x.a", "A") : refuse(res, N, "x.b", "B")` (in parentheses when it sits inside a larger expression). The condition is the
 * same text, the status is the same on every branch, and the lines are kept as many as they were.
 */
export function rewriteTernary(site, codeOf, canonOf, text) {
  const old = text.slice(site.start, site.end);
  const lineStart = text.lastIndexOf("\n", site.start) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? "";
  const SEP = "\u0001";
  const newlines = (s) => (s.match(/\n/g) ?? []).length;
  const lastOf = (n) => (n.leaf ? n.leaf : lastOf(n.no));
  const last = lastOf(site.tree);
  const leafCount = (n) => (n.leaf ? 1 : leafCount(n.yes) + leafCount(n.no));
  const condLines = (n) => (n.leaf ? 0 : newlines(n.cond) + condLines(n.yes) + condLines(n.no));
  // Lines the old text had that the new one keeps by itself: the conditions' own. The rest go where a break reads well: before each `?` and
  // `:` first, and past those between the last call's arguments.
  const k = newlines(old) - condLines(site.tree);
  if (k < 0) throw new Error(`a ternary refusal would take more lines than it had (${old.slice(0, 40)})`);
  const slots = 2 * (leafCount(site.tree) - 1);
  const spare = Math.max(0, k - slots);
  const leafCall = (leaf) => {
    const canon = canonicalSite(leaf, canonOf.get(leaf.english));
    const args = [site.recv, site.status, JSON.stringify(codeOf.get(leaf.english)), leaf.constant ?? JSON.stringify(canon.english)];
    if (leaf.values.length || site.extra) args.push(leaf.values.length ? valuesText(canon.values) : "undefined");
    if (site.extra) args.push(site.extra);
    return "refuse(" + (leaf === last ? lineNeutral(args, "\n".repeat(spare), indent) : args.join(", ")) + ")";
  };
  const piece = (n) => {
    if (n.leaf) return leafCall(n.leaf);
    const yes = n.yes.leaf ? piece(n.yes) : `(${piece(n.yes)})`;
    return `${n.cond}${SEP}? ${yes}${SEP}: ${piece(n.no)}`;
  };
  let body = piece(site.tree);
  if (site.parens) body = `(${body})`;
  let used = 0;
  return body
    .split(SEP)
    .map((part, i) => (i === 0 ? part : (used++ < k ? "\n" + indent + "  " : " ") + part))
    .join("");
}


/** The import of the helper, extended in place when the file has one (no new line), else added after the last import. */
export function withImport(text, rel, names) {
  const need = [...names].sort();
  if (!need.length) return text;
  const existing = /import\s*\{([^}]*)\}\s*from\s*"([./]+(?:\/lib)?\/refuse)"\s*;?/.exec(text);
  if (existing) {
    const have = existing[1].split(",").map((s) => s.trim()).filter(Boolean);
    const union = [...new Set([...have, ...need])].sort();
    if (union.length === have.length) return text;
    const replaced = existing[0].replace(/\{[^}]*\}/, `{ ${union.join(", ")} }`);
    return text.slice(0, existing.index) + replaced + text.slice(existing.index + existing[0].length);
  }
  let spec = path.relative(path.dirname(path.join(ROOT, rel)), REFUSE_FILE).split(path.sep).join("/");
  if (!spec.startsWith(".")) spec = "./" + spec;
  const line = `import { ${need.join(", ")} } from "${spec}";\n`;
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true);
  let at = 0;
  for (const st of sf.statements) if (ts.isImportDeclaration(st)) at = st.getEnd() + 1;
  return text.slice(0, at) + line + text.slice(at);
}

/** Apply a file's edits (from the end) and its import; returns the new text. */
export function applyEdits(text, rel, edits) {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  const names = new Set();
  for (const e of edits) names.add(e.helper);
  return withImport(out, rel, names);
}

/** The new text for one prose site: a ternary is one call per branch, anything else one call. */
function editText(site, codeOf, canonOf, text) {
  if (site.kind === "ternary") return rewriteTernary(site, codeOf, canonOf, text);
  return rewriteOf(canonicalSite(site, canonOf.get(site.english)), codeOf.get(site.english), text);
}

/** One file on its own, for the tests: scan, mint among its own sentences, rewrite. */
export function transformSource(text, rel, { known = new Map(), extra = false, forwarders = false, overrides = {}, resolve = null, allow = null } = {}) {
  const r = scanSource(text, rel, { extra, overrides, resolve, allow });
  const prose = r.sites.filter((s) => s.kind !== "forward").flatMap((s) => (s.leaves ?? [s]).map((l) => ({ ...l, area: s.area, where: s.where, rel })));
  const { codeOf, canonOf, fresh } = mint(prose, known);
  const edits = [];
  for (const s of r.sites) {
    if (s.kind === "forward") {
      if (forwarders) edits.push({ start: s.start, end: s.end, text: rewriteOf(s, null, text), helper: "refuseWith" });
    } else edits.push({ start: s.start, end: s.end, text: editText(s, codeOf, canonOf, text), helper: s.kind === "outcome" ? "refusalWords" : "refuse" });
  }
  return { text: edits.length ? applyEdits(text, rel, edits) : text, fresh, skipped: r.skipped, sites: r.sites, machine: r.machine };
}

// ---------------------------------------------------------------------------------------------------------------
// The run.
// ---------------------------------------------------------------------------------------------------------------

function listServerFiles() {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!["node_modules", "__tests__", "seeds"].includes(e.name)) walk(p);
      } else if (/\.ts$/.test(e.name) && !/\.(test|spec)\.ts$/.test(e.name) && !e.name.endsWith(".d.ts") && p !== REFUSE_FILE + ".ts") out.push(p);
    }
  };
  walk(SERVER_DIR);
  return out.sort();
}

export function run(argv) {
  const flag = (n) => argv.includes(n);
  const values = (n) => argv.flatMap((a, i) => (a === n ? [argv[i + 1]] : []));
  const apply = flag("--apply");
  stringValues = flag("--string-values");
  const resolver = makeResolver(ROOT);
  const opts = {
    extra: flag("--extra"),
    forwarders: flag("--forwarders"),
    forwardersFrom: values("--forwarders-from"),
    overrides: {},
    // `error: CONSTANT` is read from the source of the constant (scripts/lib/refuseConstants.mjs); a name it cannot read stays listed.
    resolve: (rel, expr) => resolver.english(path.join(ROOT, rel), expr),
    probe: (rel, expr) => resolver.kind(path.join(ROOT, rel), expr),
    // `--allow-file x.json`: a JSON array of "server/file.ts:line" a person read and judged to be a refusal a member reads (see the header).
    allow: new Set(values("--allow-file").flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")))),
    // `--forward-file x.json`: "server/file.ts:line" of handed-on refusals whose carrier a person traced to an outcome that carries a code.
    forwardAt: new Set(values("--forward-file").flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")))),
  };
  const overridesFile = path.join(ROOT, "scripts", "i18n-refuse-families.json");
  if (fs.existsSync(overridesFile)) opts.overrides = JSON.parse(fs.readFileSync(overridesFile, "utf8"));
  const onlyFamilies = values("--family");
  const onlyFiles = values("--files");

  if (flag("--normalize")) {
    for (const [family, entries] of readTable()) fs.writeFileSync(path.join(FAMILIES_DIR, `${family}.ts`), familyText(family, entries));
    console.log("family files rewritten sorted, one entry per code");
    return { report: null };
  }

  const files = listServerFiles();
  const perFile = new Map();
  for (const f of files) {
    const rel = path.relative(ROOT, f).split(path.sep).join("/");
    const raw = fs.readFileSync(f, "utf8");
    // A Windows checkout holds CRLF; edit on LF and give the file its own line ending back, or git sees a mixed file and rewrites every line.
    const text = raw.replace(/\r\n/g, "\n");
    if (!/error\s*:/.test(text)) continue;
    perFile.set(rel, { text, crlf: text !== raw, ...scanSource(text, rel, opts) });
  }
  const all = [...perFile].flatMap(([rel, r]) => r.sites.filter((s) => s.kind !== "forward").flatMap((s) => (s.leaves ?? [s]).map((l) => ({ ...l, area: s.area, where: s.where, rel }))));
  const table = readTable();
  const known = new Map();
  for (const entries of table.values()) for (const [code, e] of entries) known.set(e.message, code);
  for (const [english, code] of existingServerCodes(files)) if (!known.has(english)) known.set(english, code);
  const { codeOf, canonOf, fresh } = mint(all, known);

  const inScope = (rel, area) => (!onlyFiles.length || onlyFiles.some((t) => rel.includes(t))) && (!onlyFamilies.length || onlyFamilies.includes(area));
  const report = { families: {}, files: {}, skipped: {}, machine: 0, forwarders: 0, forwardersByOrigin: {}, totals: { sites: 0, sentences: 0, withValues: 0, forwarders: 0 } };
  const seen = new Set();
  const edits = new Map();
  const newEntries = new Map(); // family -> Map code -> entry
  for (const [rel, r] of perFile) {
    for (const s of r.sites) {
      if (s.kind === "forward") {
        if (onlyFiles.length && !onlyFiles.some((t) => rel.includes(t))) continue;
        report.totals.forwarders++;
        report.forwardersByOrigin[s.origin ?? "(not traced)"] = (report.forwardersByOrigin[s.origin ?? "(not traced)"] ?? 0) + 1;
        if (opts.forwarders || opts.forwardAt.has(`${rel}:${s.line}`) || (s.origin && opts.forwardersFrom.includes(s.origin))) (edits.get(rel) ?? edits.set(rel, []).get(rel)).push({ start: s.start, end: s.end, text: rewriteOf(s, null, perFile.get(rel).text), helper: "refuseWith" });
        continue;
      }
      if (flag("--only-forwarders") || !inScope(rel, s.area)) continue;
      // A ternary says one sentence per branch, each under its own code; any other site says one.
      for (const part of s.leaves ?? [s]) {
        const code = codeOf.get(part.english);
        const family = code.split(".")[0];
        const fam = (report.families[family] ??= { sites: 0, sentences: new Set(), withValues: 0 });
        fam.sites++;
        fam.sentences.add(canonOf.get(part.english));
        if (part.values.length) fam.withValues++;
        if (!seen.has(canonOf.get(part.english))) {
          seen.add(canonOf.get(part.english));
          report.totals.sentences++;
        }
        if (fresh.has(code)) (newEntries.get(family) ?? newEntries.set(family, new Map()).get(family)).set(code, fresh.get(code));
      }
      report.files[rel] = (report.files[rel] ?? 0) + 1;
      report.totals.sites++;
      if ((s.leaves ?? [s]).some((p) => p.values.length)) report.totals.withValues++;
      (edits.get(rel) ?? edits.set(rel, []).get(rel)).push({ start: s.start, end: s.end, text: editText(s, codeOf, canonOf, r.text), helper: s.kind === "outcome" ? "refusalWords" : "refuse" });
    }
    if (inScope(rel, areaOfFile(rel, opts.overrides)) || (rel === "server/index.ts" && !onlyFamilies.length)) {
      report.machine += r.machine;
      for (const k of r.skipped) {
        const bucket = (report.skipped[k.reason] ??= { count: 0, examples: [] });
        bucket.count++;
        if (bucket.examples.length < 5) bucket.examples.push(`${rel}:${k.line}${k.english ? ` "${k.english.slice(0, 50)}"` : ""}`);
      }
    }
  }
  for (const f of Object.values(report.families)) f.sentences = f.sentences.size;

  if (apply) {
    for (const [rel, list] of edits) {
      const abs = path.join(ROOT, rel);
      const out = applyEdits(perFile.get(rel).text, rel, list);
      fs.writeFileSync(abs, perFile.get(rel).crlf ? out.replace(/\n/g, "\r\n") : out);
    }
    for (const [family, add] of newEntries) {
      const merged = new Map([...(table.get(family) ?? new Map()), ...add]);
      fs.mkdirSync(FAMILIES_DIR, { recursive: true });
      fs.writeFileSync(path.join(FAMILIES_DIR, `${family}.ts`), familyText(family, merged));
    }
  }
  return { report, edits: edits.size, applied: apply };
}

function printReport(report) {
  const rows = Object.entries(report.families).sort((a, b) => b[1].sentences - a[1].sentences);
  console.log(`\nREFUSAL CODEMOD: ${report.totals.sites} sites, ${report.totals.sentences} distinct sentences (${report.totals.withValues} sites carry a value), ${rows.length} families`);
  console.log("\nfamily".padEnd(22) + "sentences".padStart(10) + "sites".padStart(8) + "withValues".padStart(12));
  for (const [name, f] of rows) console.log(name.padEnd(21) + String(f.sentences).padStart(10) + String(f.sites).padStart(8) + String(f.withValues).padStart(12));
  console.log("\nper file (top 25)");
  for (const [rel, n] of Object.entries(report.files).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(n).padStart(6) + "  " + rel);
  console.log(`\nHanded-on refusals by where they came from: ${Object.entries(report.forwardersByOrigin).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  console.log(`\nNOT REWRITTEN (listed, never guessed). ${report.machine} machine words (auth_required...) left alone as not prose. Forwarders (json({ error: r.error })): ${report.totals.forwarders}, rewritten only with --forwarders.`);
  for (const [reason, b] of Object.entries(report.skipped).sort((a, b) => b[1].count - a[1].count)) {
    console.log(`  ${reason.padEnd(22)} ${String(b.count).padStart(5)}   e.g. ${b.examples.slice(0, 2).join("; ")}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const argv = process.argv.slice(2);
  const { report, applied } = run(argv);
  if (report) {
    printReport(report);
    const out = argv[argv.indexOf("--json") + 1];
    if (argv.includes("--json") && out) fs.writeFileSync(out, JSON.stringify(report, null, 1) + "\n");
    console.log(applied ? "\napplied." : "\ndry run: nothing written. Add --apply to rewrite.");
  }
}
