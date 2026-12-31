/**
 * THE VILLAGE'S OWN WORDS, FOUND WHERE THEY ARE READ (docs/EDIT_WORDS_SPEC.md section 13).
 *
 * Edit words began with the app's own sentences. The words a village writes (its pages, its camp, its quests, its tools)
 * live in the village's records, and a tap on them used to end in "cannot be changed here yet". This file is the index of
 * those words: which record each piece on the page comes from, and how it is saved.
 *
 * WHO MAY SAVE. Nothing here decides that and there is no new route. Every save goes to the record's OWN route, as the
 * person who is signed in, so the power, the limits and the checks are the ones that record always had
 * (villageSources.ts names each route). A record whose words do more than read (a role's card, a vote's text, a title
 * whose change writes to everybody who is coming) is a DOOR: the editor says why and links to the record's own editor.
 *
 * NEVER OVER SOMEBODY ELSE'S WORDS. A save reads the record again first and refuses when the words moved since the page
 * was read.
 */
import type { Told } from "./wordsApi";
import { shownText } from "@/i18n/wordsIndex";

/** The record's own editor, for words that are not changed from the page. */
export interface VillageDoor {
  href: string;
  /** Why they are changed there, as a sentence. */
  why: string;
}

/** One piece of the village's words: a field of a record. */
export interface VillagePlace {
  /** Stable: `<source>:<record>:<field>`. */
  id: string;
  /** Where it is, in the words a person would use: "Camp: What to expect". */
  where: string;
  /** What the page shows, `{words}` filled in. */
  text: string;
  /** The words the box starts with: what the record holds, or the platform's words while the record is blank. */
  raw: string;
  /** What the record really holds, when that is not `raw` (blank, so the platform's words show). */
  kept?: string;
  /** The page it belongs to, when it belongs to one; none for words every page shows. The words of this page are meant first. */
  page?: string;
  /** May hold line breaks. */
  lines?: boolean;
  /** The most characters it holds. */
  max?: number;
  /** Blank is an answer: the piece is then not drawn. */
  optional?: boolean;
  /** The language these words are in, when it is not the one the page is read in. */
  english?: boolean;
  /** One text for every reader, whatever language they read in, seen from a page read in another language than English. */
  everyLanguage?: boolean;
  /** Read once for the whole app (the menu, the foot of the page, the village's name): a save reads the page again. */
  everywhere?: boolean;
  /** Undo would say more than it should: a translation a model drafted would come back as one a person approved. */
  noUndo?: boolean;
  /** Fill the `{words}` in what is typed, for the preview. */
  fill?: (raw: string) => string;
  /** What the record holds now, or null when it could not be read or is gone. */
  read?: () => Promise<string | null>;
  write?: (next: string) => Promise<Told<unknown>>;
  door?: VillageDoor;
}

/** Which part of a place's words an element shows: all of them, or one paragraph. */
export interface VillagePart {
  split: "all" | "blocks" | "lines";
  at: number;
}
export interface VillageHit {
  place: VillagePlace;
  part: VillagePart;
  /** What the page filled in for the `{words}` only it knows, read off the page. */
  values?: Record<string, string>;
}
export interface VillageFound {
  hits: VillageHit[];
  /** The words as the page shows them. */
  text: string;
  /** The element whose words they are. */
  el: Element;
}

