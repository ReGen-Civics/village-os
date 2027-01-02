/**
 * THE SHEET'S TABS: Today, Road, Roles, Powers, Inventory and Party (B+, the lead's pick, 8 Dec 2026). The strip sits
 * at the top of the page, sticky under the site header, and ONE page shows at a time, at every width (the lead, 8 Dec
 * 2026: keep the tabs at the top, and "desktop could also have those pages"). Today is the first page. They used to be the phone's five (Today, My work, My roles, My treasury, Sheet) and a desktop drew every
 * section at once, which made the page about 13,000px tall at 1440.
 *
 *   today       the search, the horizon, your card and the quest log (the lead, 8 Dec 2026: the tabs at the top)
 *   road        your path, its next step, the paths you may walk, and your own words
 *   roles       the work roles you hold, My moon and next season
 *   powers      what the village has entrusted to you
 *   inventory   tokens, cash owed, the ledger and what you have borrowed
 *   party       who you invited and who you are with
 *   agents      what your agents do as you, and the door to the Macaw Nest
 *
 * "log" is not a tab: it names the quest log above them (the asks, your tasks, the board), so an anchor there opens
 * the log in full instead of switching a tab. "words" is the Road's fold of the member's own words (what they wrote
 * when they joined, their journal, their Gene Keys card): an anchor there opens the Road and the fold.
 *
 * It is a real tablist (WAI-ARIA: arrow keys, Home and End move between tabs and select them), sticky under the site
 * header on a phone, where the page is long.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

export const PROFILE_TABS = ["today", "road", "roles", "powers", "inventory", "party", "agents"] as const;
export type SheetTab = (typeof PROFILE_TABS)[number];
/** A place on the sheet: one of the tabs, or the quest log above them. */
export type ProfileTab = SheetTab | "log" | "words";

const LABEL: Record<SheetTab, MessageDescriptor> = {
  today: msg({ message: "Today", context: "ProfileTabs: the sheet's first tab, your card and what waits on you" }),
  road: msg({ message: "Road", context: "ProfileTabs: the sheet's tab, your path and its next step" }),
  roles: msg({ message: "Roles", context: "ProfileTabs: the sheet's tab, the work roles you hold" }),
  powers: msg({ message: "Powers", context: "ProfileTabs: the sheet's tab, what the village entrusted to you" }),
  inventory: msg({ message: "Inventory", context: "ProfileTabs: the sheet's tab, what you hold: tokens, cash owed, what you borrowed" }),
  party: msg({ message: "Party", context: "ProfileTabs: the sheet's tab, who you invited and who you are with" }),
  agents: msg({ message: "Agents", context: "ProfileTabs: the sheet's tab, your agents and the door to the Macaw Nest" }),
};

/** The id of a tab's panel, for `aria-controls` and the panel's own id. */
export const panelId = (tab: SheetTab) => `sheet-panel-${tab}`;
/** The id of a tab's button, for the panel's `aria-labelledby`. */
export const tabButtonId = (tab: SheetTab) => `sheet-tab-${tab}`;

/** Which place on the sheet an anchor in the address lives on, so /profile#cash-owed opens Inventory. */
export const TAB_OF_ANCHOR: Record<string, ProfileTab> = {
  about: "today",
  "my-tasks": "log",
  "your-quests": "log",
  waiting: "log",
  "my-week": "log",
  companions: "log",
  treasury: "inventory",
  "cash-owed": "inventory",
  wallet: "inventory",
  hypha: "inventory",
  ledger: "inventory",
  redeem: "inventory",
  ventures: "inventory",
  "venture-redemptions": "inventory",
  "send-tokens": "inventory",
  "my-needs": "party",
  invite: "party",
  "sheet-paths": "road",
  "your-words": "words",
  "joining-words": "words",
  journal: "words",
  "gene-keys": "words",
  roles: "roles",
  // The role cards (MyRoleCards): the section, and each role by `#role-<id>` (tabOfAnchor below).
  "sheet-roles": "roles",
  "my-moon": "roles",
  powers: "powers",
  agents: "agents",
  // A tab's own name, which the strip writes into the address so a reload, a Back or a shared link opens it again.
  road: "road",
  inventory: "inventory",
  party: "party",
  // The path's own doors (shared/yourPath.ts): each opens the tab its section lives on.
  "your-path": "road",
  "before-you-start": "road",
  onboarding: "road",
};

