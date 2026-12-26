/**
 * Step 3: YOUR SEASON (role proposals PR C).
 *
 * The member's aim for next season, one to three seasonal goals each with when
 * it is done, and which of the VILLAGE'S goals for that season their season
 * serves, each with how it helps. The goal fields are the season plan page's
 * own (SeasonGoalsFields.tsx), so the two pages read and refuse alike, and on
 * submit these words become the member's plan for that season.
 *
 * TWO PARTS ARE NEEDED before it can be sent: the aim and one goal. Each says
 * so beside its heading until it is written, and the first goal's box stands
 * open, so nobody learns of it from a grey button three steps later.
 *
 * When next season's goals are not set, the step says so and saves anyway.
 */
import type { BeyondAnswers } from "@shared/beyondTheRole";
import GrowingField from "@/components/form/GrowingField";
import { AIM_MAX } from "@shared/seasonPlans";
import { SeasonalGoalsField, ServedGoalsField, type SeasonalRow, type ServedRow } from "@/components/seasonPlans/SeasonGoalsFields";
import AiHelpButton from "./AiHelpButton";

import { INPUT, LEDE, PANEL } from "./parts";
import { useProposalWords } from "@/components/roleProposal/proposalWordsMirror";

export interface SeasonState {
  aim: string;
  seasonal: SeasonalRow[];
  served: ServedRow[];
  /** The three answers. A season edit keeps them by spreading this object. */
  ownWords: { love: string; offer: string; why: string };
  /** Beyond the role (shared/beyondTheRole.ts), its own step. A season edit keeps it by spreading this object. */
  beyond: BeyondAnswers;
}

/** The boxes a reason on the last step leads to. */
export const SEASON_BOX = { aim: "rp-season-aim", goal: "rp-season-goal" } as const;

export default function StepSeason({ season, orgGoals, onChange }: { season: SeasonState; orgGoals: readonly string[]; onChange: (next: SeasonState) => void }) {
  const RW = useProposalWords();
  const needed = (written: boolean) => (written ? null : <span className="ml-2 text-xs font-semibold text-notice">{RW.needed}</span>);
  return (
    <div className="grid gap-4">
      <p className={LEDE}>{RW.seasonLede}</p>
      <label className="grid gap-1 text-sm font-semibold text-foreground">
        <span>
          {RW.aim}
          {needed(!!season.aim.trim())}
        </span>
        <span className="text-xs font-normal text-muted-foreground">{RW.aimHelp}</span>
        <GrowingField id={SEASON_BOX.aim} aria-required minRows={3} maxLength={AIM_MAX} value={season.aim} onChange={(aim) => onChange({ ...season, aim })} className={INPUT} />
      </label>
      <div className={PANEL}>
        <SeasonalGoalsField
          needed
          mark={needed(season.seasonal.some((g) => g.title.trim()))}
          firstId={SEASON_BOX.goal}
          rows={season.seasonal}
          onChange={(seasonal) => onChange({ ...season, seasonal })}
        />
      </div>
      <div className={`${PANEL} grid gap-2`} data-org-goals="">
        <h3 className="text-sm font-semibold text-foreground">{RW.orgGoalsHeading}</h3>
        {orgGoals.length === 0 ? (
          <>
            <p className="text-foreground" data-no-org-goals="">
              {RW.noOrgGoals}
            </p>
            <p className={LEDE}>{RW.noOrgGoalsLine}</p>
          </>
        ) : (
          <ServedGoalsField rows={season.served} onChange={(served) => onChange({ ...season, served })} />
        )}
      </div>
      <AiHelpButton
        step="season"
        ownText={[season.ownWords.love, season.ownWords.offer, season.ownWords.why].map((s) => s.trim()).filter(Boolean).join("\n")}
        words={{ aim: season.aim, ...Object.fromEntries(season.seasonal.map((g, i) => [`seasonalGoals.${i}`, g.doneWhen ? `${g.title}: ${g.doneWhen}` : g.title])) }}
        onAccept={(field, words) => {
          if (field === "aim") onChange({ ...season, aim: words });
        }}
      />
    </div>
  );
}
