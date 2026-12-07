/**
 * TODAY'S CONTROLS, ON THE STONE THAT HOLDS THEM.
 *
 * Every control here is the one the old launch page, the old setup game or the
 * Setup Wizard draws, imported whole and working as it works there: the same
 * component, the same reads, the same server doors. Nothing is redrawn and
 * nothing is cut. This file only says which stone each one sits on:
 *
 *   Host        the wizard's Go live (hosting), and the keys waiting for a second person (WaitingKeys)
 *   Name it     the wizard's Identity (with the profile import) and Pictures
 *   Say what it is for   the wizard's guide step, purpose statement and needs, Map & styling
 *   Choose what runs     the wizard's Content, and the Modules page
 *   Agree how you decide and part   the Governance Canvas, when it is on
 *   Connect     the Spring plot (email) and the keys
 *               waiting for a second person
 *   Set the money   the wizard's Numbers, and Village economics
 *   Rehearse    the test run
 *   Hand over   HandOverPowers
 *   The vote    the pre-flight card and Start the Game, with the steward list
 *
 * The launch rows themselves, with mark done, take back and decline, are drawn
 * by the stone page for every stone (./StonePage.tsx).
 *
 * The heavy pieces load when their stone is opened (`lazy`), so the road's own
 * chunk stays small and the wizard's code, which lives in Admin's chunk, is
 * fetched only on a stone that draws a wizard step.
 */
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { BTN_SECONDARY, HINT, LABEL, LINK, TILE } from "@/components/journey/look";
import { REHEARSAL_DOC_URL } from "@shared/roadDoors";
import { CONTENT_STONES, ROAD_WIZARD_STEPS, WIZARD_STEP_STONES, type RoadStoneId } from "@shared/roadStones";
import type { RoadView } from "@shared/roadView";

const SetupWizard = lazy(() => import("@/components/admin/SetupWizard").then((m) => ({ default: m.SetupWizard })));
const WaitingKeys = lazy(() => import("@/components/setupGame/WaitingKeys"));
const TestRun = lazy(() => import("@/components/journey/TestRun").then((m) => ({ default: m.TestRun })));
const HandOverPowers = lazy(() => import("@/components/governance/HandOverPowers"));
const CanvasView = lazy(() => import("@/components/canvas/CanvasView").then((m) => ({ default: m.CanvasView })));
const EconomicsView = lazy(() => import("@/components/journey/EconomicsView").then((m) => ({ default: m.EconomicsView })));
const SpringHere = lazy(() => import("./SpringHere"));
const VoteHere = lazy(() => import("./VoteHere"));
const RollHere = lazy(() => import("./RollHere"));
const HostHere = lazy(() => import("./HostHere"));
const SeedVaultHere = lazy(() => import("./SeedVaultHere"));

/**
 * The wizard's steps each stone draws, by the wizard's own keys, READ from the one table (shared/roadStones.ts,
 * WIZARD_STEP_STONES) so the stone that draws a step and the stone the road counts it on can never disagree.
 */
export const WIZARD_ON_STONE: Partial<Record<RoadStoneId, readonly string[]>> = ROAD_WIZARD_STEPS.reduce(
  (on, step) => {
    // The Content step is the village's published words, and each set sits on the stone it describes (40b): the step
    // is drawn on every stone that holds one of its editors, showing that stone's editors only.
    const stones = step === "content" ? CONTENT_STONES : [WIZARD_STEP_STONES[step].stone];
    return stones.reduce((acc, stone) => ({ ...acc, [stone]: [...(acc[stone] ?? []), step] }), on);
  },
  {} as Partial<Record<RoadStoneId, readonly string[]>>,
);

function Holding({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p className={HINT} aria-busy="true"><Trans context="road to launch, while a stone's control loads">Opening.</Trans></p>}>{children}</Suspense>;
}

/** A control's own block, with its name, so a person can find it on the stone. */
function Block({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <section className="flex flex-col gap-3" data-road-control={testId} aria-label={title}>
      <h2 className={LABEL}>{title}</h2>
      <Holding>{children}</Holding>
    </section>
  );
}

