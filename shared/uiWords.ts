/**
 * THE RULES FOR CHANGING THE APP'S OWN WORDS (docs/EDIT_WORDS_SPEC.md section 4).
 *
 * Pure, and imported by both sides: the browser draws the boxes and checks what a person typed, and the server checks
 * again before it keeps anything. The server's answer is the one that counts, and it is this same code.
 *
 * WHAT A "COMPILED" MESSAGE IS. Every sentence in the app is a Lingui message, compiled at build time to an array of
 * strings and argument arrays (client/src/i18n/precompileEnglish.ts). `["Paid ",["paidOn"]," <0>here</0>"]` is plain
 * text with one argument and one tag. `["n","number"]` is a typed argument. `["count","plural",{one:[...],other:[...]}]`
 * is a plural whose branches are arrays of the same kind of pieces, where a lone `"#"` inside a branch is the number.
 *
 * WHAT A PERSON SEES. Boxes of plain text. An argument is written `{name}`, the number inside a plural branch is `#`,
 * and the tags stay exactly as they are (`<0>`, `</0>`, `<1/>`). A message with no plural is one box. A message with a
 * plural has one box for each branch, plus a box before it and a box after it when there are words on either side.
 * A backslash, `{` and `}` in ordinary words are written `\\`, `\{` and `\}` so they can never be taken for the moving
 * parts.
 *
 * TWO STRICTNESSES. English (and any caller that names no language) must keep the source's structure box for box: the
 * same boxes, each keeping its own arguments and tags. Another language may arrange the sentence its own way, so its
 * check asks for the whole sentence to keep every argument and tag the source has, and any branches of the same kind
 * of plural that include `other`. Pass `{ locale: "es" }` to `fromFields` and `sameShape` for that check.
 *
 * Nothing here throws. A bad input is a named problem, never an exception, because a hostile body reaches `sameShape`.
 */

export type Compiled = ReadonlyArray<string | ReadonlyArray<unknown>>;
export interface WordsField {
  key: string;
  label: string;
  text: string;
}
export interface WordsShape {
  fields: WordsField[];
  fixed: string[];
}
export type WordsProblem = "missing_fixed" | "extra_fixed" | "broken_tag" | "too_long" | "empty" | "unchanged" | "not_plain" | "wrong_branches";
/** Characters in one box. */
export const WORDS_MAX = 2000;

/** What `fromFields` and `sameShape` accept beside the spec's own arguments. Absent or `en` means the strict check. */
export interface WordsCheckOptions {
  locale?: string;
}

type Tok = string | readonly unknown[];
type ComplexType = "plural" | "select" | "selectordinal";
interface Complex {
  name: string;
  type: ComplexType;
  offset: number | undefined;
  branches: Array<{ key: string; toks: Tok[] }>;
}
interface Parts {
  pre: Tok[];
  cx: Complex | null;
  post: Tok[];
  /** Every typed or plain argument used in the words themselves, by name, whole. */
  args: Map<string, readonly unknown[]>;
}
type Analysis = { ok: true; parts: Parts } | { ok: false; why: "nested" | "format" };

