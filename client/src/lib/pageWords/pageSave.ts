/**
 * ONE PIECE OF PAGE WORDS, WRITTEN INTO ITS PAGE'S DOCUMENT (design LIBRARY.md 2.5, step 3). PURE.
 *
 * The save is the Pages editor's own: the whole `page-<id>` document goes to `PUT /api/admin/content/page-<id>` with the
 * fingerprint of the words it was opened on (`x-content-was`), so a save over words that moved since is refused (409).
 * Only the one key changes; everything else in the document is handed back exactly as it was read.
 *
 * "Put back" uses the editor's own meaning of back (PagesEditor's Reset): the field's key is dropped, so the box
 * follows the platform's words again. For a list cell, back is the whole list's default, as the editor's list Reset is.
 */
import { resolvePageRaw } from "@shared/pageContent/resolve";
import type { PageSpec } from "@shared/pageContent/types";
import type { WordPlace } from "./wordIndex";

type Doc = Record<string, any>;

const isObject = (v: unknown): v is Doc => v !== null && typeof v === "object" && !Array.isArray(v);

/** One key of one section set (or dropped, with `undefined`), the section dropped when it holds nothing. */
function writeKey(doc: Doc, sectionId: string, key: string, value: unknown): Doc {
  const own: Doc = isObject(doc[sectionId]) ? { ...doc[sectionId] } : {};
  if (value === undefined) delete own[key];
  else own[key] = value;
  const next: Doc = { ...doc };
  if (Object.keys(own).length) next[sectionId] = own;
  else delete next[sectionId];
  return next;
}

/** The document with this piece of words set to `value`. */
export function withWords(spec: PageSpec, stored: Doc, at: WordPlace, value: string): Doc {
  if (!at.list) return writeKey(stored, at.sectionId, at.key, value);
  // A list cell: the list as the page draws it now, with this one cell changed (the editor's own list write).
  const rows = (resolvePageRaw(spec, stored)[at.sectionId]?.lists[at.list.key] ?? []).map((r) => ({ ...r }));
  if (!rows[at.list.index]) return stored;
  rows[at.list.index] = { ...rows[at.list.index], [at.key]: value };
  return writeKey(stored, at.sectionId, at.list.key, rows);
}

/** The document with the platform's words back: the field's key dropped, or for a list cell the whole list's. */
export function withPlatformWords(stored: Doc, at: WordPlace): Doc {
  return writeKey(stored, at.sectionId, at.list ? at.list.key : at.key, undefined);
}

/** What the page says at this place for a document, `{words}` unfilled. */
export function wordsAt(spec: PageSpec, doc: Doc, at: WordPlace): string {
  const section = resolvePageRaw(spec, doc)[at.sectionId];
  if (!section) return "";
  return at.list ? (section.lists[at.list.key]?.[at.list.index]?.[at.key] ?? "") : (section.fields[at.key] ?? "");
}

/**
 * What a blank box means, decided at save, as the Pages editor decides it (PagesEditor.tsx `withoutBlanks`): a required
 * box left blank goes back to following the platform's words, an optional one is a real "none".
 */
export function withoutBlanks(spec: PageSpec, doc: Doc): Doc {
  const out: Doc = {};
  for (const section of spec.sections) {
    const own = doc[section.id];
    if (!isObject(own)) continue;
    const next: Doc = { ...own };
    for (const field of section.fields) {
      if (!field.optional && typeof next[field.key] === "string" && next[field.key].trim() === "") delete next[field.key];
    }
    if (Object.keys(next).length) out[section.id] = next;
  }
  return out;
}
