/**
 * EVERY LINE OF THE POWER GROUPS PAGE HAS ITS SPANISH (VOICE.md: "Every line has its Spanish, awaiting a native
 * read"). Reads every message this folder's files give lingui, by context and words, and fails on one that es.po and
 * the fragments still present in client/src/locales/es.d/ do not carry with a Spanish value. It passes before the docs
 * bot folds the fragment into es.po and after (the coordinator, 30 Nov 2026).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(__dirname);
/** The fragment this lane adds, and the catalog main folds it into after the merge (the fragment is deleted then). */
const FRAGMENTS = join(__dirname, "../../../locales/es.d");
const CATALOGS = [
  ...(existsSync(FRAGMENTS) ? readdirSync(FRAGMENTS).filter((f) => f.endsWith(".po")).map((f) => join(FRAGMENTS, f)) : []),
  join(__dirname, "../../../locales/es.po"),
];

/** The (context, id) of every message in the Stage's own files, as lingui writes the id. */
function messages(): { ctx: string; id: string; file: string }[] {
  const out: { ctx: string; id: string; file: string }[] = [];
  for (const file of readdirSync(DIR).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))) {
    const src = readFileSync(join(DIR, file), "utf8");
    for (const m of src.matchAll(/(?:\bt|\bmsg)\(\{\s*message:\s*(`[^`]*`|"(?:[^"\\]|\\.)*")\s*,\s*context:\s*"((?:[^"\\]|\\.)*)"\s*\}\)/g)) {
      const raw = m[1];
      const id = raw.startsWith("`") ? raw.slice(1, -1).replace(/\$\{(\w+)\}/g, "{$1}") : (JSON.parse(raw) as string);
      out.push({ ctx: JSON.parse(`"${m[2]}"`) as string, id, file });
    }
    for (const m of src.matchAll(/message:\s*plural\((\w+),\s*\{\s*one:\s*(`[^`]*`|"[^"]*"),\s*other:\s*(`[^`]*`|"[^"]*")\s*\}\)\s*,\s*context:\s*"([^"]*)"/g)) {
      const form = (s: string) => (s.startsWith("`") ? s.slice(1, -1).replace(/\$\{(\w+)\}/g, "{$1}") : s.slice(1, -1));
      out.push({ ctx: m[4], id: `{${m[1]}, plural, one {${form(m[2])}} other {${form(m[3])}}}`, file });
    }
  }
  return out;
}

/** The Spanish the fragment carries, by context and id. */
function spanish(): Map<string, string> {
  const found = new Map<string, string>();
  // es.po first, then the fragment over it, so this lane's own words win while the fragment exists.
  for (const file of CATALOGS.filter((f) => existsSync(f)).reverse()) {
    const po = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    for (const m of po.matchAll(/msgctxt ("(?:[^"\\]|\\.)*")\nmsgid ("(?:[^"\\]|\\.)*")\nmsgstr ("(?:[^"\\]|\\.)*")/g)) {
      const value = JSON.parse(m[3]) as string;
      if (value) found.set(`${JSON.parse(m[1])}\u0004${JSON.parse(m[2])}`, value);
    }
  }
  return found;
}

describe("the Power groups page's Spanish", () => {
  it("finds the page's lines, so an empty search cannot pass", () => {
    expect(messages().length).toBeGreaterThan(60);
  });

  it("carries a Spanish value for every line, and every placeholder survives", () => {
    const es = spanish();
    const missing: string[] = [];
    for (const { ctx, id, file } of messages()) {
      const value = es.get(`${ctx}\u0004${id}`);
      if (!value || !value.trim()) {
        missing.push(`${file}: [${ctx}] ${id}`);
        continue;
      }
      for (const ph of id.match(/\{\w+\}/g) ?? []) if (!value.includes(ph)) missing.push(`${file}: [${ctx}] ${id} loses ${ph}`);
    }
    expect(missing, missing.join("\n")).toEqual([]);
  });
});