export interface VillageSource {
  id: string;
  /** Is it read as soon as this page is open, and afresh each time? Every other source is read once, behind it. */
  on: (path: string) => boolean;
  /** Read on its own pages and nowhere else: its words show nowhere else, and its route counts how often it is asked. */
  only?: boolean;
  /** `keep` is a piece to hand back even when it is blank: the one Undo may still have to fill again. */
  load: (cx: { path: string; locale: string; keep?: string }) => Promise<VillagePlace[]>;
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Reading
 * ------------------------------------------------------------------------------------------------------------------ */

const fold = (s: string): string => s.replace(/\s+/g, " ").trim();
/** As a reader sees it: the stars that mark bold words are not words. */
const seen = (s: string): string => fold(s.replace(/\*\*/g, ""));
const WORD_CHAR = /[0-9A-Za-zÀ-῿Ⰰ-￿]/;

const SPLITS: Record<VillagePart["split"], (s: string) => string[]> = {
  all: s => [s],
  blocks: s => s.split(/\n\s*\n/),
  lines: s => s.split(/\n/),
};

type Index = Map<string, VillageHit[]>;
let index: Index = new Map();
/** Words that still hold a `{word}` only their page can fill: matched by the words around it. */
let patterns: Array<{ like: RegExp; names: string[]; hit: VillageHit }> = [];
const UNFILLED = /\{([a-z][a-z-]*)\}/g;
/** The fewest letters around a `{word}` that still say which sentence it is. */
const ENOUGH = 12;
let started = false;
/** What each source answered, for one language. */
const held = new Map<string, VillagePlace[]>();
let heldFor = "";
/** Each start, stop and page change; an answer from before the latest one is dropped. */
let round = 0;
/** The one read of everything else, shared by the start and by a tap that came before it finished. */
let behind: { round: number; done: Promise<void> } | null = null;
let sources: readonly VillageSource[] = [];
let where = { path: "/", locale: "en" };
let kept: string | undefined;
/** The piece Undo is held for, so it is still found once somebody has erased all its words. */
export function keepPlace(id: string | null): void {
  kept = id ?? undefined;
}

function patternOf(key: string, hit: VillageHit): (typeof patterns)[number] | null {
  const names = Array.from(key.matchAll(UNFILLED), m => m[1]!);
  if (names.length === 0 || key.replace(UNFILLED, "").length < ENOUGH) return null;
  const like = key
    .split(/\{[a-z][a-z-]*\}/)
    .map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("(.*?)");
  return { like: new RegExp(`^${like}$`), names, hit };
}

function rebuild(): void {
  const next: Index = new Map();
  const open: typeof patterns = [];
  held.forEach(places => {
    for (const place of places) {
      const said = new Set<string>();
      for (const split of ["all", "blocks", "lines"] as const) {
        const parts = SPLITS[split](place.text);
        if (split !== "all" && parts.length < 2) continue;
        parts.forEach((p, at) => {
          const key = seen(p);
          if (!WORD_CHAR.test(key) || said.has(key)) return;
          said.add(key);
          const hits = next.get(key);
          const hit = { place, part: { split, at } };
          const pattern = patternOf(key, hit);
          if (pattern) open.push(pattern);
          if (hits) hits.push(hit);
          else next.set(key, [hit]);
        });
      }
    }
  });
  index = next;
  patterns = open;
}

/** The records that hold exactly these words, or the same sentence with its `{words}` filled in. */
function lookUp(text: string): VillageHit[] | null {
  const exact = index.get(text);
  if (exact) return exact;
  const out: VillageHit[] = [];
  for (const p of patterns) {
    const m = p.like.exec(text);
    if (m) out.push({ ...p.hit, values: Object.fromEntries(p.names.map((n, i) => [n, m[i + 1] ?? ""])) });
  }
  return out.length ? out : null;
}

async function read(list: readonly VillageSource[]): Promise<void> {
  const mine = round;
  const cx = { ...where, keep: kept };
  await Promise.all(
    list.map(async s => {
      // One source that fails (a module that is off, a power the person does not hold) never costs the others.
      const places = await s.load(cx).catch(() => null);
      if (mine === round) held.set(s.id, places ?? []);
    })
  );
  if (mine === round) rebuild();
}

/**
 * Start with the sources this page shows, then the rest behind them, so every word is outlined wherever it turns up. Called
 * again on a page or language change, which reads this page's own afresh and keeps the others.
 */
export async function startVillageText(
  list: readonly VillageSource[],
  path: string,
  locale: string
): Promise<void> {
  round += 1;
  started = true;
  sources = list;
  where = { path, locale };
  if (heldFor !== locale) {
    held.clear();
    heldFor = locale;
  }
  const mine = round;
  await read(list.filter(s => s.on(path)));
  if (mine === round) await readTheRest();
}

/** Read every source that has not answered yet. A tap that finds nothing waits for this before it says so. */
export function readTheRest(): Promise<void> {
  if (!started) return Promise.resolve();
  if (!behind || behind.round !== round)
    behind = { round, done: read(sources.filter(s => !s.only && !held.has(s.id))) };
  return behind.done;
}

/** Read what this page shows again, after a save. */
export function rereadVillageText(): Promise<void> {
  return started
    ? read(sources.filter(s => s.on(where.path)))
    : Promise.resolve();
}

/** A piece by its name, as last read, or null when no record that was read holds it. */
export function placeById(id: string): VillagePlace | null {
  for (const places of Array.from(held.values())) {
    const place = places.find(p => p.id === id);
    if (place) return place;
  }
  return null;
}

export function stopVillageText(): void {
  round += 1;
  started = false;
  held.clear();
  heldFor = "";
  kept = undefined;
  index = new Map();
  patterns = [];
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Finding
 * ------------------------------------------------------------------------------------------------------------------ */

/** Nothing but one `{word}`: a name the village uses everywhere, which another page only happens to show on its own. */
const BARE = /^\{[a-z][a-z-]*\}$/;

/**
 * The words of this page and the words every page shows, together: the same words in the menu and on a card are two records,
 * and the person says which (30 Dec 2026's first cut hid the menu's behind the page's). Only with neither, the same words of
 * another page; and never another page's bare `{word}`: "Gratitude" in the menu is not the title of a card nobody is reading.
 */
function choose(hits: readonly VillageHit[]): VillageHit[] {
  const shown = hits.filter(h => h.place.page === where.path || h.place.page === undefined);
  const near = shown.length ? shown : hits.filter(h => !BARE.test(h.place.raw.trim()));
  const once = new Map<string, VillageHit>();
  for (const h of near) if (!once.has(h.place.id)) once.set(h.place.id, h);
  return Array.from(once.values());
}

function under(at: { x: number; y: number }): Node | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node } | null;
    caretRangeFromPoint?: (x: number, y: number) => { startContainer: Node } | null;
  };
  try {
    return (
      doc.caretPositionFromPoint?.(at.x, at.y)?.offsetNode ??
      doc.caretRangeFromPoint?.(at.x, at.y)?.startContainer ??
      null
    );
  } catch {
    return null;
  }
}

