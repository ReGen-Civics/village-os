/**
 * POINTING AT WORDS (docs/EDIT_WORDS_SPEC.md 2.2 and 8.3): which element a tap means, what is left alone, what the tap
 * would have done, and the changeable words a keyboard can walk through. Pure over the page, so it is tested on its own.
 */
import { findWords } from "./wordsApi";
import { findVillageText, type VillageFound } from "./villageText";

type WordsFound = NonNullable<ReturnType<typeof findWords>>;

/**
 * A DIALOG OR SHEET the page opened (Fixes & features, the Hatchery, a confirm). Its words are words a person reads, so
 * they can be changed (Rye, 7 Dec 2026: "Any other fixes on those limits"; before that every dialog was left alone and
 * none of its words could be told). It is treated like the navigation (`tapKind`): plain words open the editor, and a
 * button or link whose words can be changed offers the small choice, so the dialog still works with the switch on.
 */
const DIALOG = "[role='dialog'], [role='alertdialog'], [aria-modal='true'], [data-fix-desk]";
/** A pop-up laid over the page by a library (a tooltip, a dropdown). */
const POPPER = "[data-radix-popper-content-wrapper]";
/** A form field: a tap in one is for typing. */
const FIELD =
  "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox'], [role='combobox']";
/** What a tap would have pressed or followed. */
const ACTS =
  "a[href], button, [role='button'], [role='link'], [role='tab'], [role='menuitem'], [role='switch'], summary";

/**
 * NAVIGATION CHROME: the top bar, the bottom tab bar and an open menu. The person has to be able to move around the app
 * with the switch on, so a tap here is never taken as the editor. A control with no words of its own, and a control that
 * opens a menu, behaves as it always does; a link or button whose words ARE changeable offers a small choice
 * ("Change these words" or "Go there") instead of the full editor (see `tapKind`).
 */
const CHROME =
  "header, nav, [role='navigation'], [role='menu'], [data-mobile-tabbar], [data-more-sheet], [data-radix-popper-content-wrapper]";

/**
 * Left alone: a form field, anything Edit words draws, the switch's own row in the menus (the way to turn Edit words off is
 * never taken as words), and a library pop-up that is not a menu of links (a tooltip
 * vanishes as the pointer leaves it). A dropdown of links is navigation, handled like the bars.
 */
export function isLeftAlone(el: Element): boolean {
  if (el.closest(FIELD) || el.closest("[data-words-ui]") || el.closest("[data-edit-words-row]")) return true;
  const popper = el.closest(POPPER);
  return !!popper && !popper.querySelector("a[href], [role='menuitem']");
}

/** Is this element part of the app's navigation (the bars and the menus)? */
export const inChrome = (el: Element): boolean => !!el.closest(CHROME);

/** Is this element inside a dialog or sheet the page opened? */
export const inDialog = (el: Element): boolean => !!el.closest(DIALOG);

/** A control that opens a menu or a sheet: pressing it always does what it does. */
export function opensAMenu(el: Element): boolean {
  const opener = el.closest("[aria-haspopup], [aria-expanded]");
  if (!opener) return false;
  const popup = opener.getAttribute("aria-haspopup");
  if (popup && popup !== "false") return true;
  return opener.hasAttribute("aria-expanded") && inChrome(opener);
}

const hasOwnText = (el: Element) =>
  Array.from(el.childNodes).some(
    n => n.nodeType === 3 && (n.textContent ?? "").trim() !== ""
  );

/** A letter or a digit in any script (written without the `u` flag, as shared/uiWords.ts does); arrows and bullets are not. */
const WORD_CHAR = /[0-9A-Za-zÀ-῿Ⰰ-￿]/;
/**
 * Decoration (an arrow, a bullet) that a screen reader skips is never the words a tap means. Hidden text with letters in it
 * ("Today" on a drawn progress bar) is still words a person reads, so it stays.
 */
const decorative = (el: Element) => !!el.closest("[aria-hidden='true']") && !WORD_CHAR.test(el.textContent ?? "");

/** A button or link whose words sit in exactly one element inside it, beside an icon or an arrow: that element. */
function onlyWordsInside(act: Element): Element | null {
  const holders = Array.from(act.querySelectorAll("*")).filter(d => hasOwnText(d) && !decorative(d));
  return holders.length === 1 ? holders[0]! : null;
}

/**
 * The deepest element, from this one up, that holds text directly. Null when there are none (an icon, a picture).
 * A tap on a button's padding or on its decorative arrow means the button's words, when they sit in one element inside
 * it ("← The grounds"); before the sweep of 5 Dec 2026 such a tap went straight through and pressed the button.
 */
