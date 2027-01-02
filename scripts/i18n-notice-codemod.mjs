#!/usr/bin/env node
/**
 * THE NOTICE CODEMOD (notifications read in the member's language; docs/I18N.md, "Words the server writes").
 *
 * A notice is stored with its English `title` and `body` and, beside them, `words`: a key and the raw values its words
 * need (shared/noticeKeys.ts). The bell draws the key's words in the reader's language; the email, the digest, push and any
 * older client keep reading the English. Each key has THREE copies that must agree with the English the producer still writes:
 * the key (shared/noticeAreas/<area>.ts), the server's plain copy of its words (the same file) and the bell's `msg` copy
 * (client/src/lib/noticeAreas/<area>.ts). Writing them by hand does not scale to 200 keys, so this script writes them, and the
 * gate (client/src/lib/noticeKeys.gate.test.ts) proves they agree.
 *
 *   node scripts/i18n-notice-codemod.mjs                       dry run over all of server/: totals by area, nothing written
 *   node scripts/i18n-notice-codemod.mjs --family library      only that area (the area is the first word of the notice's type; repeatable)
 *   node scripts/i18n-notice-codemod.mjs --shape admins,roll   only calls of that shape: object (notify / insertNotification), roll (notifyRoll), admins (notifyAdmins)
 *   node scripts/i18n-notice-codemod.mjs --files server/lib/   only files whose path contains that text (repeatable)
 *   node scripts/i18n-notice-codemod.mjs --apply ...           mint the keys, write the three copies, add `words` to each producer
 *   node scripts/i18n-notice-codemod.mjs --verify origin/main  prove the producers changed by nothing but `words` (see below)
 *   node scripts/i18n-notice-codemod.mjs --list ...            print every site it leaves, by reason, with its title source (the work list for the hand pass)
 *   node scripts/i18n-notice-codemod.mjs --branches ...        also key a title or body that branches on a plain condition (`cond ? "a" : "b"`): `words` branches on the same
 *                                                              condition text, one key per arm, each the whole sentence
 *   node scripts/i18n-notice-codemod.mjs --show ...            print each site's key, messages and params (to read before --apply)
 *   node scripts/i18n-notice-codemod.mjs --json out.json       the report as JSON too
 *
 * A notice to the ADMINS (`notifyAdmins(type, title, key, link?, except?, about?)`) carries its `words` in the options object, the sixth argument:
 * `notifyAdmins("stays", `...`, key, undefined, undefined, { words: { key, params } })` (an omitted argument is `undefined`, so its default stands).
 * A notice to the whole ROLL (`notifyRoll(ballot, { type, title, body, keySuffix, words })`) carries `words` as a property of its object, like any
 * producer. scripts/i18n-notice-areas.json `shapeAreas` puts the keys of those two shapes in areas of their own (alert, roll), so they never
 * share a file with a member's notice.
 *
 * WHAT IT REWRITES, and nothing else. A producer call (an object literal with `dedupeKey` and `title`) whose TITLE is a string
 * or a template of simple expressions, and whose BODY is absent, a string, such a template, or holds no English at all (a
 * member's own words, a variable), gets one property added beside the English it keeps writing:
 *
 *     words: { key: "library.donationThanks", params: { award: r.award } }
 *
 * Each `${expr}` becomes a `{name}` in the key's message and a `name: expr` in `params`; the name comes from the expression
 * (`s.itemName` -> itemName; scripts/i18n-notice-areas.json says where that is wrong). A value is a count when it is a number
 * (named like one, or computed), a day when it is named like a date (*On, *Date), else text. The type checker has the last
 * word: `params` is typed from the key (shared/noticeKeys.ts NoticeWordsRef), so a count passed where a name is expected does
 * not compile. The English a producer writes is NEVER touched: `title`, `body`, `dedupeKey` and every other property stay byte
 * for byte, so a retried insert is still a no-op and an old client reads the same sentence. In server/index.ts the property is
 * added on the line of the last property (scripts/check-server-index-size.mjs counts lines).
 *
 * WHAT IT WILL NOT GUESS (listed, by reason, never rewritten; a person writes one key per branch, in a later pass):
 *   variable          the title is a variable, a member's field or a constant
 *   helper            the title comes from a function (`planOpenCopy(...)`, `AGENT_SAYS.notice(...)`)
 *   ternary           the title or body is a ternary the script cannot split into whole sentences (an arm that is a variable or a helper,
 *                     or a condition that is not a plain read). A ternary on a plain condition whose arms are sentences IS keyed: `words`
 *                     branches on the same condition, one key per arm.
 *   complex-template  a template holding a template or a branch (`${n === 1 ? "change" : "changes"}`, `${x ?? "Someone"}`)
 *   body-complex      the body is English the script cannot say as one message
 *   braces            the English holds `{`, `}` or an apostrophe touching one: ICU would read it as syntax
 *   type-not-literal  the notice's type is a variable
 *   admins-about      `notifyAdmins(...)` whose sixth argument (the options object) is not an object literal: `words` has nowhere to go
 *   held              scripts/i18n-notice-areas.json `holds` names it, with why (a value the producer's own types make optional)
 *
 * THE HAND PASS (a title built by a helper, a ternary or a status word): ONE KEY PER BRANCH, AND EACH KEY IS THE WHOLE SENTENCE. A title
 * assembled from pieces (`${verb} ${what}` where a word is chosen by status) is keyed once per case, every case its full sentence in
 * its own key, and never a fragment: a translator cannot move a verb that is a separate message, and the gate holds each key to the
 * English a producer writes whole. `--list` prints the sites to work, by reason, so each producer can be split into one call per case.
 *
 * --verify <ref>: for every server file that differs from <ref>, removes every `words` property from the notice producers in
 * both versions and requires the two texts to be identical. That is the promise "nothing about delivery changes", checked on the
 * source: a changed title, body, type, dedupe key or link would fail it by file and line. THE IMPORT-ONLY RULE: a producer whose only
 * other change is an ADDED import (a new import line, or a new name in an existing import: a param may need `cutText`) passes; a removed
 * import, a changed path or any other line fails (importOnlyChange, with its controls in scripts/i18n-notice-codemod.test.mjs).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { PURE_CALLS, isPureConditionText, isSimple, messageOf, pendingName, pendingOf, scanNoticeSites, sourceFiles, unseenCalls } from "./lib/noticeSites.mjs";

export const ROOT = path.resolve(import.meta.dirname, "..");
const SERVER_DIR = path.join(ROOT, "server");
const AREAS_DIR = path.join(ROOT, "shared", "noticeAreas");
const CLIENT_AREAS_DIR = path.join(ROOT, "client", "src", "lib", "noticeAreas");
export const PENDING_FILE = path.join(ROOT, "scripts", "notice-words-pending-baseline.json");
const CONFIG_FILE = path.join(ROOT, "scripts", "i18n-notice-areas.json");

// ---------------------------------------------------------------------------------------------------------------
// Names: the area of a type, the name of a value, the kind of a value, the slug of a title.
// ---------------------------------------------------------------------------------------------------------------

/** The area a notice type belongs to: its first word (`badge_definition_changed` -> badge), unless the config says otherwise. */
export function areaOfType(type, config = {}) {
  if (config.areas?.[type]) return config.areas[type];
  return type.split(/[^a-z0-9]+/i).filter(Boolean)[0]?.toLowerCase() ?? "misc";
}

