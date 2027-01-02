/**
 * MOVING ABOUT THE GREENHOUSE: its words in the address, and the one way to change them.
 *
 * The Greenhouse's pages are the place's own views (`/admin?place=greenhouse&view=<view>`, gardenMount/placeKit.ts),
 * which a person can bookmark and share. Their params ride the same address (Release 3): one module's leaf
 * (`&module=<id>`), one dial's card (`&variable=<key>`; on a module's own page `&setting=<key>`), the finder's words (`&q=`) and a kind (`&kind=`). The shell
 * opens a view (`onOpenView`, which asks first about unsaved edits); the Greenhouse moves inside one view by itself and
 * tells its readers. An old tab (a room behind "More rooms") is Admin's to open.
 *
 * Nothing here decides who may open anything: every page keeps its own route and its own gate.
 */
import { useSyncExternalStore } from "react";

export const GREENHOUSE_PLACE = "greenhouse";
export type GreenhouseView = "shelf" | "dials" | "module" | "seasons" | "changes" | "words";

/** The Greenhouse's own words in an address. Cleared whenever it moves, so one view never inherits another's. */
export const GREENHOUSE_KEYS = ["module", "variable", "setting", "kind", "q"] as const;
export type GreenhouseKey = (typeof GREENHOUSE_KEYS)[number];
export type GreenhouseParams = Partial<Record<GreenhouseKey, string>>;

/** Said on `window` when the Greenhouse moves inside one view. */
export const GREENHOUSE_MOVED = "greenhouse:address";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(GREENHOUSE_MOVED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(GREENHOUSE_MOVED, onChange);
  };
}

/** The address's query, kept in step with every move (the browser's own and the Greenhouse's). */
export function useGreenhouseSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search, () => "");
}

/** One of the Greenhouse's words in a query, or null. */
export function paramOf(search: string, key: GreenhouseKey): string | null {
  try {
    const v = new URLSearchParams(search).get(key);
    return v === null || v === "" ? null : v;
  } catch {
    return null;
  }
}

/** The Greenhouse view an address names, or null. */
export function viewOf(search: string): string | null {
  const p = new URLSearchParams(search);
  return p.get("place") === GREENHOUSE_PLACE ? p.get("view") : null;
}

/** A view's query with the Greenhouse's words: nothing else of the current query is kept. */
export function viewSearch(view: string, params: GreenhouseParams = {}): string {
  const p = new URLSearchParams();
  p.set("place", GREENHOUSE_PLACE);
  p.set("view", view);
  for (const k of GREENHOUSE_KEYS) if (params[k]) p.set(k, params[k]!);
  return `?${p.toString()}`;
}

const moved = () => window.dispatchEvent(new Event(GREENHOUSE_MOVED));

/**
 * Go to a view, with the Greenhouse's words as the view's params (Release 3). Inside the view that is open, the
 * Greenhouse moves by itself (a new history entry, or the same one with `replace`). To another view, the shell moves
 * (`onOpenView(view, params)`, which asks first about unsaved edits).
 */
export function goView(onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void, view: GreenhouseView, params: GreenhouseParams = {}, opts: { replace?: boolean } = {}): void {
  const next = viewSearch(view, params);
  if (viewOf(window.location.search) === view) {
    if (next === window.location.search) return;
    window.history[opts.replace ? "replaceState" : "pushState"]({}, "", `${window.location.pathname}${next}`);
    moved();
    if (!opts.replace) window.scrollTo({ top: 0 });
    return;
  }
  onOpenView(view, Object.fromEntries(Object.entries(params).filter(([, v]) => !!v)) as Record<string, string>);
}

/** Open an old tab (a room), with none of the place's words left in its address. */
export function goTab(onOpenTab: (tab: string) => void, tab: string): void {
  const before = window.location.search;
  const bare = new URLSearchParams(before);
  for (const k of [...GREENHOUSE_KEYS, "place", "view"]) bare.delete(k);
  window.history.replaceState(window.history.state, "", `${window.location.pathname}?${bare.toString()}`);
  onOpenTab(tab);
  if (new URLSearchParams(window.location.search).get("tab") !== tab) window.history.replaceState(window.history.state, "", `${window.location.pathname}${before}`);
}
