/**
 * WHAT THE SUN WATCHTOWER HANDS THE SHELL (gardenMount/placeKit.ts), loaded only when the Watchtower opens:
 *
 *   View   draws Vitals, its one page.
 *
 * No Rail and no Dock: Vitals moves nothing, so it has no main act for the thumb, and its work takes the whole width.
 *
 * Every vital is read through the route its own building reads, with the headers that building sends, so each one
 * passes the same gate as its building: the Fire's and the Gate's reads go as the signed-in person, every admin read
 * as the admin sign-in, and the Spring's verdict is the Spring's own reads and rules (springReads.ts, springFacts.ts).
 * Each tile reads again on its own "Try again".
 */
import { useCallback, useMemo, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { authHeaders } from "@/components/admin/adminApi";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { lanternsFrom } from "@/components/admin/gardenMount/useLanterns";
import { useSpringRead } from "@/components/admin/spring/springReads";
import { springFacts, verdictOf, type CapacityBody, type CrashesBody, type FailuresBody, type HealthBody, type InboxRead, type IntegrationsBody, type LaunchBody, type LettersBody, type NowReads, type PlatformBody, type SigningBody } from "@/components/admin/spring/springFacts";
import { ACTIONS_READ_LIMIT } from "@/components/admin/nest/agentReads";
import { WatchtowerFrame } from "./frame";
import VitalsView, { type VitalsFacts } from "./VitalsView";
import { useVitalRead } from "./useVitalRead";
import { agentsVital, applicationsVital, healthVital, mailVital, moneyVital, needsVital, roadVital, seasonVital, todayHere, VITAL_KEYS, type VitalKey, type VitalRead } from "./vitals";

/** The routes the tiles read, each the one its building reads today. */
export const VITAL_ROUTES = {
  needs: "/api/admin/review/inbox",
  applications: "/api/governance/waiting-on-me",
  money: "/api/budgets",
  season: "/api/admin/seasons",
  mail: "/api/admin/comms/settings",
  agents: `/api/admin/agent-actions?limit=${ACTIONS_READ_LIMIT}`,
} as const;

const firstRounds = (): Record<VitalKey, number> => Object.fromEntries(VITAL_KEYS.map((k) => [k, 0])) as Record<VitalKey, number>;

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

/** The road, as the Ceiba reads it: in this person's language, so its own sentences come back in it. */
function roadUrl(locale: string): string {
  return `/api/admin/road${locale.toLowerCase().startsWith("es") ? "?lang=es" : ""}`;
}

export function View({ token }: PlaceViewProps) {
  const { i18n } = useLingui();
  const [rounds, setRounds] = useState(firstRounds);
  const admin = authHeaders(token);
  const needs = useVitalRead(VITAL_ROUTES.needs, inboxHeaders(), rounds.needs);
  const applications = useVitalRead(VITAL_ROUTES.applications, admin, rounds.applications);
  const money = useVitalRead(VITAL_ROUTES.money, admin, rounds.money);
  const season = useVitalRead(VITAL_ROUTES.season, admin, rounds.season);
  const road = useVitalRead(roadUrl(i18n.locale), admin, rounds.road);
  const mail = useVitalRead(VITAL_ROUTES.mail, admin, rounds.mail);
  const agents = useVitalRead(VITAL_ROUTES.agents, admin, rounds.agents);
  const health = useHealth(token, rounds.health, needs);

  const facts: VitalsFacts = {
    needs: needsVital(needs),
    applications: applicationsVital(applications),
    money: moneyVital(money),
    season: seasonVital(season, todayHere()),
    road: roadVital(road),
    mail: mailVital(mail),
    health,
    agents: agentsVital(agents),
  };
  const again = useCallback((k: VitalKey) => setRounds((r) => ({ ...r, [k]: r[k] + 1 })), []);

  return (
    <WatchtowerFrame>
      <VitalsView facts={facts} again={again} />
    </WatchtowerFrame>
  );
}
