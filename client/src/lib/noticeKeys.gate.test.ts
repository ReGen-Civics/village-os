import fs from "node:fs";
import path from "node:path";
import { setupI18n } from "@lingui/core";
import { formatter } from "@lingui/format-po";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { describe, expect, it } from "vitest";
import { HAND_NOTICE_KEYS, NOTICE_KEYS, type NoticeKey } from "@shared/noticeKeys";
import { NOTICE_KEY_MESSAGES, sayNotice } from "@shared/noticeKeyMessages";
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

const where = (s: NoticeSite) => `${s.rel}:${s.line}`;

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

/** A BODY whose every branch writes no English the key must say (a member's own words in one, nothing in the other) reads the same on every way a notice's words take. */
const saysNothing = (t: PartTree): boolean => (t.kind === "if" ? saysNothing(t.yes) && saysNothing(t.no) : t.part.kind === "absent" || t.part.kind === "opaque");

function leafAt(tree: PartTree, path: WordsLeaf["path"], isBody = false): Found {
  if (isBody && tree.kind === "if" && saysNothing(tree)) return { leaf: { kind: "leaf", src: "(a member's own words, or none)", part: { kind: "opaque", src: "(a member's own words, or none)" } } };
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
  if (HAND.has(w.key)) return out; // built in a helper; noticeWords.test.ts proves it with samples
  const m = tables.messages[w.key];
  if (!m) return [...out, `${at}: "${w.key}" has no server copy of its words (shared/noticeAreas/)`];
  const proof = proofs[w.key];

  const titleAt = leafAt(site.title.tree, w.path);
  const bodyAt = leafAt(site.body.tree, w.path, true);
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
        const title = leafAt(s.title.tree, leaf.path);
        const body = leafAt(s.body.tree, leaf.path, true);
        if ("problem" in title || "problem" in body) continue;
        // A count at the plural's edge (one) and past it, so "day(s)" and "# days" both show; a name with an apostrophe.
        for (const count of [1, 7]) {
          const sample = (name: string) => ((def.values as Record<string, string>)[name] === "count" ? String(count) : `Sample ${name}'s`);
          const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? count : `Sample ${n}'s`]));
          const drawn = localizeNotice({ title: "stored", body: "stored", words: { key: leaf.key as NoticeKey, params, own: [] } }, EN);
          const said = renderPart(title.leaf.part, (e: string) => nameOf.get(e), sample);
          if (drawn.title !== said) problems.push(`${where(s)} (count ${count}): the producer stores "${said}" but the bell draws "${drawn.title}"`);
          if (NOTICE_KEY_MESSAGES[leaf.key as NoticeKey].body) {
            const bodySaid = renderPart(body.leaf.part, (e: string) => nameOf.get(e), sample);
            if (drawn.body !== bodySaid) problems.push(`${where(s)} (count ${count}): the producer stores the body "${bodySaid}" but the bell draws "${drawn.body}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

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
        const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? count : k === "day" ? "2026-12-21" : `Sample ${n}'s`]));
        const stored = { title: `Stored ${key} title ${count}`, body: `Stored ${key} body ${count}`, words: { key, params, own: [] } };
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
      const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? 3 : k === "day" ? "2026-12-21" : `Sample${n}`]));
      const said = sayNotice({ title: "T", body: "B", words: { key, params, own: [] } }, say, "es");
      const parts: Array<[string, string | null, boolean]> = [["title", said.title, true], ["body", said.body, !!NOTICE_KEY_MESSAGES[key].body]];
      for (const [part, text, has] of parts) {
        if (!has) continue;
        if (text === "T" || text === "B" || text === null) problems.push(`${key} ${part}: a Spanish recipient would still read the stored English (no Spanish, or it failed to say)`);
        else if (/[{}]/.test(text)) problems.push(`${key} ${part}: a value was left unfilled in "${text}"`);
      }
      for (const [n, k] of Object.entries(def.values)) if (k === "text" && !(said.title + (said.body ?? "")).includes(`Sample${n}`)) problems.push(`${key}: the value ${n} never reaches the Spanish`);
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

  it("passes the stays', exits', cash, work-claim, wallet and badge producers as written (a ternary of keys, a proved title)", () => {
    for (const rel of ["server/routes/stays.ts", "server/routes/exits.ts", "server/routes/cashOwed.ts", "server/lib/workClaim.ts", "server/routes/orgAccounts.ts", "server/routes/badges.ts"]) {
      expect(realProblems(rel), rel).toEqual([]);
    }
  });

  it("FAILS two keys swapped under a ternary (each branch is held to its own whole sentence)", () => {
    const p = realProblems("server/routes/stays.ts", (t) => t.replace('{ key: "stays.cancelled"', '{ key: "stays.TMP"').replace('{ key: "stays.closedOut"', '{ key: "stays.cancelled"').replace('{ key: "stays.TMP"', '{ key: "stays.closedOut"'));
    expect(p.join("\n")).toMatch(/the producer's title is "Your stay has been cancelled" but "stays\.closedOut" says "Your stay has been closed out"/);
    expect(p.join("\n")).toMatch(/the producer's body is "Nothing further will be charged against it\. Talk to the village if this is wrong\." but "stays\.closedOut" says/);
  });

  it("FAILS a title whose source the proof does not name, and the guards swapped under a proved ternary", () => {
    expect(realProblems("server/lib/workClaim.ts", (t) => t.replace('claim.questTitle || "a quest"', 'claim.questTitle || "a task"'))[0]).toMatch(
      /the producer's title is written as `.*"a task".*` but the proof of "quest\.claimSubmitted" names `.*"a quest".*`/,
    );
    const swapped = realProblems("server/routes/orgAccounts.ts", (t) => t.replace('user.name != null ? { key: "wallet.memberPaid"', 'user.name == null ? { key: "wallet.memberPaid"'));
    expect(swapped.join("\n")).toMatch(/"wallet\.memberPaid" is named under \(user\.name == null\) but its proof says \(user\.name != null\)/);
  });

  it("FAILS a ternary whose words branch on something else, and a changed word in a title a ternary writes in two sentences", () => {
    expect(realProblems("server/routes/exits.ts", (t) => t.replace('words: kind === "involuntary" ?', 'words: kind !== "voluntary" ?'))[0]).toMatch(
      /the producer branches on \(kind === "involuntary"\) but its words branch on \(kind !== "voluntary"\)/,
    );
    const p = realProblems("server/routes/exits.ts", (t) => t.replace("Your departure process has been opened", "Your departure has been opened"));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/the producer's title is "Your departure has been opened" but "exit\.openedVoluntary" says "Your departure process has been opened"/);
  });

  it("FAILS a changed word, or a dropped receipt number, in a payment notice (the money notices are held to the producer's own words)", () => {
    const real = fs.readFileSync(path.join(ROOT, "server/index.ts"), "utf8").replace(/\r\n/g, "\n");
    const problems = (text: string) => (scanNoticeSites(text, "server/index.ts").sites as NoticeSite[]).flatMap((s) => problemsOf(s));
    const word = real.replace("${order.token_slug} delivered`", "${order.token_slug} arrived`");
    expect(word).not.toBe(real);
    expect(problems(word).join("\n")).toMatch(/the producer's title is "Receipt #\{receiptNo\}: \{quantity\} \{tokenSlug\} arrived" but "exchange\.receipt" says "Receipt #\{receiptNo\}: \{quantity\} \{tokenSlug\} delivered"/);
    const dropped = real.replace("Receipt #${row.receipt_no}: ${row.product_name}`", "Receipt: ${row.product_name}`");
    expect(dropped).not.toBe(real);
    expect(problems(dropped).join("\n")).toMatch(/the producer's title is "Receipt: \{productName\}" but "payment\.receipt" says "Receipt #\{receiptNo\}: \{productName\}"/);
  });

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

  it("FAILS a new notice with no words, and a stale entry on the pending list", () => {
    const text = 'notify({ userId: u, type: "stays", title: "A brand new notice", link: "/x", dedupeKey: k });';
    const actual = pendingOf((scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]));
    expect(pendingProblems(actual, {})[0]).toMatch(/server\/x\.ts: 1 producer\(s\) "stays \| "A brand new notice"" write English with no words and are not on the pending list/);
    expect(pendingProblems({}, actual)[0]).toMatch(/names 1 producer\(s\) .* that no longer write English without words/);
    expect(pendingProblems(actual, actual)).toEqual([]);
  });

  it("sees the shapes it claims to: an object with dedupeKey, a roll notice, a notifyAdmins call", () => {
    const text = 'notify({ userId: u, type: "a_b", title: "T", dedupeKey: k });\nnotifyRoll(b, { type: "ballot_opened", title: "R", keySuffix: "s" });\nawait notifyAdmins("stays", "A", key);';
    expect((scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]).map((s) => s.shape)).toEqual(["object", "roll", "admins"]);
  });
});
