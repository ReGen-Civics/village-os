/**
 * A ROLE OPENED IN PLACE ON /roles SHOWS ITS OWN ADDRESS (Rye, 11 Dec 2026: "yes add copy link").
 *
 * Opening a role's card on /roles puts that role's own page, `/roles/<slug>`, in the address bar, so what a reader
 * copies from it is the role's share link; closing the card puts `/roles` back. Opening `/roles/<slug>` from a link
 * still draws the role's own page (RoleShare.tsx), as before.
 *
 * The address is replaced, never pushed: Back still leaves /roles, and no step of opening and closing cards is a
 * page in the history. wouter hears a replaced address, and the app keys its page, its scroll and its focus on the
 * address (App.tsx `Router`, ScrollToTop.tsx), so `window.roleInPlace` names the one address that is still /roles:
 * those two read it as /roles, and the page stays where the reader is. It lives in memory only, so a reload of
 * `/roles/<slug>` opens the role's own page, the same as any link to it.
 *
 * Only on /roles. The steward page draws the same founding team and keeps its own address.
 */

declare global {
  interface Window {
    /** The address a role card opened on /roles shows, read as /roles by App.tsx `Router` and ScrollToTop.tsx. */
    roleInPlace?: string;
  }
}

const ROLES = "/roles";

/** The query /roles had when a card first took the address, given back when the last card closes. */
let kept = "";

/**
 * Shows `path`, a role's own page, while its card is open on /roles; `null` puts /roles back. Does nothing on any
 * other page, or once the reader has left /roles.
 */
export function showRoleInPlace(path: string | null): void {
  if (typeof window === "undefined") return;
  const at = window.location.pathname;
  if (at !== ROLES && at !== window.roleInPlace) return;
  if (at === ROLES) kept = window.location.search;
  // Named before the address changes: wouter re-reads the address as soon as it is replaced.
  window.roleInPlace = path ?? undefined;
  const next = path ?? `${ROLES}${kept}`;
  if (`${at}${window.location.search}` !== next) window.history.replaceState(window.history.state, "", next);
  if (!path) kept = "";
}

/**
 * Forgets the address when the cards that set it go, so a later link to that role opens its own page. Still on that
 * address (the cards went while the reader stayed on /roles), /roles comes back first; after a link away, nothing moves.
 */
export function leaveRoleInPlace(): void {
  if (typeof window === "undefined") return;
  if (window.roleInPlace && window.location.pathname === window.roleInPlace) showRoleInPlace(null);
  window.roleInPlace = undefined;
  kept = "";
}
