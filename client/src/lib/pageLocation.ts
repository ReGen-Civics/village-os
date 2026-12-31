/**
 * THE ADDRESS EVERY PAGE READS (Rye, 11 Dec 2026: a role card opened on /roles shows its own address).
 *
 * wouter's own browser location, with one exception: the address a role card opened on /roles put in the bar
 * (`window.roleInPlace`, lib/roleInPlace.ts) reads as /roles. App.tsx hands this hook to wouter's Router, so the
 * routes, the page's ErrorBoundary key, ScrollToTop and the shell (Layout's breadcrumbs, the root strip, the tab bar)
 * all keep the roles page as it is while the bar says the role's own page. Every other address reads as it is.
 *
 * On the first view, so it stays this small.
 */
import type { BaseLocationHook } from "wouter";
import { useBrowserLocation } from "wouter/use-browser-location";

declare global {
  interface Window {
    /** Set by lib/unsavedChanges.ts once a page holds a form: asks about unsaved words, and says whether to go. */
    mayLeave?: () => boolean;
  }
}
/*
 * BACK AND FORWARD ASK BEFORE WORDS ARE LOST. The address has moved by the time a page hears of it, and the router would
 * follow. A browser tells the window's listeners in the order they came, whatever phase they asked for, so the one that
 * may stop the rest has to be here, before the router starts to listen. On a no the address is put back first.
 */
if (typeof window !== "undefined") {
  let href = window.location.href;
  const page = (at: string) => at.split("#")[0];
  const moved = () => { href = window.location.href; };
  for (const kind of ["pushState", "replaceState", "hashchange"]) window.addEventListener(kind, moved);
  window.addEventListener("popstate", (e) => {
    if (page(window.location.href) === page(href) || (window.mayLeave?.() ?? true)) return moved();
    e.stopImmediatePropagation();
    window.history.pushState(window.history.state, "", href);
  });
}

export const usePageLocation: BaseLocationHook = (router?: Parameters<typeof useBrowserLocation>[0]) => {
  const [at, navigate] = useBrowserLocation(router);
  return [at === window.roleInPlace ? "/roles" : at, navigate];
};
