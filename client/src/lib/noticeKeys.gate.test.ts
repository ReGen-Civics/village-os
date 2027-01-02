import fs from "node:fs";
import path from "node:path";
import { setupI18n } from "@lingui/core";
import { formatter } from "@lingui/format-po";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { describe, expect, it } from "vitest";
import { HAND_NOTICE_KEYS, NOTICE_KEYS, NOTICE_TEXT_VALUE_MAX, cleanParams, hasMoment, noticeWordsJson, readNoticeWords, type NoticeKey } from "@shared/noticeKeys";
import { NOTICE_KEY_MESSAGES, sayNotice } from "@shared/noticeKeyMessages";
import { civilDateKey } from "@shared/lunar";
import { messageOf, pendingOf, renderPart, scanNoticeSites, sourceFiles, unseenCalls, type NoticeSite, type PartTree, type WordsTree } from "../../../scripts/lib/noticeSites.mjs";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../scripts/lib/poFragments.mjs";
import { NOTICE_KEY_WORDS, localizeNotice } from "./noticeWords";

/**
 * THE ENGLISH A PRODUCER STORES CAN NEVER DRIFT FROM ITS KEY (notifications read in the member's language; docs/I18N.md).
 *
 * A notice is stored with its English `title` and `body` and, beside them, `words: { key, params }` (shared/noticeKeys.ts). The
 * English is what push, the email, the digest and an older client read. The key's words (the server's copy in shared/noticeAreas/,
 * the bell's `msg` in client/src/lib/noticeAreas/) are what the bell draws in the reader's language. They are the same sentence
 * written in up to four places, so this test READS THE PRODUCERS' SOURCE with the TypeScript parser (scripts/lib/noticeSites.mjs,
 * the reader the codemod uses to write them) and fails, naming the producer or the key, on:
 *
 *   - a producer whose title or body, with each `${expr}` replaced by the param whose value is that same expression text, is not
 *     the key's message word for word (a changed word, a dropped value, a reordered sentence);
 *   - a producer whose `words` it cannot read, whose key does not exist, whose type is not the key's type, or whose params are
 *     not exactly the values the key names;
 *   - a key with no server copy, no bell copy, a different id (so a different English or context) in the two, a value its words
 *     never use, or no producer at all;
 *   - a producer that writes English and has no `words`, and is not on the PENDING LIST (scripts/notice-words-pending-baseline.json,
 *     which only shrinks: a new notice cannot ship without words), and an entry on that list that no longer matches a producer;
 *   - a call to a notification function whose notice the reader cannot see (the object is built elsewhere), beyond the count on
 *     the list.
 *
 * The four keys written before the codemod build their English in a helper (shared/seasonPlans.ts), which source cannot prove;
 * noticeWords.test.ts holds those four to the helper with sample values.
 *
 * THE LIMIT: a notice whose English is built where this reader cannot see it is invisible here. That is what the `unseen` count is for.
 */

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const PENDING_PATH = path.join(ROOT, "scripts", "notice-words-pending-baseline.json");
const HAND = new Set<string>(Object.keys(HAND_NOTICE_KEYS));
/** The one file that builds its key (`season_ending.${audience}`); noticeWords.test.ts proves its four keys with samples. */
const HAND_SITE_FILES = new Set(["server/lib/seasonReminders.ts"]);

const EN = setupI18n({ locale: "en", messages: { en: {} } });

interface Tables {
  keys: Record<string, { type: string; values: Record<string, string> }>;
  messages: Record<string, { title: { message: string; context: string }; body?: { message: string; context: string } }>;
}
const REAL: Tables = { keys: NOTICE_KEYS as never, messages: NOTICE_KEY_MESSAGES as never };

/** Sample names for a list value (two, so there is a joiner), or undefined for any other kind. */
const sampleList = (name: string, kind: string): string[] | undefined => (kind === "list" || kind === "commaList" ? [`Sample${name}A`, `Sample${name}B`] : undefined);

const where = (s: NoticeSite) => `${s.rel}:${s.line}`;

/**
 * A MOMENT (shared/noticeMoment.ts): the producers write it as `${deadlineInVillage(<instant>)}` (server/lib/villageReaders.ts), so the param that
 * carries the instant stands for that whole call in the English. `legacyDeadline` is that function's own formula, written out, so the gate can say what
 * the producer stores without importing the server (server/lib/noticeMoments.test.ts runs the real function against the formatter on a table).
 */
