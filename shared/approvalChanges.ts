/**
 * WHAT A PROPOSAL CHANGES, IN PLAIN WORDS (6B item 9; the lead, 1 Dec 2026, on a Fire Approvals card for a page-words
 * change whose "Now" and "If you approve" showed the raw block: "we need these cards to say plainly and clearly what's
 * changing").
 *
 * A card shows only what changes, field by field, with the unchanged parts left out, so raw JSON never reaches a
 * person. A long list says how many of its rows changed and names them.
 *
 *   pageChanges     a Pages block, read through its page spec: section and field labels as Admin, Pages names them,
 *                   and a list row named by its title (`The Community Advisory Council's heading`)
 *   plainChanges    any other value: a block no spec claims, read leaf by leaf with its keys as the names
 *   rebasePage /    "FILE AGAIN ON TODAY'S WORDS" (the lead: "this card wouldn't let me accept it since words changed,
 *   rebasePlain     so we may need to regenerate the changes it was wanting to make"): the same intended edits, the
 *                   difference between what it was filed against and what it proposed, carried onto the block as it
 *                   stands today. Nothing here writes: the result is filed as a new proposal, which a person reads
 *                   and approves like any other.
 *
 * Pure: no React, no I/O. The words are data the card phrases (client/src/components/approvals/ApprovalChanges.tsx).
 */
import type { ListSpec, PageSpec } from "./pageContent/types";
import { resolvePageRaw } from "./pageContent/resolve";

/** One thing that changes. `where` names the place on the page, `field` the thing in it. */
export type PlainChange =
  | { kind: "field"; where: string; field: string; from: string; to: string }
  | { kind: "added"; where: string; name: string }
  | { kind: "removed"; where: string; name: string }
  /** A list where many rows changed: how many, and their names. */
  | { kind: "rows"; where: string; count: number; names: string[] }
  | { kind: "shown"; where: string }
  | { kind: "hidden"; where: string };

/** How many changed rows in one list are said one by one before the list is said as a count with names. */
export const ROWS_ONE_BY_ONE = 5;
/** How many changes a card says before it says how many more there are. */
export const CHANGES_SHOWN = 24;
/** How many names a long list's count carries. */
const NAMES_SHOWN = 8;
const VALUE_MAX = 400;

export interface PlainChanges {
  changes: PlainChange[];
  /** How many more there are past `CHANGES_SHOWN`. */
  more: number;
}

type Doc = Record<string, unknown>;
const isObject = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);
const clipValue = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > VALUE_MAX ? `${one.slice(0, VALUE_MAX)}...` : one;
};
const capped = (all: PlainChange[]): PlainChanges => ({ changes: all.slice(0, CHANGES_SHOWN), more: Math.max(0, all.length - CHANGES_SHOWN) });

type Row = Readonly<Record<string, string>> & { id?: string };

/** A list row's name: its title field, or its place in the list when that is blank. */
function rowName(list: ListSpec, row: Row, index: number): string {
  const title = String(row[list.titleKey] ?? "").trim();
  return title || `${list.itemLabel} ${index + 1}`;
}

/**
 * Pair a list's rows before and after. Fixed rows pair by id. Free rows pair by title first, then whatever is left
 * pairs with a row it still shares another word with (a row whose title changed), and the rest were added or removed.
 */
function pairRows(list: ListSpec, before: readonly Row[], after: readonly Row[]): { pairs: Array<[number, number]>; added: number[]; removed: number[] } {
  if (list.fixed) {
    const pairs: Array<[number, number]> = [];
    before.forEach((row, i) => {
      const j = after.findIndex((r) => r.id === row.id);
      if (j >= 0) pairs.push([i, j]);
    });
    return { pairs, added: [], removed: [] };
  }
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const pairs: Array<[number, number]> = [];
  before.forEach((row, i) => {
    const title = String(row[list.titleKey] ?? "").trim();
    if (!title) return;
    const j = after.findIndex((r, k) => !usedB.has(k) && String(r[list.titleKey] ?? "").trim() === title);
    if (j >= 0) {
      pairs.push([i, j]);
      usedA.add(i);
      usedB.add(j);
    }
  });
  // A row whose title changed still shares another of its words with what it was; a row that shares nothing was
  // removed, and the other added, which is what the card says.
  const shares = (x: Row, y: Row) => list.fields.some((f) => f.key !== list.titleKey && String(x[f.key] ?? "").trim() !== "" && x[f.key] === y[f.key]);
  for (const i of before.map((_, k) => k).filter((k) => !usedA.has(k))) {
    const j = after.findIndex((r, k) => !usedB.has(k) && shares(before[i], r));
    if (j < 0) continue;
    pairs.push([i, j]);
    usedA.add(i);
    usedB.add(j);
  }
  return { pairs, added: after.map((_, k) => k).filter((k) => !usedB.has(k)), removed: before.map((_, k) => k).filter((k) => !usedA.has(k)) };
}

