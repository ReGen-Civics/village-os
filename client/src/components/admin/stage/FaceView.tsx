/**
 * HOW WE APPEAR: the Stage's first view (design STAGE.md 2.3). What a visitor meets, and the doors to what decides it.
 * The previews come in step 4 of 5.3; until then the view says what is true in words, and opens Build progress, the
 * milestones visitors read on the home page.
 */
import { BTN_SECONDARY, EYEBROW, HINT } from "@/components/journey/look";
import PublicPagesList from "./PublicPagesList";
import MilestoneStatus from "./MilestoneStatus";
import type { StorySwitches } from "./useStorySwitches";
import type { StageWords } from "./stageWords";

export interface FaceViewProps {
  token: string;
  words: StageWords;
  switches: StorySwitches;
  onOpenTab: (tab: string) => void;
}

export default function FaceView({ token, words, switches, onOpenTab }: FaceViewProps) {
  const w = words.face;
  return (
    <>
      <section className="flex min-w-0 flex-col gap-2">
        <p className={EYEBROW}>{w.eyebrow}</p>
        <h3 className="font-display text-2xl leading-tight text-foreground">{w.heading}</h3>
      </section>
      <PublicPagesList words={words} switches={switches} onOpenTab={onOpenTab} />
      <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:p-6" data-stage-numbers="">
        <h4 className="text-base font-semibold text-foreground">{w.numbers}</h4>
        <p className={HINT}>{w.progressLine}</p>
        <p className={HINT}>{words.milestones.saves}</p>
        <MilestoneStatus token={token} words={words} />
        <div>
          <button type="button" className={BTN_SECONDARY} onClick={() => onOpenTab("milestones")}>{w.openProgress}</button>
        </div>
      </section>
    </>
  );
}
