/**
 * EDIT WORDS: THE ONE FILE THIS LANE LEANS ON (docs/EDIT_WORDS_SPEC.md, sections 4, 5.2, 8.1 and 8.2).
 *
 * Everything the screens in components/words/* need from the other lanes comes through here, and nothing else in this
 * folder imports from them. Two halves:
 *
 *   1. The server's routes (5.2), each wrapped once with the house's authenticated fetch (`gameFetch`). These are real.
 *   2. The functions lane 1 (shared/uiWords.ts, section 4) and lane 2 (client/src/i18n/villageWords.ts and
 *      wordsIndex.ts, sections 8.1 and 8.2) own. Until they merge, each has a STAND-IN here, marked
 *      `// STAND-IN until lane N merges: <what the real one does>`. The coordinator swaps the stand-ins for the real
 *      imports at compose, and this file is the only one that changes: delete the stand-in block, then
 *      `export { editable, toFields, fromFields, sameShape, plainText, WORDS_MAX } from "@shared/uiWords"` and
 *      `export type { ... } from "@shared/uiWords"`, and point `startWordsIndex`, `findWords`, `previewWords` and
 *      `showMyWords` at the browser layer (each stand-in says which function it becomes).
 */
import { gameFetch } from "@/lib/gameApi";
import { failureWords } from "@/lib/failureWords";

/* ------------------------------------------------------------------------------------------------------------------ *
 * The shapes (section 4 and 5.2)
 * ------------------------------------------------------------------------------------------------------------------ */

// STAND-IN until lane 1 merges: the types of shared/uiWords.ts, same names and same shapes.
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
export type WordsProblem =
  | "missing_fixed"
  | "extra_fixed"
  | "broken_tag"
  | "too_long"
  | "empty"
  | "unchanged"
  | "not_plain"
  | "wrong_branches";
export type CompiledCatalog = Record<string, Compiled>;

/** One change in the desk's lists (5.2). Never an email or an id of a person. */
export interface WordsRow {
  id: string;
  msgId: string;
  locale: string;
  state: string;
  wordsText: string | null;
  sourceText: string;
  pagePath: string;
  drafted: boolean;
  madeBy: { name: string } | null;
  madeAt: string;
  liveAt: string | null;
}

/** `GET /api/words-desk` (5.2). */
export interface WordsDesk {
  on: boolean;
  why?: string;
  canPublishNow: boolean;
  publishHour: number;
  timezone: string;
  nextPublishAt: string | null;
  waiting: WordsRow[];
  live: WordsRow[];
  lost: WordsRow[];
  history: WordsRow[];
  mine: Record<string, CompiledCatalog>;
}

/** `GET /api/words-desk/message/:id` (5.2): what the editor needs. */
export interface WordsMessage {
  id: string;
  source: Compiled;
  sourceText: string;
  context: string;
  screens: number;
  protected: boolean;
  why?: string;
  live: Record<string, Compiled | undefined>;
  waiting: Record<string, Compiled | undefined>;
}

export type Told<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string; status: number };

/* ------------------------------------------------------------------------------------------------------------------ *
 * The server's routes (5.2): real
 * ------------------------------------------------------------------------------------------------------------------ */

async function call<T>(
  path: string,
  init?: { method: "POST"; body: unknown }
): Promise<Told<T>> {
  try {
    const res = await gameFetch(
      path,
      init ? { method: init.method, body: JSON.stringify(init.body) } : {}
    );
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (res.ok) return { ok: true, data: body as T };
    const b = (body ?? {}) as { error?: unknown; code?: unknown };
    return {
      ok: false,
      status: res.status,
      code: typeof b.code === "string" ? b.code : "refused",
      error:
        typeof b.error === "string" && b.error
          ? b.error
          : failureWords(new Error("")),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: "no_answer",
      error: failureWords(err),
    };
  }
}

