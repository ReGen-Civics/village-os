/**
 * NO STATE INSIDE `:has()`, ANYWHERE IN THE STYLES WE SHIP (the lead, 23 Dec 2026).
 *
 * One rule such as `label:has(:checked)` makes the browser take every element that comes or goes for a possible change of
 * its answer. More than sixty of our rules begin at `:root:has(…)`, so "a possible change" means working out the style of
 * the whole page again. Measured on GitHub's machine, in Chromium, on an application's page: one element put in and
 * taken out cost 17 ms with thirteen such rules, still 17 ms with ONE of them left, and 0.2 ms with none. A phone is
 * several times slower, and this is paid for every list, notice and chat reply.
 *
 * It does not matter where the rule hangs or whether anything on the page matches it. A name costs nothing: a class, an
 * attribute, an id or an element (`:has([data-open])`, `:has(> table)`), alone or inside `:is()` and `:where()`.
 *
 * Tailwind writes such a rule for a class (a `has-` variant that names a state), so classes are read as well.
 *
 * What to do instead: a component that knows its state sets a class; a hidden input's keyboard ring is the `by-keys:`
 * variant on its label (lib/keyboardRing.ts); "is empty" is `:not(:has(> *))`; anything else is a mark, set where the state
 * is known (components/mobile/whileWriting.ts).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = import.meta.dirname;
const BUILT = path.resolve(SRC, "../../dist/public/assets");

/** Rules that must ask for a state inside `:has()` all the same, each with its reason. The selector as it is written. */
const MUST_STAY: Readonly<Record<string, string>> = {};

const WHY =
  "asks for a state inside :has(). One such rule anywhere makes every element that comes or goes cost a restyle of the whole page: " +
  "17 ms instead of 0.2, several times more on a phone. The top of client/src/noStateInHas.test.ts says what to write instead";

