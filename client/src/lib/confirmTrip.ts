/**
 * TO GOOGLE AND BACK, as this tab remembers it.
 *
 * A member with no password shows it is them by signing in at Google again, which leaves the page. The server sends
 * every such trip back to one fixed screen, because an address read off the trip would be an open redirect
 * (`CONFIRM_HOME`, server/lib/identityConfirm.ts). So nothing knew which page they had left: they landed on another one,
 * and the act they came from asked them to confirm all over again, without end.
 *
 * As they leave, the tab notes the page and the act that waited. The screen they come back to adds how it went and sends
 * them on. The note never leaves the tab and proves nothing: the proof is a cookie no page can read.
 *
 * NOTHING GOES BY ITSELF. A page that loads never sends a proposal, accepts somebody or deletes an account, or a reload
 * and the Back button would do it again. The act stands ready with the focus on its own button, and that press uses the
 * confirmation up, so it is offered once.
 */
import { t } from "@lingui/core/macro";
import { readStoredJson, removeStored, writeStoredJson } from "./safeStorage";

const KEY = "village-confirm-trip";
/** As long as the server keeps its side: fifteen minutes for a trip under way, five for a confirmation. */
const AWAY_MS = 15 * 60_000;
const BACK_MS = 5 * 60_000;

interface Trip {
  /** Which act was waiting, where a page holds several. */
  act: string;
  /** The page it waited on. */
  from: string;
  /** When they left, then when they came back. */
  at: number;
  /** "yes", or why Google did not confirm. Nothing here once they are back on the page means they turned round on the way. */
  came?: string;
}

/** Google said yes, beside the button they left for. `last` is false while something else on the page still holds that button back. */
export const itsYou = (last = true): string =>
  last
    ? t({ message: "It's you. One press left.", context: "confirm with Google, back on the page, beside the button they left for" })
    : t({ message: "It's you.", context: "confirm with Google, back on the page, while something else there is still missing" });

/** The page a note names, and only one of this site's. */
function pageOf(trip: Trip): URL | null {
  try {
    const page = new URL(trip.from);
    return page.origin === window.location.origin ? page : null;
  } catch {
    return null;
  }
}

function read(): Trip | null {
  const stored = readStoredJson("session", KEY);
  const trip = stored.status === "value" ? (stored.value as Trip | null) : null;
  if (!trip || typeof trip.act !== "string") return null;
  return Date.now() - trip.at < (trip.came === "yes" ? BACK_MS : AWAY_MS) ? trip : null;
}

/** They leave for Google now, from this page, for this act. */
export function setOut(act: string): void {
  writeStoredJson("session", KEY, { act, from: window.location.href, at: Date.now() } satisfies Trip);
}

/**
 * On the screen the server sends everybody back to: the page they had been on, to go on to. Null when they were on this
 * one, where the act now reads the note, and null when the tab noted nothing: then this screen uses the confirmation.
 */
export function comeBack(): string | null {
  const said = new URLSearchParams(window.location.search);
  const word = said.get("google_confirm");
  if (word !== "align" && !(word === "error" && said.get("for") === "align")) return null;
  const trip = read();
  const page = trip && pageOf(trip);
  if (!page) return null;
  writeStoredJson("session", KEY, { ...trip, at: Date.now(), came: word === "align" ? "yes" : (said.get("reason") ?? "other") });
  if (page.pathname !== window.location.pathname) return page.href;
  window.history.replaceState(null, "", page.href);
  return null;
}

/** What the tab knows of a trip for this act, on this page: `ready` for the press, or why Google did not confirm. */
export function tripFor(act: string): { ready: boolean; why: string } | null {
  const trip = read();
  if (!trip || trip.act !== act || pageOf(trip)?.pathname !== window.location.pathname) return null;
  const ready = trip.came === "yes";
  return { ready, why: ready ? "" : (trip.came ?? "cancelled") };
}

/** The confirmation did not hold when it was pressed: the note says why, for the panel that opens again. */
export function noteTrip(came: string): void {
  const trip = read();
  if (trip) writeStoredJson("session", KEY, { ...trip, came });
}

/** The confirmation is used, or what went wrong is said: nothing offers it again. */
export function endTrip(): void {
  removeStored("session", KEY);
}

/** Input that means the reader has taken the page: from then on nothing moves it for them. */
const TAKEN = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * To the one thing left to press, and it stays there while the page fills: a role card drawn above it a second later pushed
 * a steward's button a whole screen out of sight. It waits for the page's own scroll, which starts 100 ms in
 * (components/ScrollToTop.tsx), and lets go after ten seconds, or as soon as the reader takes the page.
 */
export function arriveAt(find: () => HTMLElement | null | undefined): () => void {
  const until = Date.now() + 10_000;
  let high = -1;
  let timer: ReturnType<typeof setTimeout>;
  const seen = (it: HTMLElement) => {
    const at = it.getBoundingClientRect();
    // Clear of the header, and of what stands at the foot of a phone: the bar, and the companions over it.
    return at.top > 140 && at.bottom < window.innerHeight * 0.75;
  };
  const stop = () => {
    clearTimeout(timer);
    for (const e of TAKEN) window.removeEventListener(e, stop, true);
  };
  const look = () => {
    const it = find();
    if (it && document.body.scrollHeight !== high) {
      high = document.body.scrollHeight;
      if (document.activeElement !== it) it.focus({ preventScroll: true });
      if (!seen(it)) it.scrollIntoView?.({ block: "center", behavior: "instant" as ScrollBehavior });
      // In a column that stays put while the page scrolls, the browser aims at where the button would stand without it, and
      // stops there. So the rest goes by where it is seen, until it comes into view or the page has no further to go.
      for (let i = 0, was = -1; i < 40 && !seen(it) && window.scrollY !== was; i++) {
        was = window.scrollY;
        window.scrollBy?.({ top: it.getBoundingClientRect().top - window.innerHeight / 2, behavior: "instant" as ScrollBehavior });
      }
    }
    if (Date.now() < until) timer = setTimeout(look, 150);
    else stop();
  };
  for (const e of TAKEN) window.addEventListener(e, stop, true);
  timer = setTimeout(look, 150);
  return stop;
}
