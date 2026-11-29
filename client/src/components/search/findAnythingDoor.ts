/**
 * A DOOR TO FIND ANYTHING from anywhere on a page (the not-found page's "Search the village", and any page that
 * wants one), without importing the search itself.
 *
 *   openFindAnything()        asks the search to open, with the focus in its field
 *   useFindAnythingReady()    true while a search is mounted to answer, so a link shows only when it works
 *
 * The search (FindAnything.tsx) listens for FIND_ANYTHING_EVENT and, while any of its mounts is on the page, sets
 * `window.__findAnythingReady` and says so with FIND_ANYTHING_READY_EVENT; it clears both when its last mount
 * goes. This file imports nothing, so a page that draws a link pays for a few lines and never for the search.
 */
import { useSyncExternalStore } from "react";

/** Dispatched on `window` to open the search. */
export const FIND_ANYTHING_EVENT = "village:find-anything";
/** Dispatched on `window` whenever the search comes or goes; `detail` is the new state. */
export const FIND_ANYTHING_READY_EVENT = "village:find-anything-ready";

declare global {
  interface Window {
    __findAnythingReady?: boolean;
  }
}

/** Open the search. Does nothing when no search is mounted, so call it only behind `useFindAnythingReady`. */
export function openFindAnything(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(FIND_ANYTHING_EVENT));
}

/** Whether a search is mounted to answer right now. */
export function findAnythingReady(): boolean {
  return typeof window !== "undefined" && window.__findAnythingReady === true;
}

/** Set by the search alone (FindAnything.tsx), as its first mount arrives and its last one leaves. */
export function setFindAnythingReady(ready: boolean): void {
  if (typeof window === "undefined") return;
  if (ready) window.__findAnythingReady = true;
  else delete window.__findAnythingReady;
  window.dispatchEvent(new CustomEvent(FIND_ANYTHING_READY_EVENT, { detail: ready }));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(FIND_ANYTHING_READY_EVENT, onChange);
  return () => window.removeEventListener(FIND_ANYTHING_READY_EVENT, onChange);
}

/** True while a search is mounted; a link to it renders only then. */
export function useFindAnythingReady(): boolean {
  return useSyncExternalStore(subscribe, findAnythingReady, () => false);
}

// ── Typed ahead ───────────────────────────────────────────────────────────────────────────────────────────────
//
// On the first press the dialog is still a chunk on its way, and the letters typed meanwhile would land on the page.
// From the open (holdTypedAhead, FindAnything.tsx) until the dialog's field has the focus (takeTypedAhead,
// FindAnythingDialog.tsx), they are held here, and the field starts with them.

let typedAhead = "";
let holding = false;

function onTypedAhead(e: KeyboardEvent): void {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Backspace") typedAhead = typedAhead.slice(0, -1);
  else if (e.key.length === 1) typedAhead += e.key;
  else return;
  e.preventDefault();
}

/** Start holding the keys typed anywhere on the page, from empty. */
export function holdTypedAhead(): void {
  typedAhead = "";
  if (holding || typeof document === "undefined") return;
  holding = true;
  document.addEventListener("keydown", onTypedAhead, true);
}

/** What has been held so far, still held. */
export function peekTypedAhead(): string {
  return typedAhead;
}

/** Stop holding and hand back what was held. */
export function takeTypedAhead(): string {
  const held = typedAhead;
  typedAhead = "";
  if (holding) document.removeEventListener("keydown", onTypedAhead, true);
  holding = false;
  return held;
}

// ── The menu, opened from the search (the same pattern, the other way round) ─────────────────────────────────
//
// When nothing matches, the search offers the menu. The menu belongs to the shell (Layout, the nav lane's #1881),
// which cannot import this file, so the two meet on window alone. The shell's contract:
//   - it listens for MENU_OPEN_EVENT;
//   - while mounted it sets `window.__openMenuReady = true` and fires MENU_READY_EVENT with `detail: true`, and on
//     unmount clears the flag and fires it with `detail: false`.
// The search dispatches MENU_OPEN_EVENT and draws its "Open the menu" button only while that flag stands, so it
// never promises a door that does not open.

/** Dispatched on `window` to open the site's menu. */
export const MENU_OPEN_EVENT = "village:open-menu";
/** Dispatched on `window` whenever the menu's listener comes or goes; `detail` is the new state. */
export const MENU_READY_EVENT = "village:open-menu-ready";

declare global {
  interface Window {
    __openMenuReady?: boolean;
  }
}

/** Ask the shell to open its menu. */
export function openVillageMenu(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(MENU_OPEN_EVENT));
}

function villageMenuReady(): boolean {
  return typeof window !== "undefined" && window.__openMenuReady === true;
}

function subscribeMenu(onChange: () => void): () => void {
  window.addEventListener(MENU_READY_EVENT, onChange);
  return () => window.removeEventListener(MENU_READY_EVENT, onChange);
}

/** True while `window.__openMenuReady` stands; the search's "Open the menu" shows only then. */
export function useVillageMenuReady(): boolean {
  return useSyncExternalStore(subscribeMenu, villageMenuReady, () => false);
}
