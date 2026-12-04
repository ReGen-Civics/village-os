/**
 * THE PAGE'S STATE AT THE PRESS (the fix desk, spec 4.2; Rye, 4 Dec 2026: "when they click the button after the
 * screenshot we can capture anything else about the page or that we need then").
 *
 * The shell reads the page in the press itself (fixDeskCapture.ts); this half, in the form's lazy chunk, turns that
 * reading into the report's context, every field checked and bounded, before anything is shown or sent.
 *
 * WHAT IT HOLDS, and nothing else (ReportContext): the pathname, on Admin the three keys `place`, `view` and `tab`,
 * the viewport, touch, light or dark, the language, the browser family, the booted bundle, how far down the page,
 * the last five page errors (crashReport.ts keeps that ring), and the last five pathnames. Never a query string beyond
 * those three keys, a fragment, a body, a header, a cookie, storage, form values, a name or an id. Every string goes
 * through `scrub()`.
 *
 * `failed` is always empty: the client has no one door for its own API calls (gameFetch is one of several, and most
 * pages call `fetch` directly), and the spec forbids patching `window.fetch`. The field is kept so the shape matches
 * the server's.
 *
 * THE TYPE mirrors spec 4.2 exactly. The server lane owns `shared/fixDeskContext.ts`; the two are reconciled when the
 * pieces are composed, and this local copy then gives way to that one.
 */
import { browserFamily, scrub } from "@/lib/crashReport";
import { captureNow, RING, takeCapture, type CaptureEnv } from "./fixDeskCapture";

export interface ReportContext {
  v: 1;
  /** Pathname only: no query, no fragment. */
  path: string;
  /** Admin only: these three keys, nothing else from the query. */
  view?: { place?: string; view?: string; tab?: string };
  viewport: { w: number; h: number; dpr: number };
  touch: boolean;
  theme: "light" | "dark";
  locale: string;
  /** The short family-and-major string crashReport already sends. */
  browser: string;
  /** bootedBundle(). */
  bundle: string;
  scrollY: number;
  /** The last 5 at most, scrubbed, 300 characters each. */
  errors: { message: string; at: number }[];
  /** The last 5 at most, pathname only. Empty: see the header. */
  failed: { method: string; path: string; status: number; at: number }[];
  /** The last 5 pathnames. */
  trail: string[];
  capturedAt: string;
}

const PATH_MAX = 200;
const VIEW_KEYS = ["place", "view", "tab"] as const;

/** A pathname, made safe to hold: no query, no fragment, scrubbed, bounded. Pure. */
export function cleanPath(raw: string): string {
  const p = scrub((raw || "/").split(/[?#]/)[0]).slice(0, PATH_MAX);
  return p.startsWith("/") ? p : `/${p}`;
}

const isAdminPath = (p: string): boolean => p === "/admin" || p.startsWith("/admin/");

/** On Admin, the place, view and tab from the query, each a short plain key; nothing else, and nothing off Admin. Pure. */
export function adminView(path: string, search: string): ReportContext["view"] | undefined {
  if (!isAdminPath(path)) return undefined;
  const q = new URLSearchParams(search);
  const out: NonNullable<ReportContext["view"]> = {};
  for (const k of VIEW_KEYS) {
    const v = q.get(k);
    if (v && /^[\w.-]{1,40}$/.test(v)) out[k] = scrub(v);
  }
  return Object.keys(out).length ? out : undefined;
}

/** The context from what the page reported, every field checked and bounded. Pure, so the scrub is tested without a page. */
export function buildReportContext(env: CaptureEnv): ReportContext {
  const path = cleanPath(env.pathname);
  const view = adminView(path, env.search);
  const int = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);
  return {
    v: 1,
    path,
    ...(view ? { view } : {}),
    viewport: { w: int(env.w), h: int(env.h), dpr: Number.isFinite(env.dpr) ? Math.round(env.dpr * 100) / 100 : 1 },
    touch: !!env.touch,
    theme: env.theme === "dark" ? "dark" : "light",
    locale: /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(env.locale) ? env.locale.slice(0, 20) : "",
    browser: env.ua ? browserFamily(env.ua) : "",
    bundle: env.bundle.slice(0, 60),
    scrollY: int(env.scrollY),
    errors: env.errors.slice(-RING).map((e) => ({ message: scrub(String(e.message)).slice(0, 300), at: int(e.at) })),
    failed: [],
    trail: env.trail.slice(-RING).map(cleanPath),
    capturedAt: env.now.toISOString(),
  };
}

/** The context for a form that opens now: the reading held from the press on this page, or the page as it stands. */
export function contextForForm(): ReportContext {
  return buildReportContext(takeCapture() ?? captureNow());
}
