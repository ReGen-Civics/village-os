/**
 * THE NOTICE PRODUCER SCANNER (notifications read in the member's language; docs/I18N.md, "Words the server writes").
 *
 * One reader of the server's source for the codemod (scripts/i18n-notice-codemod.mjs) and the gate
 * (client/src/lib/noticeKeys.gate.test.ts). It finds every place a producer writes a notice and says, for each,
 * what its English is made of, WITHOUT running the server:
 *
 *   an OBJECT site   an object literal with `dedupeKey` and `title` (and `type` or `userId`): the shape `notify({ ... })` and
 *                    `insertNotification(deps, { ... })` take. Its `words` property, when it has one, is read too.
 *   a ROLL site     `notifyRoll(ballot, { type, title, body, keySuffix, words })`: a ballot's notice to everyone on the roll; `words` is a property
 *                    of the same object, as it is for an object site.
 *   an ADMINS site   `notifyAdmins(type, title, dedupeKey, link?, except?, about?)`: the same notice, positional. Its `words` rides in the
 *                    trailing options object (`about`, the sixth argument): `notifyAdmins(t, title, key, undefined, undefined, { words })`.
 *
 * The English of a part (title or body) is one of:
 *   absent     no property, or null / undefined
 *   static     one string, or strings joined
 *   template   strings and `${expr}` where every expr is SIMPLE (a name, a property chain, a pure call such as
 *              fromLedgerUnits(slug, n), arithmetic on those): it can be said as one message with `{name}` placeholders
 *   opaque     no English written in it at all (a variable, a helper's result, `String(message).slice(0, 140)`): a member's own
 *              words or words built elsewhere. A key may leave such a body to the stored text.
 *   complex    English is written in it, but not as one message: a ternary of two sentences, `x ?? "Someone"`, a template that
 *              holds another template. Never guessed: listed, and done by hand, one key per branch.
 *
 * "SIMPLE" matters because the producer keeps writing its own English, and the key's `params` repeat each `${expr}` as
 * source text; an expression with a side effect or a branch could say two different things on its two evaluations.
 */
import ts from "typescript";

/** Calls a template may hold: they only compute from their arguments. Anything else makes the template complex. */
export const PURE_CALLS = new Set(["fromLedgerUnits", "Number", "String", "firstName", "nameOf"]);

const norm = (s) => s.replace(/\s+/g, " ").trim();

/** `a.b?.c` and `a[0]` as the same text a reader writes, whitespace folded. */
export const exprText = (node, sf) => norm(node.getText(sf));

function unwrap(e) {
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) e = e.expression;
  return e;
}

/** An expression that only reads, so it can be written twice (once in the English, once in `params`). */
export function isSimple(e) {
  e = unwrap(e);
  if (ts.isIdentifier(e)) return e.text !== "undefined";
  if (e.kind === ts.SyntaxKind.ThisKeyword || ts.isNumericLiteral(e)) return true;
  if (ts.isPropertyAccessExpression(e)) return isSimple(e.expression);
  if (ts.isElementAccessExpression(e)) return isSimple(e.expression) && (ts.isNumericLiteral(e.argumentExpression) || ts.isStringLiteral(e.argumentExpression) || isSimple(e.argumentExpression));
  if (ts.isCallExpression(e)) {
    const callee = ts.isIdentifier(e.expression) ? e.expression.text : null;
    return callee !== null && PURE_CALLS.has(callee) && e.arguments.every((a) => isSimple(a) || ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a));
  }
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    const arithmetic = op === ts.SyntaxKind.AsteriskToken || op === ts.SyntaxKind.MinusToken || op === ts.SyntaxKind.SlashToken || op === ts.SyntaxKind.PlusToken;
    return arithmetic && isSimple(e.left) && isSimple(e.right);
  }
  return false;
}

/** A condition that only reads, so it can be written twice (once in the English, once in `words`) and say the same both times. */
export function isPureCondition(e) {
  e = unwrap(e);
  if (ts.isPrefixUnaryExpression(e)) return e.operator === ts.SyntaxKind.ExclamationToken && isPureCondition(e.operand);
  if (e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || e.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isNumericLiteral(e)) return true;
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    const ok =
      op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken ||
      op === ts.SyntaxKind.LessThanToken || op === ts.SyntaxKind.GreaterThanToken || op === ts.SyntaxKind.LessThanEqualsToken || op === ts.SyntaxKind.GreaterThanEqualsToken ||
      op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken;
    return ok && isPureCondition(e.left) && isPureCondition(e.right);
  }
  return isSimple(e);
}

