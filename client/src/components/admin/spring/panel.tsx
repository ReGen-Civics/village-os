/**
 * WHAT THE SPRING HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Spring opens:
 *
 *   View   draws one of the Spring's own pages (place.ts names them): Now, and the crash list Now opens.
 *
 * The Spring has no Rail (design: "The Spring has no left rail", PASS-2) and no Dock yet: Now moves nothing, so it has
 * no main act for the thumb. The reads are made here, once for both views, so the crash list and Now's crash line
 * are the same answer.
 */
import { useCallback, useMemo, useState } from "react";
import { GARDEN_PLACE_KEYS, type GardenPlaceKey } from "@shared/gardenArt";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { firstView, hasView, viewAddress } from "@/components/admin/gardenMount/placeKit";
import { useLanterns } from "@/components/admin/gardenMount/useLanterns";
import { revealCard } from "@/components/admin/revealCard";
import { SpringFrame } from "./frame";
import NowView from "./NowView";
import CrashesView from "./CrashesView";
import { springView } from "./place";
import { useSpringRead } from "./springReads";
import type { CapacityBody, CrashesBody, FailuresBody, Fix, HealthBody, InboxRead, IntegrationsBody, LaunchBody, LettersBody, NowReads, PlatformBody, SigningBody } from "./springFacts";

/** Open an address: inside Admin through its own back-and-forward handling, anywhere else as a page (the Store's way). */
function openAddress(address: string): void {
  if (address.startsWith("/admin?")) {
    window.history.pushState({}, "", address);
    window.dispatchEvent(new PopStateEvent("popstate"));
    return;
  }
  window.location.assign(address);
}

/**
 * Where agents live: the Macaw Nest (key `nest`) once this tree has it, at its own first view; until then the old
 * room that holds agent accounts today (Players, in the Gate), so the door always lands where agents are handled.
 */
function agentsDoor(): Fix {
  const nest = "nest" as GardenPlaceKey;
  if ((GARDEN_PLACE_KEYS as readonly string[]).includes(nest)) {
    const first = firstView(nest);
    if (first) return { kind: "address", address: viewAddress(nest, first) };
  }
  return { kind: "tab", tab: "players" };
}

/** Letters an agent drafted: the Tower's record once it has one (TOWER Q10), else the old room that holds them today. */
function lettersDoor(): Fix {
  return hasView("tower", "record") ? { kind: "address", address: viewAddress("tower", "record") } : { kind: "tab", tab: "players" };
}

/**
 * Where a door goes. An old room opens by its whole address (`/admin?tab=<key>`), as "Answer it" always did: setting
 * the tab alone left `place=spring&view=now` in the address, and the shell draws the view before the tab, so three of
 * Now's doors drew the verdict again, even after a reload (end test on built10 and built11).
 */
export function openFix(fix: Fix, onOpenView: (view: string, params?: Record<string, string>) => void): void {
  if (fix.kind === "view") return onOpenView(fix.view, fix.params);
  if (fix.kind === "address") return openAddress(fix.address);
  openAddress(`/admin?tab=${encodeURIComponent(fix.tab)}`);
  if (fix.card) revealCard(fix.card);
}

/** One of the Spring's own pages. */
export function View({ view, token, onOpenView }: PlaceViewProps) {
  const v = springView(view);
  const [round, setRound] = useState(0);
  const health = useSpringRead<HealthBody>("health", token, round, true);
  const failures = useSpringRead<FailuresBody>("failures", token, round);
  const integrations = useSpringRead<IntegrationsBody>("integrations", token, round);
  const signing = useSpringRead<SigningBody>("signing", token, round);
  const crashes = useSpringRead<CrashesBody>("crashes", token, round);
  const letters = useSpringRead<LettersBody>("letters", token, round);
  const launch = useSpringRead<LaunchBody>("launch", token, round);
  const capacity = useSpringRead<CapacityBody>("capacity", token, round);
  const platform = useSpringRead<PlatformBody>("platform", token, round);
  const lanterns = useLanterns(true);
  const inbox: InboxRead = lanterns.phase === "ready" ? { phase: "ready", bySource: lanterns.bySource } : lanterns.phase === "failed" ? { phase: "failed" } : { phase: "loading" };

  const reads: NowReads = useMemo(
    () => ({ health, failures, integrations, signing, crashes, letters, launch, capacity, platform, inbox, agentsDoor: agentsDoor(), lettersDoor: lettersDoor() }),
    // `inbox` is rebuilt each render from `lanterns`; its phase is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [health, failures, integrations, signing, crashes, letters, launch, capacity, platform, lanterns],
  );

  const open = useCallback((fix: Fix) => openFix(fix, onOpenView), [onOpenView]);

  return (
    <SpringFrame>
      {v === "crashes" ? <CrashesView read={crashes} onBack={() => onOpenView("now")} /> : <NowView reads={reads} open={open} onReadAgain={() => setRound((n) => n + 1)} />}
    </SpringFrame>
  );
}
