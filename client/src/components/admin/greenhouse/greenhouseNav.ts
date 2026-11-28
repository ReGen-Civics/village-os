/**
 * MOVING ABOUT THE GREENHOUSE: its words in the address, and the one way to change them.
 *
 * `?tab=<key>` is still the whole address of a page (gardenMount/AdminGardenShell.tsx). The Greenhouse adds only words
 * of its own after it: `view`, `module`, `variable`, `kind` and `q`. Admin moves between tabs (its `setActiveTab`, which
 * asks first when edits are unsaved); the Greenhouse moves inside one tab by itself and tells its readers, so the row
 * and the page stay in step without Admin drawing again.
 *
 * Nothing here decides who may open anything: every page keeps its own route and its own gate.
 */
import { useSyncExternalStore } from "react";

/** The Greenhouse's own words in an address. Cleared whenever it moves, so one view never inherits another's. */
export const GREENHOUSE_KEYS = ["view", "module", "variable", "kind", "q"] as const;
export type GreenhouseKey = (typeof GREENHOUSE_KEYS)[number];
export type GreenhouseParams = Partial<Record<GreenhouseKey, string>>;

/** Said on `window` when the Greenhouse moves inside one tab. */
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

/** The query for a tab and the Greenhouse's words, with every other word of the current query kept. */
export function searchFor(current: string, tab: string, params: GreenhouseParams = {}): string {
  const p = new URLSearchParams(current);
  for (const k of GREENHOUSE_KEYS) p.delete(k);
  p.set("tab", tab);
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  return `?${p.toString()}`;
}

const tabOf = (search: string): string | null => new URLSearchParams(search).get("tab");

/**
 * Go to a tab and a view. Inside the tab that is open, the Greenhouse moves by itself (a new history entry, or the
 * same one with `replace`). To another tab, Admin moves (`onOpenTab`, which asks first about unsaved edits); a "no"
 * there leaves the address exactly as it was.
 */
export function goTo(onOpenTab: (tab: string) => void, tab: string, params: GreenhouseParams = {}, opts: { replace?: boolean } = {}): void {
  const before = window.location.search;
  const next = searchFor(before, tab, params);
  if (tabOf(before) === tab) {
    if (next === before) return;
    window.history[opts.replace ? "replaceState" : "pushState"]({}, "", `${window.location.pathname}${next}`);
    window.dispatchEvent(new Event(GREENHOUSE_MOVED));
    // A new page starts at its own beginning, as a tab change does in Admin; a filter keeps the place.
    if (!opts.replace) window.scrollTo({ top: 0 });
    return;
  }
  // Admin's own move keeps every word of the query, so the Greenhouse's are taken off first.
  const bare = new URLSearchParams(before);
  for (const k of GREENHOUSE_KEYS) bare.delete(k);
  window.history.replaceState(window.history.state, "", `${window.location.pathname}?${bare.toString()}`);
  onOpenTab(tab);
  if (tabOf(window.location.search) !== tab) {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${before}`);
    return;
  }
  if (Object.values(params).some(Boolean)) {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${searchFor(window.location.search, tab, params)}`);
    window.dispatchEvent(new Event(GREENHOUSE_MOVED));
  }
}

/**
 * Put back an address the Greenhouse remembered, in place of the one the door opened: no new history entry, so Back
 * still leaves the Greenhouse. Admin reads the tab again from the browser's own event.
 */
export function returnTo(search: string): void {
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
