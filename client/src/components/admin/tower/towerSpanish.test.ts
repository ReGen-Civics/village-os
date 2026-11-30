/**
 * EVERY TOWER STRING HAS ITS SPANISH. Reads every message written in this folder (`t({ message, context })` and
 * `msg({ message, context })`, the only forms the Tower uses), names its placeholders the way the lingui macro does
 * (`${n}` is `{n}`, any other expression is `{0}`, `{1}` in order), and fails on one without a Spanish value in the
 * Tower's fragment, client/src/locales/es.d/tower.po. A new line written without its Spanish fails here by name.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const PO = path.resolve(DIR, "../../../locales/es.d/tower.po");
/** The catalog main folds the fragment into after the merge, deleting the fragment (scripts/lib/poFragments.mjs). */
const CATALOG = path.resolve(DIR, "../../../locales/es.po");

/** A JS string or template literal's text, with its placeholders named as the macro names them. */
function messageOf(literal: string): string {
  const quote = literal[0];
  const body = literal.slice(1, -1);
  // The pattern that calls this matches only a double-quoted or a template literal, so a double-quoted one is JSON as it stands.
  if (quote === '"') return JSON.parse(literal) as string;
  let n = 0;
  return body.replace(/\$\{([^}]*)\}/g, (_, expr: string) => (/^[A-Za-z_$][\w$]*$/.test(expr.trim()) ? `{${expr.trim()}}` : `{${n++}}`));
}

/** Every message in the folder's own source files, as `context\u0004message`. */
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

/** Every entry in the fragment with a Spanish value, as `context\u0004message`. */
function spanish(): Set<string> {
  const have = new Set<string>();
  // The catalog with every fragment beside it, as the build reads it: another lane's fragment may hold a Tower line.
  const dir = path.dirname(PO);
  const files = [CATALOG, ...(fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".po")).map((f) => path.join(dir, f)) : [])];
  for (const block of files.map((f) => fs.readFileSync(f, "utf8")).join("\n\n").split(/\r?\n\r?\n/)) {
    const ctx = /^msgctxt (".*")$/m.exec(block)?.[1];
    const id = /^msgid (".*")$/m.exec(block)?.[1];
    const str = /^msgstr (".*")$/m.exec(block)?.[1];
    if (ctx && id && str && JSON.parse(str)) have.add(`${JSON.parse(ctx)}\u0004${JSON.parse(id)}`);
  }
  return have;
}

describe("the Tower in Spanish", () => {
  it("finds the Tower's messages (so an empty scan cannot pass)", () => {
    expect(sourceMessages().length).toBeGreaterThan(300);
  });

  it("has a Spanish value for every message in the folder", () => {
    const have = spanish();
    const missing = sourceMessages().filter((m) => !have.has(m)).map((m) => m.replace("\u0004", " | "));
    expect(missing).toEqual([]);
  });

  it("would fail on a line written without its Spanish", () => {
    const have = spanish();
    expect(have.has(`the Tower, a line nobody has written yet\u0004Nobody wrote this`)).toBe(false);
  });
});