/**
 * The keys waiting for a second person. Drawn on the road itself and on the stones whose keys they are. The forest's
 * frame comes with the card and only with it: when nothing waits, nothing is drawn (an empty frame stood a screen tall
 * at the foot of the Host stone, mobile pass, 7 Dec 2026).
 */
const waitingFrame = (card: ReactNode) => (
  <div className="sg-world sg-inline rounded-2xl" data-road-control="waiting-keys">
    {card}
  </div>
);

export function WaitingKeysHere() {
  return (
    <Suspense fallback={null}>
      <WaitingKeys frame={waitingFrame} />
    </Suspense>
  );
}

const headers = (token: string) => (extra?: Record<string, string>) => authHeaders(token, { "Content-Type": "application/json", ...(extra ?? {}) });

/** Whether a module is on for members or wider, read the way the Journey page read the canvas. */
function useModuleOn(id: string): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/modules`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!live) return;
        const list = Array.isArray(body?.modules) ? body.modules : Array.isArray(body) ? body : [];
        const row = list.find((m: { id?: string }) => m?.id === id);
        setOn(row ? String(row.lifecycle ?? row.state ?? "off") !== "off" : false);
      })
      .catch(() => live && setOn(null));
    return () => {
      live = false;
    };
  }, [id]);
  return on;
}

export interface StoneControlsProps {
  stone: RoadStoneId;
  token: string;
  view: RoadView;
  isFounder: boolean;
  onChanged: () => void;
}

export default function StoneControls({ stone, token, view, isFounder, onChanged }: StoneControlsProps) {
  const { t } = useLingui();
  const steps = WIZARD_ON_STONE[stone];
  const canvasOn = useModuleOn("canvas");
  const openTab = useCallback((tab: string) => {
    window.location.assign(`/admin?tab=${encodeURIComponent(tab)}`);
  }, []);

  // ONE PROGRESS (item 40): the road counts each Make this yours step on its stone by the wizard's own measure, so the
  // block says how far this stone's steps are, from the very items the road holds.
  const counted = (view.stones?.find((s) => s.id === stone)?.items ?? []).filter((it) => (it.source === "wizard" || !!it.wizard) && it.state !== "door");
  const doneHere = counted.filter((it) => it.state === "done").length;
  const wizardTitle = counted.length
    ? t({ message: `Make this yours: ${doneHere} of ${counted.length} done here`, context: "road to launch, the Setup Wizard's steps on a stone, with how many are done" })
    : t({ message: "Make this yours", context: "road to launch, the Setup Wizard's steps on a stone" });
  const wizard = steps ? (
    <Block title={wizardTitle} testId="wizard">
      {/* The wizard paints with Admin's light grey classes. `admin-root sheet-night` is the scope
          where Admin's night look (adminNight.css) moves them onto the tokens; the garden's scope inside holds those
          tokens at the night whatever the visitor's mode, with its own ground under them, as the Stage's board does.
          Without it, light mode turned the tokens to the day's dark ink on no ground of its own, over the garden's
          night: the Go live steps read dark on dark (mobile pass, 7 Dec 2026). */}
      <div className="admin-root sheet-night min-w-0" data-road-wizard={steps.join(" ")}>
        <div className="garden min-w-0 rounded-2xl p-4">
          <SetupWizard password={token} onOpenTab={openTab} only={steps} wordsOn={stone} />
        </div>
      </div>
    </Block>
  ) : null;

  switch (stone) {
    case "host":
      return (
        <>
          {wizard}
          <Block title={t({ message: "Hosting in one sitting", context: "road to launch, the Host stone's control" })} testId="host-sitting">
            <HostHere />
          </Block>
          <Block title={t({ message: "The Seed Vault", context: "road to launch, the Host stone's backup heartbeats" })} testId="seed-vault">
            <SeedVaultHere token={token} />
          </Block>
          <WaitingKeysHere />
        </>
      );
    case "claim":
      return (
        <p className={HINT}>
          <Trans context="road to launch, the Claim stone">The village is claimed at its own claim page, which stays open to anyone with the village's setup link and asks nobody to sign in.</Trans>{" "}
          <Link href="/claim" className="underline underline-offset-4 hover:no-underline">
            <Trans context="road to launch, the Claim stone's link">Open the claim page</Trans>
          </Link>
        </p>
      );
    case "people":
      return (
        <>
          {wizard}
          <Block title={t({ message: "Who the launch vote counts", context: "road to launch, the roll counter on its stone" })} testId="roll">
            <RollHere token={token} />
          </Block>
        </>
      );
    case "modules":
      return (
        <>
          {wizard}
          <Link href="/modules" className={BTN_SECONDARY} data-road-control="modules">
            <Trans context="road to launch, the Choose what runs stone">Choose what runs, in the Module Library</Trans>
          </Link>
        </>
      );
    case "agreements":
      return canvasOn ? (
        <Block title={t({ message: "Governance Canvas", context: "road to launch, the canvas on its stone" })} testId="canvas">
          <CanvasView />
        </Block>
      ) : canvasOn === false ? (
        <p className={HINT} data-road-control="canvas-off">
          <Trans context="road to launch, the canvas is off">Governance Canvas is off.</Trans>{" "}
          <Link href="/admin?tab=modules&module=canvas" className="underline underline-offset-4 hover:no-underline">
            <Trans context="road to launch, the canvas is off, its link">Turn it on in Modules</Trans>
          </Link>
        </p>
      ) : null;
    case "connect":
      return (
        <>
          {wizard}
          {/* Rye, 2026-11-27: letters reach only the people who said yes to them, and a founder hears that before launch. */}
          <p className={HINT} data-road-letters-consent="">
            {t({ message: "The village's letters reach only the members who said yes to letters. Anybody who has not said yes gets none, however the email is set up.", context: "road to launch, the Connect stone: who letters reach" })}
          </p>
          <Block title={t({ message: "The village's email", context: "road to launch, the Spring plot on its stone" })} testId="spring">
            <SpringHere />
          </Block>
          <WaitingKeysHere />
        </>
      );
    case "money":
      return (
        <>
          {wizard}
          <Block title={t({ message: "Village economics", context: "road to launch, the economics on its stone" })} testId="economics">
            <div className={TILE}>
              <EconomicsView headers={headers(token)} />
            </div>
          </Block>
        </>
      );
    case "rehearse":
      return (
        <>
          {wizard}
          <Block title={t({ message: "The test run", context: "road to launch, the test run on its stone" })} testId="test-run">
            <TestRun />
          </Block>
          <Block title={t({ message: "The practice rehearsal", context: "road to launch, the practice rehearsal on the Rehearse stone" })} testId="rehearsal">
            <div className={`${TILE} flex flex-col gap-2`}>
              <p className={HINT}>
                <Trans context="road to launch, the practice rehearsal runs from a terminal for now">
                  For now the practice rehearsal runs from a terminal: made-up people walk the whole joining path on a fresh server with an empty database, and every page and every letter they meet is kept for you to read. Pressing it from this page comes later.
                </Trans>
              </p>
              <a href={REHEARSAL_DOC_URL} target="_blank" rel="noreferrer" className={LINK} data-road-rehearsal-doc="">
                <Trans context="road to launch, the link to the practice rehearsal's own page">How to run the rehearsal</Trans>
              </a>
            </div>
          </Block>
        </>
      );
    case "handover":
      return (
        <Block title={t({ message: "Hand the powers to the village", context: "road to launch, the hand-over on its stone" })} testId="handover">
          <HandOverPowers />
        </Block>
      );
    case "vote":
      return (
        <Block title={t({ message: "Start the Game", context: "road to launch, the vote on its stone" })} testId="vote">
          <VoteHere token={token} isFounder={isFounder} carried={view.vote.carried} onChanged={onChanged} />
        </Block>
      );
    default:
      return wizard;
  }
}
