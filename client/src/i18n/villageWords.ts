import { i18n } from "@lingui/core";
import type { CompiledCatalog } from "./i18n";

/**
 * THE VILLAGE'S OWN WORDS, laid over the app (docs/EDIT_WORDS_SPEC.md, section 8.1).
 *
 * Lingui 6 looks a message up as `messages[id] || descriptor.message`, so a message loaded for an id
 * beats the English built into the page. This file puts the village's changes into that same set, in
 * this order, lowest first:
 *   1. the English built into the page (the descriptor, or a moved part)
 *   2. the active language's catalog
 *   3. the village's English changes, only for ids the active catalog does NOT translate
 *   4. the village's changes for the active language
 *   5. the holder's waiting changes (a person who may edit words sees their own future)
 *   6. the unsaved preview
 * `activateLocale` and `registerEnglish` (i18n.ts) call `layVillageWords()` at their end, so the
 * layers are on top again after every activation. A village with no changes holds no layer and the
 * whole file is a loop over nothing: no request, no re-render.
 *
 * It is in the first chunk, so it stays small: no ICU, nothing from the screens. The holder's read
 * loads what it needs lazily.
 */

/** The mirror of `Compiled` in shared/uiWords.ts, which another lane owns. */
type Compiled = ReadonlyArray<string | ReadonlyArray<unknown>>;
type Layer = Record<string, Compiled>;

/** What i18n.ts hands over once, so this file never imports its values (that import would be a cycle). */
interface Base {
  /** The active language's catalog, as `activateLocale` was given it. */
  catalog: () => CompiledCatalog;
  /** The English the build moved out of the chunks, kept for the life of the page. */
  english: CompiledCatalog;
}

const SOURCE = "en";
const ID = /^[A-Za-z0-9_-]{1,16}$/;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

let base: Base = { catalog: () => ({}), english: {} };
const village: Record<string, Layer> = {};
const mine: Record<string, Layer> = {};
const preview: Layer = {};
/** The ids this file has written over the loaded set, so the next lay can put each one back first. */
const laid = new Set<string>();

export function bindWordsBase(next: Base): void {
  base = next;
}

/** Only an array under an id the catalog could have made: an answer from a server is not trusted to be either. */
function clean(messages: CompiledCatalog): Layer {
  const out: Layer = Object.create(null);
  for (const id of Object.keys(messages ?? {})) {
    const compiled = messages[id];
    if (ID.test(id) && Array.isArray(compiled)) out[id] = compiled as Compiled;
  }
  return out;
}

/** Remember the published changes for a language (replacing what was held for it) and lay them. */
export function setVillageWords(locale: string, messages: CompiledCatalog): void {
  village[locale] = clean(messages);
  layVillageWords();
}

/** Remember the holder's waiting changes for a language (replacing what was held for it) and lay them. */
export function setMyWords(locale: string, messages: CompiledCatalog): void {
  mine[locale] = clean(messages);
  layVillageWords();
}

/** One unsaved edit, shown over everything for this person; `null` takes it away. */
export function previewWords(id: string, compiled: Compiled | null): void {
  if (compiled && ID.test(id) && Array.isArray(compiled)) preview[id] = compiled;
  else delete preview[id];
  layVillageWords();
}

/**
 * Put every layer over the active language's loaded set, from the bottom. Idempotent. It tells the
 * page (the event a language change fires) only when it moved a word.
 */
export function layVillageWords(): void {
  const locale = i18n.locale;
  const messages = i18n.messages as Record<string, unknown>;
  const catalog = base.catalog();
  let moved = laid.size > 0;
  for (const id of laid) {
    const under = has(catalog, id) ? catalog[id] : base.english[id];
    if (under === undefined) delete messages[id];
    else messages[id] = under;
  }
  laid.clear();
  const put = (layer: Layer | undefined, onlyUntranslated: boolean) => {
    if (!layer) return;
    for (const id of Object.keys(layer)) {
      if (onlyUntranslated && has(catalog, id)) continue;
      messages[id] = layer[id];
      laid.add(id);
      moved = true;
    }
  };
  if (locale !== SOURCE) {
    put(village[SOURCE], true);
    put(village[locale], false);
    put(mine[SOURCE], true);
    put(mine[locale], false);
  } else {
    put(village[SOURCE], false);
    put(mine[SOURCE], false);
  }
  put(preview, false);
  if (moved) i18n.load(locale, {});
  // A language switched to after boot has its own published words to fetch (once per switch).
  if (locale !== askedFor) {
    askedFor = locale;
    fetchWords(SOURCE);
    fetchWords(locale);
  }
}

/** What the config says each language's published version is; null or absent means nothing is published. */
type Versions = Record<string, string | null | undefined>;
let versions: Versions = {};
/** The version of each language already asked for, so one version is fetched once. */
const asked = new Map<string, string>();
let askedFor = "";

function fetchWords(locale: string): void {
  const version = versions[locale];
  if (!version || asked.get(locale) === version) return;
  asked.set(locale, version);
  fetch(`/api/words/${encodeURIComponent(locale)}?v=${encodeURIComponent(version)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((body: { messages?: unknown } | null) => {
      const messages = body?.messages;
      if (messages && typeof messages === "object") setVillageWords(locale, messages as CompiledCatalog);
      else asked.delete(locale);
    })
    // A failed read leaves the platform's words, and is asked again the next time the language is switched to.
    .catch(() => asked.delete(locale));
}

/**
 * Boot: `wordsVersion` from GET /api/game/config. Fetches the English changes and the active language's, and
 * only for a language that has a version. A village with no changes (null, absent) makes no request.
 */
export function loadVillageWords(wordsVersion: Versions | null | undefined): void {
  versions = wordsVersion ?? {};
  askedFor = i18n.locale;
  // A language that no longer has a version has no published change: forget it, so it is asked for if one comes back.
  for (const locale of [...asked.keys()]) {
    if (versions[locale]) continue;
    asked.delete(locale);
    setVillageWords(locale, {});
  }
  fetchWords(SOURCE);
  fetchWords(i18n.locale);
}

/**
 * The holder's waiting changes, read once after sign-in from GET /api/words-desk (`mine`). Asked only of a person
 * the server says holds `story.tell`; everyone else makes no request. Its code loads lazily, so the first page
 * does not carry it. A failed read changes nothing.
 */
export async function loadMyWords(): Promise<void> {
  try {
    const { heldCapabilities } = await import("@/lib/myCapabilities");
    const held = await heldCapabilities();
    if (!held?.has("story.tell")) return clearMyWords();
    const { gameFetch } = await import("@/lib/gameApi");
    const r = await gameFetch("/api/words-desk");
    if (!r.ok) return;
    const body = (await r.json()) as { mine?: Record<string, CompiledCatalog> } | null;
    const next = body?.mine && typeof body.mine === "object" ? body.mine : {};
    for (const locale of new Set([...Object.keys(mine), ...Object.keys(next)])) setMyWords(locale, next[locale] ?? {});
  } catch {
    // The holder keeps what they had; the page reads as the platform's words and the village's.
  }
}

/** Forget the holder's waiting changes (signed out, or a person who no longer holds the power). */
export function clearMyWords(): void {
  for (const locale of Object.keys(mine)) delete mine[locale];
  layVillageWords();
}