const COMPLEX_TYPES = new Set<string>(["plural", "select", "selectordinal"]);
const BRANCH_KEY = /^(?!__proto__$|constructor$|prototype$)[A-Za-z0-9_]{1,40}$/;
const NAME = /^[A-Za-z0-9_$.]{1,60}$/;
const MAX_TOKENS = 600;
const MAX_BRANCHES = 24;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Read a compiled message into its parts, or say why it is outside what this edits. */
function analyse(c: unknown): Analysis {
  if (!Array.isArray(c) || c.length > MAX_TOKENS) return { ok: false, why: "format" };
  const args = new Map<string, readonly unknown[]>();
  const pre: Tok[] = [];
  const post: Tok[] = [];
  let cx: Complex | null = null;

  /** Add one piece of words (a string or an argument) to a list; a problem code when it is neither. */
  const take = (t: unknown, list: Tok[]): "nested" | "format" | null => {
    if (typeof t === "string") {
      if (carriesEscape(t)) return "format";
      list.push(t);
      return null;
    }
    if (!Array.isArray(t) || t.length < 1 || t.length > 3 || typeof t[0] !== "string" || !NAME.test(t[0])) return "format";
    if (t.length > 1) {
      if (typeof t[1] !== "string") return "format";
      if (COMPLEX_TYPES.has(t[1])) return "nested";
    }
    const json = JSON.stringify(t);
    const seen = args.get(t[0]);
    // The same name written two ways is a message this cannot show as one `{name}`.
    if (seen !== undefined && JSON.stringify(seen) !== json) return "format";
    args.set(t[0], t);
    list.push(t as readonly unknown[]);
    return null;
  };

  for (const t of c) {
    if (Array.isArray(t) && typeof t[1] === "string" && COMPLEX_TYPES.has(t[1])) {
      if (cx) return { ok: false, why: "nested" };
      if (t.length !== 3 || typeof t[0] !== "string" || !NAME.test(t[0]) || !isObj(t[2])) return { ok: false, why: "format" };
      const keys = Object.keys(t[2]);
      if (keys.length > MAX_BRANCHES + 1) return { ok: false, why: "format" };
      const next: Complex = { name: t[0], type: t[1] as ComplexType, offset: undefined, branches: [] };
      for (const key of keys) {
        const value = t[2][key];
        if (key === "offset") {
          if (value === undefined) continue;
          if (typeof value !== "number" || !Number.isFinite(value)) return { ok: false, why: "format" };
          next.offset = value;
          continue;
        }
        if (!BRANCH_KEY.test(key) || !Array.isArray(value) || value.length > MAX_TOKENS) return { ok: false, why: "format" };
        const toks: Tok[] = [];
        for (const piece of value) {
          const bad = take(piece, toks);
          if (bad) return { ok: false, why: bad };
        }
        next.branches.push({ key, toks });
      }
      if (!next.branches.some((b) => b.key === "other")) return { ok: false, why: "format" };
      cx = next;
      continue;
    }
    const bad = take(t, cx ? post : pre);
    if (bad) return { ok: false, why: bad };
  }
  return { ok: true, parts: { pre, cx, post, args } };
}

/** A letter or a digit in any script. Written without the `u` flag, which the compile target does not have; punctuation and symbols (U+2000 to U+2BFF) are left out. */
const WORD_CHAR = /[0-9A-Za-zÀ-῿Ⰰ-￿]/;
const hasWords = (toks: readonly Tok[]) => toks.some((t) => typeof t === "string" && t !== "#" && WORD_CHAR.test(t));
const allToks = (p: Parts): Tok[] => [...p.pre, ...(p.cx ? p.cx.branches.flatMap((b) => b.toks) : []), ...p.post];

/** What the boxes show for a run of pieces. */
function toText(toks: readonly Tok[], inBranch: boolean): string {
  let out = "";
  for (const t of toks) {
    if (typeof t === "string") out += inBranch && t === "#" ? "#" : t.replace(/[\\{}]/g, (ch) => `\\${ch}`);
    else out += `{${t[0] as string}}`;
  }
  return out;
}

const TAG = /<(\d+)>|<\/(\d+)>|<(\d+)\/>/g;
/** The tags in a run of pieces, in order, written as they appear. */
function tagsOf(toks: readonly Tok[]): string[] {
  const out: string[] = [];
  for (const t of toks) {
    if (typeof t !== "string") continue;
    const at = new RegExp(TAG.source, "g");
    for (let m = at.exec(t); m; m = at.exec(t)) out.push(m[0]);
  }
  return out;
}
const countBy = (items: readonly string[]) => {
  const m = new Map<string, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return m;
};
/** Are these tags opened and closed in a sound order? */
function nests(tags: readonly string[]): boolean {
  const stack: string[] = [];
  for (const t of tags) {
    if (t.startsWith("</")) {
      if (stack.pop() !== t.slice(2, -1)) return false;
    } else if (!t.endsWith("/>")) stack.push(t.slice(1, -1));
  }
  return stack.length === 0;
}

interface Slot {
  key: string;
  label: string;
  toks: Tok[];
  inBranch: boolean;
}
function slotsOf(p: Parts): Slot[] {
  if (!p.cx) return [{ key: "text", label: "Words", toks: p.pre, inBranch: false }];
  const out: Slot[] = [];
  if (p.pre.length > 0) out.push({ key: "pre", label: "Before", toks: p.pre, inBranch: false });
  for (const b of p.cx.branches) out.push({ key: `b:${b.key}`, label: /^\d+$/.test(b.key) ? `=${b.key}` : b.key, toks: b.toks, inBranch: true });
  if (p.post.length > 0) out.push({ key: "post", label: "After", toks: p.post, inBranch: false });
  return out;
}
const fieldsOf = (p: Parts): WordsField[] => slotsOf(p).map((s) => ({ key: s.key, label: s.label, text: toText(s.toks, s.inBranch) }));

