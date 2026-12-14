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

export const usePageLocation: BaseLocationHook = (router?: Parameters<typeof useBrowserLocation>[0]) => {
  const [at, navigate] = useBrowserLocation(router);
  return [at === window.roleInPlace ? "/roles" : at, navigate];
};
