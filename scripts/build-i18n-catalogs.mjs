/**
 * Compile the translation catalogs for the server to serve
 * (internal spec i18n, plan §1.1, §8 R8).
 *
 *   node scripts/build-i18n-catalogs.mjs            -> dist/i18n/<locale>.json
 *   node scripts/build-i18n-catalogs.mjs --out DIR
 *
 * Reads the PO files under client/src/locales (written by `lingui extract`
 * and by translators), each with the fragments in `<tag>.d/` folded in and writes one JSON file per language: the compiled
 * messages keyed by the same hashed id the client macro gives each string,
 * the ids no person has reviewed yet (PO's `fuzzy` flag, shown to readers as
 * "Translated automatically"), and a content version for cache busting.
 *
 * These files land in dist/i18n, NOT dist/public: no language is part of the
 * client bundle, so adding one costs the dist budget nothing. The server reads
 * them (server/routes/i18n.ts).
 *
 * English is never compiled: it is the source, kept in the code. The pseudo
 * locales en-XA (40 % longer, accented) and ar-XB (the same, right to left)
 * are generated from the English source for the overflow sweep.
 *
 * Compiling is strict: a translation that does not parse as ICU
 * MessageFormat fails the build and names the message.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCompiledCatalog } from "@lingui/cli/api";
import { formatter } from "@lingui/format-po";
import { writeDoorWords } from "./lib/doorWords.mjs";
import { catalogLocales, mergedPoText } from "./lib/poFragments.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "en";
const PSEUDO = [
  { locale: "en-XA", options: { prepend: "[", append: "]", extend: 0.4 } },
  { locale: "ar-XB", options: { prepend: "[", append: "]", extend: 0.4, rightToLeft: true } },
];

const po = formatter({ lineNumbers: false });

async function readPo(file, locale) {
  return po.parse(fs.readFileSync(file, "utf8"), { locale, sourceLocale: SOURCE, filename: file });
}

function compileOrThrow(locale, messages, pseudo) {
  const { source, errors } = createCompiledCatalog(locale, messages, {
    strict: true,
    namespace: "json",
    ...(pseudo ? { pseudoLocale: locale, pseudoLocaleOptions: pseudo } : {}),
  });
  if (errors.length > 0) {
    const lines = errors.map((e) => `  ${e.id} "${e.source}": ${e.error.message}`);
    throw new Error(`${locale}: ${errors.length} message(s) do not compile:\n${lines.join("\n")}`);
  }
  // The json namespace writes {"messages": {...}}.
  return JSON.parse(source).messages;
}

function write(outDir, locale, messages, unreviewed) {
  const body = { locale, messages, unreviewed: unreviewed.sort() };
  const version = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 12);
  fs.writeFileSync(path.join(outDir, `${locale}.json`), JSON.stringify({ ...body, version }));
}

export async function compileCatalogs({ srcDir = path.join(ROOT, "client/src/locales"), outDir = path.join(ROOT, "dist/i18n") } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const written = [];
  // Each language's catalog with its pull requests' fragments folded in (scripts/lib/poFragments.mjs).
  for (const locale of catalogLocales(srcDir, SOURCE)) {
    const file = path.join(srcDir, `${locale}.po`);
    const entries = await po.parse(mergedPoText(srcDir, locale), { locale, sourceLocale: SOURCE, filename: file });
    const messages = {};
    const unreviewed = [];
    for (const [id, e] of Object.entries(entries)) {
      if (e.obsolete || !e.translation) continue;
      messages[id] = e.translation;
      if (e.extra?.flags?.includes("fuzzy")) unreviewed.push(id);
    }
    // Strict compile names the English source when a translation is broken.
    try {
      write(outDir, locale, compileOrThrow(locale, messages), unreviewed);
    } catch (err) {
      const named = String(err.message).replace(/ ([A-Za-z0-9_-]{6}) "/g, (m, id) => ` ${id} (${entries[id]?.message ?? "?"}) "`);
      throw new Error(named);
    }
    written.push(locale);
  }
  const sourceFile = path.join(srcDir, `${SOURCE}.po`);
  if (fs.existsSync(sourceFile)) {
    const entries = await readPo(sourceFile, SOURCE);
    const english = {};
    for (const [id, e] of Object.entries(entries)) if (!e.obsolete) english[id] = e.translation || e.message || id;
    for (const { locale, options } of PSEUDO) {
      write(outDir, locale, compileOrThrow(locale, english, options), []);
      written.push(locale);
    }
  }
  return written;
}

/**
 * Every English message in the built client must already be compiled
 * (client/src/i18n/precompileEnglish.ts): the browser has no ICU compiler, so a
 * message that slipped through would print its raw `{count, plural, ...}`.
 * Returns the offending snippets.
 */
export function uncompiledMessages(assetsDir) {
  const hits = [];
  if (!fs.existsSync(assetsDir)) return hits;
  for (const f of fs.readdirSync(assetsDir).filter((n) => n.endsWith(".js"))) {
    const code = fs.readFileSync(path.join(assetsDir, f), "utf8");
    for (const m of code.matchAll(/id:"[A-Za-z0-9_-]{6}",message:"[^"]{0,60}/g)) hits.push(`${f}: ${m[0]}`);
  }
  return hits;
}