/** The moving parts, written as the editor shows them: `{count}`, `<0>…</0>`, `<1/>`. */
function fixedOf(p: Parts): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (s: string) => {
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };
  const tags = tagsOf(allToks(p));
  for (const t of allToks(p)) if (typeof t !== "string") add(`{${t[0] as string}}`);
  const opens = new Set(tags.filter((t) => /^<\d+>$/.test(t)).map((t) => t.slice(1, -1)));
  for (const t of tags) {
    if (/^<\d+\/>$/.test(t)) add(t);
    else if (/^<\d+>$/.test(t)) add(opens.has(t.slice(1, -1)) && tags.includes(`</${t.slice(1, -1)}>`) ? `<${t.slice(1, -1)}>…</${t.slice(1, -1)}>` : t);
    else if (!opens.has(t.slice(2, -1))) add(t);
  }
  return out;
}

/** Can this message be edited here, and if not, why (a stable code, never a sentence). */
export function editable(source: Compiled): { ok: true; shape: WordsShape } | { ok: false; why: "nested" | "format" | "empty" } {
  const a = analyse(source);
  if (!a.ok) return a;
  if (!hasWords(allToks(a.parts))) return { ok: false, why: "empty" };
  return { ok: true, shape: { fields: fieldsOf(a.parts), fixed: fixedOf(a.parts) } };
}

/** The boxes for a message as it stands (the source, or an override of it). */
export function toFields(current: Compiled, source: Compiled): WordsField[] {
  const own = analyse(current);
  if (own.ok) return fieldsOf(own.parts);
  const fallback = analyse(source);
  return fallback.ok ? fieldsOf(fallback.parts) : [];
}

const CONTROL = new RegExp("[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]");

/**
 * Lingui's runtime turns `\uXXXX` and `\xXX` in the FINISHED sentence into characters (@lingui/core
 * `decodeEscapeSequences`), after the values are put in. So a backslash before `u` or `x`, or a piece of words that
 * ends in a backslash with a value coming next, could make a tag, a line break or a right-to-left override that no
 * check here saw. A village's words never need one; they are refused.
 */
const ESCAPE = /\\(?:[uUxX]|$)/;
const carriesEscape = (s: string) => ESCAPE.test(s);

type Built = { ok: true; toks: Tok[] } | { ok: false; why: WordsProblem; detail?: string };

/** Turn one box's text into pieces, using only the source's own arguments. */
function parseText(text: string, inBranch: boolean, names: ReadonlyMap<string, readonly unknown[]>, newlineOk: boolean): Built {
  if (text.length > WORDS_MAX) return { ok: false, why: "too_long" };
  if (CONTROL.test(text) || (!newlineOk && text.includes("\n"))) return { ok: false, why: "not_plain" };
  const toks: Tok[] = [];
  let buf = "";
  const flush = () => {
    if (buf) toks.push(buf);
    buf = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\\") {
      const next = text[i + 1];
      if (next === "\\" || next === "{" || next === "}") {
        buf += next;
        i++;
      } else buf += ch;
    } else if (ch === "{") {
      const close = text.indexOf("}", i);
      const name = close > i ? text.slice(i + 1, close) : "";
      const token = NAME.test(name) ? names.get(name) : undefined;
      if (!token) return { ok: false, why: "extra_fixed", detail: NAME.test(name) ? `{${name}}` : "{" };
      flush();
      toks.push(token);
      i = close;
    } else if (ch === "}") {
      return { ok: false, why: "extra_fixed", detail: "}" };
    } else if (ch === "#" && inBranch) {
      flush();
      toks.push("#");
    } else buf += ch;
  }
  flush();
  if (toks.some((t) => typeof t === "string" && carriesEscape(t))) return { ok: false, why: "not_plain" };
  return { ok: true, toks };
}

