/**
 * THE PAGE'S STATE AT THE PRESS (the fix desk, spec section 4.2; Rye, 4 Dec 2026: "when they click the button after
 * the screenshot we can capture anything else about the page or that we need then").
 *
 * Built in the click or paste handler, BEFORE the form covers the page, so the scroll position, the viewport and the
 * last pages are the ones the person was looking at. It ships with the shell, so it stays tiny: no lingui, no React.
 *
 * WHAT IT HOLDS, and nothing else (ReportContext): the pathname, on Admin the three keys `place`, `view` and `tab`,
 * the viewport, touch, light or dark, the language, the browser family, the booted bundle, how far down the page,
 * the last five page errors (crashReport.ts keeps that ring), and the last five pathnames (the trail below). Never a
 * query string beyond those three keys, a fragment, a body, a header, a cookie, storage, form values, a name or an id.
 * Every string goes through `scrub()` before it is held.
 *
 * `failed` is always empty: the client has no one door for its own API calls (gameFetch is one of several, and most
 * pages call `fetch` directly), and the spec forbids patching `window.fetch`. The field is kept so the shape matches
 * the server's.
 *
 * THE TYPE mirrors spec 4.2 exactly. The server lane owns `shared/fixDeskContext.ts`; the two are reconciled when the
 * pieces are composed, and this local copy then gives way to that one.
 */
import { browserFamily, currentBundle, recentErrors, scrub } from "@/lib/crashReport";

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

/** How many slots each ring keeps. */
export const RING = 5;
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

const trail: string[] = [];

/** The router noted a page change (FixDeskRoot): keep the last five pathnames, a repeat counted once. */
export function notePage(path: string): void {
  const p = cleanPath(path);
  if (trail[trail.length - 1] === p) return;
  trail.push(p);
  if (trail.length > RING) trail.shift();
}

/** Test seam: forget the trail. */
export function resetTrailForTests(): void {
  trail.length = 0;
}

export interface CaptureEnv {
  pathname: string;
  search: string;
  w: number;
  h: number;
  dpr: number;
  touch: boolean;
  theme: string | undefined;
  locale: string;
  ua: string;
  bundle: string;
  scrollY: number;
  errors: readonly { message: string; at: number }[];
  trail: readonly string[];
  now: Date;
}

/** The context from what the page reports, every field checked and bounded. Pure, so the scrub is tested without a page. */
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

/** The context of the page as it stands now. Call it in the handler of the press, before anything opens. */
export function captureReportContext(): ReportContext {
  let touch = false;
  try {
    touch = !!window.matchMedia?.("(pointer: coarse)").matches || (navigator.maxTouchPoints ?? 0) > 0;
  } catch {
    /* no media queries: a mouse, as far as anyone can tell */
  }
  return buildReportContext({
    pathname: window.location.pathname,
    search: window.location.search,
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    touch,
    theme: document.documentElement.dataset.mode,
    locale: document.documentElement.lang || navigator.language || "",
    ua: navigator.userAgent,
    bundle: currentBundle(),
    scrollY: window.scrollY,
    errors: recentErrors(),
    trail,
    now: new Date(),
  });
}

/*
 * THE PRESS OUTLIVES THE PANEL THAT ANSWERS IT. The footer's button captures here (guideFeedback.ts) and the form,
 * which loads a moment later in whichever host opens it, takes it on its first render. Held for one page only.
 */
let held: ReportContext | null = null;

export function holdReportContext(c: ReportContext): void {
  held = c;
}

/** The context held for this page, once; null when nothing was held here. */
export function takeReportContext(pathname: string = typeof window !== "undefined" ? window.location.pathname : "/"): ReportContext | null {
  const c = held;
  held = null;
  return c && c.path === cleanPath(pathname) ? c : null;
}