/** The same, for a condition's source text (a tree keeps only the text). */
export function isPureConditionText(text) {
  const sf = ts.createSourceFile("cond.ts", "(" + text + ");", ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const st = sf.statements[0];
  return !!st && ts.isExpressionStatement(st) && isPureCondition(st.expression);
}

/** Any string or template literal under the node whose text has two letters in a row: English a person could read. */
function holdsEnglish(node) {
  let found = false;
  const walk = (n) => {
    if (found) return;
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && /[A-Za-z]{2}/.test(n.text)) found = true;
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      if (/[A-Za-z]{2}/.test(n.text)) found = true;
    } else ts.forEachChild(n, walk);
  };
  walk(node);
  return found;
}

/** The literal and expression pieces an English is written in, adjacent literals joined. */
function flatten(node) {
  const out = [];
  const lit = (text) => {
    const last = out[out.length - 1];
    if (last && last.lit !== undefined) last.lit += text;
    else out.push({ lit: text });
  };
  const walk = (n) => {
    const u = ts.isParenthesizedExpression(n) ? n.expression : n;
    if (ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u)) lit(u.text);
    else if (ts.isTemplateExpression(u)) {
      lit(u.head.text);
      for (const span of u.templateSpans) {
        out.push({ expr: span.expression });
        lit(span.literal.text);
      }
    } else if (ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.PlusToken && (holdsLiteral(u.left) || holdsLiteral(u.right))) {
      walk(u.left);
      walk(u.right);
    } else out.push({ expr: u });
  };
  walk(node);
  return out;
}

function holdsLiteral(n) {
  n = unwrap(n);
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) return true;
  return ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && (holdsLiteral(n.left) || holdsLiteral(n.right));
}

/**
 * The BRANCHES of a part: a ternary is a tree whose leaves are what each branch writes; anything else is one leaf. A leaf looks
 * through a trailing `.slice(0, N)` (a cut the producer applies to the English it writes), and keeps the pieces its English is
 * written in even when an expression in it is not `simple` (kind "loose": no English in the expressions, but a call or a
 * fallback such as `firstName(String(user.name ?? ""))`). A hand key may be proved against a loose leaf from source, because a
 * person reads its params; the codemod, which writes params itself, still keys only static and template parts.
 */
export function treeOf(node, sf, foldDull = false) {
  if (!node) return { kind: "leaf", src: "", part: { kind: "absent", src: "" } };
  const u = unwrap(node);
  if (ts.isConditionalExpression(u)) {
    const yes = treeOf(u.whenTrue, sf, foldDull);
    const no = treeOf(u.whenFalse, sf, foldDull);
    // A BODY that is a member's own words or nothing (`note ? String(note).slice(0, 140) : null`) writes no English on either branch, so it is one
    // opaque leaf: a key that carries no body serves both ways, and the producer's `words` need not branch on a condition its English never reads.
    const dull = (t) => t.kind === "leaf" && (t.part.kind === "absent" || t.part.kind === "opaque");
    if (foldDull && dull(yes) && dull(no)) return { kind: "leaf", src: exprText(u, sf), part: { kind: "opaque", src: exprText(u, sf), why: "ternary" } };
    return { kind: "if", cond: exprText(u.condition, sf), yes, no };
  }
  const src = exprText(u, sf);
  if (u.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(u) && u.text === "undefined")) return { kind: "leaf", src, part: { kind: "absent", src } };
  let inner = u;
  while (ts.isCallExpression(inner) && ts.isPropertyAccessExpression(inner.expression) && inner.expression.name.text === "slice" && inner.arguments.length >= 1 && inner.arguments.every((a) => ts.isNumericLiteral(a))) inner = unwrap(inner.expression.expression);
  const pieces = flatten(inner);
  const letters = pieces.some((p) => p.lit !== undefined && /[A-Za-z]/.test(p.lit));
  const exprs = pieces.filter((p) => p.expr);
  if (!letters || exprs.some((p) => holdsEnglish(p.expr))) return { kind: "leaf", src, part: { kind: "opaque", src, why: why(inner) } };
  const pure = exprs.every((p) => isSimple(p.expr));
  return {
    kind: "leaf",
    src,
    part: {
      kind: pure ? (exprs.length ? "template" : "static") : "loose",
      src,
      pieces: pieces.map((p) => (p.lit !== undefined ? { lit: p.lit } : { expr: exprText(p.expr, sf), node: p.expr })),
    },
  };
}

