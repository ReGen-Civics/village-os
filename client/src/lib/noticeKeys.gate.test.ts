import fs from "node:fs";
import path from "node:path";
import { setupI18n } from "@lingui/core";
import { formatter } from "@lingui/format-po";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { describe, expect, it } from "vitest";
import { HAND_NOTICE_KEYS, NOTICE_KEYS, type NoticeKey } from "@shared/noticeKeys";
import { NOTICE_KEY_MESSAGES, sayNotice } from "@shared/noticeKeyMessages";
import { expandCases, messageOf, pendingOf, renderPart, scanNoticeSites, sourceFiles, unseenCalls, type NoticeCase, type NoticeSite } from "../../../scripts/lib/noticeSites.mjs";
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

/** Every problem one producer has with its `words`. Empty for a producer with none (the pending list speaks for it). */
export function problemsOf(site: NoticeSite, tables: Tables = REAL): string[] {
  if (!site.words) return [];
  const at = where(site);
  if (!site.words.ok) return [`${at}: words cannot be read by the gate (${site.words.why}); write { key: "area.slug", params: { name: expression } }`];
  // A title or body that branches (`cond ? "a" : "b"`) has words that branch on the same condition: one key per arm, each held to its arm's whole sentence.
  const { cases, problems } = expandCases(site);
  return [...problems.map((p) => `${at}: ${p}`), ...cases.flatMap((c) => caseProblems(site, c, tables))];
}

type Case = NoticeCase;

