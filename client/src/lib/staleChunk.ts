/**
 * A PAGE THAT OUTLIVES A DEPLOY, AND GETS ITSELF BACK.
 *
 * Every release replaces the hashed `/assets/*.js` chunks. A tab, or a phone's
 * home-screen app, opened before the deploy still runs the old entry, and the
 * first time it lazy-loads a page it asks for a chunk that no longer exists.
 * The import fails and the member sees a broken page on a site that works
 * fine for everyone who opened it a minute later. That is what "down on my
 * phone, fine on my laptop" was, right after a deploy.
 *
 * The cure is a reload: `index.html` is served no-cache, so a fresh load runs
 * the new entry and asks for chunks that exist. So the first failed chunk
 * reloads the page, ONCE. A sessionStorage marker remembers that we just did,
 * and a second failure inside the window shows the reload card instead
 * (components/ErrorBoundary.tsx), because a chunk that fails twice is not a
 * stale build any more (offline, a CDN fault) and reloading again would loop.
 * No storage at all means no marker, so no automatic reload either: we cannot
 * prove it would not loop, and the card is a fine answer.
 *
 * NEVER UNDER SOMEBODY WHO IS TYPING (23 Dec 2026). A page asks for its later
 * files while its visitor already fills a form, and a reload empties it. While
 * a text field has the focus or holds words, a missing file is left missing.
 *
 * NEVER OVER SOMEBODY WHO IS LEAVING (1 Jan 2027). A browser that leaves a page stops what it was still loading, and
 * Safari tells the page so, as a module that did not arrive. The page took that for a missing file, reloaded itself, and
 * the person was back where they had left. So before the page reloads for one of its later files, it asks the village which
 * build it serves (`outlived`), and reloads for another build alone. No answer is no reload. A page whose own part is
 * missing has nothing to show, so that one still reloads once for the same build, after `LEAVING_MS`: whoever was
 * leaving is gone by then.
 *
 * This module is on the first page on purpose (main.tsx and the error
 * boundary import it): code that recovers from a missing chunk cannot itself
 * live in a chunk. It is a few hundred bytes and imports only the list of
 * words it matches (shared/staleBuild.ts), which is as small.
 *
 * A COPY PART IS A CHUNK HERE (2026-11-24). A lazy page fetches its long
 * English (a "copy part", client/src/i18n/copySplit.ts) before its chunk runs,
 * and parts are replaced by every release exactly as chunks are. A missing part
 * fails with `copy part <name>: 404`, which this file did not recognise, so a
 * tab open across a deploy showed the plain error page and sent a crash report
 * the server emailed to every admin. It now takes the same one reload.
 */
import { STALE_BUILD_MESSAGES } from "@shared/staleBuild";

/** The marker: when this tab last reloaded itself for a missing chunk. */
export const RELOAD_MARKER = "village.stale-chunk-reload";

/**
 * How long a reload counts as "just now". A fresh load on a slow phone link
 * can take most of a minute before the member taps their way to the next lazy
 * page, so the window is generous; after it, a later deploy in the same tab
 * gets its own one reload.
 */
export const RELOAD_WINDOW_MS = 2 * 60 * 1000;

/**
 * The words each engine uses for a dynamic module that did not arrive, and the
 * words our own copy-part fetch uses for a part this server does not have
 * (client/src/i18n/i18n.ts): both are a page that outlived a deploy. The list
 * lives in shared/staleBuild.ts, because the crash route reads the same one.
 */
export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const name = typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
  if (name === "ChunkLoadError") return true;
  const message =
    typeof err === "string" ? err : typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  return STALE_BUILD_MESSAGES.some((re) => re.test(message));
}

/** The slice of sessionStorage this needs, so a test can hand in its own. */
export interface MarkerStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RecoveryEnv {
  store: () => MarkerStore | null;
  reload: () => void;
  now: () => number;
  /**
   * False when the browser knows it has no connection. Offline, a chunk that
   * fails to arrive says nothing about the build, and a reload would land on
   * the browser's own offline page and lose the page the member was on
   * (performance QA sweep, resilience P2-4). Absent means online.
   */
  online?: () => boolean;
  /** Whether somebody is in a text field, or one holds words: a reload would take them. Absent means no. */
  typing?: () => boolean;
  /** Whether the village serves another build than this page's. Absent means yes. */
  outlived?: () => Promise<boolean>;
}

/** The village's page as it is served now no longer names the script this page runs: every build names its own. */
export async function pageOutlived(): Promise<boolean> {
  const mine = document.querySelector('script[type="module"][src]')?.getAttribute("src");
  const now = await fetch("/", { cache: "no-store" }).then((r) => (r.ok ? r.text() : ""), () => "");
  return !!mine && now.includes('type="module"') && !now.includes(mine);
}