/** What a part of a notice (title or body) is, and the pieces it is written in. */
export function partOf(node, sf, foldDull = false) {
  const part = partCore(node, sf);
  part.tree = treeOf(node, sf, foldDull);
  return part;
}

function partCore(node, sf) {
  if (!node) return { kind: "absent", src: "" };
  const src = exprText(node, sf);
  const u = unwrap(node);
  if (u.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(u) && u.text === "undefined")) return { kind: "absent", src };
  const pieces = flatten(u);
  const letters = pieces.some((p) => p.lit !== undefined && /[A-Za-z]/.test(p.lit));
  const exprs = pieces.filter((p) => p.expr);
  const englishInExpr = exprs.some((p) => !isSimple(p.expr) && holdsEnglish(p.expr));
  if (!letters && !englishInExpr) return { kind: "opaque", src, why: why(u) };
  if (englishInExpr || exprs.some((p) => !isSimple(p.expr))) return { kind: "complex", src, why: why(u) };
  return {
    kind: exprs.length ? "template" : "static",
    src,
    pieces: pieces.map((p) => (p.lit !== undefined ? { lit: p.lit } : { expr: exprText(p.expr, sf), node: p.expr })),
  };
}

/** One word for what stands in a title the scanner could not read as English, for the report. */
function why(u) {
  if (ts.isIdentifier(u) || ts.isPropertyAccessExpression(u) || ts.isElementAccessExpression(u)) return "variable";
  if (ts.isCallExpression(u)) return "helper";
  if (ts.isConditionalExpression(u)) return "ternary";
  if (ts.isTemplateExpression(u) || ts.isBinaryExpression(u)) return "complex-template";
  return "other";
}

/** The names a binding pattern declares (a parameter or a declaration may destructure). */
function bindingNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push(name.text);
  else for (const el of name.elements) if (!ts.isOmittedExpression(el)) bindingNames(el.name, out);
  return out;
}

/**
 * A `title` that is a NAME: the initializer of the `const` it stands for, when that const is one string, template or ternary in the same file
 * (declared in the enclosing function or at the top of the module) and the name is not a parameter or another kind of declaration on the way
 * up. A template const ("Now in effect: ", then the ballot's title) and `export const TOOK_EFFECT_BODY = "..."` are English a producer writes, so the gate
 * reads them like a literal in the call; a name that stands for a call (`const title = DECIDE_WORDS.notice(roles)`), a destructured name, a
 * parameter or a `let` stays opaque, as it was. Null when the name cannot be resolved that way.
 */
export function resolveConst(node, sf) {
  const id = node ? unwrap(node) : null;
  if (!id || !ts.isIdentifier(id)) return null;
  const name = id.text;
  const at = id.getStart(sf);
  for (let p = id.parent; p; p = p.parent) {
    if (ts.isFunctionLike(p) && p.parameters.some((par) => bindingNames(par.name).includes(name))) return null;
    const stmts = ts.isBlock(p) || ts.isSourceFile(p) || ts.isModuleBlock(p) || ts.isCaseClause(p) || ts.isDefaultClause(p) ? p.statements : null;
    if (!stmts) continue;
    for (const st of stmts) {
      if (!ts.isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        if (!bindingNames(d.name).includes(name)) continue;
        const isConst = (st.declarationList.flags & ts.NodeFlags.Const) !== 0;
        if (!isConst || !ts.isIdentifier(d.name) || !d.initializer) return null;
        // inside a function the const must come before its use; at the top of the module order does not matter to a function that runs later
        if (!ts.isSourceFile(p) && d.end > at) return null;
        return d.initializer;
      }
    }
  }
  return null;
}

/** Whether a resolved initializer is English a producer writes (a string, a template, or a ternary with English in a branch), rather than a call. */
function writesEnglish(init, sf) {
  const t = treeOf(init, sf);
  const leaves = (n) => (n.kind === "if" ? [...leaves(n.yes), ...leaves(n.no)] : [n]);
  return leaves(t).some((l) => ["static", "template", "loose"].includes(l.part.kind));
}

