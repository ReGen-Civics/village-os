/**
 * THE PAGE'S STATE AT THE PRESS (the fix desk, spec 4.2; Rye, 4 Dec 2026: "when they click the button after the
 * screenshot we can capture anything else about the page or that we need then").
 *
 * The shell reads the page in the press itself (fixDeskCapture.ts); this half, in the form's lazy chunk, turns that
 * reading into the report's context, every field checked and bounded by the server's own rules, before anything is
 * shown or sent. The TYPE and the rules' pieces are the server's (shared/fixDeskContext.ts); a test feeds what this
 * builds through the server's `sanitizeReportContext` and requires it back unchanged, so the two never drift.
 *
 * WHAT IT HOLDS, and nothing else: the pathname, on Admin the three keys `place`, `view` and `tab`, the viewport,
 * touch, light or dark, the language, the browser family, the booted bundle, how far down the page, the last five
 * page errors (crashReport.ts keeps that ring), and the last five pathnames. Never a query string beyond those three
 * keys, a fragment, a body, a header, a cookie, storage, form values, a name or an id.
 *
 * `failed` is always empty: the client has no one door for its own API calls (gameFetch is one of several, and most
 * pages call `fetch` directly), and the spec forbids patching `window.fetch`.
 */
import { browserFamily } from "@/lib/crashReport";
import { CONTEXT_MESSAGE_MAX, CONTEXT_RING_MAX, cleanContextPath, scrubContextText, type ReportContext } from "@shared/fixDeskContext";
import { captureNow, takeCapture, type CaptureEnv } from "./fixDeskCapture";

/** The words Admin's address may carry, the server's own shape (shared/fixDeskContext.ts, VIEW_WORD). */
const VIEW_WORD = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LOCALE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const CONTROL = /[\u0000-\u001f\u007f]/g;
/** An error's time the server keeps: a millisecond time from 2020 to 2100. */
const AT_MIN = 1_577_836_800_000;
const AT_MAX = 4_102_444_800_000;

/**
 * A pathname, made safe to hold: no query, no fragment, no origin, scrubbed, bounded; "/" when it is none of those. Pure.
 *
 * A SECRET SEGMENT NEVER LEAVES THE BROWSER: `cleanContextPath` is the server's own rule, so a door code, a link made for
 * one person or a share key carried in the path (shared/fixDeskContext.ts, SECRET_PATH_SEGMENTS) is blanked here, in the
 * path and in every trail entry, before the context is shown or sent. The shell's ring (fixDeskCapture.ts) holds raw
 * pathnames in memory only, as the address bar does, so the first page pays nothing for the rule.
 */
export function cleanPath(raw: string): string {
  return cleanContextPath(raw) ?? "/";
}

/** An error's message as the server keeps it: no control characters, no query or fragment, no origin, scrubbed. Pure. */
function cleanMessage(raw: string): string {
  const text = raw
    .replace(CONTROL, " ")
    .replace(/(\S)[?#]\S*/g, "$1")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s/]*/gi, "");
  return scrubContextText(text).replace(/\s+/g, " ").trim().slice(0, CONTEXT_MESSAGE_MAX);
}

const isAdminPath = (p: string): boolean => p === "/admin" || p.startsWith("/admin/");

/** On Admin, the place, view and tab from the query, each a short plain key; nothing else, and nothing off Admin. Pure. */
export function adminView(path: string, search: string): ReportContext["view"] | undefined {
  if (!isAdminPath(path)) return undefined;
  const q = new URLSearchParams(search);
  const out: NonNullable<ReportContext["view"]> = {};
  for (const k of ["place", "view", "tab"] as const) {
    const v = q.get(k);
    if (v && VIEW_WORD.test(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

const bounded = (n: number, max: number): number => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0);

/** The context from what the page reported, every field checked and bounded. Pure, so the scrub is tested without a page. */
export function buildReportContext(env: CaptureEnv): ReportContext {
  const path = cleanPath(env.pathname);
  const view = adminView(path, env.search);
  const dpr = Number.isFinite(env.dpr) && env.dpr > 0 && env.dpr <= 16 ? Math.round(env.dpr * 100) / 100 : 1;
  return {
    v: 1,
    path,
    ...(view ? { view } : {}),
    viewport: { w: bounded(env.w, 100_000), h: bounded(env.h, 100_000), dpr },
    touch: !!env.touch,
    theme: env.theme === "dark" ? "dark" : "light",
    // "und" is BCP 47's "not determined": the server refuses a context with no locale, so an unreadable one says so.
    locale: LOCALE.test(env.locale) ? env.locale : "und",
    browser: env.ua ? browserFamily(env.ua).replace(/[^\w .-]/g, "").slice(0, 40) : "",
    bundle: /^[\w-]{0,60}$/.test(env.bundle) ? env.bundle : "",
    scrollY: bounded(env.scrollY, 10_000_000),
    errors: env.errors
      .map((e) => ({ message: cleanMessage(String(e.message)), at: Math.round(e.at) }))
      .filter((e) => e.message && e.at >= AT_MIN && e.at <= AT_MAX)
      .slice(-CONTEXT_RING_MAX),
    failed: [],
    trail: env.trail.flatMap((p) => cleanContextPath(p) ?? []).slice(-CONTEXT_RING_MAX),
    capturedAt: env.now.toISOString(),
  };
}

/** The context for a form that opens now: the reading held from the press on this page, or the page as it stands. */
export function contextForForm(): ReportContext {
  return buildReportContext(takeCapture() ?? captureNow());
}
