import { i18n } from "./i18n";
import { setWordsTap, type WordsTapEntry } from "./runtime";

/**
 * WHICH MESSAGE ARE THESE WORDS (docs/EDIT_WORDS_SPEC.md, 8.2). Edit mode only: nothing in the first chunk
 * imports this file, so a visitor never downloads it.
 *
 * While it is started, the tap in runtime.tsx records every message rendered as { id, values, text }, `text` being
 * the final string a person reads (tags removed). `findWords` then takes the element under the pointer and
 * answers with the messages whose text it is, comparing with whitespace folded. A page change empties the index and
 * draws the page again, so it holds what is on screen and nothing from the page before.
 */

export interface WordsMatch {
  id: string;
  values: Record<string, unknown> | undefined;
  /** The words as the page shows them, whitespace folded. */
  text: string;
}

const fold = (s: string): string => s.replace(/\s+/g, " ").trim();

/** Folded text to the messages that make it, by id: two messages with the same words are both kept, one message drawn twice is not. */
const index = new Map<string, Map<string, WordsMatch>>();
let started = false;

function record(entry: WordsTapEntry): void {
  const text = fold(entry.text);
  // A call the macro never compiled has no id: it is in no list, so it is not words this can change (and asking the
  // server for an empty id is a 404). scripts/build-i18n-catalogs.mjs refuses such a call in the build.
  if (!text || !entry.id) return;
  let byId = index.get(text);
  if (!byId) index.set(text, (byId = new Map()));
  byId.set(entry.id, { id: entry.id, values: entry.values, text });
}

/** Page changes wouter announces (it wraps history.pushState and replaceState), and the browser's own Back and Forward. */
const PAGE_EVENTS = ["pushState", "replaceState", "popstate"] as const;

/** The page the index holds. A page that rewrites its own address (a filter, a tab in the query) is the same page. */
let indexedPath = "";

function onPageChange(): void {
  // Only a new page empties the index and draws again: a page that rewrote its address on every draw, with this
  // drawing it again on every address, would never stop.
  if (window.location.pathname === indexedPath) return;
  indexedPath = window.location.pathname;
  clearWordsIndex();
  // The shell does not draw again by itself; the event a language change fires makes every message do so.
  i18n.load(i18n.locale, {});
}

/** Start recording. Re-renders the page once so the index is full. */
export function startWordsIndex(): void {
  if (started) return;
  started = true;
  indexedPath = window.location.pathname;
  for (const name of PAGE_EVENTS) window.addEventListener(name, onPageChange);
  setWordsTap(record);
}

/** Stop recording and take the tap off (the page then renders as it always does). */
export function stopWordsIndex(): void {
  if (!started) return;
  started = false;
  for (const name of PAGE_EVENTS) window.removeEventListener(name, onPageChange);
  setWordsTap(null);
}

/** Forget everything recorded. */
export function clearWordsIndex(): void {
  index.clear();
}

function matchesFor(text: string): WordsMatch[] | null {
  const folded = fold(text);
  const byId = folded ? index.get(folded) : undefined;
  return byId ? Array.from(byId.values()) : null;
}

/** The text node under a screen point, where the browser can say (no jsdom, and not every engine). */
function nodeAt(at: { x: number; y: number }): Node | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node } | null;
    caretRangeFromPoint?: (x: number, y: number) => { startContainer: Node } | null;
  };
  try {
    return doc.caretPositionFromPoint?.(at.x, at.y)?.offsetNode ?? doc.caretRangeFromPoint?.(at.x, at.y)?.startContainer ?? null;
  } catch {
    return null;
  }
}

/** Words in the page that are not part of the sentence around them: a word's tooltip waiting in it, anything hidden. */
const unseen = (el: Element): boolean => el.hasAttribute("hidden") || el.getAttribute("role") === "tooltip" || getComputedStyle(el).display === "none";

/**
 * The words a person sees in an element. `textContent` also reads a hidden tooltip inside the sentence ("Quests pay in
 * Village Credits" carries the whole explanation of Village Credits), and then no sentence with a tooltip word matched.
 */
export function shownText(node: Node): string {
  let out = "";
  for (const n of Array.from(node.childNodes)) {
    if (n.nodeType === 3) out += n.textContent ?? "";
    else if (n.nodeType === 1 && !unseen(n as Element)) out += shownText(n);
  }
  return out;
}

/** Whether this element's own words are a message: all its text, then each piece of text sitting directly in it. */
function tryElement(el: Element, at?: { x: number; y: number }): { matches: WordsMatch[]; text: string } | null {
  const whole = matchesFor(shownText(el));
  if (whole) return { matches: whole, text: whole[0].text };
  const pieces = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && fold(n.textContent ?? ""));
  const under = at ? nodeAt(at) : null;
  const ordered = under && pieces.includes(under as ChildNode) ? [under, ...pieces.filter((n) => n !== under)] : pieces;
  for (const piece of ordered) {
    const found = matchesFor(piece.textContent ?? "");
    if (found) return { matches: found, text: found[0].text };
  }
  return null;
}

/** An element that can hold a sentence: not an inline run inside one. */
function isBlock(el: Element): boolean {
  const display = getComputedStyle(el).display;
  return display !== "inline" && display !== "contents" && display !== "";
}

/**
 * The messages that the words under `el` are. It takes the element that holds the words (climbing off an icon or an
 * empty wrapper), tries its own text, then its nearest block's text, against what the page rendered. More than one
 * message with the same words is a normal answer (the editor offers "change all"). `at` is the pointer's position and
 * only decides which piece of text to read when one element holds several messages side by side.
 * Null means the words are not a message the tap saw: they cannot be changed here.
 */
export function findWords(el: Element, at?: { x: number; y: number }): { matches: WordsMatch[]; text: string } | null {
  let anchor: Element | null = el;
  for (let hops = 0; anchor && !fold(anchor.textContent ?? "") && hops < 4; hops++) anchor = anchor.parentElement;
  if (!anchor || !fold(anchor.textContent ?? "")) return null;
  const own = tryElement(anchor, at);
  if (own) return own;
  let block: Element | null = anchor.parentElement;
  while (block && block !== document.body && !isBlock(block)) block = block.parentElement;
  return block && block !== document.body && block !== anchor ? tryElement(block, at) : null;
}