/**
 * A part whose node may be a name for a const. A TITLE that is such a name IS the const's English (the key must say it). A BODY that is such a
 * name keeps reading as it did (opaque: a key that carries no body leaves the stored body alone) and carries the const's own English beside it as
 * `resolved`, which the gate reads when the key DOES carry a body. Either way the part is still named by the name (the pending list keys on it).
 */
function partVia(node, sf, foldDull = false, isBody = false) {
  const init = resolveConst(node, sf);
  if (!(init && writesEnglish(init, sf))) return partOf(node, sf, foldDull);
  const named = exprText(unwrap(node), sf);
  const inner = partOf(init, sf, foldDull);
  inner.src = named;
  if (!isBody) return inner;
  const part = partOf(node, sf, foldDull);
  part.resolved = inner;
  return part;
}

/**
 * `{ key: "area.slug", params: { a: expr } }` read from an object literal, or why it cannot be read. A ternary of such objects
 * (`cond ? { key, params } : { key, params }`, nested as far as the producer branches) is read as a tree: each leaf is one whole
 * sentence's key, and `tree` holds the branches in the producer's own order, so the gate can pair each with the English it says.
 */
function readWords(prop, sf) {
  if (!ts.isPropertyAssignment(prop)) return { ok: false, why: "words is not a plain property" };
  return readWordsInit(unwrap(prop.initializer), sf, prop.getStart(sf), prop.end);
}

/** The same, from the expression itself (an argument at a call, or a property's value) and where it stands. */
function readWordsInit(init, sf, start, end) {
  if (ts.isConditionalExpression(init)) {
    const branch = (n) => {
      const x = unwrap(n);
      if (ts.isConditionalExpression(x)) {
        const yes = branch(x.whenTrue);
        const no = branch(x.whenFalse);
        if (yes.ok === false) return yes;
        if (no.ok === false) return no;
        return { kind: "if", cond: exprText(x.condition, sf), yes, no };
      }
      const r = ts.isObjectLiteralExpression(x) ? readWordsObject(x, sf) : { ok: false, why: "a branch of words is not an object literal" };
      return r.ok === false ? r : { kind: "leaf", ...r };
    };
    const tree = branch(init);
    if (tree.ok === false) return tree;
    return { ok: true, conditional: true, key: null, keySrc: "(a ternary of keys)", params: [], tree, start, end };
  }
  if (!ts.isObjectLiteralExpression(init)) return { ok: false, why: "words is not an object literal" };
  const r = readWordsObject(init, sf);
  if (r.ok === false) return r;
  return { ...r, tree: { kind: "leaf", ...r }, start, end };
}

function readWordsObject(init, sf) {
  let key = null;
  let keySrc = null;
  let params = null;
  for (const p of init.properties) {
    const name = p.name?.getText(sf);
    if (name === "key" && ts.isPropertyAssignment(p) && ts.isStringLiteral(p.initializer)) key = p.initializer.text;
    else if (name === "key" && ts.isPropertyAssignment(p)) keySrc = exprText(p.initializer, sf);
    else if (name === "params" && ts.isPropertyAssignment(p) && ts.isObjectLiteralExpression(p.initializer)) {
      params = [];
      for (const q of p.initializer.properties) {
        if (ts.isShorthandPropertyAssignment(q)) params.push({ name: q.name.text, expr: q.name.text });
        else if (ts.isPropertyAssignment(q) && (ts.isIdentifier(q.name) || ts.isStringLiteral(q.name))) params.push({ name: q.name.text, expr: exprText(q.initializer, sf) });
        else return { ok: false, why: "a param is not `name: expression`" };
      }
    } else return { ok: false, why: `words has ${name ?? "a part"} the gate cannot read` };
  }
  if (key === null && keySrc === null) return { ok: false, why: "words has no key" };
  if (params === null) return { ok: false, why: "words.params is not an object literal" };
  // `key` is null when the key is built (a template over an audience): only the four hand-written keys are sent that way.
  return { ok: true, key, keySrc, params };
}

const propOf = (obj, name) => obj.properties.find((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && p.name.getText() === name);
const initOf = (p) => (!p ? null : ts.isShorthandPropertyAssignment(p) ? p.name : p.initializer);

/** The text of a notice's type when it is one string, else null. */
function typeLiteral(node) {
  if (!node) return null;
  const u = unwrap(node);
  return ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u) ? u.text : null;
}