/** The place an anchor opens: the table above, a path's card on the Road, a role's card on Roles. */
export function tabOfAnchor(hash: string): ProfileTab | undefined {
  return TAB_OF_ANCHOR[hash] ?? (hash.startsWith("path-") ? "road" : hash.startsWith("role-") ? "roles" : undefined);
}

/**
 * Bring the anchor into view once its tab shows it, and keep it there while the page fills in.
 *
 * A section on another phone tab is `display: none` until the tab opens, and the reads above it land
 * one by one after the jump, some seconds apart (QA round 2: on a desktop, /profile#my-moon ended 6,900px
 * off once the cards above it arrived). So this scrolls as soon as the target is drawn, and again each
 * time something above pushes it, for up to `withinMs`. A pause between reads proves nothing, so it does
 * not stop on one. The target's own scroll-margin (the sheet sets one under its sticky bars) decides
 * where it lands.
 *
 * THE READER ALWAYS WINS (QA round 3). It lets go the moment the reader takes the page: a wheel, a touch,
 * a key or a press (never one inside a dialog: closing the level-up moment with Escape is not a scroll),
 * or a scroll it did not make, before its first placement as well as after. On `arrival` (the page
 * opening on the hash, not a jump made on the page) a page already scrolled with nothing drawn yet means
 * the reader got there first: it does not follow at all.
 *
 * COMING BACK IS NOT ARRIVING (QA round 4). On a reload or a Back (`back`), the page's early moves are
 * the browser's, never the reader's, so they stop nothing; with the reader's saved place (`offset`, from
 * savePlace) it puts them back beside the anchor exactly where they were, and without one, onto it.
 *
 * Returns a stop, for a newer jump to cancel an older one.
 */
export function scrollWhenShown(
  id: string,
  {
    withinMs = 10000,
    stepMs = 100,
    arrival = false,
    offset,
    back = false,
    onDone,
  }: { withinMs?: number; stepMs?: number; arrival?: boolean; offset?: number; back?: boolean; onDone?: () => void } = {},
): () => void {
  const started = Date.now();
  const startY = window.scrollY;
  // Coming back (a reload, a Back, a saved place): the page's first moves are the browser putting the
  // reader back, never the reader, so they neither stop the follow nor keep it from starting. With a
  // saved place the reader goes back to it; without one, onto the anchor.
  const returning = back || offset !== undefined;
  const toPlace = offset !== undefined;
  let last: number | null = null;
  let placedAt: number | null = null;
  let timer = 0;
  let done = false;
  const drawn = () => {
    const el = document.getElementById(id);
    return el && el.getClientRects().length > 0 ? el : null;
  };
  if (arrival && !returning && startY > 2 && !drawn()) {
    onDone?.();
    return () => undefined;
  }
  const LET_GO = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  // The page keeps the reader's place itself (savePlace), so the browser's own restore is held off for
  // this entry: left on, it put a reloaded reader back late and wrong, after the follow had placed them.
  // ProfileTabs hands it back as the profile goes, so other pages keep theirs.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  // The browser's scroll anchoring is held off while this follows: it keeps the page on whatever it picks
  // as content lands, and once picked a node 5,600px below My moon (QA round 4), a move this then took
  // for the reader's. The follow is doing that job for the one node that matters.
  const root = document.documentElement;
  const anchoring = root.style.overflowAnchor;
  root.style.overflowAnchor = "none";
  const stop = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    root.style.overflowAnchor = anchoring;
    LET_GO.forEach((e) => window.removeEventListener(e, onInput));
    onDone?.();
  };
  const onInput = (e: Event) => {
    // A press or a key inside a dialog is about the dialog (Escape closing the level-up moment).
    if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
    stop();
  };
  LET_GO.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
  /** Where on the screen the target belongs: the reader's own place when coming back, else its scroll margin. */
  const wanted = (el: Element) => (toPlace ? -(offset as number) : parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
  const tick = () => {
    if (done) return;
    // Before the first placement, any move of the page is the reader's: none of it is ours yet.
    if (!returning && placedAt === null && Math.abs(window.scrollY - startY) > 2) {
      stop();
      return;
    }
    const el = drawn();
    if (el) {
      const top = el.getBoundingClientRect().top;
      const at = top + window.scrollY;
      const moved = last === null || Math.abs(at - last) >= 1;
      if (!moved && placedAt !== null && Math.abs(window.scrollY - placedAt) > 2) {
        // Somebody else put it exactly where it belongs (the page's own instant scroll): that is a placement.
        if (Math.abs(top - wanted(el)) <= 2) placedAt = window.scrollY;
        else {
          // The target held still and the page moved anyway: the reader scrolled it (a scrollbar drag fires none of the events above).
          stop();
          return;
        }
      }
      if (moved) {
        // Instant: the sheet scrolls smoothly, and a glide would still be moving at the next check.
        if (toPlace) window.scrollTo({ top: at + (offset as number), behavior: "instant" as ScrollBehavior });
        else el.scrollIntoView?.({ block: "start", behavior: "instant" as ScrollBehavior });
        last = at;
        placedAt = window.scrollY;
      }
    }
    if (Date.now() - started >= withinMs) {
      stop();
      return;
    }
    timer = window.setTimeout(tick, stepMs);
  };
  tick();
  return stop;
}