const MOMENT_CALL = "deadlineInVillage";
const legacyDeadline = (at: string, zone: string): string => {
  const [y, m, d] = civilDateKey(new Date(at), zone).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
/** Instants a sample notice closes at, with the village zone each is read in: a day boundary in San José, a month's end in Auckland, a year's end. */
const MOMENTS: ReadonlyArray<readonly [string, string]> = [
  ["2026-12-21T05:59:59.000Z", "America/Costa_Rica"],
  ["2026-12-21T06:00:00.000Z", "America/Costa_Rica"],
  ["2026-11-30T11:30:00.000Z", "Pacific/Auckland"],
  ["2026-12-31T23:59:00.000Z", "UTC"],
];
/** Each name in a params table that holds a moment, mapped from the English call that stands for it. */
const momentNames = (values: Record<string, string>, params: Array<{ name: string; expr: string }>): Array<[string, string]> =>
  params.filter((p) => values[p.name] === "moment").map((p) => [`${MOMENT_CALL}(${p.expr})`, p.name]);

/**
 * THE HAND PROOFS (shared/noticeProofs/<area>.ts): for a key whose English a producer builds in a helper (`SESSION_NOTICES.nightOpen(closed.title)`),
 * or in an expression the gate cannot read as a template, the proof names the exact source text the producer writes for the
 * title (and body), the conditions under which the producer's `words` names this key, and the expression each value comes
 * from. The gate holds the producer to that text; server/lib/noticeProofs.test.ts then runs the real helper with sample values
 * and holds the key's English to what it says. Between them the key's English, the helper's and the producer's cannot drift.
 */
interface ProofPart {
  src: string;
  guards?: readonly string[];
}
export interface NoticeProof {
  title?: ProofPart;
  body?: ProofPart;
  params: Readonly<Record<string, string>>;
}
const proofModules = import.meta.glob("../../../shared/noticeProofs/*.ts", { eager: true }) as Record<string, Record<string, unknown>>;
export const PROOFS: Readonly<Record<string, NoticeProof>> = Object.assign(
  {},
  ...Object.values(proofModules).flatMap((m) => Object.entries(m).filter(([n]) => n.endsWith("_NOTICE_PROOFS")).map(([, v]) => v)),
);
/** The proofs a producer consumed in this run, so a proof no producer uses can be named. */
const USED_PROOFS = new Set<string>();

type Words = Extract<NonNullable<NoticeSite["words"]>, { ok: true }>;
interface WordsLeaf {
  key: string | null;
  keySrc: string | null;
  params: Array<{ name: string; expr: string }>;
  /** The conditions of the producer's ternaries on the way to this key: `cond` when it took the yes branch, `!(cond)` when it took the other. */
  guards: string[];
  path: Array<{ cond: string; yes: boolean }>;
}

/** Every key a producer's `words` can name: one for a plain object, one per branch for a ternary of objects. */
export function wordsLeaves(w: Words): WordsLeaf[] {
  const walk = (t: WordsTree, path: WordsLeaf["path"]): WordsLeaf[] =>
    t.kind === "if"
      ? [...walk(t.yes, [...path, { cond: t.cond, yes: true }]), ...walk(t.no, [...path, { cond: t.cond, yes: false }])]
      : [{ key: t.key, keySrc: t.keySrc, params: t.params, guards: path.map((s) => (s.yes ? s.cond : `!(${s.cond})`)), path }];
  return walk(w.tree, []);
}

/** The leaf a producer's part (title or body) writes on the way `path` takes, or why there is none. A part that does not branch serves every way. */
type Found = { leaf: Extract<PartTree, { kind: "leaf" }> } | { problem: string };

function leafAt(tree: PartTree, path: WordsLeaf["path"]): Found {
  let node = tree;
  for (const step of path) {
    if (node.kind !== "if") break;
    if (node.cond !== step.cond) return { problem: `the producer branches on (${node.cond}) but its words branch on (${step.cond})` };
    node = step.yes ? node.yes : node.no;
  }
  return node.kind === "if" ? { problem: `the producer branches on (${node.cond}) here and its words do not` } : { leaf: node };
}

/** Every problem one producer has with its `words`. Empty for a producer with none (the pending list speaks for it). */
export function problemsOf(site: NoticeSite, tables: Tables = REAL, proofs: Readonly<Record<string, NoticeProof>> = PROOFS): string[] {
  const w = site.words;
  if (!w) return [];
  const at = where(site);
  // A WRAPPER hands its caller's `words` on (`told(b, title, body, key, actorId, words)`): the notice is the caller's, and each call is a producer of its own below.
  if (w.ok && w.passthrough) return [];
  if (!w.ok) return [`${at}: words cannot be read by the gate (${w.why}); write { key: "area.slug", params: { name: expression } } (or a ternary of those, one key per branch)`];
  return wordsLeaves(w).flatMap((leaf) => problemsOfLeaf(site, leaf, tables, proofs));
}

function problemsOfLeaf(site: NoticeSite, leaf: WordsLeaf, tables: Tables, proofs: Readonly<Record<string, NoticeProof>>): string[] {
  const at = where(site);
  const w = leaf;
  if (w.key === null) {
    return HAND_SITE_FILES.has(site.rel) ? [] : [`${at}: the key is built (${w.keySrc}); write it as a string literal "area.slug" so the gate can read it`];
  }
  const def = tables.keys[w.key];
  if (!def) return [`${at}: the key "${w.key}" is in no key table (shared/noticeKeys.ts, shared/noticeAreas/)`];
  const out: string[] = [];
  if (site.type !== def.type) out.push(`${at}: "${w.key}" is a ${def.type} notice, but this producer sends type ${site.type === null ? site.typeSrc : `"${site.type}"`}`);
  const names = w.params.map((p) => p.name).sort();
  const wanted = Object.keys(def.values).sort();
  if (names.join(",") !== wanted.join(",")) out.push(`${at}: "${w.key}" takes the values (${wanted.join(", ")}) but this producer passes (${names.join(", ")})`);
  const nameOfExpr = new Map<string, string>();
  for (const p of w.params) {
    if (nameOfExpr.has(p.expr)) out.push(`${at}: two params hold the expression ${p.expr}, so ${"`${" + p.expr + "}`"} cannot be matched to one of them`);
    nameOfExpr.set(p.expr, p.name);
  }
  // A moment param holds the instant; the producer's English writes the day it falls on in the village's zone, `deadlineInVillage(<instant>)`.
  for (const [call, name] of momentNames(def.values, w.params)) nameOfExpr.set(call, name);
  if (HAND.has(w.key)) return out; // built in a helper; noticeWords.test.ts proves it with samples
  const m = tables.messages[w.key];
  if (!m) return [...out, `${at}: "${w.key}" has no server copy of its words (shared/noticeAreas/)`];
  const proof = proofs[w.key];

  const titleAt = leafAt(site.title.tree, w.path);
  // A body that is a NAME for a same-file const of English (`body: TOOK_EFFECT_BODY`, `const body = on ? "..." : "..."`) is read through the const when the key carries a body.
  const bodyAt = leafAt((m.body && site.body.resolved ? site.body.resolved : site.body).tree, w.path);
  const say = (found: Found, expected: string | undefined, label: "title" | "body") => {
    if ("problem" in found) {
      out.push(`${at}: the ${label} of "${w.key}": ${found.problem}`);
      return;
    }
    const part = found.leaf.part;
    const proved = proof?.[label];
    if (proved) {
      // A key proved by sample: the producer must write exactly the source the proof names, under exactly the conditions it names, with each value from the expression it names.
      USED_PROOFS.add(w.key as string);
      if (proved.src !== found.leaf.src) out.push(`${at}: the producer's ${label} is written as \`${found.leaf.src}\` but the proof of "${w.key}" names \`${proved.src}\``);
      if ((proved.guards ?? []).join(" && ") !== w.guards.join(" && ")) out.push(`${at}: "${w.key}" is named under (${w.guards.join(" && ") || "no condition"}) but its proof says (${(proved.guards ?? []).join(" && ") || "no condition"})`);
      for (const [n, e] of Object.entries(proof.params)) {
        if (w.params.find((p) => p.name === n)?.expr !== e) out.push(`${at}: "${w.key}" takes ${n} from \`${w.params.find((p) => p.name === n)?.expr ?? "(nothing)"}\` but its proof says \`${e}\``);
      }
      return;
    }
    if (part.kind !== "static" && part.kind !== "template" && part.kind !== "loose") {
      out.push(`${at}: this producer's ${label} is not written as a string or template (${part.kind}), so the gate cannot prove it equals "${w.key}"; key it by hand with one key per branch (and a proof, shared/noticeProofs/), or leave it pending`);
      return;
    }
    const said = messageOf(part, (e: string) => nameOfExpr.get(e));
    if (said === null) out.push(`${at}: the ${label} holds an expression no param carries, or text ICU reads as syntax ({ } or an apostrophe touching one)`);
    else if (said !== expected) out.push(`${at}: the producer's ${label} is "${said}" but "${w.key}" says "${expected}"`);
  };
  say(titleAt, m.title.message, "title");
  if (m.body) {
    if ("leaf" in bodyAt && bodyAt.leaf.part.kind === "absent") out.push(`${at}: "${w.key}" has a body but this producer stores none`);
    else say(bodyAt, m.body.message, "body");
  } else if ("problem" in bodyAt) {
    out.push(`${at}: the body of "${w.key}": ${bodyAt.problem}`);
  } else if (!["absent", "opaque"].includes(bodyAt.leaf.part.kind)) {
    out.push(`${at}: this producer writes English in its body (${bodyAt.leaf.part.kind === "loose" ? "template" : bodyAt.leaf.part.kind}) and "${w.key}" carries none, so the bell would draw it in English under a translated title`);
  } else if (site.body.resolved) {
    // A body that is a NAME for a same-file const of English (`body: binds`) is English the producer writes all the same: a key with no body leaves it to the stored text.
    const english = (n: PartTree): boolean => (n.kind === "if" ? english(n.yes) || english(n.no) : ["static", "template", "loose"].includes(n.part.kind));
    if (english(site.body.resolved.tree)) out.push(`${at}: the body of this producer is English held in \`${site.body.src}\` and "${w.key}" carries none, so the bell, the email and the digest would read it in English under a translated title; give the key the body`);
  }
  return out;
}

/** What the pending list says against what the producers are: names of what is missing and of what is stale. */
export function pendingProblems(actual: Record<string, Record<string, number>>, listed: Record<string, Record<string, number>>): string[] {
  const out: string[] = [];
  const files = new Set([...Object.keys(actual), ...Object.keys(listed)]);
  for (const f of [...files].sort()) {
    const names = new Set([...Object.keys(actual[f] ?? {}), ...Object.keys(listed[f] ?? {})]);
    for (const n of [...names].sort()) {
      const a = actual[f]?.[n] ?? 0;
      const l = listed[f]?.[n] ?? 0;
      if (a > l) out.push(`${f}: ${a - l} producer(s) "${n}" write English with no words and are not on the pending list. Give them words (node scripts/i18n-notice-codemod.mjs --apply), or key them by hand`);
      else if (a < l) out.push(`${f}: the pending list names ${l - a} producer(s) "${n}" that no longer write English without words. Remove them from scripts/notice-words-pending-baseline.json (the list only shrinks)`);
    }
  }
  return out;
}

function serverSites() {
  const sites: NoticeSite[] = [];
  const unseen: Array<{ rel: string; line: number; callee: string; src: string }> = [];
  for (const f of sourceFiles(fs, path, path.join(ROOT, "server")) as string[]) {
    const raw = fs.readFileSync(f, "utf8");
    if (!/dedupeKey|keySuffix|notifyAdmins|notify|insertNotification/.test(raw)) continue;
    const rel = path.relative(ROOT, f).split(path.sep).join("/");
    const text = raw.replace(/\r\n/g, "\n");
    sites.push(...(scanNoticeSites(text, rel).sites as NoticeSite[]));
    unseen.push(...unseenCalls(text, rel));
  }
  return { sites, unseen };
}

const { sites, unseen } = serverSites();
const pending = JSON.parse(fs.readFileSync(PENDING_PATH, "utf8")) as { files: Record<string, Record<string, number>>; unseen: Record<string, number> };

describe("every notice producer's English is its key's English", () => {
  it("reads the producers (an empty read would pass everything below)", () => {
    expect(sites.length, "the scanner found almost no producers: it has stopped seeing the source").toBeGreaterThan(250);
    expect(sites.filter((s) => s.words?.ok).length).toBeGreaterThan(20);
  });

  it("each producer with words writes, for every ${expr}, the param that holds it, and the key's English comes out word for word", () => {
    expect(sites.flatMap((s) => problemsOf(s))).toEqual([]);
  });

  it("each key a producer names has all three copies and a producer that names it", () => {
    const named = new Set(sites.flatMap((s) => (s.words?.ok ? wordsLeaves(s.words).flatMap((l) => (l.key ? [l.key] : [])) : [])));
    const problems: string[] = [];
    for (const key of Object.keys(NOTICE_KEYS) as NoticeKey[]) {
      const def = NOTICE_KEYS[key];
      const server = NOTICE_KEY_MESSAGES[key];
      const client = NOTICE_KEY_WORDS[key];
      if (!server) problems.push(`${key}: no server copy of its words (shared/noticeAreas/ or shared/noticeKeyMessages.ts)`);
      if (!client) problems.push(`${key}: no bell copy of its words (client/src/lib/noticeAreas/ or noticeWords.ts)`);
      if (!server || !client) continue;
      const id = (m: { message: string; context: string }) => generateMessageId(m.message, m.context);
      if (client.title.id !== id(server.title)) problems.push(`${key}: the bell's title and the server's differ in English or context`);
      if ((client.body?.id ?? null) !== (server.body ? id(server.body) : null)) problems.push(`${key}: the bell's body and the server's differ (one has a body, or the English or context differs)`);
      const values = Object.keys(def.values);
      const used = new Set<string>();
      for (const m of [server.title, server.body]) for (const g of m?.message.matchAll(/\{(\w+)[,}]/g) ?? []) used.add(g[1]);
      for (const u of used) if (!values.includes(u)) problems.push(`${key}: its words use {${u}}, which the key does not name`);
      if (!HAND.has(key)) {
        for (const v of values) if (!used.has(v)) problems.push(`${key}: the value ${v} is never used by its words`);
        if (!named.has(key)) problems.push(`${key}: no producer names this key (an unused key); remove it or word the producer`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("in English the bell says what the producer stores, with sample values", () => {
    // A count at the plural's edge (one) and past it, so "day(s)" and "# days" both show; a name with an apostrophe.
    expect(bellProblems([1, 7].map((count) => ({ label: `count ${count}`, count, text: (n) => `Sample ${n}'s` })))).toEqual([]);
  });

  it("an amount, a token name and a receipt number reach the reader unchanged: the bell's English is the producer's, for awkward values too", () => {
    // What a village's own words and numbers can look like: a big amount, a decimal, none; a receipt number with a leading zero, a slash and a hash;
    // a token named with braces, a percent sign, an apostrophe and a plural's `#`. A value is data: nothing in it may be read as ICU, grouped, or rounded.
    const TEXTS = ["R-2026/0042 #7", "000123", "Garden hours {0} 'x' #", "100% of {count, plural, one {a} other {b}}"];
    const COUNTS = [0, 12.5, 1234, 1234567, 100000000];
    const samplers = [
      ...COUNTS.map((count) => ({ label: `amount ${count}`, count, text: (n: string) => `Sample ${n}'s` })),
      ...TEXTS.map((t, i) => ({ label: `text ${JSON.stringify(t)}`, count: [1, 7, 7, 1][i], text: () => t })),
    ];
    const seen = { count: 0, text: 0 };
    expect(bellProblems(samplers, seen)).toEqual([]);
    // Not vacuous: real keys with an amount and with a name were drawn, many times.
    expect(seen.count).toBeGreaterThan(5);
    expect(seen.text).toBeGreaterThan(20);
    // And one named: the stays credit notice, the amount exactly as the producer prints it.
    const credit = (amount: number) => localizeNotice({ title: "stored", words: { key: "stays.creditArrived", params: { amount }, own: [] } }, EN).title;
    expect(credit(1234567)).toBe("1234567 stay credit(s) arrived, see you soon");
    expect(credit(12.5)).toBe("12.5 stay credit(s) arrived, see you soon");
    expect(credit(0)).toBe("0 stay credit(s) arrived, see you soon");
  });

  it("a string where a count belongs stores NO words, and so does a number where a name belongs", () => {
    const key = "stays.creditArrived" as const;
    expect(cleanParams(key, { amount: 7 })).toEqual({ amount: 7 });
    for (const wrong of ["7", "seven", "", null, undefined, NaN, Infinity, [7], { n: 7 }]) {
      expect(cleanParams(key, { amount: wrong }), JSON.stringify(wrong)).toBeNull();
      expect(noticeWordsJson("stays", { key, params: { amount: wrong } as never }, "7 stay credit(s) arrived, see you soon", []), `a stored ${JSON.stringify(wrong)}`).toBeNull();
    }
    // The other way: a number where a name belongs, a name past the limit, and a value missing.
    expect(cleanParams("library.creditDonation", { award: 3 })).toEqual({ award: 3 });
    expect(cleanParams("ask.asked", { name: 7 })).toBeNull();
    expect(cleanParams("ask.asked", { name: "x".repeat(NOTICE_TEXT_VALUE_MAX + 1) })).toBeNull();
    expect(cleanParams("ask.asked", {})).toBeNull();
    // A producer that sends the wrong kind gets no translated bell, never a wrong one: the stored row has no words at all.
    expect(noticeWordsJson("stays", { key, params: { amount: "7" } as never }, "t", [])).toBeNull();
    expect(readNoticeWords(JSON.stringify({ key, params: { amount: "7" }, own: [], title: "t" }), "t", "stays")).toBeNull();
  });

  /** Every producer with words whose English the gate reads, drawn in English by the bell with each sampler's values, held to what the producer stores. */
  function bellProblems(samplers: Array<{ label: string; count: number; text: (name: string) => string }>, seen?: { count: number; text: number }): string[] {
    const problems: string[] = [];
    for (const s of sites) {
      const w = s.words;
      if (!w?.ok || problemsOf(s).length) continue;
      for (const leaf of wordsLeaves(w)) {
        if (leaf.key === null || HAND.has(leaf.key)) continue;
        // A key proved by sample (shared/noticeProofs/) is held to its helper's English by server/lib/noticeProofs.test.ts.
        if (PROOFS[leaf.key]) continue;
        const def = NOTICE_KEYS[leaf.key as NoticeKey];
        if (Object.values(def.values).includes("day")) continue; // a day is drawn in the reader's own date words, by design: the English recipient test below holds those keys to the stored text
        const nameOf = new Map(leaf.params.map((p) => [p.expr, p.name]));
        for (const [call, name] of momentNames(def.values, leaf.params)) nameOf.set(call, name);
        const title = leafAt(s.title.tree, leaf.path);
        const body = leafAt((NOTICE_KEY_MESSAGES[leaf.key as NoticeKey].body && s.body.resolved ? s.body.resolved : s.body).tree, leaf.path);
        if ("problem" in title || "problem" in body) continue;
        // A key with a moment is drawn once per instant and village zone (the producer's English is `deadlineInVillage` of the same instant in the same zone).
        const moments: ReadonlyArray<readonly [string, string] | null> = Object.values(def.values).includes("moment") ? MOMENTS : [null];
        for (const { label, count, text } of samplers) {
          for (const at of moments) {
            const sample = (name: string) => {
              const kind = (def.values as Record<string, string>)[name];
              return kind === "count" ? String(count) : kind === "moment" ? legacyDeadline(at![0], at![1]) : text(name);
            };
            const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? count : k === "moment" ? at![0] : sampleList(n, k) ?? text(n)]));
            if (seen) {
              const kinds = Object.values(def.values);
              if (kinds.includes("count")) seen.count++;
              if (kinds.includes("text")) seen.text++;
            }
            const drawn = localizeNotice({ title: "stored", body: "stored", words: { key: leaf.key as NoticeKey, params, own: [], ...(at ? { zone: at[1] } : {}) } }, EN);
            const said = renderPart(title.leaf.part, (e: string) => nameOf.get(e), sample);
            const where2 = at ? `${label}, closes ${at[0]} in ${at[1]}` : label;
            if (drawn.title !== said) problems.push(`${where(s)} (${where2}): the producer stores "${said}" but the bell draws "${drawn.title}"`);
            if (NOTICE_KEY_MESSAGES[leaf.key as NoticeKey].body) {
              const bodySaid = renderPart(body.leaf.part, (e: string) => nameOf.get(e), sample);
              if (drawn.body !== bodySaid) problems.push(`${where(s)} (${where2}): the producer stores the body "${bodySaid}" but the bell draws "${drawn.body}"`);
            }
          }
        }
      }
    }
    return problems;
  }

  it("every hand proof names a key that exists, has a producer it proves, and values the key takes", () => {
    sites.flatMap((s) => problemsOf(s)); // fills the set of proofs a producer consumed
    const problems: string[] = [];
    for (const [key, proof] of Object.entries(PROOFS)) {
      if (!(key in NOTICE_KEYS)) {
        problems.push(`proof of "${key}": no such key`);
        continue;
      }
      if (!USED_PROOFS.has(key)) problems.push(`proof of "${key}": no producer's title or body is proved by it (remove it, or word the producer)`);
      for (const n of Object.keys(proof.params)) if (!(n in NOTICE_KEYS[key as NoticeKey].values)) problems.push(`proof of "${key}": ${n} is not a value of the key`);
    }
    expect(problems).toEqual([]);
  });

  it("an English recipient's email and digest read exactly the stored English, for every key (sayNotice)", () => {
    const refuse = () => {
      throw new Error("an English recipient must never be spoken to from a key");
    };
    const problems: string[] = [];
    for (const key of Object.keys(NOTICE_KEYS) as NoticeKey[]) {
      const def = NOTICE_KEYS[key];
      for (const count of [1, 7]) {
        const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? count : k === "day" ? "2026-12-21" : k === "moment" ? MOMENTS[0][0] : sampleList(n, k) ?? `Sample ${n}'s`]));
        const stored = { title: `Stored ${key} title ${count}`, body: `Stored ${key} body ${count}`, words: { key, params, own: [], ...(hasMoment(key) ? { zone: MOMENTS[0][1] } : {}) } };
        for (const locale of ["en", ""]) {
          const said = sayNotice(stored, refuse, locale);
          if (said.title !== stored.title || said.body !== stored.body) problems.push(`${key} (${locale || "no locale"}, count ${count}): an English recipient would read "${said.title}" / "${said.body}"`);
        }
        const noBody = sayNotice({ title: stored.title, body: null, words: stored.words }, refuse, "en");
        if (noBody.body !== null) problems.push(`${key}: a notice stored with no body reads one in English`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("a Spanish recipient's email and digest say every key in Spanish, from the server's copy, with every value filled in", async () => {
    const dir = path.resolve(ROOT, "client", "src", "locales");
    const es = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const speaker = setupI18n({ locale: "es", messages: { es: Object.fromEntries(Object.entries(es).map(([id, m]) => [id, m.translation ?? ""])) } });
    const say = (m: { message: string; context: string }, values?: Record<string, unknown>) => {
      const id = generateMessageId(m.message, m.context);
      if (!es[id]?.translation) throw new Error(`no Spanish for "${m.context}": ${m.message}`);
      return speaker._(id, values);
    };
    const problems: string[] = [];
    for (const key of Object.keys(NOTICE_KEYS) as NoticeKey[]) {
      const def = NOTICE_KEYS[key];
      const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? 3 : k === "day" ? "2026-12-21" : k === "moment" ? MOMENTS[0][0] : sampleList(n, k) ?? `Sample${n}`]));
      const said = sayNotice({ title: "T", body: "B", words: { key, params, own: [], ...(hasMoment(key) ? { zone: MOMENTS[0][1] } : {}) } }, say, "es");
      const parts: Array<[string, string | null, boolean]> = [["title", said.title, true], ["body", said.body, !!NOTICE_KEY_MESSAGES[key].body]];
      for (const [part, text, has] of parts) {
        if (!has) continue;
        if (text === "T" || text === "B" || text === null) problems.push(`${key} ${part}: a Spanish recipient would still read the stored English (no Spanish, or it failed to say)`);
        else if (/[{}]/.test(text)) problems.push(`${key} ${part}: a value was left unfilled in "${text}"`);
      }
      for (const [n, k] of Object.entries(def.values)) {
        if ((k === "text" || k === "list" || k === "commaList") && !(said.title + (said.body ?? "")).includes(`Sample${n}`)) problems.push(`${key}: the value ${n} never reaches the Spanish`);
        // A moment reaches the Spanish as the village's day in Spanish words (5:59 UTC on the 21st is still the 20th in San José), never the English month.
        if (k === "moment" && !(said.title + (said.body ?? "")).includes("20 de diciembre de 2026")) problems.push(`${key}: the moment ${n} did not reach the Spanish as "20 de diciembre de 2026"`);
        // A list reaches the reader joined in THEIR language, never by the English joiner the producer writes.
        if ((k === "list" || k === "commaList") && !(said.title + (said.body ?? "")).includes(`Sample${n}A y Sample${n}B`)) problems.push(`${key}: the list ${n} did not reach the Spanish joined as Spanish ("A y B")`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("a notice with no words is on the pending list, and the list holds nothing stale", () => {
    expect(pendingProblems(pendingOf(sites), pending.files)).toEqual([]);
  });

  it("the notification calls the gate cannot read only fall in number", () => {
    const actual: Record<string, number> = {};
    for (const u of unseen) actual[u.rel] = (actual[u.rel] ?? 0) + 1;
    const problems: string[] = [];
    for (const f of new Set([...Object.keys(actual), ...Object.keys(pending.unseen)])) {
      const a = actual[f] ?? 0;
      const l = pending.unseen[f] ?? 0;
      if (a > l) problems.push(`${f}: ${a - l} new call(s) to a notification function whose notice is built where the gate cannot read its English. Pass the object literal (type, title, body, dedupeKey, words) at the call`);
      else if (a < l) problems.push(`${f}: the list counts ${l} such call(s), there are ${a} now. Lower it in scripts/notice-words-pending-baseline.json (it only shrinks)`);
    }
    expect(problems).toEqual([]);
  });
});

// ── THE CONTROLS: the gate goes red for the reason it claims. Each takes a real producer's source (or a small copy of the
// shape) and changes one thing, in memory, the way a careless edit would.

const LIBRARY = `notify({ userId: u, type: "library", title: \`\${r.award} library credit(s) for your donation, thank you\`, link: "/library", dedupeKey: k, words: { key: "library.creditDonation", params: { award: r.award } } });`;
const problemsFor = (text: string, tables?: Tables) => (scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]).flatMap((s) => problemsOf(s, tables));

describe("the gate fails by name on a changed word (controls)", () => {
  it("passes the producer as written", () => {
    expect(problemsFor(LIBRARY)).toEqual([]);
  });

  it("FAILS a changed word in the producer's title", () => {
    const p = problemsFor(LIBRARY.replace("for your donation, thank you", "for your gift, thank you"));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/title is "\{award\} library credit\(s\) for your gift, thank you" but "library.creditDonation" says "\{award\} library credit\(s\) for your donation, thank you"/);
  });

  it("FAILS a changed word in the key (the server's copy), the same way", () => {
    const tables: Tables = { ...REAL, messages: { ...REAL.messages, "library.creditDonation": { title: { message: "{award} library credit(s) for your gift, thank you", context: "notice library, title" } } } };
    expect(problemsFor(LIBRARY, tables)[0]).toMatch(/but "library.creditDonation" says "\{award\} library credit\(s\) for your gift, thank you"/);
  });

  it("FAILS a value the producer prints that no param carries, and a param the key does not take", () => {
    expect(problemsFor(LIBRARY.replace("${r.award} library", "${r.award} of ${r.total} library"))[0]).toMatch(/holds an expression no param carries/);
    expect(problemsFor(LIBRARY.replace("award: r.award", "award: r.award, extra: r.x"))[0]).toMatch(/takes the values \(award\) but this producer passes \(award, extra\)/);
  });

  it("FAILS a param whose value is not the expression the title prints", () => {
    expect(problemsFor(LIBRARY.replace("award: r.award", "award: r.credits"))[0]).toMatch(/holds an expression no param carries/);
  });

  it("FAILS another type, an unknown key, and a words the gate cannot read", () => {
    expect(problemsFor(LIBRARY.replace("key: \"library.creditDonation\"", "key: `library.${x}`"))[0]).toMatch(/the key is built \(`library\.\$\{x\}`\); write it as a string literal/);
    expect(problemsFor(LIBRARY.replace('type: "library"', 'type: "badge"'))[0]).toMatch(/"library.creditDonation" is a library notice, but this producer sends type "badge"/);
    expect(problemsFor(LIBRARY.replace("library.creditDonation", "library.nope"))[0]).toMatch(/the key "library.nope" is in no key table/);
    expect(problemsFor(LIBRARY.replace('words: { key: "library.creditDonation", params: { award: r.award } }', "words: w"))[0]).toMatch(/words is not an object literal/);
  });

  it("FAILS a title the producer builds from a helper under a key the gate cannot hand-check", () => {
    expect(problemsFor(LIBRARY.replace(/title: `[^`]*`/, "title: copy.title"))[0]).toMatch(/not written as a string or template \(opaque\)/);
  });

  it("FAILS English in a body the key does not carry, and a body the key has but the producer does not store", () => {
    expect(problemsFor(LIBRARY.replace("link:", 'body: "A new sentence.", link:'))[0]).toMatch(/writes English in its body \(static\) and "library.creditDonation" carries none/);
    const withBody: Tables = { ...REAL, messages: { ...REAL.messages, "library.creditDonation": { ...REAL.messages["library.creditDonation"], body: { message: "Thank you.", context: "notice library, body" } } } };
    expect(problemsFor(LIBRARY, withBody)[0]).toMatch(/has a body but this producer stores none/);
  });

  it("FAILS a real producer whose English was edited (server/routes/places.ts, in memory)", () => {
    const rel = "server/routes/places.ts";
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
    const before = (scanNoticeSites(text, rel).sites as NoticeSite[]).flatMap((s) => problemsOf(s));
    expect(before).toEqual([]);
    const edited = text.replace("A photograph on the map was flagged for review", "A photo on the map was flagged for review");
    expect(edited).not.toBe(text);
    const after = (scanNoticeSites(edited, rel).sites as NoticeSite[]).flatMap((s) => problemsOf(s));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatch(/server\/routes\/places\.ts:\d+: the producer's title is "A photo on the map was flagged for review" but "moderation\.photoFlagged" says "A photograph on the map was flagged for review"/);
  });

  // A key built from a helper, or one chosen by a ternary, is held by its proof (shared/noticeProofs/) and by the pairing of branches.
  const realProblems = (rel: string, edit?: (text: string) => string) => {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
    const used = edit ? edit(text) : text;
    if (edit) expect(used, `the control did not change ${rel}`).not.toBe(text);
    return (scanNoticeSites(used, rel).sites as NoticeSite[]).flatMap((s) => problemsOf(s));
  };

  it("passes the sessions' ternary of keys and the asks' ternary of whole sentences as written", () => {
    expect(realProblems("server/lib/sessionLibrary.ts")).toEqual([]);
    expect(realProblems("server/routes/memberAsks.ts")).toEqual([]);
  });

  it("FAILS two keys swapped under a ternary (the proof holds each key to its own condition)", () => {
    const p = realProblems("server/lib/sessionLibrary.ts", (t) => t.replace('{ key: "session.itemResolved"', "{ key: \"session.itemTMP\"").replace('{ key: "session.itemDismissed"', '{ key: "session.itemResolved"').replace('{ key: "session.itemTMP"', '{ key: "session.itemDismissed"'));
    expect(p.length).toBeGreaterThan(0);
    expect(p[0]).toMatch(/the producer's title is written as `LIBRARY_NOTICES\.resolved\(s\.sessionTitle\)` but the proof of "session\.itemDismissed" names `LIBRARY_NOTICES\.dismissed\(s\.sessionTitle\)`/);
    expect(p.join("\n")).toMatch(/"session\.itemDismissed" is named under \(t\.as === "resolved"\) but its proof says \(!\(t\.as === "resolved"\)\)/);
  });

  it("FAILS a helper call the proof does not name, and a ternary whose words branch on something else", () => {
    expect(realProblems("server/lib/liveSessions.ts", (t) => t.replace("SESSION_NOTICES.nightOpen(closed.title)", "SESSION_NOTICES.nightOpen(closed.id)"))[0]).toMatch(
      /the producer's title is written as `SESSION_NOTICES\.nightOpen\(closed\.id\)` but the proof of "session\.nightOpen" names `SESSION_NOTICES\.nightOpen\(closed\.title\)`/,
    );
    expect(realProblems("server/routes/memberAsks.ts", (t) => t.replace("words: blocking\n", "words: body.blocking\n"))[0]).toMatch(/the producer branches on \(blocking\) but its words branch on \(body\.blocking\)/);
  });

  it("FAILS a changed word in a title a ternary writes in two sentences", () => {
    const p = realProblems("server/routes/memberAsks.ts", (t) => t.replace("asked you something", "asked you a thing"));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/the producer's title is "\{name\} asked you a thing" but "ask\.asked" says "\{name\} asked you something"/);
  });

  // A list value (shared/noticeList.ts): a producer sends the names, and the empty case is its own whole-sentence key under a ternary on the list's length.
  it("passes the role proposals' list keys as written, and FAILS the key for names sent under none (and the key for none sent under names)", () => {
    expect(realProblems("server/routes/roleProposals.ts")).toEqual([]);
    const names = '{ key: "role.proposalAdviceAsk", params: { roles: names } }';
    const none = '{ key: "role.proposalAdviceAskNoRole", params: {} }';
    const swapped = realProblems("server/routes/roleProposals.ts", (t) => t.replace(names, "@@").replace(none, names).replace("@@", none));
    expect(swapped.join("\n")).toMatch(/"role\.proposalAdviceAskNoRole" is named under \(names\.length\) but its proof says \(!\(names\.length\)\)/);
    expect(swapped.join("\n")).toMatch(/"role\.proposalAdviceAsk" is named under \(!\(names\.length\)\) but its proof says \(names\.length\)/);
  });

  it("FAILS a list sent as the text the server joined (the value must be the names), in the producers that join with a comma or with seatList", () => {
    const joined = realProblems("server/routes/roleProposals.ts", (t) => t.replace("params: { roles: names } } : { key: \"role.proposalAdviceAskNoRole\"", "params: { roles: seatList(names) } } : { key: \"role.proposalAdviceAskNoRole\""));
    expect(joined.join("\n")).toMatch(/takes roles from `seatList\(names\)` but its proof says `names`/);
    const commas = realProblems("server/lib/applicantOnboarding.ts", (t) => t.replace('params: { roles: names } } : { key: "application.referencesInNoRole"', 'params: { roles: names.join(", ") } } : { key: "application.referencesInNoRole"'));
    expect(commas.join("\n")).toMatch(/takes roles from `names\.join\(", "\)` but its proof says `names`/);
  });

  it("holds each arm of a ternary of keys to its OWN English: the two keys swapped fail, each by name", () => {
    expect(realProblems("server/routes/memberAsks.ts")).toEqual([]);
    const stuck = '{ key: "ask.stuck", params: { name: firstName(String(user.name ?? "")) } }';
    const asked = '{ key: "ask.asked", params: { name: firstName(String(user.name ?? "")) } }';
    const swapped = realProblems("server/routes/memberAsks.ts", (t) => t.replace(stuck, "@@").replace(asked, stuck).replace("@@", asked));
    expect(swapped).toHaveLength(2);
    // The arm the producer writes "is stuck until you do something" for now names the key that says "asked you something", and the other way round.
    expect(swapped[0]).toMatch(/the producer's title is "\{name\} is stuck until you do something" but "ask\.asked" says "\{name\} asked you something"/);
    expect(swapped[1]).toMatch(/the producer's title is "\{name\} asked you something" but "ask\.stuck" says "\{name\} is stuck until you do something"/);
    // A key renamed on one arm only (a typo) is named too, and an arm that drops its value is named.
    expect(realProblems("server/routes/memberAsks.ts", (t) => t.replace(stuck, '{ key: "ask.stuckk", params: { name: firstName(String(user.name ?? "")) } }'))[0]).toMatch(/the key "ask\.stuckk" is in no key table/);
    expect(realProblems("server/routes/memberAsks.ts", (t) => t.replace(asked, '{ key: "ask.asked", params: {} }'))[0]).toMatch(/"ask\.asked" takes the values \(name\) but this producer passes \(\)/);
  });

  // A WRAPPER (`told(b, userId, title, body, key, actorId, words)`) tells one notice for several callers: each call is a producer of its own, read with the title and
  // body it passes and the `words` it passes last, and a call that passes none is pending by the call.
  it("reads each call of a wrapper as a producer, and passes the three wrappers as written", () => {
    for (const rel of ["server/lib/adminSuggestions.ts", "server/lib/mintRequests.ts", "server/lib/orgDraftDecide.ts"]) expect(realProblems(rel), rel).toEqual([]);
    const text = fs.readFileSync(path.join(ROOT, "server/lib/adminSuggestions.ts"), "utf8").replace(/\r\n/g, "\n");
    const wrapped = (scanNoticeSites(text, "server/lib/adminSuggestions.ts").sites as NoticeSite[]).filter((s) => s.shape === "wrapped");
    expect(wrapped).toHaveLength(4);
    expect(wrapped.filter((s) => s.words?.ok)).toHaveLength(3);
    // the one a person has not worded (its body is the reason the server writes at run time) is pending by its call
    expect(Object.values(pendingOf(wrapped)["server/lib/adminSuggestions.ts"] ?? {})).toEqual([1]);
  });

  it("FAILS a changed word in a call's title, in a call's body, and two keys swapped between two calls", () => {
    const p = realProblems("server/lib/mintRequests.ts", (t) => t.replace("The village carried this: ${b.title}`, \"The grant is minted.\"", "The village adopted this: ${b.title}`, \"The grant is minted.\""));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/the producer's title is "The village adopted this: \{title\}" but "governance\.grantCarried" says "The village carried this: \{title\}"/);
    expect(realProblems("server/lib/mintRequests.ts", (t) => t.replace("The grant is minted.", "The grant was minted."))[0]).toMatch(/the producer's body is "The grant was minted\." but "governance\.grantCarried" says "The grant is minted\."/);
    const a = '{ key: "governance.suggestionTooFew", params: { title: b.title } }';
    const b = '{ key: "governance.suggestionCarried", params: { title: b.title } }';
    const swapped = realProblems("server/lib/adminSuggestions.ts", (t) => t.replace(a, "@@").replace(b, a).replace("@@", b));
    expect(swapped).toHaveLength(4);
    expect(swapped.join("\n")).toMatch(/the producer's title is "Too few of the village voted: \{title\}" but "governance\.suggestionCarried" says "The village carried this: \{title\}"/);
  });

  it("FAILS a call whose key is another notice's, and the ternary of a call whose keys are swapped", () => {
    expect(realProblems("server/lib/mintRequests.ts", (t) => t.replace('key: "governance.grantTooFew"', 'key: "governance.orgDraftTooFew"'))[0]).toMatch(/the body of "governance\.orgDraftTooFew"|the producer's body is/);
    const few = '{ key: "governance.orgDraftTooFew", params: { title: b.title } }';
    const no = '{ key: "governance.orgDraftNotCarried", params: { title: b.title } }';
    const swapped = realProblems("server/lib/orgDraftDecide.ts", (t) => t.replace(few, "@@").replace(no, few).replace("@@", no));
    expect(swapped.join("\n")).toMatch(/the producer's title is "Too few of the village voted: \{title\}" but "governance\.orgDraftNotCarried" says "The village did not carry this one: \{title\}"/);
  });

  // A WRAPPER THAT PICKS THE NOTICE'S TYPE FROM ITS OWN PARAMETERS (`applicationReview.tell(kind, title, key, ref)`) sends the type each CALL names, so a key is held to the type of
  // the call that carries it, and the helpers a call builds its title with are held by proofs.
  it("reads the review clock's calls with the type each names, and passes the other four wrappers as written", () => {
    for (const rel of ["server/lib/applicationReview.ts", "server/lib/badgeGrantCloser.ts", "server/lib/exportVotes.ts", "server/routes/changeRequests.ts"]) expect(realProblems(rel), rel).toEqual([]);
  });

  it("FAILS a stale-proposal key sent as a first-reply reminder (the type each call names is the key's), and the two reminder keys swapped", () => {
    const stale = '{ key: "application.proposalStale", params: { roles: names } }';
    const due = '{ key: "application.reviewDue", params: { roles: names } }';
    const swapped = realProblems("server/lib/applicationReview.ts", (t) => t.replace(stale, "@@").replace(due, stale).replace("@@", due));
    expect(swapped.join("\n")).toMatch(/"application\.reviewDue" is a application_first_reply_due notice, but this producer sends type "application_stale"/);
    const guards = realProblems("server/lib/applicationReview.ts", (t) => t.replace('{ key: "application.reviewReminder", params: { roles: names } } : { key: "application.firstReplyReminder"', '{ key: "application.firstReplyReminder", params: { roles: names } } : { key: "application.reviewReminder"'));
    expect(guards.join("\n")).toMatch(/"application\.firstReplyReminder" is named under \(reviewed\) but its proof says \(!\(reviewed\)\)/);
  });

  it("FAILS a changed word in the badge vote's body, in the export vote's title and in a change request's body", () => {
    expect(realProblems("server/lib/badgeGrantCloser.ts", (t) => t.replace("The ask can go to the village again whenever it is more gathered.", "The ask can go back to the village."))[0]).toMatch(/the producer's body is .* but "governance\.badgeVoteTooFew" says/);
    expect(realProblems("server/lib/exportVotes.ts", (t) => t.replace("The village did not authorise this export", "The village refused this export"))[0]).toMatch(/the producer's title is "The village refused this export: \{title\}" but "governance\.exportNotAuthorised" says/);
    expect(realProblems("server/routes/changeRequests.ts", (t) => t.replace("The review starts again with it.", "The review begins again."))[0]).toMatch(/the producer's body is "The review begins again\." but "change\.editTakenIn" says "The review starts again with it\."/);
  });

  // THE GAP THE CONST LEVER CLOSED: a key that carries no body while its producer's body is a name for a same-file const of English (`body: binds`) left that English to the
  // stored text, so a Spanish reader read it in English under a translated title. The gate now names such a key, and holds the body to the const's English when the key carries it.
  it("passes the agreement vote and the suggestion's acceptance with their bodies, and FAILS a key that carries none for a body held in a const", () => {
    expect(realProblems("server/lib/agreementCloser.ts")).toEqual([]);
    expect(realProblems("server/routes/adminSuggestions.ts")).toEqual([]);
    const text = fs.readFileSync(path.join(ROOT, "server/lib/agreementCloser.ts"), "utf8").replace(/\r\n/g, "\n");
    const bare: Tables = { ...REAL, messages: { ...REAL.messages, "governance.villageAdoptedAgreementNoReview": { title: REAL.messages["governance.villageAdoptedAgreementNoReview"].title } } };
    const p = problemsFor(text, bare);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/the body of this producer is English held in `binds` and "governance\.villageAdoptedAgreementNoReview" carries none/);
  });

  it("FAILS a changed word in a body held in a const, in a ternary of two sentences and in a template", () => {
    expect(realProblems("server/lib/agreementCloser.ts", (t) => t.replace("No review date is set.", "No date is set for a review."))[0]).toMatch(/the producer's body is "It binds from today, exactly as written\. No date is set for a review\." but "governance\.villageAdoptedAgreementNoReview" says "It binds from today, exactly as written\. No review date is set\."/);
    expect(realProblems("server/lib/agreementCloser.ts", (t) => t.replace("and on that day the village reminds every present member", "and on that day the village reminds every member"))[0]).toMatch(/the producer's body is "It binds from today, exactly as written\. Its words name \{reviewAt\} as the day/);
    expect(realProblems("server/routes/adminSuggestions.ts", (t) => t.replace("accepted by ${accepter}.", "approved by ${accepter}."))[0]).toMatch(/the producer's body is "Suggested by \{suggester\}, approved by \{accepter\}\." but "governance\.acceptedSuggestedChange" says "Suggested by \{suggester\}, accepted by \{accepter\}\."/);
  });

  it("FAILS the key for a review date sent when none is set, and the key for none sent when a date is set (the date's presence is the condition)", () => {
    const withDate = '{ key: "governance.villageAdoptedAgreement", params: { title: stored.title, reviewAt: stored.reviewAt } }';
    const without = '{ key: "governance.villageAdoptedAgreementNoReview", params: { title: stored.title } }';
    const swapped = realProblems("server/lib/agreementCloser.ts", (t) => t.replace(withDate, "@@").replace(without, withDate).replace("@@", without));
    expect(swapped.length).toBeGreaterThan(0);
    expect(swapped.join("\n")).toMatch(/the producer's body is "It binds from today, exactly as written\. No review date is set\." but "governance\.villageAdoptedAgreement" says "It binds from today, exactly as written\. Its words name \{reviewAt\}/);
    // the sentence that names a date, sent under the key that has no date to give it, holds a value no param carries
    expect(swapped.join("\n")).toMatch(/the body holds an expression no param carries/);
  });

  // server/index.ts: the producers there carry words beside the English they write (nothing else moved). A clause a template adds when a value is there, and an English
  // fallback written inside a template (`user.name ?? "Someone"`), are each keyed one whole sentence per case and held by a proof of the exact template text.
  it("passes server/index.ts as written", () => {
    expect(realProblems("server/index.ts")).toEqual([]);
  });

  it("FAILS a changed word in an index.ts notice a proof holds, in one a ternary of keys holds, and in one the gate reads whole", () => {
    expect(realProblems("server/index.ts", (t) => t.split("wants to connect${role ?").join("wants to link up${role ?"))[0]).toMatch(/the producer's title is written as `.*wants to link up.*` but the proof of "contact\.wantsToConnect(About)?" names/);
    expect(realProblems("server/index.ts", (t) => t.replace('"Someone thanked you"', '"Somebody thanked you"'))[0]).toMatch(/the producer's title is "Somebody thanked you" but "thanks\.someoneThanked" says "Someone thanked you"/);
    expect(realProblems("server/index.ts", (t) => t.split("${firstName(user.name)} sent you appreciation").join("${firstName(user.name)} sent you thanks"))[0]).toMatch(/the producer's title is "\{name\} sent you thanks" but "thanks\.sentAppreciation" says "\{name\} sent you appreciation"/);
  });

  it("FAILS the key for a named sender sent when the sender has no name, and a library digest keyed on the wrong clause", () => {
    const named = '{ key: "wallet.sentToYou", params: { name: user.name, amount: fromLedgerUnits(slug, n), tokenName: tokenDef(slug)?.name ?? slug } }';
    const anon = '{ key: "wallet.someoneSentToYou", params: { amount: fromLedgerUnits(slug, n), tokenName: tokenDef(slug)?.name ?? slug } }';
    const swapped = realProblems("server/index.ts", (t) => t.replace(named, "@@").replace(anon, named).replace("@@", anon));
    expect(swapped.join("\n")).toMatch(/"wallet\.someoneSentToYou" is named under \(user\.name != null\) but its proof says \(!\(user\.name != null\)\)/);
    const digest = realProblems("server/index.ts", (t) => t.replace("stalled.length ? { key: \"alert.libraryDigestStalled\"", "overdue.length ? { key: \"alert.libraryDigestStalled\""));
    expect(digest.join("\n")).toMatch(/"alert\.libraryDigestStalled" is named under \(overdue\.length\) but its proof says \(stalled\.length\)/);
  });

  // A FORWARDER (`(type, title, key, link, except, about) => notifyAdmins(type, title, key, link, except, about)`) hands every argument it was given straight on, so it writes no notice:
  // the `words` its callers pass ride in the `about` it forwards, and it is not a producer. A lambda that drops `about`, or hands on some of its arguments, still is.
  it("does not read a forwarder as a producer, and still reads a lambda that drops the options a caller would carry words in", () => {
    const forward = "const deps = { notifyAdmins: async (type, title, key, link, except, about) => { await notifyAdmins(type, title, key, link, except, about); } };";
    expect(scanNoticeSites(forward, "server/x.ts").sites).toHaveLength(0);
    const drops = "const deps = { notifyAdmins: (title, key) => notifyAdmins(\"governance\", title, key) };";
    expect((scanNoticeSites(drops, "server/x.ts").sites as NoticeSite[]).map((s) => s.shape)).toEqual(["admins"]);
    const five = "const deps = { notifyAdmins: (type, title, key, link, except) => notifyAdmins(type, title, key, link, except) };";
    expect(scanNoticeSites(five, "server/x.ts").sites).toHaveLength(1);
  });

  it("FAILS a changed word in the reversed-payment alert, and a clause keyed under the wrong nested condition", () => {
    expect(realProblems("server/index.ts", (t) => t.replace("this period was charged but never delivered`", "this period never delivered anything`"))[0]).toMatch(/the producer's title is written as `.*this period never delivered anything.*` but the proof of "alert\.paymentReversed(NothingToClaw|ClawedBack)?" names/);
    const claw = '(wasDelivered ? { key: "alert.paymentReversedClawedBack"';
    const swapped = realProblems("server/index.ts", (t) => t.replace(claw, '(!wasDelivered ? { key: "alert.paymentReversedClawedBack"'));
    expect(swapped.join("\n")).toMatch(/the producer branches on \(wasDelivered\) but its words branch on \(!wasDelivered\)|"alert\.paymentReversedClawedBack" is named under/);
  });

  // A TITLE OR BODY THAT IS A NAME for a same-file const of English (`const title = ...`, `export const TOOK_EFFECT_BODY = "..."`) is read through the const, so the
  // gate holds the English the producer writes, not the name. A name for a call, a parameter or a `let` is still opaque.
  const CONST_TITLE = 'function f(r) { const title = `${r.award} library credit(s) for your donation, thank you`; notify({ userId: u, type: "library", title, link: "/library", dedupeKey: k, words: { key: "library.creditDonation", params: { award: r.award } } }); }';

  it("reads a title that is a name for a template const, and FAILS a changed word in the const", () => {
    expect(problemsFor(CONST_TITLE)).toEqual([]);
    const p = problemsFor(CONST_TITLE.replace("for your donation, thank you", "for your gift, thank you"));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/the producer's title is "\{award\} library credit\(s\) for your gift, thank you" but "library\.creditDonation" says "\{award\} library credit\(s\) for your donation, thank you"/);
  });

  it("leaves a name for a parameter, a let or a call opaque, as it was", () => {
    const opaque = /not written as a string or template \(opaque\)/;
    expect(problemsFor(CONST_TITLE.replace("function f(r) {", "function f(r, title) {").replace("const title = `${r.award} library credit(s) for your donation, thank you`; ", ""))[0]).toMatch(opaque);
    expect(problemsFor(CONST_TITLE.replace("const title =", "let title ="))[0]).toMatch(opaque);
    expect(problemsFor(CONST_TITLE.replace(/const title = `[^`]*`/, "const title = COPY.donation(r.award)"))[0]).toMatch(opaque);
  });

  it("passes the roll's took-effect notice and the full-access notices as written, through their consts", () => {
    expect(realProblems("server/lib/atCloseLanding.ts")).toEqual([]);
    expect(realProblems("server/lib/agentFullAccess.ts")).toEqual([]);
  });

  it("FAILS a changed word in a const title, in a const body, and in a constant a body names", () => {
    expect(realProblems("server/lib/atCloseLanding.ts", (t) => t.replace("Now in effect: ${b.title}", "In effect now: ${b.title}"))[0]).toMatch(/the producer's title is "In effect now: \{title\}" but "ballot\.tookEffect" says "Now in effect: \{title\}"/);
    expect(realProblems("server/lib/atCloseLanding.ts", (t) => t.replace("It has now taken effect.", "It took effect."))[0]).toMatch(/the producer's body is "The vote carried earlier and the step that carries it out stopped with an error\. It took effect\." but "ballot\.tookEffect" says/);
    expect(realProblems("server/lib/agentFullAccess.ts", (t) => t.replace("each one approved in the chat", "each one approved in a chat"))[0]).toMatch(/the producer's body is .*each one approved in a chat/);
  });

  it("FAILS the key for a named role sent when none is named, and the key for no role sent when one is (the name's presence is the condition)", () => {
    const named = '{ key: "agent.fullAccessOff", params: { roleName } }';
    const none = '{ key: "agent.fullAccessOffNoRole", params: {} }';
    const swapped = realProblems("server/lib/agentFullAccess.ts", (t) => t.replace(named, "@@").replace(none, named).replace("@@", none));
    expect(swapped.join("\n")).toMatch(/"agent\.fullAccessOffNoRole" is named under \(!\(on\) && roleId\) but its proof says \(!\(on\) && !\(roleId\)\)/);
    // a key that is the right sentence but is sent under the wrong switch fails the same way
    const reads = realProblems("server/lib/agentFullAccess.ts", (t) => t.replace('{ key: "agent.readsOpenNoRole", params: {} }', '{ key: "agent.readsClosedNoRole", params: {} }'));
    expect(reads.join("\n")).toMatch(/"agent\.readsClosedNoRole" is named under \(on && !\(roleId\)\) but its proof says \(!\(on\) && !\(roleId\)\)/);
  });

  // A BODY OF THE MEMBER'S OWN WORDS OR NOTHING (`role.aim ? String(role.aim).slice(0, 140) : null`) writes no English on either branch, so it is one body and a key that carries none serves both.
  const TOOK_UP = 'notify({ userId: u, type: "role_appointed", title: `You took up the role of ${role.name}`, body: role.aim ? String(role.aim).slice(0, 140) : null, link: "/map/circles", dedupeKey: k, words: { key: "role.tookUpRole", params: { name: role.name } } });';

  it("reads a body that is the member's own words or nothing as one body, which the key with no body serves", () => {
    expect(problemsFor(TOOK_UP)).toEqual([]);
  });

  it("FAILS English written on either branch of that body (the key would draw it in English under a translated title), and a changed word in the title", () => {
    expect(problemsFor(TOOK_UP.replace(": null,", ': "Welcome to the role.",'))[0]).toMatch(/the body of "role\.tookUpRole": the producer branches on \(role\.aim\) here and its words do not/);
    expect(problemsFor(TOOK_UP.replace("took up the role of", "took on the role of"))[0]).toMatch(/the producer's title is "You took on the role of \{name\}" but "role\.tookUpRole" says "You took up the role of \{name\}"/);
  });

  it("FAILS a new notice with no words, and a stale entry on the pending list", () => {
    const text = 'notify({ userId: u, type: "stays", title: "A brand new notice", link: "/x", dedupeKey: k });';
    const actual = pendingOf((scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]));
    expect(pendingProblems(actual, {})[0]).toMatch(/server\/x\.ts: 1 producer\(s\) "stays \| "A brand new notice"" write English with no words and are not on the pending list/);
    expect(pendingProblems({}, actual)[0]).toMatch(/names 1 producer\(s\) .* that no longer write English without words/);
    expect(pendingProblems(actual, actual)).toEqual([]);
  });

  // THE ALERT TO THE ADMINS and THE NOTICE TO THE WHOLE ROLL carry `words` too: a notifyAdmins call in its trailing options object (the
  // sixth argument, each argument it skips written `undefined`), a roll notice as a property of its object.
  const ADMINS = 'notifyAdmins("governance", `A carried seating could not land: ${b.title}`, `bal:${b.id}:seat-held`, undefined, undefined, { words: { key: "alert.seatingNotLanded", params: { title: b.title } } });';
  const ROLL = 'notifyRoll(ballot, { type: "ballot_withdrawn", title: `Called off: ${b.title}`, keySuffix: "withdrawn", words: { key: "roll.calledOff", params: { title: b.title } } });';

  it("reads the words of a notifyAdmins call (options object) and of a roll notice, and passes both as written", () => {
    const [a] = scanNoticeSites(ADMINS, "server/x.ts").sites as NoticeSite[];
    expect(a.shape).toBe("admins");
    expect(a.words?.ok).toBe(true);
    expect(problemsFor(ADMINS)).toEqual([]);
    const [r] = scanNoticeSites(ROLL, "server/x.ts").sites as NoticeSite[];
    expect(r.shape).toBe("roll");
    expect(problemsFor(ROLL)).toEqual([]);
    // the options object beside an actor, and a call that names a link and an except list too
    expect(problemsFor('notifyAdmins("governance", `A carried seating could not land: ${b.title}`, k, "/admin", [], { actorUserId: u, words: { key: "alert.seatingNotLanded", params: { title: b.title } } });')).toEqual([]);
  });

  it("FAILS a changed word in an alert to the admins and in a notice to the roll, naming the key", () => {
    expect(problemsFor(ADMINS.replace("could not land", "did not land"))[0]).toMatch(/the producer's title is "A carried seating did not land: \{title\}" but "alert.seatingNotLanded" says "A carried seating could not land: \{title\}"/);
    expect(problemsFor(ROLL.replace("Called off", "Cancelled"))[0]).toMatch(/the producer's title is "Cancelled: \{title\}" but "roll.calledOff" says "Called off: \{title\}"/);
  });

  it("FAILS an alert whose key is another notice's type, and one whose param is not what the title prints", () => {
    expect(problemsFor(ADMINS.replace('"governance"', '"moderation"'))[0]).toMatch(/"alert.seatingNotLanded" is a governance notice, but this producer sends type "moderation"/);
    expect(problemsFor(ADMINS.replace("params: { title: b.title }", "params: { title: b.name }"))[0]).toMatch(/holds an expression no param carries/);
  });

  it("an alert whose words sit anywhere but the options object is not read, so it stays on the pending list", () => {
    const misplaced = 'notifyAdmins("governance", `A carried seating could not land: ${b.title}`, k, "/admin", [], words);';
    const sites = scanNoticeSites(misplaced, "server/x.ts").sites as NoticeSite[];
    expect(sites[0].words).toBeNull();
    expect(Object.keys(pendingOf(sites))).toEqual(["server/x.ts"]);
  });

  it("sees the shapes it claims to: an object with dedupeKey, a roll notice, a notifyAdmins call", () => {
    const text = 'notify({ userId: u, type: "a_b", title: "T", dedupeKey: k });\nnotifyRoll(b, { type: "ballot_opened", title: "R", keySuffix: "s" });\nawait notifyAdmins("stays", "A", key);';
    expect((scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]).map((s) => s.shape)).toEqual(["object", "roll", "admins"]);
  });
});