/** The nearest function an object sits in. */
function enclosingFunction(n) {
  for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return p;
  return null;
}

/** The name a function is called by: a declaration's own name, or the const an arrow or function expression is assigned to. */
function functionName(fn) {
  if (ts.isFunctionDeclaration(fn) && fn.name) return fn.name.text;
  const p = fn.parent;
  return p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) ? p.name.text : null;
}

/**
 * A WRAPPER: a function that tells one notice for several callers (`const told = (b, title, body, key, actorId, words?) => notify({ ..., title, body, words })`).
 * The notice it writes holds its title (and body) as PARAMETERS and its `words` as the last parameter handed straight on, so the English and the key
 * are the callers': each call is read as a producer of its own (shape "wrapped"), with the title and body it passes and the `words` it passes last.
 * Null unless the object's title is a parameter and its `words` is the function's last parameter, named by shorthand or `words: words`.
 */
function wrapperOf(wordsProp, titleProp, bodyProp, fn) {
  if (!fn || !wordsProp || !titleProp) return null;
  const name = functionName(fn);
  if (!name) return null;
  const names = fn.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : null));
  const idOf = (prop) => (!prop ? null : ts.isShorthandPropertyAssignment(prop) ? prop.name.text : ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.initializer) ? prop.initializer.text : null);
  const w = idOf(wordsProp);
  const t = idOf(titleProp);
  const b = idOf(bodyProp);
  const wi = w === null ? -1 : names.indexOf(w);
  const ti = t === null ? -1 : names.indexOf(t);
  if (wi < 1 || wi !== names.length - 1 || ti < 0) return null;
  return { name, names, titleIdx: ti, bodyIdx: b === null ? -1 : names.indexOf(b), wordsIdx: wi, paramSpan: [fn.parameters[wi - 1].end, fn.parameters[wi].end] };
}

/**
 * The notice type a CALL of a wrapper sends, when the wrapper picks it from its own parameters: the parameter itself, or a ternary on a
 * parameter's equality with a string (`kind === "stale" ? "stale" : "reply_due"`), read with the string literal the call passes. Null when the
 * call passes something else or the type is built another way.
 */
function typeOfCall(typeNode, names, args) {
  const lit = (x) => { const u = x ? unwrap(x) : null; return u && (ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u)) ? u.text : null; };
  const u = unwrap(typeNode);
  if (lit(u) !== null) return lit(u);
  const arg = (id) => { const i = ts.isIdentifier(id) ? names.indexOf(id.text) : -1; return i >= 0 ? lit(args[i]) : null; };
  if (ts.isIdentifier(u)) return arg(u);
  if (ts.isConditionalExpression(u)) {
    const c = unwrap(u.condition);
    const k = ts.isBinaryExpression(c) ? c.operatorToken.kind : null;
    if (k !== ts.SyntaxKind.EqualsEqualsEqualsToken && k !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return null;
    const left = unwrap(c.left);
    const given = arg(left);
    const wanted = lit(c.right);
    if (given === null || wanted === null) return null;
    const same = given === wanted;
    return typeOfCall(k === ts.SyntaxKind.EqualsEqualsEqualsToken === same ? u.whenTrue : u.whenFalse, names, args);
  }
  return null;
}

/**
 * Every notice producer in one file's text. Each site: { rel, line, shape, start, end, type, typeSrc, title, body, words,
 * titleSrc, lastProp: { end, multiline, indent } }. `words` is null (none), or what readWords read.
 */