/** Ask the server whether this person may edit words, and for the desk. A 401 or 403 is a plain "no". */
export const getDesk = () => call<WordsDesk>("/api/words-desk");
export const getMessage = (id: string) =>
  call<WordsMessage>(`/api/words-desk/message/${encodeURIComponent(id)}`);
export const saveWords = (body: {
  id: string;
  locale: string;
  words: Compiled | null;
  pagePath: string;
}) => call<WordsRow>("/api/words-desk/save", { method: "POST", body });
export const undoChange = (changeId: string) =>
  call<unknown>("/api/words-desk/undo", { method: "POST", body: { changeId } });
export const yesChange = (changeId: string) =>
  call<unknown>("/api/words-desk/yes", { method: "POST", body: { changeId } });
export const dismissChange = (changeId: string) =>
  call<unknown>("/api/words-desk/dismiss", {
    method: "POST",
    body: { changeId },
  });
export const publishNow = () =>
  call<{ published: number }>("/api/words-desk/publish", {
    method: "POST",
    body: {},
  });

/* ------------------------------------------------------------------------------------------------------------------ *
 * Lane 2's browser layer (8.1 and 8.2)
 * ------------------------------------------------------------------------------------------------------------------ */

/** A message the page rendered, as the index records it (8.2). */
export interface WordsMatch {
  id: string;
  values: Record<string, unknown>;
  text: string;
}
export interface WordsFound {
  matches: WordsMatch[];
  text: string;
}

/** The index a demonstration (the screenshots script) can hand the stand-in; the real index fills itself. */
interface StandInEntry extends WordsMatch {
  /** Only the demonstration needs it: the text to find the element by. */
  find: string;
}
declare global {
  interface Window {
    __standInWords?: StandInEntry[];
  }
}

const fold = (s: string) => s.replace(/\s+/g, " ").trim();

let previewed: { id: string; el: Element; original: string } | null = null;

/**
 * Start recording which message each piece of text on the page is, and re-render the page once so the index is full.
 * Returns the stop function.
 *
 * STAND-IN until lane 2 merges: the real one calls `setWordsTap(fn)` (client/src/i18n/runtime.tsx) with the recorder from
 * client/src/i18n/wordsIndex.ts, re-renders the page once, and returns `() => setWordsTap(null)`. The stand-in has no
 * index to fill: `findWords` reads `window.__standInWords`, which only a test or the screenshots script sets.
 */
export function startWordsIndex(): () => void {
  return () => {};
}

/**
 * The message or messages the words under an element are (8.2), or null when none match.
 *
 * STAND-IN until lane 2 merges: the real one is `findWords` of client/src/i18n/wordsIndex.ts, which tries the element's
 * own text, then its nearest block's, against the index it recorded. The stand-in does the same against
 * `window.__standInWords`.
 */
export function findWords(el: Element): WordsFound | null {
  const index = window.__standInWords;
  if (!index || index.length === 0) return null;
  let node: Element | null = el;
  for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
    const text = fold(node.textContent ?? "");
    if (!text) continue;
    const matches = index
      .filter(e => fold(e.find) === text)
      .map(({ id, values, text: t }) => ({ id, values, text: t }));
    if (matches.length > 0) return { matches, text };
  }
  return null;
}

/**
 * Show one unsaved edit in place, for this person only; null takes it away (8.1).
 *
 * STAND-IN until lane 2 merges: the real one is `previewWords` of client/src/i18n/villageWords.ts, which lays the compiled
 * words over the active catalog and re-renders. The stand-in only changes the one element a demonstration pointed at,
 * so the screenshots show the page changing as someone types.
 */