/** What a Pages block changes, read through its page's spec. `before` and `after` are the stored blocks. */
export function pageChanges(spec: PageSpec, before: unknown, after: unknown): PlainChanges {
  const a = resolvePageRaw(spec, before);
  const b = resolvePageRaw(spec, after);
  const out: PlainChange[] = [];
  for (const section of spec.sections) {
    const was = a[section.id];
    const now = b[section.id];
    if (was.hidden !== now.hidden) out.push({ kind: now.hidden ? "hidden" : "shown", where: section.label });
    for (const field of section.fields) {
      const from = was.fields[field.key] ?? "";
      const to = now.fields[field.key] ?? "";
      if (from !== to) out.push({ kind: "field", where: section.label, field: field.label, from: clipValue(from), to: clipValue(to) });
    }
    for (const list of section.lists ?? []) {
      const rowsA = was.lists[list.key] ?? [];
      const rowsB = now.lists[list.key] ?? [];
      const { pairs, added, removed } = pairRows(list, rowsA, rowsB);
      const listChanges: PlainChange[] = [];
      const touched: string[] = [];
      for (const [i, j] of pairs) {
        const name = rowName(list, rowsA[i], i);
        let any = false;
        for (const field of list.fields) {
          const from = rowsA[i][field.key] ?? "";
          const to = rowsB[j][field.key] ?? "";
          if (from === to) continue;
          any = true;
          listChanges.push({ kind: "field", where: name, field: field.label, from: clipValue(from), to: clipValue(to) });
        }
        if (any) touched.push(name);
      }
      for (const j of added) {
        const name = rowName(list, rowsB[j], j);
        listChanges.push({ kind: "added", where: list.label, name });
        touched.push(name);
      }
      for (const i of removed) {
        const name = rowName(list, rowsA[i], i);
        listChanges.push({ kind: "removed", where: list.label, name });
        touched.push(name);
      }
      if (touched.length > ROWS_ONE_BY_ONE) out.push({ kind: "rows", where: list.label, count: touched.length, names: touched.slice(0, NAMES_SHOWN) });
      else out.push(...listChanges);
    }
  }
  return capped(out);
}

// ── Any other value ──────────────────────────────────────────────────────────

/** A key as words: `heroTitle` reads "hero title", `cta_label` reads "cta label". */
export function keyWords(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
}

