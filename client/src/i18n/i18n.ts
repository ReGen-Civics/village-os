import { i18n } from "@lingui/core";
import { directionOf, type Direction } from "@shared/i18nDirection";
import { SOURCE_LOCALE } from "./resolveLocale";
import { layVillageWords, wordsBase } from "./villageWords";

/**
 * The one Lingui instance, and the only place that switches language.
 *
 * English is the source language and is never downloaded: each `<Trans>` keeps
 * its English message in the chunk that renders it, compiled at build time
 * (precompileEnglish.ts), and catalogs from the server arrive compiled. So no
 * ICU compiler ships to the browser.
 */
/**
 * English with the reader's own English conventions from the first draw (en-GB dates for a British browser), which
 * is what LocaleProvider asks for a moment later: asking then changes nothing, so it tells nobody (`activateLocale`).
 */
function firstFormattingLocale(): string {
  const first = typeof navigator === "undefined" ? undefined : navigator.languages?.[0] || navigator.language;
  return first && sameLanguage(first, SOURCE_LOCALE) ? first : SOURCE_LOCALE;
}

function sameLanguage(a: string, b: string): boolean {
  try {
    return new Intl.Locale(a).language === new Intl.Locale(b).language;
  } catch {
    return false;
  }
}

/**
 * The locale every `Intl` formatter uses. It can be fuller than the catalog
 * locale: a member whose browser says es-CR reads the `es` catalog with Costa
 * Rican number and date conventions.
 */
let formattingLocale = firstFormattingLocale();
i18n.loadAndActivate({ locale: SOURCE_LOCALE, messages: {}, locales: [formattingLocale, SOURCE_LOCALE] });

export { i18n };

export type CompiledCatalog = Record<string, unknown>;

export function getFormattingLocale(): string {
  return formattingLocale;
}

/** Apply `lang` and `dir` to the document, so text, fonts and layout follow. */
export function applyDocumentLocale(locale: string, doc: Document | undefined = globalThis.document): Direction {
  const dir = directionOf(locale);
  if (doc?.documentElement) {
    doc.documentElement.lang = locale;
    doc.documentElement.dir = dir;
  }
  return dir;
}

/**
 * ENGLISH THE BUILD MOVED OUT OF THE CHUNKS (copySplit.ts), kept for the life
 * of the page. A lazy chunk's part is fetched before the chunk runs; a boot chunk
 * pushes its English inline. Either way it lands here, and it is merged
 * UNDER whatever language is active, now and on every switch: Lingui 6 has no
 * fallback chain, so a message the active catalog lacks would otherwise
 * render as its id. A translation always wins over the English beneath it.
 */
const movedEnglish: CompiledCatalog = {};

/** villageWords.ts reads the moved English, and the active catalog (which says which ids a language translates), from here. */
wordsBase.english = movedEnglish;

/**
 * THE PAGE IS TOLD ONLY WHEN A WORD IT ASKED FOR ARRIVES (page speed, 18 Dec 2026).
 *
 * Telling the page (the event a language change fires) draws every message on it again, in one go, on the one
 * thread. A part of moved English is fetched BEFORE the chunk that reads it runs, so nothing on the screen is
 * waiting for its words, and a first page that took eight parts drew itself eight times over for nothing; the
 * forty or so that follow did the same. So the words go in quietly, where the next read finds them, and the page
 * is told only when one of them is an id it has already asked for and found nothing under (Lingui's "missing"
 * event keeps that list). villageWords.ts has held the same rule for the village's own words since 7 Dec 2026.
 */
const askedAndFoundNothing = new Set<string>();
i18n.on("missing", ({ id }) => {
  askedAndFoundNothing.add(id);
});

function mergeEnglishUnder(messages: CompiledCatalog): void {
  const active = i18n.messages as CompiledCatalog;
  const added: CompiledCatalog = {};
  let shown = false;
  for (const [id, compiled] of Object.entries(messages)) {
    if (Object.prototype.hasOwnProperty.call(active, id)) continue;
    active[id] = compiled;
    added[id] = compiled;
    if (askedAndFoundNothing.delete(id)) shown = true;
  }
  // A language with no set of its own yet hands back a spare object each time: then Lingui's own load keeps the words.
  if (i18n.messages !== active) i18n.load(i18n.locale, added as never);
  else if (shown) i18n.load(i18n.locale, {});
}

export function registerEnglish(messages: CompiledCatalog): void {
  Object.assign(movedEnglish, messages);
  mergeEnglishUnder(messages);
  layVillageWords();
}

/** A part: moved Lingui messages by id, and the chunk's moved plain strings by index (copySplit.ts). */
type PartBody = { messages: CompiledCatalog; texts?: readonly string[] };
type PartFetcher = (part: string) => Promise<PartBody>;

/** Same-origin and default credentials, which is what route-preload.js's `as=fetch` link asks for, so it is reused. */
const fetchPart: PartFetcher = async (part) => {
  const res = await fetch(`/api/i18n/catalog/en/part/${encodeURIComponent(part)}`);
  if (!res.ok) throw new Error(`copy part ${part}: ${res.status}`);
  return (await res.json()) as PartBody;
};