function caseProblems(site: NoticeSite, c: Case, tables: Tables): string[] {
  const w = c.words;
  const at = where(site);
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

  const say = (part: NoticeSite["title"], expected: string | undefined, label: string) => {
    if (part.kind !== "static" && part.kind !== "template") {
      out.push(`${at}: this producer's ${label} is not written as a string or template (${part.kind}), so the gate cannot prove it equals "${w.key}"; key it by hand with one key per branch, or leave it pending`);
      return;
    }
    const said = messageOf(part, (e: string) => nameOfExpr.get(e));
    if (said === null) out.push(`${at}: the ${label} holds an expression no param carries, or text ICU reads as syntax ({ } or an apostrophe touching one)`);
    else if (said !== expected) out.push(`${at}: the producer's ${label} is "${said}" but "${w.key}" says "${expected}"`);
  };
  say(c.title, m.title.message, "title");
  if (m.body) {
    if (c.body.kind === "absent") out.push(`${at}: "${w.key}" has a body but this producer stores none`);
    else say(c.body, m.body.message, "body");
  } else if (c.body.kind !== "absent" && c.body.kind !== "opaque") {
    out.push(`${at}: this producer writes English in its body (${c.body.kind}) and "${w.key}" carries none, so the bell would draw it in English under a translated title`);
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
    const named = new Set(sites.flatMap((s) => expandCases(s).cases.flatMap((c) => (c.words.key ? [c.words.key] : []))));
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
      if (!s.words?.ok || problemsOf(s).length) continue;
      for (const c of expandCases(s).cases) {
        const w = c.words;
        if (w.key === null || HAND.has(w.key)) continue;
        const def = NOTICE_KEYS[w.key as NoticeKey];
        if (Object.values(def.values).includes("day")) continue; // a day is drawn in the reader's own date words, by design: the English recipient test below holds those keys to the stored text
        const nameOf = new Map(w.params.map((p) => [p.expr, p.name]));
        // A count at the plural's edge (one) and past it, so "day(s)" and "# days" both show; a name with an apostrophe.
        for (const count of [1, 7]) {
          const sample = (name: string) => ((def.values as Record<string, string>)[name] === "count" ? String(count) : `Sample ${name}'s`);
          const params = Object.fromEntries(Object.entries(def.values).map(([n, k]) => [n, k === "count" ? count : `Sample ${n}'s`]));
          const drawn = localizeNotice({ title: "stored", body: "stored", words: { key: w.key as NoticeKey, params, own: [] } }, EN);
          const title = renderPart(c.title, (e: string) => nameOf.get(e), sample);
          if (drawn.title !== title) problems.push(`${where(s)} (count ${count}): the producer stores "${title}" but the bell draws "${drawn.title}"`);
          if (NOTICE_KEY_MESSAGES[w.key as NoticeKey].body) {
            const body = renderPart(c.body, (e: string) => nameOf.get(e), sample);
            if (drawn.body !== body) problems.push(`${where(s)} (count ${count}): the producer stores the body "${body}" but the bell draws "${drawn.body}"`);
          }
        }
      }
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

  it("FAILS a new notice with no words, and a stale entry on the pending list", () => {
    const text = 'notify({ userId: u, type: "stays", title: "A brand new notice", link: "/x", dedupeKey: k });';
    const actual = pendingOf((scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]));
    expect(pendingProblems(actual, {})[0]).toMatch(/server\/x\.ts: 1 producer\(s\) "stays \| "A brand new notice"" write English with no words and are not on the pending list/);
    expect(pendingProblems({}, actual)[0]).toMatch(/names 1 producer\(s\) .* that no longer write English without words/);
    expect(pendingProblems(actual, actual)).toEqual([]);
  });

  // A title and a body that branch on `outcome`: one key per arm, each arm's key held to that arm's whole sentence.
  const BRANCHED =
    'notify({ userId: u, type: "governance", title: outcome === "no_quorum" ? `Too few of the village voted: ${b.title}` : `The village did not carry this one: ${b.title}`, ' +
    'body: outcome === "no_quorum" ? "Nothing has changed. The ask can go to the village again whenever it is more gathered." : `${outcomeNote}\n\nThe village keeps this one for now.`, link: "/x", dedupeKey: k, ' +
    'words: outcome === "no_quorum" ? { key: "governance.tooFewVillageVotedReturn", params: { title: b.title } } : { key: "governance.villageDidNotCarryReturn", params: { title: b.title, outcomeNote } } });';

  it("passes a title and body that branch, with words that branch on the same condition", () => {
    expect(problemsFor(BRANCHED)).toEqual([]);
    expect(expandCases(scanNoticeSites(BRANCHED, "server/x.ts").sites[0] as NoticeSite).cases.map((c) => c.words.key)).toEqual([
      "governance.tooFewVillageVotedReturn",
      "governance.villageDidNotCarryReturn",
    ]);
  });

  it("FAILS a changed word in ONE arm, naming that arm's key", () => {
    const p = problemsFor(BRANCHED.replace("The village did not carry this one", "The village did not take this one"));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/title is "The village did not take this one: \{title\}" but "governance.villageDidNotCarryReturn" says "The village did not carry this one: \{title\}"/);
    const q = problemsFor(BRANCHED.replace("whenever it is more gathered", "whenever it is gathered"));
    expect(q).toHaveLength(1);
    expect(q[0]).toMatch(/body is .* but "governance.tooFewVillageVotedReturn" says/);
  });

  it("FAILS words that follow another condition, words that do not branch, and words that branch where neither title nor body does", () => {
    expect(problemsFor(BRANCHED.replace('words: outcome === "no_quorum"', 'words: outcome === "failed"'))[0]).toMatch(/the words branch on `outcome === "failed"`, but neither the title nor the body does/);
    const single = BRANCHED.replace(/words: .*\} \}\);$/, 'words: { key: "governance.tooFewVillageVotedReturn", params: { title: b.title } } });');
    expect(problemsFor(single)[0]).toMatch(/the title branches on `outcome === "no_quorum"` and these words do not follow it/);
    const plain = 'notify({ userId: u, type: "governance", title: "Your role carries on into the next moon", link: "/x", dedupeKey: k, words: ok ? { key: "governance.roleCarriesIntoNext", params: {} } : { key: "governance.roleCarriesIntoNext", params: {} } });';
    expect(problemsFor(plain)[0]).toMatch(/the words branch on `ok`, but neither the title nor the body does/);
  });

  it("does not read a title that branches on something it cannot read twice (a call, an await) as branches", () => {
    const text = 'notify({ userId: u, type: "governance", title: (await started()) ? "A" : "B", link: "/x", dedupeKey: k });';
    const site = scanNoticeSites(text, "server/x.ts").sites[0] as NoticeSite;
    expect(site.title.kind).not.toBe("branches");
  });

  it("sees the shapes it claims to: an object with dedupeKey, a roll notice, a notifyAdmins call", () => {
    const text = 'notify({ userId: u, type: "a_b", title: "T", dedupeKey: k });\nnotifyRoll(b, { type: "ballot_opened", title: "R", keySuffix: "s" });\nawait notifyAdmins("stays", "A", key);';
    expect((scanNoticeSites(text, "server/x.ts").sites as NoticeSite[]).map((s) => s.shape)).toEqual(["object", "roll", "admins"]);
  });
});