const camel = (s) => s.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c) => (c ? c.toUpperCase() : "")).replace(/^[A-Z]/, (c) => c.toLowerCase());

const CALLEE_NAMES = { fromLedgerUnits: "amount", Number: null, String: null };

/** A name for an expression: the last word of a property chain, or what a call says. */
export function nameOfExpression(text, config = {}) {
  if (config.names?.[text]) return config.names[text];
  const call = /^([A-Za-z_$][\w$]*)\((.*)\)$/s.exec(text);
  if (call) {
    const named = CALLEE_NAMES[call[1]];
    if (named) return named;
    const first = call[2].split(",")[0].trim();
    return first ? nameOfExpression(first, config) : camel(call[1]);
  }
  const chain = text.replace(/[()!]/g, "").match(/[A-Za-z_$][\w$]*(?=\s*$)|[A-Za-z_$][\w$]*(?=\s*[\])\s]*$)/);
  const last = chain ? chain[0] : "value";
  return camel(last) || "value";
}

const COUNT_NAME = /^(?:n|count|total|credits?|award|released|days?|nights?|weeks?|hours?|quantity|amount|number|left|wear\w*|\w+(?:Count|Credits|Days|Nights|Weeks|Total))$/;
const DAY_NAME = /(?:On|Date|Day)$/;

/** What kind of value an expression holds: a number is a count, a date a day, anything else text. The compiler checks it. */
export function kindOfExpression(text, name, config = {}) {
  if (config.kinds?.[text]) return config.kinds[text];
  if (/^(?:Number|fromLedgerUnits)\(/.test(text) || /[*/-]\s*\d|\d\s*[*/]/.test(text)) return "count";
  if (DAY_NAME.test(name) && name !== "today") return "day";
  if (COUNT_NAME.test(name)) return "count";
  return "text";
}

const STOP = new Set(["the", "a", "an", "to", "of", "is", "in", "on", "that", "this", "you", "your", "are", "be", "it", "for", "and", "or", "with", "as", "at", "by", "we", "so", "if", "can", "has", "have", "was", "were", "will", "from", "s", "now", "has", "had"]);

/**
 * The first few words of a title's first clause, lower-camel, the `{values}` and the area's own name left out: what the notice
 * says, not what it is about. `config.slugs[message]` says it by hand where this reads badly.
 */
export function slugOf(message, words = 4, area = "", config = {}) {
  if (config.slugs?.[message]) return config.slugs[message];
  const clause = message.replace(/\{[^}]*\}/g, " ").split(/[,:;.!?]/).find((c) => /[A-Za-z]{2}/.test(c)) ?? message;
  let ws = clause
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
  if (ws.length > 1 && ws[0] === area) ws = ws.slice(1);
  ws = ws.slice(0, words);
  return ws.length ? ws.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join("") : "notice";
}

const humanArea = (area) => area.replace(/[_-]+/g, " ");
const constName = (area) => area.toUpperCase().replace(/[^A-Z0-9]+/g, "_");

// ---------------------------------------------------------------------------------------------------------------
// The tables: what the area files hold, read back from their source.
// ---------------------------------------------------------------------------------------------------------------