/** Join neighbouring strings, keeping each lone `#` of a branch apart, and drop empty ones. */
function mergeToks(toks: readonly Tok[], inBranch: boolean): Tok[] {
  const out: Tok[] = [];
  for (const t of toks) {
    const last = out[out.length - 1];
    if (typeof t === "string") {
      if (t === "") continue;
      if (typeof last === "string" && !(inBranch && (t === "#" || last === "#"))) out[out.length - 1] = last + t;
      else out.push(t);
    } else out.push(t);
  }
  return out;
}

function assemble(p: Parts): Compiled {
  const out: Array<string | readonly unknown[]> = mergeToks(p.pre, false);
  if (p.cx) {
    const branches = Object.fromEntries(p.cx.branches.map((b) => [b.key, mergeToks(b.toks, true)]));
    out.push([p.cx.name, p.cx.type, p.cx.offset === undefined ? branches : { offset: p.cx.offset, ...branches }]);
    out.push(...mergeToks(p.post, false));
  }
  return out;
}

/** One stable string for a compiled message, so two spellings of the same words compare equal. */
function canon(c: Compiled): string {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm);
    if (isObj(v)) return Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, norm(v[k])]));
    return v;
  };
  const a = analyse(c);
  const normal = a.ok ? assemble(a.parts) : c;
  return JSON.stringify(norm(normal));
}

/** Do two compiled messages say the same words in the same shape, however they were spelled? */
export function sameWords(a: unknown, b: unknown): boolean {
  try {
    return canon(a as Compiled) === canon(b as Compiled);
  } catch {
    return false;
  }
}

const loose = (o?: WordsCheckOptions) => !!o?.locale && o.locale !== "en" && !o.locale.startsWith("en-");

/** The argument names a message needs kept: the ones in its words, and the one a plural or select reads. */
function needed(p: Parts): Set<string> {
  const s = new Set<string>(p.args.keys());
  if (p.cx) s.add(p.cx.name);
  return s;
}