export function previewWords(id: string, compiled: Compiled | null): void {
  if (previewed && (previewed.id !== id || compiled === null)) {
    if (previewed.el.isConnected) previewed.el.textContent = previewed.original;
    previewed = null;
  }
  const entry = window.__standInWords?.find(e => e.id === id);
  if (compiled === null || !entry) return;
  if (!previewed) {
    const want = fold(entry.find);
    const el = Array.from(document.body.querySelectorAll("*")).find(
      n => n.children.length === 0 && fold(n.textContent ?? "") === want
    );
    if (!el) return;
    previewed = { id, el, original: el.textContent ?? "" };
  }
  previewed.el.textContent = plainText(compiled);
}

/**
 * Lay the holder's own waiting and live words (`mine` of the desk) over the page (8.1).
 *
 * STAND-IN until lane 2 merges: the real one is `setMyWords` of client/src/i18n/villageWords.ts, called once for each
 * locale in `mine`. The stand-in does nothing.
 */
export function showMyWords(_mine: Record<string, CompiledCatalog>): void {}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Lane 1's shared rules (section 4)
 * ------------------------------------------------------------------------------------------------------------------ */

// STAND-IN until lane 1 merges: `WORDS_MAX` of shared/uiWords.ts, the longest one box may be.
export const WORDS_MAX = 2000;

const BRANCHING = new Set(["plural", "select", "selectordinal"]);
const isBranching = (
  p: unknown
): p is [string, string, Record<string, Compiled>] =>
  Array.isArray(p) &&
  p.length >= 3 &&
  typeof p[1] === "string" &&
  BRANCHING.has(p[1]);
const isPlain = (p: unknown): p is [string] =>
  Array.isArray(p) && p.length === 1 && typeof p[0] === "string";
const isTyped = (p: unknown): p is [string, string] =>
  Array.isArray(p) &&
  p.length >= 2 &&
  typeof p[0] === "string" &&
  typeof p[1] === "string" &&
  !BRANCHING.has(p[1]);

/** One run of compiled parts as the text a box shows: `{name}` for an argument, the text as it stands otherwise. */
function show(parts: ReadonlyArray<unknown>): string {
  return parts
    .map(p =>
      typeof p === "string"
        ? p
        : Array.isArray(p) && typeof p[0] === "string"
          ? `{${p[0]}}`
          : ""
    )
    .join("");
}

/** The branch keys of a branching part, in the order the source has them, without the plural's `offset`. */
const branchKeys = (p: [string, string, Record<string, Compiled>]) =>
  Object.keys(p[2]).filter(k => k !== "offset");

function parts(source: Compiled) {
  const at = source.findIndex(isBranching);
  const split =
    at < 0 ? null : (source[at] as [string, string, Record<string, Compiled>]);
  return {
    at,
    split,
    before: at < 0 ? source : source.slice(0, at),
    after: at < 0 ? [] : source.slice(at + 1),
  };
}

/**
 * Can this message be edited here, and if not, why (a stable code).
 *
 * STAND-IN until lane 1 merges: `editable` of shared/uiWords.ts. It reads the same rule: strings, plain and typed
 * arguments, and at most one level of plural, select or selectordinal whose branches hold only strings and arguments.
 */
export function editable(
  source: Compiled
):
  | { ok: true; shape: WordsShape }
  | { ok: false; why: "nested" | "format" | "empty" } {
  if (!Array.isArray(source)) return { ok: false, why: "format" };
  if (source.length === 0) return { ok: false, why: "empty" };
  let branching = 0;
  for (const p of source) {
    if (typeof p === "string" || isPlain(p) || isTyped(p)) continue;
    if (isBranching(p)) {
      branching++;
      if (branching > 1) return { ok: false, why: "nested" };
      for (const [k, b] of Object.entries(p[2])) {
        if (k === "offset") continue;
        if (!Array.isArray(b)) return { ok: false, why: "format" };
        if (!b.every(x => typeof x === "string" || isPlain(x)))
          return { ok: false, why: "nested" };
      }
      continue;
    }
    return { ok: false, why: "format" };
  }
  const fields = toFields(source, source);
  const fixed = new Set<string>();
  const scan = (s: string) => {
    for (const m of Array.from(s.matchAll(/\{[^{}]+\}|<\/?\d+\/?>/g)))
      fixed.add(m[0]);
  };
  for (const f of fields) scan(f.text);
  return { ok: true, shape: { fields, fixed: Array.from(fixed) } };
}

