/**
 * EVERY LIBRARY STRING HAS ITS SPANISH (design LIBRARY.md 2.16, 5.3 step 14). Reads every message written in this folder
 * (`t({ message, context })` and `msg({ message, context })`), names its placeholders the way the lingui macro does
 * (`${n}` is `{n}`, any other expression is `{0}`, `{1}` in order), and fails on one without a Spanish value in the
 * catalog, or in a fragment beside it that main has not folded in yet (client/src/locales/es.d). Every entry there is marked for a native reader's review:
 * written in usted, never claimed reviewed.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const FRAGMENTS = path.resolve(DIR, "../../../locales/es.d");
/** The catalog main folds the fragments into after the merge, deleting them (scripts/lib/poFragments.mjs). */
const CATALOG = path.resolve(DIR, "../../../locales/es.po");

function messageOf(literal: string): string {
  const quote = literal[0];
  const body = literal.slice(1, -1);
  // The pattern that calls this matches only a double-quoted or a template literal, so a double-quoted one is JSON as it stands.
  if (quote === '"') return JSON.parse(literal) as string;
  let n = 0;
  return body.replace(/\$\{([^}]*)\}/g, (_, expr: string) => (/^[A-Za-z_$][\w$]*$/.test(expr.trim()) ? `{${expr.trim()}}` : `{${n++}}`));
}

function sourceMessages(): string[] {
  const out = new Set<string>();
  const call = /\b(?:t|msg)\(\{\s*message:\s*("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`),\s*context:\s*("(?:[^"\\]|\\.)*")\s*\}\)/g;
  for (const f of fs.readdirSync(DIR)) {
    if (!/\.(ts|tsx)$/.test(f) || /\.test\./.test(f)) continue;
    const text = fs.readFileSync(path.join(DIR, f), "utf8");
    for (const m of text.matchAll(call)) out.add(`${JSON.parse(m[2])}\u0004${messageOf(m[1])}`);
  }
  return [...out];
}

function keyOf(block: string): string {
  const ctx = /^msgctxt (".*")$/m.exec(block)?.[1];
  const id = /^msgid (".*")$/m.exec(block)?.[1];
  return ctx && id ? `${JSON.parse(ctx)}\u0004${JSON.parse(id)}` : "";
}

/** The Library's own entries, in the catalog and in every fragment. */
function blocks(): string[] {
  const read = (file: string) => fs.readFileSync(file, "utf8").split(/\r?\n\r?\n/).filter((b) => /^msgctxt /m.test(b));
  const mine = new Set(sourceMessages());
  const fragments = fs.existsSync(FRAGMENTS) ? fs.readdirSync(FRAGMENTS).filter((f) => f.endsWith(".po")).map((f) => path.join(FRAGMENTS, f)) : [];
  return [CATALOG, ...fragments].flatMap(read).filter((b) => mine.has(keyOf(b)));
}

function spanish(): Set<string> {
  const have = new Set<string>();
  for (const block of blocks()) {
    const ctx = /^msgctxt (".*")$/m.exec(block)?.[1];
    const id = /^msgid (".*")$/m.exec(block)?.[1];
    const str = /^msgstr (".*")$/m.exec(block)?.[1];
    if (ctx && id && str && JSON.parse(str)) have.add(`${JSON.parse(ctx)}\u0004${JSON.parse(id)}`);
  }
  return have;
}

describe("the Library in Spanish", () => {
  it("finds the Library's messages (so an empty scan cannot pass)", () => {
    expect(sourceMessages().length).toBeGreaterThan(100);
  });

  it("has a Spanish value for every message in the folder", () => {
    const have = spanish();
    expect(sourceMessages().filter((m) => !have.has(m)).map((m) => m.replace("\u0004", " | "))).toEqual([]);
  });

  it("marks every entry for a native reader, and writes the village as la aldea", () => {
    for (const block of blocks()) {
      expect(block).toMatch(/^# needs-native-review/m);
      expect(/^msgstr .*\bpueblo/m.test(block)).toBe(false);
    }
  });

  it("would fail on a line written without its Spanish", () => {
    expect(spanish().has(`the Library, a line nobody has written yet\u0004Nobody wrote this`)).toBe(false);
  });
});
