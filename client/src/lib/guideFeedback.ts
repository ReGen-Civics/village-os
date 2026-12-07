/**
 * THE WAY INTO "FIXES & FEATURES", wherever a page offers it (the fix desk, 4 Dec 2026; before that the fold of
 * /feedback into the guide's panel, 26 Nov 2026: "share with scarlet and that goes into our own queue").
 *
 * The form is hosted ONCE, at the app's root (components/feedback/FixDeskRoot.tsx), over the page the member is
 * looking at, so the page they mean is the page a screenshot shows. The ways in:
 *
 *   - `openGuideFeedback()`, for a button on the page: the footer's "Fixes & features", the guide's door, the phone's
 *     round button (mobile/FixesButton.tsx);
 *   - `#feedback` on any address, heard by the root and taken off;
 *   - `/feedback`, the old page's address, which goes back to the page the member came from with `#feedback` on it
 *     (App.tsx), so a bookmark or a link in an old email still lands;
 *   - a picture pasted anywhere outside a text field, and `#report-<id>`, both heard by the root.
 *
 * THE LOADING SCREEN'S CORNER IS CURED BY THE HOST'S PLACE. The form used to live in the corner's panel
 * (mobile/MobileFab.tsx), and while a lazy page loaded, its loading screen drew a corner of its own that heard the
 * request, opened the form and was then unmounted with the page that replaced it (fold QA round 1: a cold /feedback
 * lost the form 12 times in 16). This module held the request per page to work around that. The root is mounted
 * once, outside every Layout and every loading screen, so nothing unmounts it and nothing needs holding.
 *
 * Tiny on purpose: it ships with the shell, and the form itself loads only when the door opens.
 */
import { captureNow, holdCapture } from "@/components/feedback/fixDeskCapture";

export const FEEDBACK_HASH = "#feedback";
export const OPEN_FEEDBACK_EVENT = "guide:open-feedback";

/**
 * Open the form, over the page as it stands. The page is read HERE, in the press, before the form draws over it
 * (the fix desk, spec 4.2), and held for the root, which takes the reading as it opens.
 */
export function openGuideFeedback(): void {
  holdCapture(captureNow());
  window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_EVENT));
}

let heldPrefill: string | null = null;

/**
 * Open the form with its words already written, for a door that knows what the person means (Edit words' "Ask for a
 * change", components/words). The root takes the words as it opens, so they are never kept for a later open.
 */
export function openGuideFeedbackWith(words: string): void {
  heldPrefill = words;
  openGuideFeedback();
}

/** The words a door held for the form that is opening now, once. */
export function takePrefill(): string | undefined {
  const words = heldPrefill ?? undefined;
  heldPrefill = null;
  return words;
}

let lastPage: string | null = null;

/** The root tells this module each page the router lands on, so `/feedback` can send the member back. */
export function rememberPage(path: string): void {
  if (!path.startsWith("/feedback")) lastPage = path;
}

/**
 * Where `/feedback` sends a member: the page they were on in this tab, else the page that linked
 * here from this site, else the home page. Never Admin. Pure over its inputs.
 */
export function feedbackReturnPath(o: { last: string | null; referrer: string; origin: string }): string {
  const usable = (p: string | null | undefined): p is string =>
    !!p && p.startsWith("/") && !p.startsWith("//") && !p.startsWith("/feedback") && p !== "/admin" && !p.startsWith("/admin/") && !p.startsWith("/admin?");
  if (usable(o.last)) return o.last;
  try {
    const ref = new URL(o.referrer);
    if (ref.origin === o.origin && usable(ref.pathname)) return ref.pathname;
  } catch {
    /* no referrer, or not one this site sent */
  }
  return "/";
}

/** The address `/feedback` redirects to, `#feedback` on the end. */
export function feedbackRedirectTarget(): string {
  return `${feedbackReturnPath({ last: lastPage, referrer: document.referrer, origin: window.location.origin })}${FEEDBACK_HASH}`;
}