export function scanNoticeSites(text, rel) {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const sites = [];
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n) => {
    if (ts.isObjectLiteralExpression(n)) {
      // `keySuffix` is the roll-notice shape (notifyRoll(ballot, { type, title, body, keySuffix })): the key is built from it inside.
      const dedupe = propOf(n, "dedupeKey") ?? propOf(n, "keySuffix");
      const roll = !propOf(n, "dedupeKey") && !!propOf(n, "keySuffix");
      const title = propOf(n, "title");
      const type = propOf(n, "type");
      const user = propOf(n, "userId");
      if (dedupe && title && (type || user)) {
        const typeNode = initOf(type);
        const words = n.properties.find((p) => p.name?.getText(sf) === "words");
        const wrapper = wrapperOf(words, title, propOf(n, "body"), enclosingFunction(n));
        if (wrapper) wrapper.typeNode = typeNode;
        const last = n.properties[n.properties.length - 1];
        const lastLine = sf.getLineAndCharacterOfPosition(last.getStart(sf)).line;
        const firstLine = sf.getLineAndCharacterOfPosition(n.properties[0].getStart(sf)).line;
        const braceLine = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line;
        const site = {
          rel,
          line: lineOf(n),
          shape: roll ? "roll" : "object",
          start: n.getStart(sf),
          end: n.end,
          type: typeLiteral(typeNode),
          typeSrc: typeNode ? exprText(typeNode, sf) : "(none)",
          title: partVia(initOf(title), sf),
          body: partVia(initOf(propOf(n, "body")), sf, true, true),
          words: wrapper
            ? { ok: true, passthrough: true, key: null, keySrc: "(the callers')", params: [], tree: { kind: "leaf", key: null, keySrc: "(the callers')", params: [] }, start: words.getStart(sf), end: words.end }
            : words ? readWords(words, sf) : null,
          wrapper,
          // Where `words` goes: after the last property, on the same line (server/index.ts is held to its line count) or on its own
          // line when every property already has one.
          lastProp: {
            end: last.end,
            ownLine: lastLine > braceLine && firstLine > braceLine && lastLine > firstLine,
            indent: /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", last.getStart(sf)) + 1))?.[0] ?? "",
          },
        };
        sites.push(site);
      }
    } else if (ts.isCallExpression(n) && n.arguments.length >= 3) {
      const callee = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : ts.isIdentifier(n.expression) ? n.expression.text : "";
      // A FORWARDER hands every argument it was given straight on (`(type, title, key, link, except, about) => notifyAdmins(type, title, key, link, except, about)`):
      // it writes no notice, and the `words` its callers pass ride in the `about` it forwards, so it is not a producer.
      const fnOf = callee === "notifyAdmins" ? enclosingFunction(n) : null;
      const params = fnOf ? new Set(fnOf.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : null)).filter(Boolean)) : null;
      const forwards = !!params && n.arguments.length >= 6 && n.arguments.every((a) => ts.isIdentifier(unwrap(a)) && params.has(unwrap(a).text));
      if (callee === "notifyAdmins" && !forwards) {
        // notifyAdmins(type, title, dedupeKey, link?, except?, about?): `words` rides in the SIXTH argument, the options object
        // (`{ words: { key, params } }`, beside `actorUserId` where there is one). `call` says where an edit goes.
        const args = n.arguments;
        const about = args.length >= 6 ? unwrap(args[5]) : null;
        const aboutObj = about && ts.isObjectLiteralExpression(about) ? about : null;
        const wordsProp = aboutObj?.properties.find((p) => p.name?.getText(sf) === "words");
        const lastArg = args[args.length - 1];
        const callLine = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line;
        const lastLine = sf.getLineAndCharacterOfPosition(lastArg.getStart(sf)).line;
        const lineStart = text.lastIndexOf("\n", lastArg.getStart(sf)) + 1;
        const lastProp = aboutObj && aboutObj.properties.length ? aboutObj.properties[aboutObj.properties.length - 1] : null;
        sites.push({
          rel,
          line: lineOf(n),
          shape: "admins",
          start: n.getStart(sf),
          end: n.end,
          type: typeLiteral(args[0]),
          typeSrc: exprText(args[0], sf),
          title: partOf(args[1], sf),
          body: partOf(null, sf),
          words: wordsProp ? readWords(wordsProp, sf) : null,
          lastProp: null,
          call: {
            argCount: args.length,
            lastEnd: lastArg.end,
            // the sixth argument when it is a plain object literal (anything else is not keyed)
            aboutKind: args.length < 6 ? "absent" : aboutObj ? "object" : "other",
            aboutLastEnd: lastProp ? lastProp.end : null,
            aboutStart: aboutObj ? aboutObj.getStart(sf) : null,
            aboutEnd: aboutObj ? aboutObj.end : null,
            multiline: lastLine > callLine,
            indent: /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? "",
          },
        });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  // Each call of a wrapper is a producer of its own: the title and body it passes, and the `words` it passes last (none yet: it is pending).
  for (const w of sites.filter((x) => x.wrapper).map((x) => ({ ...x.wrapper, site: x }))) {
    const calls = (n) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === w.name) {
        const args = n.arguments;
        const at = (i) => (i >= 0 && i < args.length ? args[i] : undefined);
        const wArg = at(w.wordsIdx);
        const words = !wArg
          ? null
          : w.wordsIdx === args.length - 1
            ? readWordsInit(unwrap(wArg), sf, wArg.getStart(sf), wArg.end)
            : { ok: false, why: "words is not the last argument of the call" };
        sites.push({
          rel,
          line: lineOf(n),
          shape: "wrapped",
          start: n.getStart(sf),
          end: n.end,
          type: w.site.type ?? (w.typeNode ? typeOfCall(w.typeNode, w.names, args) : null),
          typeSrc: w.site.typeSrc,
          title: partVia(at(w.titleIdx), sf),
          body: w.bodyIdx >= 0 ? partVia(at(w.bodyIdx), sf, true, true) : w.site.body,
          words,
          lastProp: null,
          wrapped: { name: w.name, wordsIdx: w.wordsIdx },
        });
      }
      ts.forEachChild(n, calls);
    };
    calls(sf);
  }
  for (const s of sites) s.titleSrc = s.title.src;
  return { sites, sf };
}