/** The compiled override from edited boxes, or the first problem. Never throws. */
export function fromFields(
  fields: WordsField[],
  source: Compiled,
  options?: WordsCheckOptions,
): { ok: true; compiled: Compiled } | { ok: false; why: WordsProblem; field?: string; detail?: string } {
  try {
    const a = analyse(source);
    if (!a.ok) return { ok: false, why: "not_plain", detail: a.why };
    const src = a.parts;
    if (!Array.isArray(fields) || fields.length === 0 || fields.length > MAX_BRANCHES + 2) return { ok: false, why: "wrong_branches" };
    const wantSlots = slotsOf(src);
    const lax = loose(options);
    const keys = fields.map((f) => (isObj(f) && typeof f.key === "string" ? f.key : ""));
    const texts = fields.map((f) => (isObj(f) && typeof f.text === "string" ? f.text : null));
    if (texts.includes(null) || new Set(keys).size !== keys.length) return { ok: false, why: "wrong_branches" };

    // The structure the boxes describe.
    const branchKeys = keys.filter((k) => k.startsWith("b:")).map((k) => k.slice(2));
    let shape: "same" | "free";
    if (!lax) {
      const want = wantSlots.map((s) => s.key);
      if (want.length !== keys.length || !want.every((k) => keys.includes(k))) {
        const missing = want.find((k) => !keys.includes(k)) ?? keys.find((k) => !want.includes(k));
        return { ok: false, why: "wrong_branches", field: missing };
      }
      shape = "same";
    } else {
      const only = keys.every((k) => k === "text");
      const okKeys = keys.every((k) => k === "text" || k === "pre" || k === "post" || (k.startsWith("b:") && BRANCH_KEY.test(k.slice(2))));
      if (!okKeys || (only && keys.length !== 1) || (!only && (keys.includes("text") || !src.cx || !branchKeys.includes("other")))) {
        return { ok: false, why: "wrong_branches" };
      }
      shape = "free";
    }

    const newlineOk = allToks(src).some((t) => typeof t === "string" && t.includes("\n"));
    const names = new Map(src.args);
    if (src.cx && !names.has(src.cx.name)) names.set(src.cx.name, [src.cx.name]);

    const parts: Parts = { pre: [], cx: null, post: [], args: src.args };
    if (branchKeys.length > 0 && src.cx) parts.cx = { ...src.cx, branches: [] };
    const sourceSlot = new Map(wantSlots.map((s) => [s.key, s]));

    for (let i = 0; i < fields.length; i++) {
      const key = keys[i]!;
      const text = texts[i]!;
      const built = parseText(text, key.startsWith("b:"), names, newlineOk);
      if (!built.ok) return { ...built, field: key };
      const slot = sourceSlot.get(key);
      const toks = mergeToks(built.toks, key.startsWith("b:"));
      if (!hasWords(toks) && (slot ? hasWords(slot.toks) : false)) return { ok: false, why: "empty", field: key };
      if (key === "text" || key === "pre") parts.pre = toks;
      else if (key === "post") parts.post = toks;
      else parts.cx!.branches.push({ key: key.slice(2), toks });
      // Arguments: each box keeps its own when the shape is the source's.
      if (shape === "same" && slot) {
        const used = new Set(toks.filter((t): t is readonly unknown[] => typeof t !== "string").map((t) => t[0] as string));
        for (const t of slot.toks) {
          if (typeof t !== "string" && !used.has(t[0] as string)) return { ok: false, why: "missing_fixed", field: key, detail: `{${t[0] as string}}` };
        }
        // Tags: the same ones, the same number of times.
        const have = countBy(tagsOf(toks));
        const want = countBy(tagsOf(slot.toks));
        for (const [t, n] of Array.from(want)) if ((have.get(t) ?? 0) < n) return { ok: false, why: "missing_fixed", field: key, detail: t };
        for (const [t, n] of Array.from(have)) if (n > (want.get(t) ?? 0)) return { ok: false, why: "extra_fixed", field: key, detail: t };
      }
    }
    if (parts.cx && shape === "same") {
      // Keep the source's order of branches.
      const order = src.cx!.branches.map((b) => b.key);
      parts.cx.branches.sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key));
    }

    if (shape === "free") {
      // The whole sentence keeps every argument and no other.
      const used = new Set<string>();
      for (const t of allToks(parts)) if (typeof t !== "string") used.add(t[0] as string);
      if (parts.cx) used.add(parts.cx.name);
      for (const n of Array.from(needed(src))) if (!used.has(n)) return { ok: false, why: "missing_fixed", detail: `{${n}}` };
      // Tags: every way through the sentence has the tags the source's own sentence has.
      const wantTags = countBy(tagsOf([...src.pre, ...(src.cx ? (src.cx.branches.find((b) => b.key === "other")?.toks ?? []) : []), ...src.post]));
      for (const path of pathsOf(parts)) {
        const have = countBy(tagsOf(path));
        for (const [t, n] of Array.from(wantTags)) if ((have.get(t) ?? 0) < n) return { ok: false, why: "missing_fixed", detail: t };
        for (const [t, n] of Array.from(have)) if (n > (wantTags.get(t) ?? 0)) return { ok: false, why: "extra_fixed", detail: t };
      }
    }

    // Sound opening and closing, in every way through the sentence, when the source's own is sound.
    const sourcePathsSound = pathsOf(src).every((p) => nests(tagsOf(p)));
    if (sourcePathsSound) for (const path of pathsOf(parts)) if (!nests(tagsOf(path))) return { ok: false, why: "broken_tag" };

    const compiled = assemble(parts);
    if (canon(compiled) === canon(source)) return { ok: false, why: "unchanged" };
    return { ok: true, compiled };
  } catch {
    return { ok: false, why: "not_plain" };
  }
}

/** Every run of pieces a reader can be shown: before, one branch, after. */
function pathsOf(p: Parts): Tok[][] {
  if (!p.cx) return [p.pre];
  return p.cx.branches.map((b) => [...p.pre, ...b.toks, ...p.post]);
}

/** Is `candidate` a lawful override of `source`? The server's check; the client's is the same function. */
export function sameShape(candidate: unknown, source: Compiled, options?: WordsCheckOptions): { ok: true } | { ok: false; why: WordsProblem; detail?: string } {
  try {
    const own = analyse(candidate);
    if (!own.ok) return { ok: false, why: "not_plain", detail: own.why };
    const boxes = fieldsOf(own.parts);
    const built = fromFields(boxes, source, options);
    if (!built.ok) {
      if (built.why === "unchanged") return { ok: true };
      return { ok: false, why: built.why, ...(built.detail || built.field ? { detail: built.detail ?? built.field } : {}) };
    }
    // Anything the boxes cannot say (a typed argument written another way, a stray lone `#`) does not come back the same.
    if (canon(built.compiled) !== canon(candidate as Compiled)) return { ok: false, why: "extra_fixed", detail: "format" };
    return { ok: true };
  } catch {
    return { ok: false, why: "not_plain" };
  }
}

