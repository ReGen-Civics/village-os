/**
 * EVERY PIECE OF THE VILLAGE'S PAGE WORDS, AS ENTRIES FIND CAN SEARCH (design LIBRARY.md 2.4 and 5.2, step 3). PURE.
 *
 * Built from the same page specs the Pages editor is built from (`PAGE_SPECS`, and the pages only the server keeps the
 * spec for, read through `GET /api/admin/page-specs/kept`), and the one stored `content` document
 * (`GET /api/admin/content`). So a field added to a spec is findable the day it exists, and nothing here is typed by
 * hand. One entry per field, and one per cell of every list row.
 *
 * Only the page words today (step 3). Nouns, notices, the menu, the documents and the rest join in step 4, each as its
 * own `kind`.
 */
import { resolvePageRaw } from "@shared/pageContent/resolve";
import { pageSectionKey, type FieldSpec, type PageSpec } from "@shared/pageContent/types";

type Doc = Record<string, unknown>;

const isObject = (v: unknown): v is Doc => v !== null && typeof v === "object" && !Array.isArray(v);

/** Where an entry's words are kept: a field of a section, or one cell of one list row. */
export interface WordPlace {
  pageId: string;
  sectionId: string;
  /** The field's key, or the list cell's field key. */
  key: string;
  /** Set for a list cell: the list's key and the row's position. */
  list?: { key: string; index: number };
}

export interface WordEntry {
  /** Stable across reads: `page:<page>:<section>:<field>` or `page:<page>:<section>:<list>:<row>:<field>`. */
  id: string;
  kind: "page";
  at: WordPlace;
  pageLabel: string;
  /** The page's address, for "See it on the page". */
  path: string;
  sectionLabel: string;
  /** Where a visitor meets the section, in the spec's own words. */
  shows: string;
  field: FieldSpec;
  /** For a list cell: the list's name, the row's name ("Persona 2: Ada"). */
  listLabel?: string;
  rowLabel?: string;
  /** The platform's words, `{words}` unfilled. Empty for a row the platform has no default for. */
  platform: string;
  /** What the page says now, `{words}` unfilled: the village's own where it has them, else the platform's. */
  now: string;
  /** True when the village has its own words here (the field is stored, or the whole list is). */
  own: boolean;
  /** The section is switched off on its page, so nobody reads these words now. */
  hidden: boolean;
}

export function entryId(at: WordPlace): string {
  return at.list ? `page:${at.pageId}:${at.sectionId}:${at.list.key}:${at.list.index}:${at.key}` : `page:${at.pageId}:${at.sectionId}:${at.key}`;
}

/** The stored section of one page, or an empty one: an unwritten page is `{}`, never a failure (C10). */
export function storedPage(content: Doc | null | undefined, spec: Pick<PageSpec, "id">): Doc {
  const own = content?.[pageSectionKey(spec)];
  return isObject(own) ? own : {};
}

/** Every field and list cell of one page. */
export function pageEntries(spec: PageSpec, stored: Doc): WordEntry[] {
  const resolved = resolvePageRaw(spec, stored);
  const out: WordEntry[] = [];
  for (const section of spec.sections) {
    const own = isObject(stored[section.id]) ? (stored[section.id] as Doc) : {};
    const now = resolved[section.id];
    const base = { kind: "page" as const, pageLabel: spec.label, path: spec.path, sectionLabel: section.label, shows: section.shows, hidden: !!now?.hidden };
    for (const field of section.fields) {
      const at: WordPlace = { pageId: spec.id, sectionId: section.id, key: field.key };
      out.push({ ...base, id: entryId(at), at, field, platform: field.default, now: now?.fields[field.key] ?? field.default, own: typeof own[field.key] === "string" });
    }
    for (const list of section.lists ?? []) {
      const rows = now?.lists[list.key] ?? [];
      const listOwn = Array.isArray(own[list.key]);
      rows.forEach((row, index) => {
        const title = row[list.titleKey];
        const rowLabel = title ? `${list.itemLabel} ${index + 1}: ${title}` : `${list.itemLabel} ${index + 1}`;
        for (const field of list.fields) {
          const at: WordPlace = { pageId: spec.id, sectionId: section.id, key: field.key, list: { key: list.key, index } };
          out.push({ ...base, id: entryId(at), at, field, listLabel: list.label, rowLabel, platform: list.default[index]?.[field.key] ?? "", now: row[field.key] ?? "", own: listOwn });
        }
      });
    }
  }
  return out;
}

/** Every page's entries, in the specs' own order. */
export function buildPageIndex(specs: readonly PageSpec[], content: Doc | null | undefined): WordEntry[] {
  return specs.flatMap((spec) => pageEntries(spec, storedPage(content, spec)));
}

/** How many page words are the village's own. A count of words, never of people. */
export function ownCount(entries: readonly WordEntry[]): number {
  return entries.filter((e) => e.own).length;
}
