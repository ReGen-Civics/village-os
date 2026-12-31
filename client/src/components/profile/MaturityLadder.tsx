/**
 * WHERE A MEMBER STANDS: the one stage they are in, in the village's own words.
 *
 * ONE STAGE AND NO ROW OF TICKS. This card drew every stage below the one a member stands in, each ticked and read out
 * as walked. A stage can be reached without the ones under it: holding a role makes somebody a Role Holder on their
 * first day, and the card then said they had finished the community training and been paid for their work. A profile
 * claims nothing a person has not done, so the card says where they stand and stops there. If the row ever comes back,
 * it ticks a stage only when that stage's own rule was met (`stages` in shared/gameConfig.ts).
 *
 * THE PRUNE BEFORE IT (waves 1 and 2, display only; 11 Nov 2026) took out what lay ahead: "ahead of you" on every rung
 * not yet reached, a countdown to the next one and a progress bar. Nothing scores or ranks a person. The next step is
 * the Your path card's to say, once.
 *
 * Engine untouched: `stages` arrives on `/api/game/config` and `stageIndex` on `/api/game/progression`, the same reads
 * the gate decides on.
 */
import type { GameStagePublic } from "@/lib/gameApi";
import { DEFAULT_LADDER_TITLE } from "@shared/villagePaths";
import { Trans } from "@lingui/react/macro";

export default function MaturityLadder({
  title,
  stages,
  stageIndex,
}: {
  /** The ladder's name in this village's words (`/api/game/config` `ladder.title`). Absent reads as the platform's. */
  title?: string;
  stages: GameStagePublic[];
  stageIndex: number;
}) {
  const here = stages[stageIndex];
  if (!here) return null;

  return (
    <section aria-labelledby="maturity-h" className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      <h2 id="maturity-h" className="font-display text-2xl font-bold text-card-foreground">
        {title?.trim() || DEFAULT_LADDER_TITLE}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground"><Trans context="MaturityLadder, p">Where you stand now</Trans></p>
      <div className="mt-5" data-stage-now={here.id}>
        <p className="font-display text-xl font-semibold text-card-foreground">{here.name}</p>
        <p className="mt-1 text-sm text-muted-foreground">{here.description}</p>
      </div>
    </section>
  );
}