const TAGS_OUT = /<\d+>|<\/\d+>|<\d+\/>/g;

/** The words a person reads, tags left out; for showing and for search. With no values, an argument shows as `{name}`. */
export function plainText(compiled: Compiled, values?: Record<string, unknown>, locale = "en"): string {
  try {
    const out = render(compiled, values, locale, null, 0);
    return out.replace(TAGS_OUT, "");
  } catch {
    return "";
  }
}

function render(toks: unknown, values: Record<string, unknown> | undefined, locale: string, hash: string | null, depth: number): string {
  if (!Array.isArray(toks) || depth > 4) return "";
  let out = "";
  for (const t of toks) {
    if (typeof t === "string") {
      out += t === "#" && hash !== null ? hash : t;
      continue;
    }
    if (!Array.isArray(t) || typeof t[0] !== "string") continue;
    const name = t[0];
    const given = values && Object.prototype.hasOwnProperty.call(values, name) ? values[name] : undefined;
    if (t.length === 3 && typeof t[1] === "string" && COMPLEX_TYPES.has(t[1]) && isObj(t[2])) {
      const branches = t[2];
      const offset = typeof branches.offset === "number" ? branches.offset : 0;
      let key = "other";
      let shown = "#";
      if (given !== undefined) {
        const n = Number(given);
        if (t[1] === "select") key = typeof given === "string" && Object.prototype.hasOwnProperty.call(branches, given) ? given : "other";
        else if (Number.isFinite(n)) {
          shown = String(n - offset);
          if (Object.prototype.hasOwnProperty.call(branches, String(n))) key = String(n);
          else {
            try {
              key = new Intl.PluralRules(locale, { type: t[1] === "selectordinal" ? "ordinal" : "cardinal" }).select(n - offset);
            } catch {
              key = "other";
            }
            if (!Object.prototype.hasOwnProperty.call(branches, key)) key = "other";
          }
        }
      }
      out += render(branches[key], values, locale, shown, depth + 1);
      continue;
    }
    out += given !== undefined && given !== null ? String(given) : `{${name}}`;
  }
  return out;
}

/** One tag and the spaces after it, at the start of a box. */
const LEAD_TAG = /^<\/?\d+\/?>\s*/;
/** Spaces and one tag, at the end of a box. */
const TRAIL_TAG = /\s*<\/?\d+\/?>$/;

/**
 * THE TAGS AT THE EDGES OF A BOX. A tag at the very start or end of a box holds an icon (`<0/>Pick up where you left off`)
 * or wraps the whole sentence (`<0>Open the map</0>`). A person changing the words never needs to see it, so the editor
 * keeps it out of the box and puts it back, exactly as it was, around whatever they type. It takes as many edge tags as
 * it can while the tags left inside still open and close in a sound order, and none when the box has no words of its
 * own. Joining `before + middle + after` gives back the text it was handed.
 */
export function edgesOf(text: string): { before: string; middle: string; after: string } {
  const leads: string[] = [];
  for (let rest = text, m = LEAD_TAG.exec(rest); m; rest = rest.slice(m[0].length), m = LEAD_TAG.exec(rest)) leads.push(m[0]);
  const trails: string[] = [];
  const afterLeads = text.slice(leads.join("").length);
  for (let rest = afterLeads, m = TRAIL_TAG.exec(rest); m && m.index > 0; rest = rest.slice(0, m.index), m = TRAIL_TAG.exec(rest)) trails.unshift(m[0]);
  let best = { before: "", middle: text, after: "" };
  let taken = 0;
  for (let i = leads.length; i >= 0; i--) {
    for (let j = trails.length; j >= 0; j--) {
      if (i + j <= taken) continue;
      const before = leads.slice(0, i).join("");
      const after = trails.slice(trails.length - j).join("");
      const middle = text.slice(before.length, text.length - after.length);
      if (!WORD_CHAR.test(middle.replace(TAG, "").replace(/\{[A-Za-z0-9_$.]+\}/g, ""))) continue;
      const inner: string[] = [];
      const at = new RegExp(TAG.source, "g");
      for (let m = at.exec(middle); m; m = at.exec(middle)) inner.push(m[0]);
      if (!nests(inner)) continue;
      best = { before, middle, after };
      taken = i + j;
    }
  }
  return best;
}