/** The states the `:has()` arguments of this text ask for, each with the argument and where it stands. PURE. */
export function statesInHas(text: string): Array<{ state: string; argument: string; at: number }> {
  const out: Array<{ state: string; argument: string; at: number }> = [];
  for (let from = text.indexOf(":has("); from >= 0; from = text.indexOf(":has(", from + 5)) {
    let depth = 0;
    let quote = "";
    let end = from + 4;
    for (; end < text.length; end++) {
      const c = text[end];
      if (c === "\\") end++;
      else if (quote) quote = c === quote ? "" : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    const argument = text.slice(from + 5, end);
    // An escaped colon is part of a class name (`.md\:hidden`), and a colon in quotes is a value.
    const plain = argument.replace(/\\./g, "_").replace(/"[^"]*"|'[^']*'/g, '""');
    for (const m of plain.matchAll(/::?([a-z-]+)/g)) if (!["is", "where"].includes(m[1])) out.push({ state: m[0], argument: argument.replace(/\s+/g, " ").trim(), at: from });
  }
  return out;
}

/** Tailwind's own names for a state, as its `has-` variants take them. */
const NAMED =
  /^(not-.+|checked|indeterminate|default|focus|focus-visible|focus-within|hover|active|visited|target|disabled|enabled|empty|open|first|last|only|odd|even|(first|last|only)-of-type|required|optional|valid|invalid|user-valid|user-invalid|in-range|out-of-range|placeholder-shown|autofill|read-only)$/;

/** The same question as a class: a `has-` variant, with a state in brackets or by its name. PURE. */
export function statesInHasClasses(text: string): Array<{ state: string; at: number }> {
  const out: Array<{ state: string; at: number }> = [];
  for (const m of text.matchAll(/(?:^|[\s"'`:])((?:[a-z]+-)*has-(\[[^\]\s]*\]|[a-z][a-z-]*)(?:\/[\w-]+)?):/g)) {
    const asked = m[2];
    const state = asked.startsWith("[") ? /(^|[^\\]):(?!is\(|where\()[a-z-]+/.exec(asked.replace(/"[^"]*"|'[^']*'/g, '""'))?.[0] : NAMED.test(asked) ? asked : "";
    if (state) out.push({ state: m[1], at: m.index ?? 0 });
  }
  return out;
}

const blank = (c: string) => c.replace(/[^\n]/g, " ");
/** Line comments only where a script has them: in a style `//` is part of an address. */
const withoutComments = (text: string, script = false) => {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  return script ? css.replace(/(?<=^|\s)\/\/[^\n]*/gm, blank) : css;
};
const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;
const filesUnder = (dir: string, want: RegExp): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(full, want) : want.test(e.name) ? [full] : [];
  });

describe("no style asks for a state inside :has()", () => {
  it("in the style files, and in styles written inside a component", () => {
    const files = filesUnder(SRC, /\.(css|tsx?)$/).filter((f) => !/\.test\.tsx?$/.test(f));
    expect(files.filter((f) => f.endsWith(".css")).length, "the style files were read").toBeGreaterThan(20);
    const found: string[] = [];
    for (const file of files) {
      const raw = fs.readFileSync(file, "utf8");
      const text = withoutComments(raw, !file.endsWith(".css"));
      const where = (at: number) => `${path.relative(SRC, file).split(path.sep).join("/")}:${lineOf(text, at)}`;
      for (const s of statesInHas(text)) if (!(s.argument in MUST_STAY)) found.push(`${where(s.at)} ${s.state} in :has(${s.argument}) ${WHY}`);
      if (!file.endsWith(".css")) for (const c of statesInHasClasses(text)) found.push(`${where(c.at)} the class ${c.state}: ${WHY}`);
    }
    expect(found).toEqual([]);
  });

  // What a library brings, or a class that was put together from pieces, shows only in the built files.
  it.skipIf(!fs.existsSync(BUILT))("in the styles as they are built", () => {
    const files = filesUnder(BUILT, /\.css$/);
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((f) => statesInHas(fs.readFileSync(f, "utf8")).filter((s) => !(s.argument in MUST_STAY)).map((s) => `${path.basename(f)} ${s.state} in :has(${s.argument}) ${WHY}`));
    expect(found).toEqual([]);
  });

  it("the short list holds nothing that is gone", () => {
    const all = filesUnder(SRC, /\.css$/).map((f) => withoutComments(fs.readFileSync(f, "utf8"))).join("\n");
    const asked = new Set(statesInHas(all).map((s) => s.argument));
    expect(Object.keys(MUST_STAY).filter((s) => !asked.has(s))).toEqual([]);
  });
});

describe("the reader (controls)", () => {
  const states = (css: string) => statesInHas(css).map((s) => s.state);

  it("finds a state wherever it hides", () => {
    expect(states("label:has(:checked) { }")).toEqual([":checked"]);
    expect(states(":root:has(:is(input:not([type=\"radio\"]), textarea):focus) [data-x] { }")).toEqual([":not", ":focus"]);
    expect(states("a:has([aria-modal=\"true\"]:not(.md\\:hidden *), [data-open]) { }")).toEqual([":not"]);
    expect(states(".foot:has(> .dock:empty) { }")).toEqual([":empty"]);
    expect(states(".has-\\[\\:checked\\]\\:ring-1:has(:checked) { }")).toEqual([":checked"]);
    expect(states("ul:has(> li:nth-child(4)):has(.x) { }")).toEqual([":nth-child"]);
  });

  it("lets every name pass, and a :not() around the whole :has()", () => {
    expect(states(".a:has(> table), .b:not(:has(.bar, > .dock > *)), .c:has(:is(h1, h2)), .d:has([data-at=\"12:30\"]), .e:has(.md\\:flex) { color: red }")).toEqual([]);
  });

  it("reads the same question in a class, and lets a name pass there too", () => {
    const classes = (s: string) => statesInHasClasses(s).map((c) => c.state);
    expect(classes('className="p-2 has-[:checked]:border-notice has-focus-visible:ring-2 group-has-[:focus]:p-1 md:has-[input:disabled]:p-3"')).toEqual(["has-[:checked]", "has-focus-visible", "group-has-[:focus]", "has-[input:disabled]"]);
    expect(classes('className="has-[>svg]:px-3 has-[textarea]:ring-1 has-[[data-open]]:z-10 hash-x: this-has-no: "')).toEqual([]);
  });
});