/**
 * The village's words in this element: all its text, then each piece of text directly in it, then the sentence it is a
 * run inside (a bold word in a paragraph), up to the first block. Null when no record that was read holds them.
 */
export function findVillageText(
  el: Element,
  at?: { x: number; y: number }
): VillageFound | null {
  if (index.size === 0) return null;
  for (
    let node: Element | null = el, hops = 0;
    node && node !== document.body && hops < 5;
    node = node.parentElement, hops++
  ) {
    const text = seen(shownText(node));
    const whole = choose(lookUp(text) ?? []);
    if (whole.length) return { hits: whole, text, el: node };
    const pieces = Array.from(node.childNodes).filter(
      n => n.nodeType === 3 && fold(n.textContent ?? "")
    );
    const pointed = at && pieces.length > 1 ? under(at) : null;
    const ordered =
      pointed && pieces.includes(pointed as ChildNode)
        ? [pointed, ...pieces.filter(n => n !== pointed)]
        : pieces;
    for (const n of ordered) {
      const t = seen(n.textContent ?? "");
      const hit = choose(lookUp(t) ?? []);
      if (hit.length) return { hits: hit, text: t, el: node };
    }
    const display = getComputedStyle(node).display;
    if (display !== "inline" && display !== "contents" && display !== "")
      return null;
  }
  return null;
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Showing it as it is typed
 * ------------------------------------------------------------------------------------------------------------------ */

export interface Preview {
  /** Show these words in place. False when this piece cannot be shown until the page is read again. */
  show: (raw: string) => boolean;
  /** Put back what the page said. */
  back: () => void;
}

/**
 * The page changes as the person types, by writing into the text the page already drew and never by adding or removing
 * anything: the page's own drawing then still owns its text and writes over this the moment it has something new to say.
 * Words drawn in several pieces (a bold word in the middle) cannot be shown this way.
 */
export function previewOf(found: VillageFound, hit: VillageHit): Preview {
  const wanted = found.text;
  const texts: Text[] = [];
  const walk = document.createTreeWalker(found.el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode())
    if (seen(n.textContent ?? "") === wanted) texts.push(n as Text);
  const node = texts.length === 1 ? texts[0]! : null;
  const before = node?.nodeValue ?? "";
  const { place, part, values } = hit;
  const count = SPLITS[part.split](place.text).length;
  let shown = before;
  return {
    show(raw) {
      const text = (place.fill ? place.fill(raw) : raw).replace(UNFILLED, (w, name: string) => values?.[name] ?? w);
      const parts = SPLITS[part.split](text);
      const mine = parts[part.at];
      // The page wrote something else here since: it is the page's again.
      if (!node?.isConnected || node.nodeValue !== shown) return false;
      if (parts.length !== count || mine === undefined || mine.includes("**"))
        return false;
      const others = SPLITS[part.split](place.text);
      if (parts.some((p, i) => i !== part.at && seen(p) !== seen(others[i]!)))
        return false;
      shown = mine;
      node.nodeValue = mine;
      return true;
    },
    back() {
      if (node?.isConnected && node.nodeValue === shown) node.nodeValue = before;
      shown = before;
    },
  };
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Saving
 * ------------------------------------------------------------------------------------------------------------------ */

export type VillageRefusal = "blank" | "long" | "moved" | "unread";
export type VillageSaved =
  /** `kept`: what the record holds now, which may not be letter for letter what was typed (a route trims its text). */
  | { ok: true; kept: string }
  | { ok: false; why: VillageRefusal }
  | { ok: false; error: string };

/** What is wrong with these words before anything is sent, or null. */
export function villageProblem(
  place: VillagePlace,
  next: string
): "blank" | "long" | null {
  if (!next.trim() && !place.optional) return "blank";
  if (place.max && Array.from(next).length > place.max) return "long";
  return null;
}

/** Save through the record's own route, never over words that moved since the page was read. */
export async function saveVillageText(
  place: VillagePlace,
  next: string
): Promise<VillageSaved> {
  const why = villageProblem(place, next);
  if (why) return { ok: false, why };
  if (!place.read || !place.write) return { ok: false, why: "unread" };
  const now = await place.read().catch(() => null);
  if (now === null) return { ok: false, why: "unread" };
  if (now !== (place.kept ?? place.raw)) return { ok: false, why: "moved" };
  const told = await place.write(next);
  if (!told.ok) return { ok: false, error: told.error };
  // A route may trim or shorten what it keeps. Anything else there now is somebody's newer change, which Undo must not own.
  const held = await place.read().catch(() => null);
  return { ok: true, kept: held !== null && fold(next).startsWith(fold(held)) && (fold(held) !== "" || fold(next) === "") ? held : next };
}