export function textHolder(from: Element): Element | null {
  for (
    let el: Element | null = from;
    el && el !== document.body && el !== document.documentElement;
    el = el.parentElement
  ) {
    if (hasOwnText(el) && !decorative(el)) return el;
    if (el.matches(ACTS)) {
      const inner = onlyWordsInside(el);
      if (inner) return inner;
    }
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
  /** The village's own record that holds these words, when they are not one of the app's sentences (villageText.ts). */
  village?: VillageFound | null;
  /** What the tap would have pressed when that is not the words' own link or button: a card's covering link. */
  act?: HTMLElement;
}

/** What is under a tap: the element that holds the words and what the index says they are. */
/**
 * A card made clickable by an empty link laid over all of it (`absolute inset-0`) catches every tap before the words
 * under it. Looking through it finds the words, and the link is what "Go there" presses.
 */
function throughACover(
  target: Element,
  at?: { x: number; y: number }
): { words: Element; act: HTMLElement } | null {
  if (!at) return null;
  const cover = target.closest("a[href], button, [role='button']") as HTMLElement | null;
  if (!cover || (cover.textContent ?? "").trim() !== "") return null;
  if (window.getComputedStyle(cover).position !== "absolute") return null;
  for (const under of document.elementsFromPoint(at.x, at.y)) {
    if (under === cover || cover.contains(under) || under.closest("[data-words-ui]")) continue;
    const words = textHolder(under);
    if (words) return { words, act: cover };
  }
  return null;
}

/** The app's sentence these words are, or else the village's record that holds them. */
function whatTheyAre(el: Element, at?: { x: number; y: number }): Pick<Pointed, "el" | "found" | "village"> {
  const found = findWords(el, at);
  return found && found.matches.length > 0 ? { el, found } : { el, found, village: findVillageText(el, at) };
}

/** Can these words be changed, here or in their record's own editor? */
export const isKnown = (p: Pointed | null | undefined): boolean =>
  !!p && ((!!p.found && p.found.matches.length > 0) || !!p.village);

export function pointAt(
  target: Element,
  at?: { x: number; y: number }
): Pointed | null {
  const el = textHolder(target);
  if (el) return whatTheyAre(el, at);
  const through = throughACover(target, at);
  if (!through) return null;
  return { ...whatTheyAre(through.words, at), act: through.act };
}

/**
 * What a tap on this element means while Edit words is on:
 *   normal   it does what it always does (an icon, words in the navigation or on a menu opener that are not a message)
 *   choice   words in the navigation that CAN be changed: a small choice, "Change these words" or "Go there"; on a
 *            button that opens a menu, "Change these words" or "Open the menu" (`opens`)
 *   editor   words anywhere else: the editor, or its note when the words cannot be changed here
 *
 * A menu opener used to always do what it does, so its own words ("Village", "Govern") could never be changed; the sweep
 * of 5 Dec 2026 found them, and every word a person reads is meant to be changeable (Rye, 5 Dec 2026).
 */
export type TapKind =
  | { kind: "normal" }
  | { kind: "choice"; pointed: Pointed; opens?: boolean }
  | { kind: "editor"; pointed: Pointed };

export function tapKind(
  target: Element,
  at?: { x: number; y: number }
): TapKind {
  if (opensAMenu(target)) {
    const opener = target.closest<HTMLElement>("[aria-haspopup], [aria-expanded]");
    const words = opener ? pointAt(target, at) : null;
    if (!opener || !words || !isKnown(words)) return { kind: "normal" };
    return { kind: "choice", pointed: { ...words, act: opener }, opens: true };
  }
  const pointed = pointAt(target, at);
  // A control with no words of its own (an icon, a picture) always behaves normally.
  if (!pointed) return { kind: "normal" };
  // The navigation and an open dialog: the person has to be able to move around and use the dialog with the switch on.
  if (inChrome(target) || inDialog(target)) {
    if (!isKnown(pointed)) return { kind: "normal" };
    return pointed.act || whatItDoes(pointed.el)
      ? { kind: "choice", pointed }
      : { kind: "editor", pointed };
  }
  return { kind: "editor", pointed };
}

const onScreen = (r: DOMRect) =>
  r.width > 0 &&
  r.height > 0 &&
  r.bottom > 0 &&
  r.right > 0 &&
  r.top < window.innerHeight * 4;

/** Every element on the page whose words can be told, in reading order, with the words. Walked with Alt+W. */
export function changeableWords(
  root: ParentNode = document.body
): Array<{ el: Element; text: string }> {
  const out: Array<{ el: Element; text: string }> = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.closest("[data-words-ui]") || !hasOwnText(el)) continue;
    const style = window.getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") continue;
    if (!onScreen(el.getBoundingClientRect())) continue;
    const what = whatTheyAre(el);
    if (isKnown(what)) out.push({ el, text: what.found?.matches.length ? what.found.text : what.village!.text });
  }
  return out;
}