/** A tag pair around one moving part and nothing else: `<0>{credits}</0>`. */
const WRAPPED_ARG = /<(\d+)>\{([A-Za-z0-9_$.]+)\}<\/\1>/g;

/**
 * A TAG THAT HOLDS ONLY A MOVING PART. An explained word or a link the app fills in (`Quests pay in <0>{credits}</0>`) is
 * one thing to a person: `{credits}`. The box shows it so, and `unwrapArgs` gives each back its tags exactly. A part
 * named twice, or written somewhere without its tags as well, is left as it is, so the way back is never a guess.
 */
export function wrapArgs(text: string): { shown: string; wraps: Array<{ name: string; tag: string }> } {
  const count = (name: string) => text.split(`{${name}}`).length - 1;
  const wraps: Array<{ name: string; tag: string }> = [];
  const shown = text.replace(WRAPPED_ARG, (whole, tag: string, name: string) => {
    if (count(name) !== 1 || wraps.some((w) => w.name === name)) return whole;
    wraps.push({ name, tag });
    return `{${name}}`;
  });
  return { shown, wraps };
}

/** The box's text with each moving part `wrapArgs` took the tags from given them back. A part the person removed stays removed. */
export function unwrapArgs(shown: string, wraps: ReadonlyArray<{ name: string; tag: string }>): string {
  let out = shown;
  for (const { name, tag } of wraps) {
    const at = out.indexOf(`{${name}}`);
    if (at < 0) continue;
    out = `${out.slice(0, at)}<${tag}>{${name}}</${tag}>${out.slice(at + name.length + 2)}`;
  }
  return out;
}

/** A tag pair around plain words, with no tag or bracket inside: `<0>Quest</0>`. */
const PLAIN_PAIR = /<(\d+)>([^<>[\]]*)<\/\1>/g;

/**
 * MARKS IN THE MIDDLE OF A SENTENCE, AS SQUARE BRACKETS (found on the live village, 7 Dec 2026: the quests page's first
 * sentence read `Take a <0>Quest</0>, do the work, turn it in.` in the box). Each tag pair around plain words shows as
 * the words in square brackets, `Take a [Quest], do the work`, and `unbracketTags` gives each pair its tag back, in order.
 * Only when every tag pair comes out this way and the sentence has no square bracket of its own: otherwise the sentence
 * keeps its marks as written, so the way back is never a guess. A lone mark (`<0/>`, an icon) is left as it is.
 */
export function bracketTags(text: string): { shown: string; tags: string[] } {
  if (/[[\]]/.test(text)) return { shown: text, tags: [] };
  const tags: string[] = [];
  const shown = text.replace(PLAIN_PAIR, (_whole, tag: string, inner: string) => {
    tags.push(tag);
    return `[${inner}]`;
  });
  if (/<\/?\d+>/.test(shown)) return { shown: text, tags: [] };
  return { shown, tags };
}

/** The box's text with each pair of square brackets given its tag back, in order; null when the pairs no longer match. */
export function unbracketTags(shown: string, tags: readonly string[]): string | null {
  if (tags.length === 0) return shown;
  let out = "";
  let k = 0;
  let open = false;
  for (const ch of shown) {
    if (ch === "[") {
      if (open || k >= tags.length) return null;
      out += `<${tags[k]}>`;
      open = true;
    } else if (ch === "]") {
      if (!open) return null;
      out += `</${tags[k]}>`;
      open = false;
      k++;
    } else out += ch;
  }
  return open || k !== tags.length ? null : out;
}

/**
 * The fixed parts a person still sees in the boxes once the edge tags are kept out (`edgesOf`): every `{name}`, and each
 * tag only when it is still written in some box.
 */
export function fixedInBoxes(fixed: readonly string[], boxes: readonly string[]): string[] {
  return fixed.filter((f) => {
    if (f.startsWith("{")) return true;
    const open = /^<(\d+)>…<\/\d+>$/.exec(f);
    return boxes.some((b) => b.includes(open ? `<${open[1]}>` : f));
  });
}
