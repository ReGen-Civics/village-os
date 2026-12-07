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

const SOURCE = "en";
const ID = /^[\w-]{1,16}$/;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** What i18n.ts keeps current, so this file never imports its values (that import would be a cycle). */
export const wordsBase: {
  /** The active language's catalog, as `activateLocale` was given it. */
  catalog: CompiledCatalog;
  /** The English the build moved out of the chunks, kept for the life of the page. */
  english: CompiledCatalog;
} = { catalog: {}, english: {} };

const village: Record<string, Layer> = {};
const mine: Record<string, Layer> = {};
const preview: Layer = {};
/** The ids this file has written over the loaded set, so the next lay can put each one back first. */
const laid = new Set<string>();

/**
 * Only an array under an id the catalog could have made: an answer from a server is not trusted to be either. The layers are
 * plain objects read by their own keys, so a key named "__proto__" sets a prototype nobody reads and never reaches the loaded set.
 */
function clean(messages: CompiledCatalog): Layer {
  const out: Layer = {};
  Object.keys(messages ?? {}).forEach((id) => {
    if (ID.test(id) && Array.isArray(messages[id])) out[id] = messages[id] as Compiled;
  });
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

/** Forget the holder's waiting changes (signed out, or a person who no longer holds the power). */
export function clearMyWords(): void {
  Object.keys(mine).forEach((locale) => delete mine[locale]);
  layVillageWords();
}

/** One unsaved edit, shown over everything for this person; `null` takes it away. */
export function previewWords(id: string, compiled: Compiled | null): void {
  // For a moment after the brake, an unsaved change is not shown again (a loop that shows it on every draw would
  // otherwise start again at once); the words are still in the editor and save as usual.
  if (compiled && Date.now() < brakedUntil) return;
  const next = compiled && ID.test(id) && Array.isArray(compiled) ? compiled : undefined;
  // The same words again (the editor drew once more) change nothing, so they draw nothing.
  if (sameWords(preview[id], next)) return;
  if (next) preview[id] = next;
  else delete preview[id];
  layVillageWords();
}

const sameWords = (a: Compiled | undefined, b: Compiled | undefined): boolean =>
  a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));

/**
 * THE BRAKE. A page that keeps asking to be drawn again while an unsaved change is shown would freeze the tab, and every
 * tab of the village with it (they share one process). That happened on the live village on 7 Dec 2026, on a page the
 * test village could not reproduce. More than `BRAKE_DRAWS` redraws from here inside `BRAKE_MS`, far past what a person
 * typing makes, takes the unsaved change off the page for `BRAKE_HOLD_MS`, so the page settles and the editor stays
 * open, and says so in the console with where the calls came from.
 */
const BRAKE_DRAWS = 200;
const BRAKE_MS = 1000;
const BRAKE_HOLD_MS = 3000;
let draws: number[] = [];
let brakedUntil = 0;
function braked(): boolean {
  const now = Date.now();
  if (Object.keys(preview).length === 0) return false;
  draws = draws.filter((at) => now - at < BRAKE_MS);
  draws.push(now);
  if (draws.length <= BRAKE_DRAWS) return false;
  draws = [];
  brakedUntil = now + BRAKE_HOLD_MS;
  Object.keys(preview).forEach((id) => delete preview[id]);
  console.error("Edit words: the page kept drawing itself again while an unsaved change was shown, so the change was taken off the page.", new Error().stack);
  return true;
}

/**
 * Put every layer over the active language's loaded set, from the bottom. Idempotent. It tells the
 * page (the event a language change fires) only when it moved a word.
 */
export function layVillageWords(): void {
  const locale = i18n.locale;
  const messages = i18n.messages as Record<string, unknown>;
  const { catalog, english } = wordsBase;
  // What each id read before this lay, so the page is told only when a word really moved. Before 7 Dec 2026 any lay
  // with something already laid told the page, so every call (a desk read, a part of moved English arriving) drew the
  // whole page again while a change was shown.
  const before = new Map<string, unknown>();
  laid.forEach((id) => {
    before.set(id, messages[id]);
    const under = has(catalog, id) ? catalog[id] : english[id];
    if (under === undefined) delete messages[id];
    else messages[id] = under;
  });
  laid.clear();
  // Lowest first. The `true` layers are English under another language: only for ids its catalog does not translate.
  const layers: Array<[Layer | undefined, boolean]> = [
    [village[SOURCE], locale !== SOURCE],
    [village[locale], false],
    [mine[SOURCE], locale !== SOURCE],
    [mine[locale], false],
    [preview, false],
  ];
  layers.forEach(([layer, untranslated]) => {
    Object.keys(layer ?? {}).forEach((id) => {
      if (untranslated && has(catalog, id)) return;
      if (!before.has(id)) before.set(id, messages[id]);
      messages[id] = layer![id];
      laid.add(id);
    });
  });
  let moved = false;
  before.forEach((was, id) => {
    if (messages[id] !== was) moved = true;
  });
  if (moved) {
    if (braked()) return layVillageWords();
    i18n.load(locale, {});
  }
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
const asked: Record<string, string | undefined> = {};
let askedFor = "";

function fetchWords(locale: string): void {
  const version = versions[locale];
  if (!version || asked[locale] === version) return;
  asked[locale] = version;
  fetch(`/api/words/${locale}?v=${encodeURIComponent(version)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((body: { messages?: unknown } | null) => {
      if (typeof body?.messages === "object" && body.messages) setVillageWords(locale, body.messages as CompiledCatalog);
      else asked[locale] = undefined;
    })
    // A failed read leaves the platform's words, and is asked again the next time the language is switched to.
    .catch(() => (asked[locale] = undefined));
}

/**
 * Boot: `wordsVersion` from GET /api/game/config. Fetches the English changes and the active language's, and
 * only for a language that has a version. A village with no changes (null, absent) makes no request.
 */
export function loadVillageWords(wordsVersion: Versions | null | undefined): void {
  versions = wordsVersion ?? {};
  askedFor = i18n.locale;
  // A language that no longer has a version has no published change: forget it, so it is asked for if one comes back.
  Object.keys(asked).forEach((locale) => {
    if (versions[locale] || !asked[locale]) return;
    asked[locale] = undefined;
    setVillageWords(locale, {});
  });
  fetchWords(SOURCE);
  fetchWords(i18n.locale);
}