const leafText = (v: unknown): string => (v === undefined || v === null ? "" : typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");

/** Every leaf of a value as [path, text]. An array's items are named by their place, from 1. */
function leaves(v: unknown, path: string[] = [], out: Array<[string[], string]> = []): Array<[string[], string]> {
  if (Array.isArray(v)) v.forEach((x, i) => leaves(x, [...path, String(i + 1)], out));
  else if (isObject(v)) for (const [k, x] of Object.entries(v)) leaves(x, [...path, keyWords(k)], out);
  else out.push([path, leafText(v)]);
  return out;
}

/** What any value changes, leaf by leaf, for a block no page spec claims. Keys are the names. */
export function plainChanges(before: unknown, after: unknown): PlainChanges {
  const a = new Map(leaves(before).map(([p, t]) => [p.join(" > "), { p, t }]));
  const b = new Map(leaves(after).map(([p, t]) => [p.join(" > "), { p, t }]));
  const out: PlainChange[] = [];
  const keys = [...Array.from(a.keys()), ...Array.from(b.keys()).filter((k) => !a.has(k))];
  for (const key of keys) {
    const from = a.get(key)?.t ?? "";
    const to = b.get(key)?.t ?? "";
    if (from === to) continue;
    const p = (a.get(key) ?? b.get(key))!.p;
    const where = p.length > 1 ? p.slice(0, -1).join(", ") : "";
    out.push({ kind: "field", where, field: p[p.length - 1] ?? "", from: clipValue(from), to: clipValue(to) });
  }
  return capped(out);
}

// ── File again on today's words ──────────────────────────────────────────────

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

/**
 * The same intended edits on today's block: every field the proposal changed (from what it was filed against to what
 * it proposed) is set on today's words; a row it added is added, a row it removed is removed. Anything it did not
 * change stays as today has it. Where today and the proposal both changed one field, the proposal's words are what
 * gets filed, and the card says so plainly before anything is filed.
 */
export function rebasePage(spec: PageSpec, filedAgainst: unknown, proposed: unknown, today: unknown): Doc {
  const a = resolvePageRaw(spec, filedAgainst);
  const b = resolvePageRaw(spec, proposed);
  const t = resolvePageRaw(spec, today);
  const out: Doc = isObject(today) ? clone(today) : {};
  for (const section of spec.sections) {
    const own: Doc = isObject(out[section.id]) ? (out[section.id] as Doc) : {};
    let touched = false;
    if (a[section.id].hidden !== b[section.id].hidden) {
      own.hidden = b[section.id].hidden;
      touched = true;
    }
    for (const field of section.fields) {
      if (a[section.id].fields[field.key] !== b[section.id].fields[field.key]) {
        own[field.key] = b[section.id].fields[field.key];
        touched = true;
      }
    }
    for (const list of section.lists ?? []) {
      const rowsA = a[section.id].lists[list.key] ?? [];
      const rowsB = b[section.id].lists[list.key] ?? [];
      const { pairs, added, removed } = pairRows(list, rowsA, rowsB);
      const changed = pairs.filter(([i, j]) => list.fields.some((f) => (rowsA[i][f.key] ?? "") !== (rowsB[j][f.key] ?? "")));
      if (!changed.length && !added.length && !removed.length) continue;
      // Today's rows as the base, each one found by what the proposal's own row was called.
      const rows: Record<string, string>[] = (t[section.id].lists[list.key] ?? []).map((r) => ({ ...r }));
      const find = (row: Row) =>
        list.fixed ? rows.findIndex((r) => r.id === row.id) : rows.findIndex((r) => String(r[list.titleKey] ?? "").trim() === String(row[list.titleKey] ?? "").trim());
      for (const [i, j] of changed) {
        const k = find(rowsA[i]);
        if (k < 0) continue;
        for (const f of list.fields) if ((rowsA[i][f.key] ?? "") !== (rowsB[j][f.key] ?? "")) rows[k][f.key] = rowsB[j][f.key] ?? "";
      }
      const gone = new Set(removed.map((i) => find(rowsA[i])).filter((k) => k >= 0));
      const kept = rows.filter((_, k) => !gone.has(k));
      for (const j of added) kept.push({ ...rowsB[j] });
      own[list.key] = list.fixed ? kept : kept.map(({ id: _id, ...rest }) => rest);
      touched = true;
    }
    if (touched) out[section.id] = own;
  }
  return out;
}

/** The same, for a block no spec claims: every leaf the proposal changed is set on today's value. */
export function rebasePlain(filedAgainst: unknown, proposed: unknown, today: unknown): unknown {
  const a = new Map(leaves(filedAgainst, []).map(([p, t]) => [p.join("\u0000"), t]));
  const out = clone(today);
  const set = (root: unknown, path: (string | number)[], value: unknown): unknown => {
    if (!path.length) return value;
    const [head, ...rest] = path;
    const base = (typeof head === "number" ? (Array.isArray(root) ? root : []) : isObject(root) ? root : {}) as Record<string | number, unknown>;
    base[head] = set(base[head], rest, value);
    return base;
  };
  // Walk the proposed value with its real keys (not the words), so the result is the block's own shape.
  const walk = (v: unknown, raw: (string | number)[], words: string[]): void => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...raw, i], [...words, String(i + 1)]));
    else if (isObject(v)) for (const [k, x] of Object.entries(v)) walk(x, [...raw, k], [...words, keyWords(k)]);
    else if (a.get(words.join("\u0000")) !== leafText(v)) root = set(root, raw, v);
  };
  let root: unknown = out;
  walk(proposed, [], []);
  return root;
}
