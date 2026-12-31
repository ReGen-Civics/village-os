/**
 * WHEN THE PORTAL ENTRANCE SHOWS (shared/entrance.ts holds the lists; pages/Entrance.tsx is the
 * screen; server/lib/entrance.ts is the gate that matters).
 *
 * In front of the router's pages: on a path behind the entrance, a visitor who is not signed in
 * and whose device has not entered meets the entrance instead of the page, and goes on to that
 * same page after it. A signed-in member never sees it. Every other path renders as it always did.
 *
 * A visitor who entered (and is not signed in) has each page they open noted, first-party, for
 * Admin, Portal visitors: the path without its query, posted once per page (`notePage`).
 *
 * A visitor whose address still needs its code (shared/entrance.ts, "a short look, then the code")
 * is let through until the look is over, judged once per page change and never while a page is
 * being read; the page they then open shows the code step instead (pages/EntranceCode.tsx).
 *
 * It asks only when the page's own response said the village keeps an entrance (`GATE_HINT_COOKIE`),
 * so a village without one draws every page with no extra round trip.
 *
 * This is the drawing of the gate, not the gate. The server refuses the page's reads to the same
 * visitor whatever this component decides, so a status that cannot be read falls through to the
 * page, which then meets the server's refusal.
 */
import { lazy, startTransition, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { lookClosed } from "@shared/entrance";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useVillageName } from "@/hooks/useVillageName";
import { EVENT_PASS_PARAM, KEEP_IN_TOUCH_PARAM, lookFree, lookOver, pageBehindEntrance, type EntranceStatus } from "@shared/entrance";
import { entranceLikely, forgetEntranceStatusRead, gateHinted, readEntranceStatus } from "@/lib/entranceStatus";
import { firstPageDrawn, quietUntilTouched, whenPagePainted } from "@/lib/afterFirstView";

const loadEntrance = () => import("@/pages/Entrance");
/*
 * OUTSIDE, BY THE PAGE'S OWN WORD (shared/entrance.ts, "THE ENTRANCE STARTS WITH THE PAGE"): the entrance is this
 * visit's page, so its script and its status are asked for as the shell starts, never after the first render has
 * found out. A wrong guess costs one small fetch.
 */
if (entranceLikely()) {
  void loadEntrance().catch(() => undefined);
  void readEntranceStatus();
}
const Entrance = lazy(loadEntrance);
const KeepInTouch = lazy(() => loadEntrance().then((m) => ({ default: m.KeepInTouch })));
const EntranceCode = lazy(() => import("@/pages/EntranceCode"));

/**
 * SAYS THE PAGE IS ON THE SCREEN (lib/afterFirstView.ts). It sits beside whatever the gate lets through, inside the
 * router's Suspense, so it mounts only once the page's own chunk has arrived and React has drawn it: a page still
 * loading shows the fallback and this is not there yet. Once the browser reports that something of the page has
 * been painted (`whenPagePainted`), the shell's extras may start. It draws nothing.
 */
function PageDrawn({ quiet = false }: { quiet?: boolean }) {
  useEffect(() => {
    // A first visitor's entrance leads nowhere until they act, so the shell's extras wait for their first touch
    // (lib/afterFirstView.ts, `quietUntilTouched`). Taken before the page says it is drawn, so no extra slips between.
    const release = quiet ? quietUntilTouched() : undefined;
    // Never cancelled: saying so twice, or after the page has gone, changes nothing.
    whenPagePainted(firstPageDrawn);
    return release;
  }, [quiet]);
  return null;
}
const drawn = (page: ReactNode, quiet = false) => (
  <>
    {page}
    <PageDrawn quiet={quiet} />
  </>
);

/** The entrance's status, asked once per page load (lib/entranceStatus.ts, shared with the front door's reads). */
const readStatus = readEntranceStatus;

/** The two links that pass the entrance by a token of their own (lib/entrancePasses.ts), loaded only when one is in the address. */
const passes = () => import("@/lib/entrancePasses");

let lastNoted = "";
/**
 * THE LOOK RUNS THROUGH THE WHOLE VISIT, and the router builds a new gate for every address (App.tsx, the boundary keyed
 * on it). So what this visit has opened since the status was read is kept here: how many pages that count, and when the
 * first of them was.
 */
let counted = 0;
let countedFrom = 0;

