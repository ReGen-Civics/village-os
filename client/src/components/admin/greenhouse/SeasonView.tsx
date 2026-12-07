/**
 * THE SEASON, as a view of the Greenhouse (design GREENHOUSE.md, 2.10 and step 9 of 5.3), on the kit.
 *
 * It reads what the Season tab reads (`GET /api/admin/seasons`) and says it: the season that covers today, every
 * season in order with its dates and goals, whether the next one is queued, the rhythm and the timezone, and the
 * seats whose term ends with a season. The controls stay the Season tab's own (`SeasonTab`, pages/Admin.tsx): its
 * editor lives inside Admin.tsx, which this lane may not split, and importing that page from the Greenhouse would put
 * all of Admin on a file members fetch (the build's admin guard refuses it). So the one door here opens that tab, with
 * the full consequence panel above the door because a save can end seats' terms, which saving again does not undo.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { authHeaders } from "@/components/admin/adminApi";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_PRIMARY, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";

interface SeasonRow {
  id: string;
  name: string;
  startsOn?: string;
  endsOn?: string;
  theme?: string;
  goals?: Array<{ text: string; done?: boolean }>;
}
interface SeasonsRead {
  seasons?: SeasonRow[];
  currentId?: string | null;
  needsNextSeason?: boolean;
  cadence?: unknown;
  timezone?: string;
  seatsFollowing?: Array<{ seasonId: string }> | null;
}

/**
 * A season's day as a person reads it, in their own language (mobile pass, 7 Dec 2026: the view printed the stored
 * "2026-11-06"). A season's dates are calendar days with no clock, so they are read as local days: `new Date("2026-11-06")`
 * is midnight in London and the evening before in the Americas. Anything else is shown as it came.
 */
export function seasonDay(stored: string | undefined, locale?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((stored ?? "").trim());
  if (!m) return stored ?? "";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return stored ?? "";
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

export default function SeasonView({ token, onOpenTab }: { token: string; onOpenTab: (tab: string) => void }) {
  const { t, i18n } = useLingui();
  const on = (stored: string | undefined) => seasonDay(stored, i18n.locale);
  const [data, setData] = useState<SeasonsRead | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/admin/seasons", { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setData)
      .catch(() => setFailed(true));
  }, [token]);

  const seasons = [...(data?.seasons ?? [])].sort((a, b) => (a.startsOn ?? "").localeCompare(b.startsOn ?? ""));
  const current = seasons.find((s) => s.id === data?.currentId) ?? null;
  const following = data?.seatsFollowing ?? [];

  return (
    <div className="flex max-w-3xl flex-col gap-6" data-greenhouse-season="">
      <header className="flex flex-col gap-2">
        <h2 className={H2}>{t({ message: "The season", context: "greenhouse season heading" })}</h2>
        <p className={LEDE}>{t({ message: "The season that is running, the next one, and the rhythm they keep.", context: "greenhouse season lede" })}</p>
      </header>
      {failed ? (
        <>
          <p role="alert" className={HINT}>{t({ message: "The seasons didn't load. Reload to try again.", context: "greenhouse season failed" })}</p>
          {/* The old Season page is this view's only door to the controls (the row drops its same-named room), so it
              stays one press away when this read fails: that page reads for itself. */}
          <button type="button" onClick={() => onOpenTab("season")} className={BTN_PRIMARY} data-greenhouse-season-door="">
            {t({ message: "Change the seasons", context: "greenhouse season, the door to the season controls" })}
          </button>
        </>
      ) : !data ? (
        <BreathingLoader label={t({ message: "Reading the seasons.", context: "greenhouse season loading" })} />
      ) : (
        <>
          <section className="flex flex-col gap-1" data-greenhouse-season-now="">
            <h3 className={EYEBROW}>{t({ message: "Running now", context: "greenhouse season" })}</h3>
            <p className="text-base text-foreground">
              {current
                ? t({ message: `${current.name}, ${on(current.startsOn)} to ${on(current.endsOn)}.`, context: "greenhouse season, the one that covers today" })
                : t({ message: "No season covers today. Queue the next one.", context: "greenhouse season, none today" })}
            </p>
            {data.needsNextSeason && <p className={HINT}>{t({ message: "The next season is not queued yet.", context: "greenhouse season, none queued" })}</p>}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className={EYEBROW}>{t({ message: "Every season", context: "greenhouse season" })}</h3>
            <ol className="flex flex-col gap-2">
              {seasons.map((s) => (
                <li key={s.id} className="rounded-xl border border-border bg-card px-4 py-3" aria-current={s.id === data.currentId ? "true" : undefined}>
                  <p className="font-medium text-foreground">{s.name}</p>
                  <p className="text-sm text-muted-foreground">{t({ message: `${on(s.startsOn)} to ${on(s.endsOn)}`, context: "greenhouse season, its dates" })}</p>
                  {(s.goals ?? []).length > 0 && <p className="text-sm text-muted-foreground">{t({ message: `${(s.goals ?? []).filter((g) => g.done).length} of ${(s.goals ?? []).length} goals reached.`, context: "greenhouse season, its goals" })}</p>}
                  {following.some((f) => f.seasonId === s.id) && <p className="text-sm text-foreground">{t({ message: "Some roles' terms end with this season.", context: "greenhouse season, terms ending" })}</p>}
                </li>
              ))}
            </ol>
          </section>
          {data.timezone && <p className={HINT}>{t({ message: `Days are counted in ${data.timezone}.`, context: "greenhouse season, the timezone" })}</p>}
          <KitAct
            kind="cannot-undo"
            does={t({
              message: "Opens the seasons to change: queue the next one, move or remove one, set the rhythm and the timezone, then save. Saving sets which season covers today, and a role whose term ends with a season ends when that season does, so moving or removing a season can end those terms. Saving again does not give them back.",
              context: "greenhouse season, what changing the seasons does",
            })}
            told={[t({ message: "The village sees the new season when it turns, as a line in its news.", context: "greenhouse season, who is told" })]}
          >
            <button type="button" onClick={() => onOpenTab("season")} className={BTN_PRIMARY} data-greenhouse-season-door="">
              {t({ message: "Change the seasons", context: "greenhouse season, the door to the season controls" })}
            </button>
          </KitAct>
        </>
      )}
    </div>
  );
}
