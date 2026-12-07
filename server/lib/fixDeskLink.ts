/**
 * WHERE A FEEDBACK NOTIFICATION TAKES ITS READER (docs/FIX_DESK_SPEC.md section 2.3).
 *
 * Rye, 4 Dec 2026: "can give an update in their notifications that connects to the page". So every notice about
 * a report links to the page it was reported from, with `#report-<id>` on the end, and arriving there opens the
 * report's card. It used to link to /profile.
 *
 * The stored page address came from a browser, so it is parsed and checked, never trusted:
 *   - it must parse as a URL whose ORIGIN is this village's own (FRONTEND_URL). A `startsWith` on the raw string
 *     is not a same-origin check: `https://village.example.evil.test` starts with `https://village.example`.
 *   - its path must start with one `/` (never `//`, which a browser reads as another host).
 *   - the query and fragment it may carry are dropped. For Admin the place, view and tab are rebuilt from the
 *     captured context (shared/fixDeskContext.ts), and only when each matches a known key.
 * Anything else falls back to /profile#report-<id>, where "Your reports" lives.
 *
 * Pure apart from reading FRONTEND_URL in `villageOrigin`.
 */
import { ADMIN_PLACES, ADMIN_TABS } from "../../shared/adminTabs";
import { reportAnchor } from "../../shared/fixDesk";
import type { ReportContext } from "../../shared/fixDeskContext";

export const FALLBACK_REPORT_PAGE = "/profile";

/** This village's own origin, from FRONTEND_URL, or null when it is unset or does not parse. */
export function villageOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const raw = String(env.FRONTEND_URL ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** A key from Admin's address, the shape the garden's place kit accepts (client/src/components/admin/gardenMount/placeKit.ts VIEW_KEY). */
const VIEW_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PLACES = new Set<string>(ADMIN_PLACES);
const TABS = new Set<string>(ADMIN_TABS.map((t) => t.key));

/** Admin's query rebuilt from the captured view, keeping only known keys. Empty when nothing is known. */
function adminQuery(view: ReportContext["view"] | undefined): string {
  const q = new URLSearchParams();
  const place = view?.place;
  if (place && PLACES.has(place)) {
    q.set("place", place);
    // The views are declared by each place in the client (place.ts); the server knows their shape, never their list.
    if (view?.view && VIEW_KEY.test(view.view)) q.set("view", view.view);
  } else if (view?.tab && TABS.has(view.tab)) {
    q.set("tab", view.tab);
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/**
 * The link a notice about report `id` carries: the reported page's path on this village with `#report-<id>`, or
 * `/profile#report-<id>` when the stored address is not this village's own. Pure.
 */
export function reportLink(
  id: string,
  pageUrl: unknown,
  ownOrigin: string | null,
  view?: ReportContext["view"],
): string {
  const anchor = reportAnchor(id);
  const fallback = `${FALLBACK_REPORT_PAGE}${anchor}`;
  if (!ownOrigin || typeof pageUrl !== "string" || !pageUrl.trim()) return fallback;
  let u: URL;
  try {
    u = new URL(pageUrl.trim());
  } catch {
    return fallback;
  }
  if (u.origin !== ownOrigin) return fallback;
  const path = u.pathname;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return fallback;
  const query = path === "/admin" || path.startsWith("/admin/") ? adminQuery(view) : "";
  return `${path}${query}${anchor}`;
}