const parts = new Map<string, Promise<readonly string[]>>();
/** Parts that have ARRIVED, by name: what a lazy chunk reads synchronously when it runs. */
const arrived = new Map<string, readonly string[]>();

/**
 * Load one part of the moved English, once, however many imports ask for it, and
 * resolve to its plain texts, which the chunk reads its long literals from.
 * One retry, then the promise rejects, so the chunk's import fails the way a
 * missing chunk does and the error boundary takes it: an id is never shown,
 * and neither is an empty string where a sentence belonged.
 */
export function loadCopy(part: string, fetcher: PartFetcher = fetchPart): Promise<readonly string[]> {
  let pending = parts.get(part);
  if (!pending) {
    pending = fetcher(part)
      .catch(() => fetcher(part))
      .then((body) => {
        registerEnglish(body.messages ?? {});
        const texts = body.texts ?? [];
        arrived.set(part, texts);
        return texts;
      });
    pending.catch(() => parts.delete(part));
    parts.set(part, pending);
  }
  return pending;
}

type InlineQueue = { push: (messages: CompiledCatalog) => unknown };

/** Register what boot chunks queued, and take every later push straight in. */
export function drainInlineCopy(): void {
  const g = globalThis as { __villageCopyInline?: InlineQueue | CompiledCatalog[] };
  const queued = Array.isArray(g.__villageCopyInline) ? g.__villageCopyInline : [];
  g.__villageCopyInline = {
    push: (messages: CompiledCatalog) => {
      registerEnglish(messages);
      return 0;
    },
  };
  for (const messages of queued) registerEnglish(messages);
}

/**
 * Every part one lazy import needs, all at once. Vite's preload helper calls
 * this BEFORE it imports the chunk (copySplit.ts, wrapPreloadHelper), so the
 * chunk itself never waits while it evaluates.
 */
export function copyReady(names: readonly string[], fetcher: PartFetcher = fetchPart, pause: () => Promise<void> = nextTask): Promise<unknown> {
  const all: Array<Promise<unknown>> = [];
  const start = (from: number): Promise<void> | void => {
    let i = from;
    for (let asked = 0; i < names.length && asked < PARTS_PER_TASK; i++) {
      if (!parts.has(names[i])) asked += 1;
      all.push(loadCopy(names[i], fetcher));
    }
    if (i < names.length) return pause().then(() => start(i));
  };
  return Promise.resolve(start(0)).then(() => Promise.all(all));
}

/**
 * How many parts one task asks for (page speed, 18 Dec 2026). The shell's later pieces share a chunk that reaches
 * some forty others, each with a part, and asking for forty in one task held a phone's thread for a twentieth of a
 * second with nothing drawn for it. In eights, with the page free to answer in between, the last part is asked for
 * a few milliseconds later. A page's own import seldom has more than eight and starts them all at once, as before.
 */
export const PARTS_PER_TASK = 8;

/** The next task: after anything the browser already has waiting, without a timer's minimum wait. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel !== "function") return void setTimeout(resolve, 0);
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      resolve();
    };
    c.port2.postMessage(0);
  });
}

/**
 * A lazy chunk's first statement: its part's plain texts, synchronously. The
 * helper fetched the part before the import, so it is here. If it is not, the
 * build broke its own rule, and a named error fails the import like a missing
 * chunk: the boundary reports it, and no empty string is drawn where a
 * sentence belonged.
 */
export function copyGet(part: string): readonly string[] {
  const texts = arrived.get(part);
  if (!texts) throw new Error(`copy part ${part} was not loaded before its chunk ran`);
  return texts;
}

const g = globalThis as { __villageCopyReady?: typeof copyReady; __villageCopyGet?: typeof copyGet };
g.__villageCopyReady = (names) => copyReady(names);
g.__villageCopyGet = copyGet;
drainInlineCopy();

/** Switch the whole app to `locale`, with `catalog` already fetched (empty for English). */
export function activateLocale(locale: string, catalog: CompiledCatalog, formatting?: string): void {
  const nextFormatting = formatting && sameLanguage(formatting, locale) ? formatting : locale;
  /*
   * THE SAME LANGUAGE AGAIN TELLS NOBODY (page speed, 18 Dec 2026). Activating draws every message on the page
   * again, in one go. LocaleProvider activates once the shell has drawn, and again when the village's settings
   * arrive; for a reader of English both asked for what was already there, and a phone drew the whole first screen
   * three times. The same language, the same catalog and the same formats change no word, so nothing is told. The
   * document's language and the village's own words are still set, as they are idempotent.
   */
  const sameWords = catalog === wordsBase.catalog || Object.keys(catalog).length + Object.keys(wordsBase.catalog).length === 0;
  if (locale === i18n.locale && nextFormatting === formattingLocale && sameWords) {
    applyDocumentLocale(locale);
    layVillageWords();
    return;
  }
  formattingLocale = nextFormatting;
  wordsBase.catalog = catalog;
  // The moved English first, the language's own catalog over it.
  i18n.loadAndActivate({ locale, messages: { ...movedEnglish, ...catalog } as never, locales: [formattingLocale, locale] });
  applyDocumentLocale(locale);
  // The village's own words go on top of both (villageWords.ts), after every activation.
  layVillageWords();
}