/**
 * THE READER'S PLACE, KEPT FOR A RELOAD OR A BACK (QA round 4: pull-to-refresh on #my-moon came back
 * 5,500px off). The page keeps, in its own history entry, where the reader sits relative to the anchor
 * the address names, so coming back puts them there again however the reads above it land.
 */
export const PLACE_KEY = "profileAnchorPlace";

export function savedPlace(id: string, state: unknown = history.state): number | undefined {
  const place = state && typeof state === "object" ? (state as Record<string, unknown>)[PLACE_KEY] : null;
  if (!place || typeof place !== "object") return undefined;
  const p = place as { id?: unknown; offset?: unknown };
  return p.id === id && typeof p.offset === "number" && Number.isFinite(p.offset) ? p.offset : undefined;
}

export function savePlace(id: string): void {
  const el = document.getElementById(id);
  if (!el || el.getClientRects().length === 0) return;
  try {
    const state = history.state && typeof history.state === "object" ? history.state : {};
    history.replaceState({ ...state, [PLACE_KEY]: { id, offset: Math.round(-el.getBoundingClientRect().top) } }, "");
  } catch {
    /* a browser that refuses the write keeps the old place; the next arrival still lands on the anchor */
  }
}

/** This very address was loaded by a reload, or a Back or Forward: the reader is coming back, not arriving. */
export function cameBack(): boolean {
  try {
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    return (nav?.type === "reload" || nav?.type === "back_forward") && nav.name === window.location.href;
  } catch {
    return false;
  }
}

