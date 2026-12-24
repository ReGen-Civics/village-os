/**
 * Your season's goals (player role card PR 6): the village goals a member
 * serves, each with a "How it helps" line, and one to three seasonal goals of
 * their own. Drawn inside Your part on `/season#plan`; the page holds the
 * state and saves it with the rest of the plan.
 *
 * One tick per village goal. A goal ticked shows its "How it helps" line right
 * under it; unticking keeps what was typed until the page saves, so a slip of
 * the finger loses nothing.
 */
import type { ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import GrowingField from "@/components/form/GrowingField";
import { live } from "@/components/seasonPlaces/liveWords";
import { DONE_WHEN_MAX, HOW_IT_HELPS_MAX, SEASONAL_GOALS_LIMIT, SEASONAL_TITLE_MAX } from "@shared/seasonPlanWords";

const SEASON_GOALS_MSGS = {
  servesHeading: msg({ message: "The season goals you serve", context: "season plan form, season goals: serves heading" }),
  servesLine: msg({ message: "Tick each goal your work this season helps.", context: "season plan form, season goals: serves line" }),
  howItHelps: msg({ message: "How it helps", context: "season plan form, season goals: how it helps" }),
  howItHelpsFor: (goal: string) => msg({ message: `How it helps: ${goal}`, context: "season plan form, season goals: how it helps for" }),
  seasonalHeading: msg({ message: "Seasonal goals", context: "season plan form, season goals: seasonal heading" }),
  seasonalLede: msg({ message: "One to three bigger goals for the whole season. Each moon's tasks build toward them.", context: "season plan form, season goals: seasonal lede" }),
  title: msg({ message: "Goal", context: "season plan form, a seasonal goal's title field label" }),
  doneWhen: msg({ message: "Done when", context: "season plan form, season goals: done when" }),
  goalFirst: msg({ message: "Write the goal too: this line is only kept with one.", context: "season plan form, season goals: done when is written and the goal is not" }),
  addGoal: msg({ message: "Add a seasonal goal", context: "season plan form, season goals: add goal" }),
  removeGoal: (n: number) => msg({ message: `Remove seasonal goal ${n}`, context: "season plan form, season goals: remove goal" }),
};

export const SEASON_GOALS_WORDS = live(SEASON_GOALS_MSGS, appI18n);

/** A goal served as the form holds it: the line is kept while unticked, until the page saves. */
export interface ServedRow {
  goal: string;
  ticked: boolean;
  howItHelps: string;
}

export interface SeasonalRow {
  title: string;
  doneWhen: string;
}

// min-h-[44px]: a 44px tap on a phone (the role proposal steps reuse these fields at 375px).
const inputClass =
  "min-h-[44px] w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Rows for every goal of the season, ticked where the plan serves it. */
export function servedRows(goals: readonly string[], served: ReadonlyArray<{ goal: string; howItHelps: string | null }>): ServedRow[] {
  return goals.map((goal) => {
    const s = served.find((g) => g.goal === goal);
    return { goal, ticked: !!s, howItHelps: s?.howItHelps ?? "" };
  });
}

/** What a save sends: the ticked goals in the season's order, each with its line. */
export function servedBody(rows: readonly ServedRow[]): Array<{ goal: string; howItHelps: string | null }> {
  return rows.filter((r) => r.ticked).map((r) => ({ goal: r.goal, howItHelps: r.howItHelps.trim() || null }));
}

/** What a save sends: the seasonal goals with a title. */
export function seasonalBody(rows: readonly SeasonalRow[]): Array<{ title: string; doneWhen: string | null }> {
  return rows.filter((r) => r.title.trim()).map((r) => ({ title: r.title.trim(), doneWhen: r.doneWhen.trim() || null }));
}

export function ServedGoalsField({ rows, onChange }: { rows: readonly ServedRow[]; onChange: (rows: ServedRow[]) => void }) {
  if (rows.length === 0) return null;
  const set = (i: number, patch: Partial<ServedRow>) => onChange(rows.map((r, ri) => (ri === i ? { ...r, ...patch } : r)));
  return (
    <fieldset data-testid="serves-goals">
      <legend className="text-sm font-semibold text-foreground">{SEASON_GOALS_WORDS.servesHeading}</legend>
      <p className="text-sm text-muted-foreground">{SEASON_GOALS_WORDS.servesLine}</p>
      <ul className="mt-2 space-y-3">
        {rows.map((r, i) => (
          <li key={r.goal} className="rounded-lg border border-border bg-card p-3">
            <label className="flex min-h-[44px] items-center gap-3 text-base text-foreground">
              <input
                type="checkbox"
                checked={r.ticked}
                onChange={(e) => set(i, { ticked: e.target.checked })}
                className="h-5 w-5 rounded border-border accent-notice focus-visible:ring-2 focus-visible:ring-ring"
              />
              {r.goal}
            </label>
            {r.ticked && (
              <label className="mt-2 block text-sm text-foreground">
                {SEASON_GOALS_WORDS.howItHelps}
                <GrowingField
                  maxLength={HOW_IT_HELPS_MAX}
                  value={r.howItHelps}
                  aria-label={SEASON_GOALS_WORDS.howItHelpsFor(r.goal)}
                  onChange={(howItHelps) => set(i, { howItHelps })}
                  className={`mt-1 ${inputClass}`}
                />
              </label>
            )}
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

const BLANK: SeasonalRow = { title: "", doneWhen: "" };
const isBlank = (r: SeasonalRow) => !r.title.trim() && !r.doneWhen.trim();

/**
 * `needed` is for a page that cannot go on without one goal (a role proposal). The first goal's boxes stand open
 * instead of behind a button, `mark` says beside the heading that one is needed, and `firstId` names the first box so
 * a button elsewhere can lead to it.
 */
export function SeasonalGoalsField({
  rows: written,
  onChange,
  needed = false,
  mark,
  firstId,
}: {
  rows: readonly SeasonalRow[];
  onChange: (rows: SeasonalRow[]) => void;
  needed?: boolean;
  mark?: ReactNode;
  firstId?: string;
}) {
  const rows = needed && written.length === 0 ? [BLANK] : written;
  const set = (i: number, patch: Partial<SeasonalRow>) => onChange(rows.map((r, ri) => (ri === i ? { ...r, ...patch } : r)));
  return (
    <fieldset data-testid="seasonal-goals">
      <legend className="text-sm font-semibold text-foreground">
        {SEASON_GOALS_WORDS.seasonalHeading}
        {mark}
      </legend>
      <p className="text-sm text-muted-foreground">{SEASON_GOALS_WORDS.seasonalLede}</p>
      <ol className="mt-2 space-y-3">
        {rows.map((r, i) => (
          <li key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <label className="text-sm text-foreground">
              {SEASON_GOALS_WORDS.title}
              <GrowingField
                id={i === 0 ? firstId : undefined}
                aria-required={needed && i === 0 ? true : undefined}
                maxLength={SEASONAL_TITLE_MAX}
                value={r.title}
                onChange={(title) => set(i, { title })}
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="text-sm text-foreground">
              {SEASON_GOALS_WORDS.doneWhen}
              <GrowingField maxLength={DONE_WHEN_MAX} value={r.doneWhen} onChange={(doneWhen) => set(i, { doneWhen })} className={`mt-1 ${inputClass}`} />
            </label>
            {/* The one box a page needs has nothing to remove while it is empty. */}
            {!(needed && rows.length === 1 && isBlank(r)) && (
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, ri) => ri !== i))}
                aria-label={SEASON_GOALS_WORDS.removeGoal(i + 1)}
                className="inline-flex min-h-[44px] items-center justify-center self-end rounded-lg px-3 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {/* A save sends goals (`seasonalBody`), so this line alone would go without a word. */}
            {!r.title.trim() && r.doneWhen.trim() && (
              <p role="status" className="text-sm text-notice sm:col-span-3">
                {SEASON_GOALS_WORDS.goalFirst}
              </p>
            )}
          </li>
        ))}
      </ol>
      {rows.length < SEASONAL_GOALS_LIMIT && !(needed && rows.some(isBlank)) && (
        <button
          type="button"
          onClick={() => onChange([...rows, { title: "", doneWhen: "" }])}
          className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-notice hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {SEASON_GOALS_WORDS.addGoal}
        </button>
      )}
    </fieldset>
  );
}
