/**
 * POINTING AT WORDS (docs/EDIT_WORDS_SPEC.md 2.2 and 8.3): which element a tap means, what is left alone, what the tap
 * would have done, and the changeable words a keyboard can walk through. Pure over the page, so it is tested on its own.
 */
import { findWords, type WordsFound } from "./wordsApi";

/** Things Edit words draws, and every dialog or sheet: a tap in them is never read as a tap on the page's words. */
const OWN =
  "[data-words-ui], [role='dialog'], [role='alertdialog'], [aria-modal='true'], [data-radix-popper-content-wrapper], [data-fix-desk]";
/** A form field: a tap in one is for typing. */
const FIELD =
  "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox'], [role='combobox']";
/** What a tap would have pressed or followed. */
const ACTS =
  "a[href], button, [role='button'], [role='link'], [role='tab'], [role='menuitem'], [role='switch'], summary";

export function isLeftAlone(el: Element): boolean {
  return !!el.closest(OWN) || !!el.closest(FIELD);
}

const hasOwnText = (el: Element) =>
  Array.from(el.childNodes).some(
    n => n.nodeType === 3 && (n.textContent ?? "").trim() !== ""
  );

/** The deepest element, from this one up, that holds text directly. Null when there are none (an icon, a picture). */
export function textHolder(from: Element): Element | null {
  for (
    let el: Element | null = from;
    el && el !== document.body && el !== document.documentElement;
    el = el.parentElement
  ) {
    if (hasOwnText(el)) return el;
    // A container with several elements holding text is not "words" itself: stop at the first block that has text below it.
    if (el !== from && el.textContent?.trim()) return null;
  }
  return null;
}

/** The button or link a tap on these words would have pressed, or null. */
export function whatItDoes(el: Element | null): HTMLElement | null {
  return (el?.closest(ACTS) as HTMLElement | null) ?? null;
}

/** Is it a button, where longer words may not fit? */
export const sitsOnAButton = (el: Element | null): boolean =>
  !!el?.closest("button, [role='button'], a[class*='btn'], [class*='jw-btn']");

export interface Pointed {
  el: Element;
  found: WordsFound | null;
}

/** What is under a tap: the element that holds the words and what the index says they are. */
export function pointAt(target: Element): Pointed | null {
  const el = textHolder(target);
  if (!el) return null;
  return { el, found: findWords(el) };
}

const onScreen = (r: DOMRect) =>
  r.width > 0 &&
  r.height > 0 &&
  r.bottom > 0 &&
  r.right > 0 &&
  r.top < window.innerHeight * 4;

/** Every element on the page whose words can be told, in reading order. Walked with Alt+W. */
export function changeableWords(
  root: ParentNode = document.body
): Array<{ el: Element; found: WordsFound }> {
  const out: Array<{ el: Element; found: WordsFound }> = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.closest("[data-words-ui]") || !hasOwnText(el)) continue;
    const style = window.getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") continue;
    if (!onScreen(el.getBoundingClientRect())) continue;
    const found = findWords(el);
    if (found && found.matches.length > 0) out.push({ el, found });
  }
  return out;
}