/**
 * The boxes for a message as it stands (the source, or an override of it).
 *
 * STAND-IN until lane 1 merges: `toFields` of shared/uiWords.ts. One box for a plain message; one box for each branch of
 * a plural (the whole sentence, with that branch in place).
 */
export function toFields(current: Compiled, source: Compiled): WordsField[] {
  const src = parts(source);
  if (!src.split) return [{ key: "text", label: "Words", text: show(current) }];
  const cur = parts(current);
  const cs = cur.split;
  return branchKeys(src.split).map(key => {
    const branch = (cs?.[2][key] ?? src.split![2][key] ?? []) as Compiled;
    const text = cs
      ? show(cur.before) + show(branch) + show(cur.after)
      : show(src.before) + show(branch) + show(src.after);
    return { key, label: key, text };
  });
}

/** The compiled parts for a box's text, keeping an argument's type from the source. */
function compile(
  text: string,
  types: Map<string, string | undefined>
): Compiled {
  const out: Array<string | unknown[]> = [];
  let run = "";
  const flush = () => {
    if (run) out.push(run);
    run = "";
  };
  for (let i = 0; i < text.length;) {
    const m = /^\{([^{}]+)\}/.exec(text.slice(i));
    if (m) {
      flush();
      const type = types.get(m[1]!);
      out.push(type ? [m[1]!, type] : [m[1]!]);
      i += m[0].length;
    } else {
      run += text[i]!;
      i++;
    }
  }
  flush();
  return out;
}

/** Every argument and its type, anywhere in a message. */
function argumentsOf(source: Compiled): Map<string, string | undefined> {
  const found = new Map<string, string | undefined>();
  const visit = (list: ReadonlyArray<unknown>) => {
    for (const p of list) {
      if (!Array.isArray(p) || typeof p[0] !== "string") continue;
      if (isBranching(p)) {
        if (!found.has(p[0])) found.set(p[0], undefined);
        for (const [k, b] of Object.entries(p[2]))
          if (k !== "offset" && Array.isArray(b)) visit(b);
      } else found.set(p[0], typeof p[1] === "string" ? p[1] : undefined);
    }
  };
  visit(source);
  return found;
}

const tagsIn = (s: string) => (s.match(/<\/?\d+\/?>/g) ?? []).slice().sort();
const argsIn = (s: string) =>
  Array.from(s.matchAll(/\{([^{}]+)\}/g)).map(m => m[1]!);

/**
 * The compiled override from edited boxes, or the first problem. Never throws.
 *
 * STAND-IN until lane 1 merges: `fromFields` of shared/uiWords.ts, with the same rules for the cases the stand-in
 * knows: every argument kept at least once and none added, every tag kept the same number of times, a plural keeps
 * exactly its branches, plain text only, and not longer than WORDS_MAX.
 */