/**
 * A message the Lingui macro never saw: `t({ message: "…", context: "…" })` where `t` is a value (a helper's parameter,
 * or hidden by a loop variable of the same name), so the call reaches the bundle as written. It has no id, so it is in no
 * catalog: Spanish readers get the English, Edit words cannot change it, and when the name is a loop variable it throws.
 * Found by the Edit words sweep on 5 Dec 2026 (the welcome page's door cards, the proposal form's checks, two token
 * loops). The `context:` key is what tells a message descriptor from any other `{ message }` object. Write such words
 * with `msg` from "@lingui/core/macro" and pass the result to `t`. Returns the offending snippets.
 */
export function macroNeverRan(assetsDir) {
  const hits = [];
  if (!fs.existsSync(assetsDir)) return hits;
  const re = /[A-Za-z_$][\w$]*\(\{message:(?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|[A-Za-z_$][\w$]*(?:\[\d+\])?),context:/g;
  for (const f of fs.readdirSync(assetsDir).filter((n) => n.endsWith(".js"))) {
    const code = fs.readFileSync(path.join(assetsDir, f), "utf8");
    for (const m of code.matchAll(re)) hits.push(`${f}: ${m[0].slice(0, 80)}`);
  }
  return hits;
}

/**
 * Every message the built client carries must be in dist/i18n/en.words.json, the list the words desk edits against
 * (client/src/i18n/wordsList.ts, docs/EDIT_WORDS_SPEC.md section 3). The list is written by the same transform that
 * compiles the messages, so a gap means that plumbing broke and the desk would silently stop seeing some words.
 *
 * What the bundle shows: a message that stays in its chunk (`id:"x",...message:[`) and a message moved to a part
 * (dist/i18n/parts/en/*.json, keyed by id). A mirror's dropped message leaves only an id behind, which cannot be told
 * from any other six-character id, so those are held by the transform itself. Returns the ids the list lacks, or one
 * line saying the list is missing.
 */
export function unlistedMessages(assetsDir, partsDir, wordsFile) {
  let listed;
  try {
    listed = JSON.parse(fs.readFileSync(wordsFile, "utf8")).messages;
    if (!listed || typeof listed !== "object") throw new Error("no messages");
  } catch {
    return ["(the words list is missing)"];
  }
  const seen = new Set();
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir).filter((n) => n.endsWith(".js"))) {
      const code = fs.readFileSync(path.join(assetsDir, f), "utf8");
      for (const m of code.matchAll(/message:\[/g)) {
        const from = code.lastIndexOf('id:"', m.index);
        const id = from > -1 ? /^id:"([A-Za-z0-9_-]{6})"/.exec(code.slice(from, from + 12))?.[1] : undefined;
        if (id) seen.add(id);
      }
    }
  }
  if (fs.existsSync(partsDir)) {
    for (const f of fs.readdirSync(partsDir).filter((n) => n.endsWith(".json"))) {
      const part = JSON.parse(fs.readFileSync(path.join(partsDir, f), "utf8"));
      for (const id of Object.keys(part.messages ?? {})) seen.add(id);
    }
  }
  return Array.from(seen).filter((id) => !Object.prototype.hasOwnProperty.call(listed, id)).sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--out");
  const outDir = at > -1 ? path.resolve(process.argv[at + 1]) : undefined;
  const raw = uncompiledMessages(path.join(ROOT, "dist/public/assets"));
  if (raw.length > 0) {
    console.error(`::error::${raw.length} English message(s) reached the bundle uncompiled:\n  ${raw.slice(0, 10).join("\n  ")}`);
    process.exit(1);
  }
  const never = macroNeverRan(path.join(ROOT, "dist/public/assets"));
  if (never.length > 0) {
    console.error(`::error::${never.length} message(s) reached the bundle without the Lingui macro (no id, no Spanish, not editable; write them with msg() and pass that to t):\n  ${never.slice(0, 10).join("\n  ")}`);
    process.exit(1);
  }
  const unlisted = unlistedMessages(path.join(ROOT, "dist/public/assets"), path.join(ROOT, "dist/i18n/parts/en"), path.join(ROOT, "dist/i18n/en.words.json"));
  if (unlisted.length > 0) {
    console.error(`::error::${unlisted.length} English message(s) are not in dist/i18n/en.words.json, so the words desk could not see them:\n  ${unlisted.slice(0, 10).join("\n  ")}`);
    process.exit(1);
  }
  compileCatalogs({ outDir }).then(
    (locales) => {
      const door = writeDoorWords(path.join(ROOT, "dist/public"), outDir ?? path.join(ROOT, "dist/i18n"), locales);
      console.log(`i18n catalogs: ${locales.join(", ")} -> ${outDir ?? "dist/i18n"}, and ${door} sentences of each beside it for the portal entrance`);
    },
    (err) => { console.error(`::error::${err.message}`); process.exit(1); },
  );
}
