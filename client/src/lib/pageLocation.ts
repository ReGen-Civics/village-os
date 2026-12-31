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
    /** Set by lib/unsavedChanges.ts once a page holds a form. True stops everybody after it from hearing of the move. */
    askBeforeBack?: () => boolean;
  }
}
// Back and Forward. A browser tells the window's listeners in the order they came, whatever phase they asked for, so the
// one that may stop the rest has to be here, before the router starts to listen.
if (typeof window !== "undefined") window.addEventListener("popstate", (e) => { if (window.askBeforeBack?.()) e.stopImmediatePropagation(); });

export const usePageLocation: BaseLocationHook = (router?: Parameters<typeof useBrowserLocation>[0]) => {
  const [at, navigate] = useBrowserLocation(router);
  return [at === window.roleInPlace ? "/roles" : at, navigate];
};