export function fromFields(
  fields: WordsField[],
  source: Compiled
):
  | { ok: true; compiled: Compiled }
  | { ok: false; why: WordsProblem; field?: string; detail?: string } {
  try {
    const src = parts(source);
    const types = argumentsOf(source);
    const wantKeys = src.split ? branchKeys(src.split) : ["text"];
    if (
      fields.length !== wantKeys.length ||
      !wantKeys.every(k => fields.some(f => f.key === k))
    )
      return { ok: false, why: "wrong_branches" };
    const sourceBoxes = toFields(source, source);
    for (const f of fields) {
      // eslint-disable-next-line no-control-regex
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(f.text))
        return { ok: false, why: "not_plain", field: f.key };
      if (f.text.length > WORDS_MAX)
        return { ok: false, why: "too_long", field: f.key };
      if (f.text.trim() === "")
        return { ok: false, why: "empty", field: f.key };
      const sourceText = sourceBoxes.find(b => b.key === f.key)?.text ?? "";
      if (!/\n/.test(sourceText) && /\n/.test(f.text))
        return { ok: false, why: "not_plain", field: f.key };
      const used = argsIn(f.text);
      const want = Array.from(types.keys()).filter(
        n => argsIn(sourceText).includes(n) || !src.split
      );
      for (const name of want)
        if (!used.includes(name))
          return {
            ok: false,
            why: "missing_fixed",
            field: f.key,
            detail: `{${name}}`,
          };
      for (const name of used)
        if (!types.has(name))
          return {
            ok: false,
            why: "extra_fixed",
            field: f.key,
            detail: `{${name}}`,
          };
      const tags = tagsIn(f.text);
      const need = tagsIn(sourceText);
      if (tags.join("|") !== need.join("|"))
        return {
          ok: false,
          why: "broken_tag",
          field: f.key,
          detail:
            need.find((t, i) => tags[i] !== t) ??
            tags.find((t, i) => need[i] !== t),
        };
      const open = (f.text.match(/<\d+>/g) ?? []).length;
      const close = (f.text.match(/<\/\d+>/g) ?? []).length;
      if (open !== close) return { ok: false, why: "broken_tag", field: f.key };
    }
    let compiled: Compiled;
    if (src.split) {
      const [name, kind, original] = src.split;
      const branches: Record<string, unknown> = {};
      if ("offset" in original)
        branches.offset = (original as Record<string, unknown>).offset;
      for (const k of wantKeys)
        branches[k] = compile(fields.find(f => f.key === k)!.text, types);
      compiled = [[name, kind, branches]];
    } else compiled = compile(fields[0]!.text, types);
    if (JSON.stringify(compiled) === JSON.stringify(source))
      return { ok: false, why: "unchanged" };
    return { ok: true, compiled };
  } catch {
    return { ok: false, why: "not_plain" };
  }
}

/**
 * Is `candidate` a lawful override of `source`?
 *
 * STAND-IN until lane 1 merges: `sameShape` of shared/uiWords.ts. The server's check, which the client runs too.
 */
export function sameShape(
  candidate: unknown,
  source: Compiled
): { ok: true } | { ok: false; why: WordsProblem; detail?: string } {
  if (!Array.isArray(candidate)) return { ok: false, why: "not_plain" };
  const asked = editable(candidate as Compiled);
  if (!asked.ok) return { ok: false, why: "not_plain" };
  const r = fromFields(toFields(candidate as Compiled, source), source);
  if (r.ok || r.why === "unchanged") return { ok: true };
  return { ok: false, why: r.why, detail: r.detail };
}

/**
 * The words as a person would read them, for showing and for search.
 *
 * STAND-IN until lane 1 merges: `plainText` of shared/uiWords.ts. Tags are dropped; an argument shows its value when one
 * is given and `{name}` when not; a plural shows its `other` branch, or `one` when the count is 1.
 */
export function plainText(
  compiled: Compiled,
  values: Record<string, unknown> = {}
): string {
  const run = (list: ReadonlyArray<unknown>, count?: unknown): string =>
    list
      .map(p => {
        if (typeof p === "string")
          return p === "#" && count !== undefined ? String(count) : p;
        if (!Array.isArray(p) || typeof p[0] !== "string") return "";
        if (isBranching(p)) {
          const n = values[p[0]];
          const branch =
            p[2][n === 1 ? "one" : "other"] ??
            p[2].other ??
            Object.values(p[2]).find(Array.isArray) ??
            [];
          return run(branch as Compiled, n);
        }
        return p[0] in values ? String(values[p[0]]) : `{${p[0]}}`;
      })
      .join("");
  return run(compiled).replace(/<\/?\d+\/?>/g, "");
}