function valueOf(node) {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return valueOf(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isObjectLiteralExpression(node)) {
    const out = {};
    for (const p of node.properties) if (ts.isPropertyAssignment(p)) out[p.name.getText().replace(/^["']|["']$/g, "")] = valueOf(p.initializer);
    return out;
  }
  return undefined;
}

/** One area's keys and messages, from its server file: Map key -> { type, values, title, body }. */
export function readAreaFile(text, rel = "area.ts") {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let keys = {};
  let messages = {};
  sf.forEachChild((n) => {
    if (!ts.isVariableStatement(n)) return;
    for (const d of n.declarationList.declarations) {
      const name = d.name.getText(sf);
      if (name.endsWith("_NOTICE_KEYS") && d.initializer) keys = valueOf(d.initializer) ?? {};
      else if (name.endsWith("_NOTICE_MESSAGES") && d.initializer) messages = valueOf(d.initializer) ?? {};
    }
  });
  const table = new Map();
  for (const [key, def] of Object.entries(keys)) table.set(key, { type: def.type, values: def.values ?? {}, title: messages[key]?.title, body: messages[key]?.body ?? null });
  return table;
}

export function readTable() {
  const table = new Map();
  if (!fs.existsSync(AREAS_DIR)) return table;
  for (const f of fs.readdirSync(AREAS_DIR).sort()) {
    if (!f.endsWith(".ts") || f === "index.ts") continue;
    table.set(f.slice(0, -3), readAreaFile(fs.readFileSync(path.join(AREAS_DIR, f), "utf8"), f));
  }
  return table;
}

const q = JSON.stringify;
const valuesText = (values) => (Object.keys(values).length ? `{ ${Object.entries(values).map(([k, v]) => `${k}: ${q(v)}`).join(", ")} }` : "{}");
const messageText = (m) => `{ message: ${q(m.message)}, context: ${q(m.context)} }`;

/**
 * A file that is not the area of any notice type, and says what it holds. `emptylist` is the whole sentence a producer sends when a list value
 * (shared/noticeList.ts) has no names, written beside the role and application notices whose lists it stands in for; it lives apart so an
 * area's own file stays the one the codemod regenerates for that area.
 */
const AREA_NOTES = {
  emptylist: "The EMPTY CASE of a list value: the whole sentence a producer sends, as its own key, when the list has no names (\"for a role\"). Never a fragment.",
};

/** The server file of one area: its keys and the server's plain copy of their words. */
export function areaFileText(area, entries) {
  const C = constName(area);
  const keys = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const lines = [
    `/**`,
    ` * ${area.toUpperCase().replace(/_/g, " ")} NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words`,
    ` * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).`,
    ...(AREA_NOTES[area] ? [` * ${AREA_NOTES[area]}`] : []),
    ` *`,
    ` * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with`,
    ` * each \`\${value}\` as a \`{name}\`. The bell's copy is client/src/lib/noticeAreas/${area}.ts. To change a word, change the producer,`,
    ` * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.`,
    ` */`,
    `import type { NoticeKeyDef } from "../noticeKeyDefs";`,
    `import type { NoticeKeyMessages } from "../noticeKeyMessages";`,
    ``,
    `export const ${C}_NOTICE_KEYS = {`,
    ...keys.map(([k, e]) => `  ${q(k)}: { type: ${q(e.type)}, values: ${valuesText(e.values)} },`),
    `} as const satisfies Record<string, NoticeKeyDef>;`,
    ``,
    `export const ${C}_NOTICE_MESSAGES = {`,
    ...keys.flatMap(([k, e]) => [`  ${q(k)}: {`, `    title: ${messageText(e.title)},`, ...(e.body ? [`    body: ${messageText(e.body)},`] : []), `  },`]),
    `} as const satisfies Readonly<Record<keyof typeof ${C}_NOTICE_KEYS, NoticeKeyMessages>>;`,
    ``,
  ];
  return lines.join("\n");
}

/** The bell's copy of one area: the same words as `msg`, which the extractor reads. */
export function clientAreaFileText(area, entries) {
  const C = constName(area);
  const keys = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const lines = [
    `/**`,
    ` * ${area.toUpperCase().replace(/_/g, " ")} NOTICES, THE BELL'S COPY: the \`msg\` of every title and body the area's keys have, word for word what`,
    ` * the producers write (shared/noticeAreas/${area}.ts holds the keys and the server's copy). Written by`,
    ` * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,`,
    ` * naming the key, when this copy and the producer's English differ.`,
    ` */`,
    "// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).",
    `export { i18n as ${area.replace(/[^a-z0-9]+/g, "_")}NoticeRuntime } from "@lingui/core";`,
    `import type { MessageDescriptor } from "@lingui/core";`,
    `import { msg } from "@lingui/core/macro";`,
    `import type { ${C}_NOTICE_KEYS } from "@shared/noticeAreas/${area}";`,
    ``,
    `export const ${C}_NOTICE_WORDS = {`,
    ...keys.flatMap(([k, e]) => [`  ${q(k)}: {`, `    title: msg(${messageText(e.title)}),`, ...(e.body ? [`    body: msg(${messageText(e.body)}),`] : []), `  },`]),
    `} as const satisfies Readonly<Record<keyof typeof ${C}_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;`,
    ``,
  ];
  return lines.join("\n");
}

function indexTexts(areas) {
  const names = [...areas].sort();
  const imp = (suffix, dir) => names.map((a) => `import { ${constName(a)}_NOTICE_${suffix} } from "./${a}";`).join("\n");
  const server = [
    `/**`,
    ` * EVERY AREA'S NOTICE KEYS AND MESSAGES, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.`,
    ` * An area is the first word of a notice's type ("library", "badge", "stays"); its file holds that area's keys (what`,
    ` * shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of their words (noticeKeyMessages.ts). The bell's copy of`,
    ` * the same words is client/src/lib/noticeAreas/<area>.ts. The gate (client/src/lib/noticeKeys.gate.test.ts) holds the three to`,
    ` * one English.`,
    ` */`,
    ...names.map((a) => `import { ${constName(a)}_NOTICE_KEYS, ${constName(a)}_NOTICE_MESSAGES } from "./${a}";`),
    ``,
    names.length ? `export const AREA_NOTICE_KEYS = {\n${names.map((a) => `  ...${constName(a)}_NOTICE_KEYS,`).join("\n")}\n} as const;` : `export const AREA_NOTICE_KEYS = {} as const;`,
    ``,
    names.length ? `export const AREA_NOTICE_MESSAGES = {\n${names.map((a) => `  ...${constName(a)}_NOTICE_MESSAGES,`).join("\n")}\n} as const;` : `export const AREA_NOTICE_MESSAGES = {} as const;`,
    ``,
  ].join("\n");
  const client = [
    `/**`,
    ` * EVERY AREA'S NOTICE WORDS FOR THE BELL, in one place. Written by scripts/i18n-notice-codemod.mjs, one line per area, sorted.`,
    ` * Each area file holds the \`msg\` of every title and body its keys have, word for word what its producers write.`,
    ` */`,
    ...names.map((a) => `import { ${constName(a)}_NOTICE_WORDS } from "./${a}";`),
    ``,
    names.length ? `export const AREA_NOTICE_WORDS = {\n${names.map((a) => `  ...${constName(a)}_NOTICE_WORDS,`).join("\n")}\n} as const;` : `export const AREA_NOTICE_WORDS = {} as const;`,
    ``,
  ].join("\n");
  void imp;
  return { server, client };
}

// ---------------------------------------------------------------------------------------------------------------
// Planning a site: can it be keyed, and as what.
// ---------------------------------------------------------------------------------------------------------------

/**
 * A part whose English is written round an expression that is not "simple" (`list.slice(0, 5).join(", ")`, `fromLedgerUnits(a ?? b, n)`) but
 * writes no English of its own: the scanner reads it as "loose". The script will not guess its value, but a person can VOUCH for each such
 * expression by naming it in scripts/i18n-notice-areas.json `names` (and `kinds`); a part whose every expression is simple or vouched is then
 * keyed like a template. Anything else (an expression holding English, an unnamed one) stays listed.
 */
function vouched(part, config) {
  const loose = part.kind === "complex" && part.tree?.kind === "leaf" && part.tree.part.kind === "loose" ? part.tree.part : part.kind === "loose" ? part : null;
  if (!loose) return part;
  const ok = loose.pieces.every((p) => p.expr === undefined || isSimple(p.node) || config.names?.[p.expr]);
  return ok ? { ...loose, kind: loose.pieces.some((p) => p.expr !== undefined) ? "template" : "static" } : part;
}

/** One title and body, as one message each: { status: "apply", plan } or { status: "listed", reason }. */
function planLeaf(type, t0, b0, config) {
  const t = vouched(t0, config);
  const b = vouched(b0, config);
  if (t.kind === "opaque" || t.kind === "complex") return { status: "listed", reason: t.why ?? "complex-template" };
  if (t.kind !== "static" && t.kind !== "template") return { status: "listed", reason: "title-absent" };
  if (b.kind === "complex") return { status: "listed", reason: "body-complex" };

  // One name per distinct expression, in the order the English first uses them; a clash takes a prefix from the path.
  const names = new Map();
  const taken = new Set();
  const nameOf = (expr) => {
    if (names.has(expr)) return names.get(expr);
    let name = nameOfExpression(expr, config);
    // A clash first tries the name the expression itself suggests (`seatName`, when config says `name` and `name` is taken).
    const natural = nameOfExpression(expr, {});
    if (taken.has(name) && !taken.has(natural)) name = natural;
    if (taken.has(name)) {
      const path = expr.replace(/[()!?]/g, "").split(".");
      const prefix = path.length > 1 ? camel(path[path.length - 2]) : "";
      const candidate = prefix ? camel(`${prefix}_${name}`) : name;
      name = taken.has(candidate) ? "" : candidate;
      for (let i = 2; !name; i++) if (!taken.has(`${nameOfExpression(expr, config)}${i}`)) name = `${nameOfExpression(expr, config)}${i}`;
    }
    taken.add(name);
    names.set(expr, name);
    return name;
  };
  const title = messageOf(t, nameOf);
  if (title === null) return { status: "listed", reason: "braces" };
  let body = null;
  if (b.kind === "static" || b.kind === "template") {
    body = messageOf(b, nameOf);
    if (body === null) return { status: "listed", reason: "braces" };
  }
  const values = {};
  const params = [];
  for (const [expr, name] of names) {
    values[name] = kindOfExpression(expr, name, config);
    params.push({ name, expr });
  }
  return { status: "apply", plan: { type, title, body, values, params } };
}

/**
 * A title and a body that may each branch (`cond ? "a" : "b"`), as one tree (the scanner's `part.tree`s put together): a node per
 * condition, a leaf per whole sentence. A title and a body that branch on the same condition text go together; one that branches alone
 * is copied under each arm of the other.
 */
function branchTree(t, b) {
  if (t.kind === "if") {
    if (b.kind === "if" && b.cond === t.cond) {
      const arms = [branchTree(t.yes, b.yes), branchTree(t.no, b.no)];
      return arms.includes(null) ? null : { cond: t.cond, arms };
    }
    // A body that branches on ANOTHER condition than the title cannot be followed by one `words` (the gate pairs each branch of the
    // words with the title's and the body's at the same node): the site is listed.
    if (b.kind === "if") return null;
    const arms = [branchTree(t.yes, b), branchTree(t.no, b)];
    return arms.includes(null) ? null : { cond: t.cond, arms };
  }
  if (b.kind === "if") {
    const arms = [branchTree(t, b.yes), branchTree(t, b.no)];
    return arms.includes(null) ? null : { cond: b.cond, arms };
  }
  return { leaf: { t: t.part, b: b.part } };
}

/** A tree's conditions, each one a plain read (written twice, so it must say the same both times). */
const conditionsOf = (tree) => (tree.leaf ? [] : [tree.cond, ...tree.arms.flatMap(conditionsOf)]);

/** Plans every leaf of a tree: the same tree with `plan` in place of each leaf, or the first reason one cannot be keyed. */
function planTree(type, tree, config) {
  if (tree.leaf) {
    const { t, b } = tree.leaf;
    // A leaf the producer cuts (`.slice(0, N)`) says more than the key would: not keyed.
    if (t.src.includes(".slice(") || b.src.includes(".slice(")) return { status: "listed", reason: "complex-template" };
    const r = planLeaf(type, t, b, config);
    return r.status === "apply" ? { status: "apply", tree: { plan: r.plan } } : r;
  }
  const arms = tree.arms.map((a) => planTree(type, a, config));
  const bad = arms.find((a) => a.status !== "apply");
  return bad ?? { status: "apply", tree: { cond: tree.cond, arms: arms.map((a) => a.tree) } };
}

/** Every plan at the leaves of a planned tree, in order. */
export const leavesOf = (tree) => (tree.plan ? [tree.plan] : tree.arms.flatMap(leavesOf));

/**
 * What a site comes to: { status: "worded" | "apply" | "listed", reason, tree, plan }. `tree` (apply only) holds the names, kinds and
 * messages of each whole sentence (one leaf, or one per branch); `plan` is that one leaf when the title and body do not branch.
 * A title or body that branches is keyed only with `config.branches` (the codemod's --branches), and only when every condition is a
 * plain read; otherwise it is listed as a ternary, for the hand pass.
 */
export function planSite(site, config = {}) {
  if (site.words) return { status: "worded", reason: site.words.ok ? "worded" : "unreadable-words" };
  // A call of a wrapper (`told(b, title, body, key, actorId)`) is keyed by hand, one key per call: its English is the caller's, its `words` the last argument.
  if (site.shape === "wrapped") return { status: "listed", reason: "wrapper" };
  if (config.holds?.[pendingName(site)]) return { status: "listed", reason: "held" };
  if (site.shape === "admins" && site.call.aboutKind === "other") return { status: "listed", reason: "admins-about" };
  if (site.type === null) return { status: "listed", reason: "type-not-literal" };
  const tt = site.title.tree;
  const bt = site.body.tree;
  const branching = tt.kind === "if" || bt.kind === "if";
  if (!branching) {
    const r = planLeaf(site.type, site.title, site.body, config);
    return r.status === "apply" ? { status: "apply", reason: "apply", plan: r.plan, tree: { plan: r.plan }, type: site.type } : r;
  }
  if (!config.branches) return { status: "listed", reason: tt.kind === "if" ? "ternary" : "body-complex" };
  const tree = branchTree(tt, bt);
  if (!tree || !conditionsOf(tree).every(isPureConditionText)) return { status: "listed", reason: "ternary" };
  const planned = planTree(site.type, tree, config);
  if (planned.status !== "apply") return planned;
  return { status: "apply", reason: "apply", tree: planned.tree, type: site.type };
}

/** The key the plan is already minted under, or null. */
function findKey(table, plan) {
  for (const entries of table.values()) {
    for (const [key, e] of entries) {
      if (e.type === plan.type && e.title.message === plan.title && (e.body?.message ?? null) === plan.body && JSON.stringify(e.values) === JSON.stringify(plan.values)) return key;
    }
  }
  return null;
}

/** Mints the plan's key under its area, and adds it to the table. Returns the key. */
function mintKey(table, plan, config, areaOverride = null) {
  const area = areaOverride ?? areaOfType(plan.type, config);
  const entries = table.get(area) ?? table.set(area, new Map()).get(area);
  const taken = new Set([...table.values()].flatMap((m) => [...m.keys()]));
  // `slugs` names a key by its title alone, or by `title || body` where two keys share one title (one per branch of a body that differs).
  const pair = config.slugs?.[`${plan.title} || ${plan.body ?? ""}`];
  const base = `${area}.${pair ?? slugOf(plan.title, 4, area, config)}`;
  let key = base;
  if (taken.has(key) && !pair) key = `${base}${plan.body ? slugOf(plan.body, 2, area).replace(/^./, (c) => c.toUpperCase()) : ""}`;
  for (let i = 2; taken.has(key); i++) key = `${base}${i}`;
  const ctx = `notice ${humanArea(area)}`;
  entries.set(key, {
    type: plan.type,
    values: plan.values,
    title: { message: plan.title, context: `${ctx}, title` },
    body: plan.body ? { message: plan.body, context: `${ctx}, body` } : null,
  });
  return key;
}

// ---------------------------------------------------------------------------------------------------------------
// Editing a producer: add `words` beside the English, change nothing else.
// ---------------------------------------------------------------------------------------------------------------

export function wordsText(key, params) {
  const p = params.map(({ name, expr }) => (name === expr ? name : `${name}: ${expr}`)).join(", ");
  return `words: { key: ${q(key)}, params: ${p ? `{ ${p} }` : "{}"} }`;
}

/** The text with each edit ({ at, insert }) applied, last first so positions hold. */
export function applyInserts(text, inserts) {
  let out = text;
  for (const e of [...inserts].sort((a, b) => b.at - a.at)) out = out.slice(0, e.at) + e.insert + out.slice(e.at);
  return out;
}

/** `words: cond ? { key, params } : { key, params }`, one key per branch; a plain site is just `words: { key, params }`. */
export function wordsTreeText(tree, keyOf) {
  const expr = (t) => (t.plan ? wordsText(keyOf(t.plan), t.plan.params).slice("words: ".length) : `${t.cond} ? ${arm(t.arms[0])} : ${arm(t.arms[1])}`);
  const arm = (t) => (t.plan ? expr(t) : `(${expr(t)})`);
  return `words: ${expr(tree)}`;
}

export function insertFor(site, key, params, rel) {
  return insertTreeFor(site, { plan: { params } }, () => key, rel);
}

/** The edit that adds a site's words: one key, or a tree of keys that branch on the producer's own conditions. */
export function insertTreeFor(site, tree, keyOf, rel) {
  const words = wordsTreeText(tree, keyOf);
  const own = site.lastProp.ownLine && rel !== "server/index.ts";
  return { at: site.lastProp.end, insert: own ? `,\n${site.lastProp.indent}${words}` : `, ${words}` };
}

/**
 * The edit that adds the words of a `notifyAdmins` call: a property of its options object when it has one, else the arguments it lacks
 * (each `undefined`, so the function's own default stands) and the options object `{ words }`.
 */
export function insertAdminsFor(site, tree, keyOf) {
  const words = wordsTreeText(tree, keyOf);
  const c = site.call;
  if (c.aboutKind === "object") return { at: c.aboutLastEnd ?? c.aboutStart + 1, insert: c.aboutLastEnd ? `, ${words}` : ` ${words} ` };
  const filler = "undefined, ".repeat(Math.max(0, 5 - c.argCount)); // the link and the except list, when the call stops short of them
  return { at: c.lastEnd, insert: `,${c.multiline ? `\n${c.indent}` : " "}${filler}{ ${words} }` };
}

/**
 * The text with every `words` of every notice producer removed (the property and the comma before it; for a `notifyAdmins` call, the
 * options object it was added in and the `undefined` arguments added to reach it), so two versions of a file can be compared as if
 * nobody had worded anything.
 */
export function withoutWords(text, rel) {
  const { sites, sf } = scanNoticeSites(text, rel);
  const spans = [];
  for (const s of sites) {
    if (!s.words) continue;
    if (s.shape === "admins") {
      const call = findCallAt(sf, s.start);
      const args = call.arguments;
      const about = args[5];
      if (!about || !ts.isObjectLiteralExpression(about)) continue;
      const i = about.properties.findIndex((p) => p.name?.getText(sf) === "words");
      if (i < 0) continue;
      if (about.properties.length > 1) {
        spans.push(i > 0 ? [about.properties[i - 1].end, about.properties[i].end] : [about.properties[0].getStart(sf), about.properties[1].getStart(sf)]);
      } else {
        // The options object held only `words`: take it out with the `undefined` arguments that led to it.
        let k = 4;
        while (k > 2 && ts.isIdentifier(args[k]) && args[k].text === "undefined") k--;
        spans.push([args[k].end, about.end]);
      }
      continue;
    }
    if (s.shape === "wrapped") {
      // A call of a wrapper: the `words` it passes last (the comma before it goes with it).
      const call = findCallAt(sf, s.start);
      const args = call.arguments;
      const wi = s.wrapped.wordsIdx;
      if (wi > 0 && wi === args.length - 1) spans.push([args[wi - 1].end, args[wi].end]);
      continue;
    }
    // The wrapper itself: the `words` parameter it gained goes too (the property below hands it on).
    if (s.wrapper) spans.push(s.wrapper.paramSpan);
    const obj = findObjectAt(sf, s.start);
    const props = obj.properties;
    const i = props.findIndex((p) => p.name?.getText(sf) === "words");
    if (i > 0) spans.push([props[i - 1].end, props[i].end]);
    else if (i === 0 && props.length > 1) spans.push([props[0].getStart(sf), props[1].getStart(sf)]);
  }
  let out = text;
  for (const [a, b] of spans.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + out.slice(b);
  return out;
}

function findCallAt(sf, start) {
  let found = null;
  const visit = (n) => {
    if (found) return;
    if (ts.isCallExpression(n) && n.getStart(sf) === start) found = n;
    else ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

function findObjectAt(sf, start) {
  let found = null;
  const visit = (n) => {
    if (found) return;
    if (ts.isObjectLiteralExpression(n) && n.getStart(sf) === start) found = n;
    else ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

// ---------------------------------------------------------------------------------------------------------------
// The pending list: the sites that still say their English only. It may only shrink.
// ---------------------------------------------------------------------------------------------------------------

const PENDING_NOTE =
  "Notice producers that still write English only, with no `words` (shared/noticeKeys.ts), recorded per file as `type | the first 48 characters of the title source`. " +
  "This list only ever shrinks: a new notice ships with words (node scripts/i18n-notice-codemod.mjs), and a notice that gets words leaves the list. " +
  "client/src/lib/noticeKeys.gate.test.ts fails on a producer that is not here and on an entry that no longer matches one. " +
  "scripts/check-ratchet-baselines.mjs fails a number that rises. `unseen` counts, per file, the calls to a notification function whose notice the scanner does not read as a producer " +
  "(the object is built elsewhere, or is a variable): a way a notice can ship without the gate seeing its English. It only shrinks too. Written by scripts/i18n-notice-codemod.mjs --apply.";

/** { file: count } of the notification calls the scanner does not read as a producer (see unseenCalls in scripts/lib/noticeSites.mjs). */
export function unseenOf(calls) {
  const out = {};
  for (const c of calls) out[c.rel] = (out[c.rel] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function pendingText(files, unseen) {
  const total = Object.values(files).reduce((n, f) => n + Object.values(f).reduce((a, b) => a + b, 0), 0);
  const unseenTotal = Object.values(unseen).reduce((a, b) => a + b, 0);
  return JSON.stringify({ note: PENDING_NOTE, total, files, unseenTotal, unseen }, null, 1) + "\n";
}

// ---------------------------------------------------------------------------------------------------------------
// The run.
// ---------------------------------------------------------------------------------------------------------------

export function loadConfig() {
  return fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) : {};
}

/** Every producer site in server/, with the text it was read from. */
export function scanServer({ files: onlyFiles = [] } = {}) {
  const perFile = new Map();
  const unseen = [];
  for (const f of sourceFiles(fs, path, SERVER_DIR)) {
    const rel = path.relative(ROOT, f).split(path.sep).join("/");
    const raw = fs.readFileSync(f, "utf8");
    if (!/dedupeKey|keySuffix|notifyAdmins|notify|insertNotification/.test(raw)) continue;
    const text = raw.replace(/\r\n/g, "\n");
    const { sites } = scanNoticeSites(text, rel);
    unseen.push(...unseenCalls(text, rel));
    if (sites.length) perFile.set(rel, { text, crlf: text !== raw, sites });
  }
  void onlyFiles;
  perFile.unseen = unseen;
  return perFile;
}

export function run(argv) {
  const flag = (n) => argv.includes(n);
  const values = (n) => argv.flatMap((a, i) => (a === n ? argv[i + 1].split(",") : []));
  const config = { ...loadConfig(), branches: flag("--branches") };
  const onlyAreas = values("--family");
  const onlyShapes = values("--shape");
  const onlyFiles = values("--files");
  const apply = flag("--apply");
  const perFile = scanServer();
  const table = readTable();
  const inScope = (rel, area, shape) => (!onlyFiles.length || onlyFiles.some((t) => rel.includes(t))) && (!onlyAreas.length || onlyAreas.includes(area)) && (!onlyShapes.length || onlyShapes.includes(shape));

  const report = { areas: {}, reasons: {}, totals: { sites: 0, worded: 0, keyed: 0, listed: 0, keysMinted: 0 }, files: {}, unseen: perFile.unseen.length };
  const area = (a) => (report.areas[a] ??= { sites: 0, worded: 0, keyed: 0, listed: 0, reasons: {}, keys: new Set() });
  const edits = new Map();
  const before = new Set([...table.values()].flatMap((m) => [...m.keys()]));

  for (const [rel, r] of perFile) {
    for (const site of r.sites) {
      const a = site.type ? areaOfType(site.type, config) : site.shape === "admins" ? "(admin alerts)" : "(type is a variable)";
      if (!inScope(rel, a, site.shape)) continue;
      const row = area(a);
      row.sites++;
      report.totals.sites++;
      const plan = planSite(site, config);
      if (plan.status === "worded") {
        row.worded++;
        report.totals.worded++;
        continue;
      }
      if (plan.status === "listed") {
        row.listed++;
        report.totals.listed++;
        row.reasons[plan.reason] = (row.reasons[plan.reason] ?? 0) + 1;
        (report.listed ??= []).push({ where: `${rel}:${site.line}`, area: a, type: site.type ?? site.typeSrc, reason: plan.reason, title: site.titleSrc, body: site.body.src || null });
        const bucket = (report.reasons[plan.reason] ??= { count: 0, examples: [] });
        bucket.count++;
        if (bucket.examples.length < 4) bucket.examples.push(`${rel}:${site.line} ${site.type ?? site.typeSrc} | ${site.titleSrc.slice(0, 50)}`);
        continue;
      }
      row.keyed++;
      report.totals.keyed++;
      report.files[rel] = (report.files[rel] ?? 0) + 1;
      const shapeArea = config.shapeAreas?.[site.shape] ?? null;
      const keyOf = (leaf) => findKey(table, leaf) ?? mintKey(table, leaf, config, shapeArea);
      const minted = new Map();
      const keyFor = (leaf) => (minted.has(leaf) ? minted.get(leaf) : (minted.set(leaf, keyOf(leaf)), minted.get(leaf)));
      for (const leaf of leavesOf(plan.tree)) {
        const key = keyFor(leaf);
        row.keys.add(key);
        if (flag("--show")) console.log(`${rel}:${site.line}
  ${key} (${leaf.type})
  title: ${leaf.title}
  body:  ${leaf.body ?? "(none)"}
  params: ${leaf.params.map((p) => `${p.name}=${p.expr} [${leaf.values[p.name]}]`).join(", ") || "(none)"}`);
      }
      (edits.get(rel) ?? edits.set(rel, []).get(rel)).push(site.shape === "admins" ? insertAdminsFor(site, plan.tree, keyFor) : insertTreeFor(site, plan.tree, keyFor, rel));
    }
  }
  for (const row of Object.values(report.areas)) row.keys = row.keys.size;
  report.totals.keysMinted = [...table.values()].flatMap((m) => [...m.keys()]).filter((k) => !before.has(k)).length;

  if (apply) {
    for (const [rel, list] of edits) {
      const r = perFile.get(rel);
      const out = applyInserts(r.text, list);
      fs.writeFileSync(path.join(ROOT, rel), r.crlf ? out.replace(/\n/g, "\r\n") : out);
    }
    fs.mkdirSync(AREAS_DIR, { recursive: true });
    fs.mkdirSync(CLIENT_AREAS_DIR, { recursive: true });
    // Only an area that got a new key is written: another area's file stays byte for byte what its lane wrote (a rewrite would reorder it).
    const touched = new Set([...table].filter(([, e]) => [...e.keys()].some((k) => !before.has(k))).map(([a]) => a));
    for (const [a, entries] of table) {
      if (!entries.size || !touched.has(a)) continue;
      fs.writeFileSync(path.join(AREAS_DIR, `${a}.ts`), areaFileText(a, entries));
      fs.writeFileSync(path.join(CLIENT_AREAS_DIR, `${a}.ts`), clientAreaFileText(a, entries));
    }
    const idx = indexTexts([...table].filter(([, e]) => e.size).map(([a]) => a));
    fs.writeFileSync(path.join(AREAS_DIR, "index.ts"), idx.server);
    fs.writeFileSync(path.join(CLIENT_AREAS_DIR, "index.ts"), idx.client);
    // The pending list is whatever is still English-only once this pass has written its words: re-scan to read the files as they now are.
    const after = scanServer();
    fs.writeFileSync(PENDING_FILE, pendingText(pendingOf([...after.values()].flatMap((r) => r.sites)), unseenOf(after.unseen)));
  }
  return { report, applied: apply };
}

// ---------------------------------------------------------------------------------------------------------------
// --verify: the producers changed by nothing but `words`.
// ---------------------------------------------------------------------------------------------------------------

/**
 * The type-only edits a producer's `notify` parameter needs to ACCEPT `words` (a deps type that did not name it): the import of
 * the type and the optional member. They move no value, so the check sets them aside; any other changed line still fails it.
 */
export function withoutTypeEdits(text) {
  return text
    .replace(/^[ \t]*import type \{ NoticeWordsRef \} from "[^"]*noticeKeys";\r?\n/gm, "")
    .replace(/^[ \t]*words\?: NoticeWordsRef \| null;\r?\n/gm, "")
    .split("; words?: NoticeWordsRef | null }").join(" }");
}

/**
 * The plumbing that lets a `notifyAdmins` call carry `words` (a trailing options object, the sixth argument), set aside the same way:
 * the parameters a deps type grew to reach it (`link`, `except`, `about`), the wrappers that pass them through, and the one function in
 * server/index.ts whose body moved to `notifyAdminRows` (server/lib/adminAlerts.ts, held by its own differential database test). Any other
 * changed line still fails the check.
 */
export function withoutAdminsPlumbing(text) {
  const lines = text.split("\n").map((line) => {
    if (/notifyAdmins\??[:(]/.test(line)) {
      line = line.replace(/, link\?: string/g, "").replace(/, except\?: readonly string\[\]/g, "").replace(/, about\?: \{ words\?: NoticeWordsRef \| null \}/g, "");
      if (/notifyAdmins: (?:async )?\(type, title, (?:key|dedupeKey)/.test(line)) line = line.replace(/, (?:link|except|about)\b/g, "");
    }
    return line;
  });
  return lines
    .join("\n")
    .replace(/^import \{ notifyAdminRows \} from "\.\/lib\/adminAlerts";\n/m, "")
    .replace(/(async function notifyAdmins\([^\n]*\): Promise<void> \{\n)(?:  const admins = [^\n]*\n  for \(const a of admins\) \{\n    await notify\(\{[^\n]*\}\);\n  \}\n|  await notifyAdminRows\([^\n]*\);\n)\}/, "$1  /* the admins fan-out */\n}");
}

/**
 * THE IMPORT-ONLY RULE. A producer that needs a name it did not import (`cutText` for a param, say) differs from its base by an ADDED
 * import as well as by `words`. That moves no value the notice stores, so it passes; nothing else does:
 *   - a new import line, or a new name in an import that was already there: passes;
 *   - a removed import, a removed name, a changed module path (the old path is then gone), or `import type` turned into a value import
 *     (or the other way): fails, saying which;
 *   - any other changed line, even beside an added import: fails.
 * Both texts have every import declaration taken out and are then compared (blank-line runs folded, so a new import in its own paragraph
 * moves nothing); the imports are compared as sets of bindings per module path and may only grow.
 */
function importBindings(text, rel) {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const modules = new Map();
  const spans = [];
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st)) continue;
    spans.push([st.getStart(sf), st.end]);
    const mod = ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : st.moduleSpecifier.getText(sf);
    const set = modules.get(mod) ?? modules.set(mod, new Set()).get(mod);
    const c = st.importClause;
    if (!c) {
      set.add("(side effect)");
      continue;
    }
    const kind = c.isTypeOnly ? "type " : "";
    if (c.name) set.add(`${kind}default ${c.name.text}`);
    if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) set.add(`${kind}* as ${c.namedBindings.name.text}`);
    else if (c.namedBindings) for (const el of c.namedBindings.elements) set.add(`${kind}${el.isTypeOnly ? "type " : ""}${el.propertyName ? el.propertyName.text + " as " : ""}${el.name.text}`);
  }
  let rest = text;
  for (const [s, e] of spans.sort((x, y) => y[0] - x[0])) rest = rest.slice(0, s) + rest.slice(e);
  return { modules, rest: rest.replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n") };
}

/** { ok: true } when b is a but for added imports (see above); else { ok: false, why, was, now }. Both texts are LF. */
export function importOnlyChange(a, b, rel = "x.ts") {
  const A = importBindings(a, rel);
  const B = importBindings(b, rel);
  for (const [mod, names] of A.modules) {
    const now = B.modules.get(mod);
    if (!now) return { ok: false, why: `the import from "${mod}" is gone (removed, or its path changed)` };
    for (const n of names) if (!now.has(n)) return { ok: false, why: `"${n}" is no longer imported from "${mod}"` };
  }
  if (A.rest !== B.rest) {
    const al = A.rest.split("\n");
    const bl = B.rest.split("\n");
    let i = 0;
    while (i < al.length && al[i] === bl[i]) i++;
    return { ok: false, why: "a line other than an import changed", was: al[i]?.trim().slice(0, 140), now: bl[i]?.trim().slice(0, 140) };
  }
  return { ok: true };
}

/**
 * The plumbing that lets a notice carry a `moment` (shared/noticeMoment.ts), set aside the same way: the village's time zone handed to the notify
 * spine (a `timezone` dependency in server/index.ts, its declaration and its one use in server/lib/notify.ts). It adds a value the notice stores
 * nothing from unless a key names a moment, and a wrongly wired zone is held by server/noticeWords.db.test.ts, which stores a moment under it.
 * Any other changed line still fails the check.
 */
export function withoutMomentPlumbing(text) {
  return text
    .replace(/^[ \t]*\/\/ The zone a notice that names a moment is stored with:[^\n]*\n[ \t]*timezone: \(\) => villageTimezone\(\),\n/m, "")
    .replace(/\n  \/\*\*\n   \* The village's IANA time zone, stored with the words of a notice that names a moment[\s\S]*?\*\/\n  timezone\?\(\): string;/, "")
    .replace(", villageOwn, deps.timezone?.());", ", villageOwn);");
}

export function verify(ref) {
  const git = (args) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const base = git(["merge-base", "HEAD", ref]).trim();
  const changed = git(["diff", "--name-only", base, "--", "server"]).split("\n").filter((f) => /^server\/.*\.ts$/.test(f) && !/\.test\./.test(f));
  const problems = [];
  const importOnly = [];
  let checked = 0;
  for (const rel of changed) {
    let old = "";
    try {
      old = git(["show", `${base}:${rel}`]);
    } catch {
      problems.push(`${rel}: a new file under server/ (the codemod only edits files that were there)`);
      continue;
    }
    const now = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const a = withoutMomentPlumbing(withoutAdminsPlumbing(withoutTypeEdits(withoutWords(old.replace(/\r\n/g, "\n"), rel))));
    const b = withoutMomentPlumbing(withoutAdminsPlumbing(withoutTypeEdits(withoutWords(now.replace(/\r\n/g, "\n"), rel))));
    checked++;
    if (a !== b) {
      const d = importOnlyChange(a, b, rel);
      if (d.ok) {
        importOnly.push(rel);
        continue;
      }
      const al = a.split("\n");
      const bl = b.split("\n");
      let i = 0;
      while (i < al.length && al[i] === bl[i]) i++;
      problems.push(`${rel}:${i + 1}: changed beyond \`words\` and added imports (${d.why})\n    was: ${d.was ?? al[i]?.trim().slice(0, 140)}\n    now: ${d.now ?? bl[i]?.trim().slice(0, 140)}`);
    }
  }
  return { base, checked, problems, importOnly };
}

let listAll = false;
function printReport(report) {
  const rows = Object.entries(report.areas).sort((a, b) => b[1].sites - a[1].sites);
  console.log(`\nNOTICE CODEMOD: ${report.totals.sites} producer sites in scope, ${report.totals.worded} already worded, ${report.totals.keyed} can be keyed, ${report.totals.listed} listed (${report.totals.keysMinted} new keys)`);
  console.log("\narea".padEnd(26) + "sites".padStart(6) + "worded".padStart(8) + "keyed".padStart(7) + "listed".padStart(8) + "keys".padStart(6) + "  listed because");
  for (const [name, r] of rows) {
    const why = Object.entries(r.reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(name.padEnd(25) + String(r.sites).padStart(6) + String(r.worded).padStart(8) + String(r.keyed).padStart(7) + String(r.listed).padStart(8) + String(r.keys).padStart(6) + "  " + why);
  }
  if (listAll) {
    console.log("\nTHE HAND PASS: one key per branch, each key the whole sentence (never a fragment).");
    for (const reason of Object.keys(report.reasons)) {
      console.log(`\n== ${reason}`);
      for (const l of (report.listed ?? []).filter((x) => x.reason === reason)) console.log(`  ${l.where}  ${l.type} | ${l.title.slice(0, 110)}`);
    }
  }
  console.log(`\n${report.unseen} calls to a notification function whose notice is built elsewhere (a variable, a helper) are not read as a producer; the gate counts them and lets the count only fall.`);
  console.log("\nLISTED, never guessed (a person writes one key per branch):");
  for (const [reason, b] of Object.entries(report.reasons).sort((a, b) => b[1].count - a[1].count)) {
    console.log(`  ${reason.padEnd(18)} ${String(b.count).padStart(4)}   e.g. ${b.examples.slice(0, 2).join("; ")}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const argv = process.argv.slice(2);
  if (argv.includes("--verify")) {
    const { base, checked, problems, importOnly } = verify(argv[argv.indexOf("--verify") + 1]);
    console.log(`verify against ${base.slice(0, 9)}: ${checked} changed server file(s) read`);
    if (importOnly.length) console.log(`  ${importOnly.length} producer(s) also gained an import and nothing else: ${importOnly.join(", ")}`);
    if (problems.length) {
      console.error(`\n${problems.length} problem(s): a producer changed beyond adding \`words\`:\n${problems.join("\n")}`);
      process.exit(1);
    }
    console.log("every changed producer is identical to its base once `words` is removed: titles, bodies, types, links and dedupe keys are byte for byte.");
  } else {
    listAll = argv.includes("--list");
    const { report, applied } = run(argv);
    printReport(report);
    const out = argv[argv.indexOf("--json") + 1];
    if (argv.includes("--json") && out) fs.writeFileSync(out, JSON.stringify(report, null, 1) + "\n");
    console.log(applied ? "\napplied." : "\ndry run: nothing written. Add --apply to rewrite.");
  }
}

export { PURE_CALLS, pendingName, pendingOf };