export default function ProfileTabs({ tab, onTab, counts }: { tab: SheetTab; onTab: (t: ProfileTab) => void; counts?: Partial<Record<SheetTab, number | null>> }) {
  const { t, i18n } = useLingui();
  const listRef = useRef<HTMLDivElement | null>(null);
  /** More tabs wait past the strip's right edge (a phone): the edge fades, so the reader knows to swipe. */
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const l = listRef.current;
    if (l) setMore(l.scrollLeft + l.clientWidth < l.scrollWidth - 4);
  }, []);
  // The chosen tab is always in sight: /profile#agents on a phone used to select a tab off the strip's edge. Again when
  // a count lands or the face loads, since either widens the tabs before it.
  const countsKey = JSON.stringify(counts ?? {});
  useEffect(() => {
    const bring = () => {
      const l = listRef.current;
      const b = l?.querySelector<HTMLElement>(`#${tabButtonId(tab)}`);
      if (l && b) {
        // Where the tab sits along the strip's own scroll, measured on screen (offsetLeft counts from another box).
        const left = b.getBoundingClientRect().left - l.getBoundingClientRect().left + l.scrollLeft;
        const right = left + b.getBoundingClientRect().width;
        if (left < l.scrollLeft) l.scrollLeft = Math.max(0, left - 16);
        else if (right > l.scrollLeft + l.clientWidth) l.scrollLeft = right - l.clientWidth + 16;
      }
      measure();
    };
    bring();
    let alive = true;
    void document.fonts?.ready.then(() => alive && bring());
    return () => {
      alive = false;
    };
  }, [tab, countsKey, measure]);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);
  /** Choose a tab, and say it in the address (replaced, never pushed: a tab is a view of this page, not a page). */
  const choose = (k: SheetTab) => {
    onTab(k);
    try {
      const url = k === "today" ? window.location.pathname + window.location.search : `${window.location.pathname}${window.location.search}#${k}`;
      history.replaceState(history.state, "", url);
    } catch {
      /* the address keeps its old hash; the tab still opens */
    }
  };
  // A hash that names a section on another tab opens that tab first.
  useEffect(() => {
    let settling: (() => void) | null = null;
    // While a follow runs the page is ours, not the reader's: a scroll then is no place of theirs to keep.
    let following = false;
    // The first call is the page opening on its hash; every later one is a jump made on the page.
    let arrival = true;
    const go = () => {
      const first = arrival;
      arrival = false;
      const hash = window.location.hash.replace(/^#/, "");
      // A path's own card (/profile#path-<id>, the bar's path slot) lives on the Road.
      const t = tabOfAnchor(hash);
      if (!t) return;
      onTab(t);
      settling?.();
      const target = decodeURIComponent(hash);
      // Coming back to the page (its own saved place, or a reload or Back with none) follows like an arrival
      // that nobody scrolled first: the scroll the browser restores is not the reader's.
      const place = first ? savedPlace(target) : undefined;
      const back = first && cameBack();
      following = true;
      settling = scrollWhenShown(target, { arrival: first && !back, offset: place, back, onDone: () => (following = false) });
    };
    go();
    // Keep the reader's place beside the anchor once a scroll settles, and a save still waiting as the page
    // goes. Never a fresh read on the way out: the page measured 48px off then, on a phone (QA round 4).
    let saving = 0;
    const save = () => {
      const target = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (tabOfAnchor(target)) savePlace(target);
    };
    const onScroll = () => {
      window.clearTimeout(saving);
      saving = following ? 0 : window.setTimeout(() => {
        saving = 0;
        save();
      }, 250);
    };
    const onHide = () => {
      if (!saving) return;
      window.clearTimeout(saving);
      saving = 0;
      save();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    window.addEventListener("hashchange", go);
    // wouter's own event: tapping the bar's path slot while already on the profile changes only the hash.
    window.addEventListener("pushState", go);
    return () => {
      window.removeEventListener("hashchange", go);
      window.removeEventListener("pushState", go);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onHide);
      // A save still waiting would write into the entry the reader is leaving for.
      window.clearTimeout(saving);
      settling?.();
      // By now the address is the next page's (a link inside the app): it gets the browser's restore back. Always
      // "auto", never what the profile found: on an entry the profile had already taken that was "manual", and
      // handing it on left a reload or Back on every later page at the top (QA round 5).
      if ("scrollRestoration" in history) history.scrollRestoration = "auto";
    };
  }, [onTab]);

  /** Arrow keys, Home and End move along the tabs and select as they go (the automatic-activation pattern). */
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const at = PROFILE_TABS.indexOf(tab);
    const to =
      e.key === "ArrowRight" ? (at + 1) % PROFILE_TABS.length
      : e.key === "ArrowLeft" ? (at - 1 + PROFILE_TABS.length) % PROFILE_TABS.length
      : e.key === "Home" ? 0
      : e.key === "End" ? PROFILE_TABS.length - 1
      : -1;
    if (to < 0) return;
    e.preventDefault();
    const next = PROFILE_TABS[to];
    choose(next);
    listRef.current?.querySelector<HTMLButtonElement>(`#${tabButtonId(next)}`)?.focus();
  };

  return (
    <div className="border-b border-dash-edge" data-sheet-tabs="">
      <div
        ref={listRef}
        role="tablist"
        aria-label={t({ message: "Your sheet", context: "ProfileTabs, the tablist's name" })}
        onScroll={measure}
        data-more={more ? "" : undefined}
        className={`flex gap-1 overflow-x-auto py-2 sm:gap-2 sm:py-3 [scrollbar-width:none] ${more ? "[mask-image:linear-gradient(to_right,black_80%,transparent)]" : ""}`}
      >
        {PROFILE_TABS.map((k) => {
          const on = tab === k;
          const count = counts?.[k];
          return (
            <button
              key={k}
              id={tabButtonId(k)}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={panelId(k)}
              tabIndex={on ? 0 : -1}
              onKeyDown={onKey}
              onClick={() => choose(k)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                on ? "bg-dash-gold text-dash-gold-ink" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {i18n._(LABEL[k])}
              {typeof count === "number" && count > 0 ? (
                <span className={`rounded-full border px-1.5 text-xs leading-5 ${on ? "border-dash-gold-ink/40" : "border-border"}`}>{count}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