/**
 * An English part as ONE message with `{name}` placeholders, given which param holds each expression. Null when the part has
 * an expression no param names, or text ICU would read as syntax (`{`, `}`, an apostrophe touching one).
 */
export function messageOf(part, nameOfExpr) {
  if (part.kind === "absent" || !part.pieces) return null;
  let out = "";
  for (const p of part.pieces) {
    if (p.lit !== undefined) {
      if (/[{}]|'[{}]|[{}]'/.test(p.lit)) return null;
      out += p.lit;
    } else {
      const name = nameOfExpr(p.expr);
      if (!name) return null;
      out += `{${name}}`;
    }
  }
  return out;
}

/** The text `${expr}` each placeholder stands for, in order, with `sample(name)` filled in: what the producer's English comes to. */
export function renderPart(part, nameOfExpr, sample) {
  let out = "";
  for (const p of part.pieces) out += p.lit !== undefined ? p.lit : sample(nameOfExpr(p.expr));
  return out;
}

/** Walks a directory for the server's own source: no tests, no node_modules. */
export function sourceFiles(fs, path, dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== "__tests__") sourceFiles(fs, path, p, out);
    } else if (/\.ts$/.test(e.name) && !/\.test\./.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(p);
  }
  return out.sort();
}

/**
 * Calls to a notification function that the scanner did NOT read as a producer: `notify(x)` where x is a variable, a helper builds
 * the object, or the object has no `title`. Each is a way a notice can ship without the gate seeing its English, so they are counted
 * and listed (the codemod prints them, the gate holds the count to UNSEEN_CEILING and only lets it fall).
 */
export function unseenCalls(text, rel) {
  const { sites, sf } = scanNoticeSites(text, rel);
  const seen = new Set(sites.map((s) => s.start));
  const out = [];
  const visit = (x) => {
    if (ts.isCallExpression(x)) {
      const callee = ts.isIdentifier(x.expression) ? x.expression.text : ts.isPropertyAccessExpression(x.expression) ? x.expression.name.text : "";
      if ((/^notify[A-Z]/.test(callee) || callee === "notify" || callee === "insertNotification") && callee !== "notifyAdmins" && callee !== "notifyAdminRows" && callee !== "notifyDeps") {
        const obj = x.arguments.find((a) => ts.isObjectLiteralExpression(a));
        if (!(obj && seen.has(obj.getStart(sf)))) out.push({ rel, line: sf.getLineAndCharacterOfPosition(x.getStart(sf)).line + 1, callee, src: exprText(x, sf).slice(0, 100) });
      }
    }
    ts.forEachChild(x, visit);
  };
  visit(sf);
  return out;
}

/** `type | the first 48 characters of the title source`: how the pending list names a site. */
export function pendingName(site) {
  return `${site.type ?? site.typeSrc} | ${site.titleSrc.slice(0, 48)}`;
}

/** { file: { name: count } } for every site with no words, sorted. */
export function pendingOf(sites) {
  const files = {};
  for (const s of sites) {
    if (s.words) continue;
    const f = (files[s.rel] ??= {});
    const n = pendingName(s);
    f[n] = (f[n] ?? 0) + 1;
  }
  const sort = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return sort(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, sort(v)])));
}