/** `:read-write` leaves out what cannot be typed in: a link shown to copy, a tick, a hidden field. */
export function isTyping(doc: Document | undefined = globalThis.document): boolean {
  const fields = doc?.querySelectorAll<HTMLInputElement>("input:read-write, textarea:read-write") ?? [];
  return Array.from(fields).some((f) => f === doc?.activeElement || !!f.value.trim());
}

const browserEnv: RecoveryEnv = {
  store: () => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  },
  reload: () => window.location.reload(),
  now: () => Date.now(),
  online: () => isOnline(),
  typing: () => isTyping(),
  outlived: pageOutlived,
};

/** False only when the browser says it is offline; a browser that cannot tell counts as online. */
export function isOnline(): boolean {
  try {
    return typeof navigator === "undefined" || navigator.onLine !== false;
  } catch {
    return true;
  }
}

/** How long a broken page waits for a person who may be leaving it, when its build is still the village's. */
export const LEAVING_MS = 4000;

let reloadPending = false;
/** The broken pages that wait for the reload, by what tells them it will not come. */
const waiting = new Set<() => void>();

/** A reload that has not replaced the page by then was stopped: the page is not left empty for it. */
export const STOPPED_MS = 10_000;

/** No reload after all: later failures may ask again, and every page that waits shows its card. */
function noReload(): void {
  reloadPending = false;
  waiting.forEach((tell) => tell());
  waiting.clear();
}

function reloadNow(env: RecoveryEnv): void {
  env.reload();
  setTimeout(noReload, STOPPED_MS);
}

/** True once this page has asked for a reload, so the boundary can stay quiet while it happens. */
export function isReloadPending(): boolean {
  return reloadPending;
}

/** Whether this page may reload itself now, and the marker that it does. */
function claimReload(env: RecoveryEnv): boolean {
  if (env.online?.() === false || env.typing?.()) return false;
  try {
    const store = env.store();
    if (!store) return false;
    const now = env.now();
    const last = Number(store.getItem(RELOAD_MARKER));
    if (Number.isFinite(last) && last > 0 && now - last < RELOAD_WINDOW_MS) return false;
    store.setItem(RELOAD_MARKER, String(now));
    // Read it back: Safari's old private mode accepted a write and kept nothing.
    if (store.getItem(RELOAD_MARKER) !== String(now)) return false;
  } catch {
    return false;
  }
  return (reloadPending = true);
}

/**
 * Reload once for a missing part of the page itself. Returns true when a reload
 * is on its way, false when the member should see the reload card.
 *
 * It comes `LEAVING_MS` after the failure, or as soon as the village says it serves another build. By then the person may
 * have gone back (`brokenPageLeft`), lost the connection or begun to type: then there is no reload, and every broken page
 * that still waits hears `giveUp` and shows its card. Nobody is left on an empty page.
 */
export function reloadOnceForStaleChunk(env: RecoveryEnv = browserEnv, giveUp: () => void = () => {}): boolean {
  const coming = reloadPending;
  if (!coming && !claimReload(env)) return false;
  waiting.add(giveUp);
  if (coming) return true;
  const go = () => {
    clearTimeout(timer);
    if (waiting.size && env.online?.() !== false && !env.typing?.()) return reloadNow(env);
    noReload();
  };
  const timer = setTimeout(go, LEAVING_MS);
  if (env.outlived) void env.outlived().then((old) => old && go());
  else go();
  return true;
}

/** The broken page is no longer on the screen: it waits for no reload. */
export function brokenPageLeft(giveUp: () => void): void {
  waiting.delete(giveUp);
}

/** Test seam: forget that this page asked for a reload. */
export function resetStaleChunkStateForTests(): void {
  reloadPending = false;
  waiting.clear();
}

/**
 * Listen for Vite's own signal. Vite fires `vite:preloadError` when a lazy
 * page's chunk, or a file it depends on, fails to load. We reload once, when
 * this page's build is no longer the village's, and
 * let the error carry on otherwise, so the boundary still sees it and shows
 * the card when a reload is not allowed.
 */
export function installStaleChunkRecovery(target: Pick<Window, "addEventListener"> = window, env: RecoveryEnv = browserEnv): void {
  // Every preload error is a chunk or a file it needs failing to arrive, so
  // the message is not consulted here; the boundary matches on it instead.
  target.addEventListener("vite:preloadError", () => {
    void Promise.resolve(env.outlived?.() ?? true).then((old) => old && !reloadPending && claimReload(env) && reloadNow(env));
  });
}
