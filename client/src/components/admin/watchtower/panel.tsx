/**
 * WHAT THE SUN WATCHTOWER HANDS THE SHELL (gardenMount/placeKit.ts), loaded only when the Watchtower opens:
 *
 *   View   draws Vitals, its one page.
 *
 * No Rail and no Dock: Vitals moves nothing, so it has no main act for the thumb, and its work takes the whole width.
 *
 * Every total is read through the garden's ONE vitals read (admin/vitals/useGardenVitals.ts), as the second home of
 * every total (the lead, 29 Nov 2026), so a tile here and its building can never disagree. The Spring's verdict is the
 * Spring's own reads and rules (springReads.ts, springFacts.ts), which also read the Fire's list. Each tile reads again
 * on its own "Try again".
 */
import { useCallback, useMemo, useState } from "react";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { lanternsFrom } from "@/components/admin/gardenMount/useLanterns";
import { useSpringRead } from "@/components/admin/spring/springReads";
import { springFacts, verdictOf, type CapacityBody, type CrashesBody, type FailuresBody, type HealthBody, type InboxRead, type IntegrationsBody, type LaunchBody, type LettersBody, type NowReads, type PlatformBody, type SigningBody } from "@/components/admin/spring/springFacts";
import { useGardenVitals } from "@/components/admin/vitals/useGardenVitals";
import { VITAL_ROUTES } from "@shared/gardenVitals";
import { WatchtowerFrame } from "./frame";
import VitalsView from "./VitalsView";
import { useVitalRead } from "./useVitalRead";
import { healthVital, type VitalRead } from "./vitals";

/** The Spring's verdict, from the Spring's own reads. The inbox it reads is the Fire's answer, read once here. */
function useHealth(token: string, round: number, needs: VitalRead) {
  const health = useSpringRead<HealthBody>("health", token, round, true);
  const failures = useSpringRead<FailuresBody>("failures", token, round);
  const integrations = useSpringRead<IntegrationsBody>("integrations", token, round);
  const signing = useSpringRead<SigningBody>("signing", token, round);
  const crashes = useSpringRead<CrashesBody>("crashes", token, round);
  const letters = useSpringRead<LettersBody>("letters", token, round);
  const launch = useSpringRead<LaunchBody>("launch", token, round);
  const capacity = useSpringRead<CapacityBody>("capacity", token, round);
  const platform = useSpringRead<PlatformBody>("platform", token, round);
  const lanterns = needs.phase === "answered" && needs.ok ? lanternsFrom(needs.body) : needs.phase === "loading" ? ({ phase: "loading" } as const) : ({ phase: "failed" } as const);
  const inbox: InboxRead = lanterns.phase === "ready" ? { phase: "ready", bySource: lanterns.bySource } : lanterns.phase === "failed" ? { phase: "failed" } : { phase: "loading" };
  const verdict = useMemo(() => {
    const reads: NowReads = {
      health, failures, integrations, signing, crashes, letters, launch, capacity, platform, inbox,
      agentsDoor: { kind: "address", address: viewAddress("nest", "did") },
      lettersDoor: { kind: "address", address: viewAddress("tower", "record") },
    };
    return verdictOf(springFacts(reads));
    // `inbox` is rebuilt each render from `needs`; its phase is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health, failures, integrations, signing, crashes, letters, launch, capacity, platform, needs]);
  // /health as a Vital read: whether the Spring's first read arrived at all.
  const first: VitalRead = health.phase === "loading" ? { phase: "loading" } : health.phase === "failed" && health.status === 0 ? { phase: "unreached", at: health.at } : { phase: "answered", status: health.phase === "ready" ? 200 : health.status, ok: health.phase === "ready", body: null, at: health.at };
  return healthVital(first, verdict);
}

export function View({ token }: PlaceViewProps) {
  const vitals = useGardenVitals(token, "watchtower.vitals");
  const [healthRound, setHealthRound] = useState(0);
  // The Fire's list, read for the Spring's verdict only: its counts on this page come from the one vitals read.
  const inbox = useVitalRead(VITAL_ROUTES.inbox, inboxHeaders(), healthRound);
  const health = useHealth(token, healthRound, inbox);
  const againHealth = useCallback(() => setHealthRound((r) => r + 1), []);

  return (
    <WatchtowerFrame>
      <VitalsView vitals={vitals} health={health} againHealth={againHealth} />
    </WatchtowerFrame>
  );
}