/** Note one page an entered visitor opened. Once per path in a row; a failure is let go. */
function notePage(path: string): void {
  if (path === lastNoted) return;
  lastNoted = path;
  if (!lookFree(path)) {
    counted += 1;
    countedFrom ||= Date.now();
  }
  void fetch("/api/entrance/view", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) })
    .then((r) => r.ok)
    .catch(() => false);
}

/** For tests: forget the status. */
export function forgetEntranceStatus(): void {
  forgetEntranceStatusRead();
  lastNoted = "";
  counted = countedFrom = 0;
}

export default function EntranceGate({ children, waiting }: { children: ReactNode; waiting: ReactNode }) {
  const [location] = useLocation();
  const auth = useOptionalAuth();
  const village = useVillageName();
  // No hint from the server: this village keeps no entrance, so nothing is asked and nothing waits.
  const behind = pageBehindEntrance(location) && gateHinted();
  const signedIn = !!auth?.user;
  const authLoading = !!auth?.loading;
  const ask = behind && !signedIn && !authLoading;
  const [status, setStatus] = useState<EntranceStatus | null | undefined>(undefined);
  const [changingEmail, setChangingEmail] = useState(false);
  /** The decision for the page being opened, made once per page change and never while it is read. */
  const decided = useRef<{ loc: string; due: boolean } | null>(null);

  useEffect(() => {
    if (!ask || status !== undefined) return;
    if (location.startsWith("/events") && new URLSearchParams(window.location.search).get(EVENT_PASS_PARAM)) {
      void passes().then((m) => m.takeEventPass());
      return;
    }
    let live = true;
    void readStatus().then(async (s) => {
      // Outside, holding a resume link: trade it for an entry first, and draw nothing while the page loads again.
      if (s?.required && !s.entered && window.location.hash.startsWith("#resume=") && (await (await passes()).takeResumePass())) return;
      // A transition: drawing the entrance, or the page behind it, is the largest piece of work on this visit, and as
      // a transition React does it in short slices with the thread free between them. Until it is drawn the visitor
      // sees the same waiting screen either way.
      if (live) startTransition(() => setStatus(s));
    });
    return () => {
      live = false;
    };
  }, [ask, status, location]);

  const visitor = !signedIn && !authLoading && !!status?.visitor;
  const look = visitor && behind ? (status?.look ?? null) : null;
  if (look && decided.current?.loc !== location) {
    // The look's clock starts at the first page that counts, as the server's does; until then no time has run.
    const now = Date.now();
    const clock = look.pages ? look : { ...look, startedAt: countedFrom || now };
    const opened = look.pages + counted;
    // The role and apply pages are read free (rehearsal finding 2): the code comes there only once the server closed the look.
    decided.current = { loc: location, due: lookFree(location) ? !!look.over || lookClosed(clock, opened, now) : lookOver(clock, opened, now) };
  }
  const codeDue = !!look && !!decided.current?.due;

  useEffect(() => {
    if (!visitor || codeDue) return;
    notePage(location);
  }, [visitor, codeDue, location]);

  if (!behind || signedIn) return drawn(children);
  if (authLoading || status === undefined) return <>{waiting}</>;
  if (!status || !status.required) return drawn(children);
  const next = location + window.location.search + window.location.hash;
  if (status.entered) {
    // After "Continue with Google": the keep-in-touch question, on the page they asked for.
    const params = new URLSearchParams(window.location.search);
    if (params.get(KEEP_IN_TOUCH_PARAM) === "1") {
      params.delete(KEEP_IN_TOUCH_PARAM);
      const rest = params.toString();
      return drawn(<KeepInTouch village={village} goTo={location + (rest ? `?${rest}` : "") + window.location.hash} />);
    }
    if (look && codeDue) {
      if (changingEmail) return drawn(<Entrance next={next} siteKey={status.siteKey} privacyContact={status.privacyContact ?? ""} codes={!!status.codes} backdrop={status.backdrop ?? null} />);
      return drawn(<EntranceCode sentTo={look.sentTo} next={next} onChangeEmail={() => setChangingEmail(true)} backdrop={status.backdrop ?? null} />);
    }
    return drawn(children);
  }
  // An invited guest: the calendar, which the server trims to their gathering.
  if (status.eventPass && (location === "/events" || location.startsWith("/events/"))) return drawn(children);
  return drawn(<Entrance next={next} siteKey={status.siteKey} privacyContact={status.privacyContact ?? ""} codes={!!status.codes} backdrop={status.backdrop ?? null} />, true);
}
