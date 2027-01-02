/**
 * The measures inside the board's "How roles are going" panel (ProgressPanel.tsx), in their own chunk: loaded only when
 * a person opens the panel. The same reading and parts as the page /admin/role-progress
 * (components/roleMeasures/progressParts.tsx), so the two cannot drift. Who sees what is the server's.
 */
import { useMemo, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { useSeason } from "@/lib/gameApi";
import { BTN_SECONDARY, CHIP_SOFT, HINT } from "@/components/journey/look";
import { seasonsOf } from "@/components/roleMeasures/measuresView";
import { EachCircle, KeyMeasures, RightNow, SEASON_ON, StageDays, useRoleProgress } from "@/components/roleMeasures/progressParts";

export default function ProgressBody({ circleId, circleName, onCircle }: { circleId: string | null; circleName: string | null; onCircle: (circleId: string | null) => void }) {
  const { t, i18n } = useLingui();
  const { load, read } = useRoleProgress(circleId, true);
  const season = useSeason();
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const answer = load.phase === "ready" ? load.answer : null;
  const seasons = useMemo(() => seasonsOf(answer?.totals.map((r) => ({ ...r, circleName: null })) ?? [], season?.current?.id ?? null), [answer, season?.current?.id]);
  const shown = picked !== undefined && seasons.includes(picked) ? picked : (seasons[0] ?? null);
  const names = new Map((season?.seasons ?? []).map((s) => [s.id, s.name]));
  const seasonName = (id: string | null) => (id === null ? t({ message: "No season", context: "role measures, a season chip" }) : (names.get(id) ?? id));

  if (load.phase === "loading") return <p className="gate-note">{t({ message: "Reading the measures.", context: "admin gate board, the panel loading" })}</p>;
  if (load.phase === "refused") return <p className="gate-note" data-gate-progress-refused="">{t({ message: "The measures are for administrators and circle leads.", context: "admin gate board, the panel refused" })}</p>;
  if (load.phase === "failed") {
    return (
      <p className="gate-note" role="alert">
        {load.message}{" "}
        <button type="button" className="gate-retry" onClick={() => void read()}>
          {t({ message: "Try again", context: "role measures, failed read" })}
        </button>
      </p>
    );
  }
  const a = load.answer;
  // The circle's name: the filter's, else the measures' own for that id.
  const named = circleName ?? (circleId ? ([...a.rows, ...a.rightNow].find((r) => r.circleId === circleId)?.circleName ?? null) : null);
  const scope = !circleId || a.outside
    ? t({ message: "Every circle. Counts and medians from stamped times, no names.", context: "admin gate board, the panel's scope with no circle chosen" })
    : named
      ? t({ message: `For ${named}. Counts and medians from stamped times, no names.`, context: "admin gate board, the panel's scope with a circle chosen" })
      : t({ message: "For one circle. Counts and medians from stamped times, no names.", context: "admin gate board, the panel's scope with a circle not named" });
  const total = a.totals.find((r) => r.seasonId === shown) ?? null;
  const updated = i18n.date(new Date(a.at), { hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <p className="gate-small" data-gate-progress-scope="">{scope}</p>
      <RightNow rows={a.rightNow} admin={a.scope === "village"} />
      {seasons.length > 1 ? (
        <div role="group" aria-label={t({ message: "Season", context: "role measures, season picker" })} className="flex flex-wrap gap-2">
          {seasons.map((s) => (
            <button key={s ?? "none"} type="button" aria-pressed={s === shown} onClick={() => setPicked(s)} className={s === shown ? SEASON_ON : BTN_SECONDARY}>
              {seasonName(s)}
            </button>
          ))}
        </div>
      ) : seasons.length === 1 ? (
        <span className={`${CHIP_SOFT} justify-self-start`}>{seasonName(shown)}</span>
      ) : null}
      {total ? <KeyMeasures row={total} season={seasonName(shown)} /> : <p className={HINT} data-testid="measures-empty">{t({ message: "Nothing has been stamped yet.", context: "role measures, empty" })}</p>}
      {total ? <StageDays row={total} /> : null}
      <EachCircle answer={a} season={shown} circle={a.outside ? null : circleId} onPick={onCircle} />
      <p className={HINT} data-gate-progress-updated="">{t({ message: `Updated ${updated}. It reads again every minute while open.`, context: "role progress, when it last read" })}</p>
    </>
  );
}
