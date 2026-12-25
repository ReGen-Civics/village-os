/**
 * "Which days can you come?", the one thing the page asks first. Each day shows how many can be there, so a guest
 * sees where the group is gathering. A guest asked for some days only is shown those.
 */
import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { CORE_DAYS, addDays, bestRuns, type GuestView } from "@shared/camp";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CARD_FEATURED, CHIP_SOFT, EYEBROW, HINT, NOTE, STATEMENT, TICK } from "@/components/journey/look";
import { campCall } from "./campApi";
import { dayList, longDay, shortDate, weekday } from "./campDates";
import type { Act } from "./parts";

const DAY =
  "jw-btn flex min-h-24 flex-col items-start justify-between rounded-xl border-2 border-border bg-muted p-3 text-left text-foreground hover:border-notice aria-pressed:border-open aria-pressed:bg-open/15";

export default function YourDays({ view, act }: { view: GuestView; act: Act }) {
  const { t } = useLingui();
  const saved = view.me.rsvp;
  const [days, setDays] = useState<string[]>(saved.days);
  const [share, setShare] = useState(saved.shareName);
  const [busy, setBusy] = useState(false);
  const key = `${saved.reply}|${saved.days.join()}|${saved.shareName}`;
  useEffect(() => {
    setDays(saved.days);
    setShare(saved.shareName);
    // The saved answer, by its value: a page redrawn with the same answer leaves what is being chosen alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const answered = saved.reply !== "";
  const changed = days.join() !== saved.days.join() || share !== saved.shareName || (saved.reply === "cant" && days.length > 0);
  const core = useMemo(() => (view.coreFrom ? view.days.filter((d) => d >= view.coreFrom! && d < addDays(view.coreFrom!, CORE_DAYS)) : []), [view.coreFrom, view.days]);
  const best = view.coreFrom ? null : bestRuns(view.runs);
  const name = view.me.name;

  const save = async (body: Record<string, unknown>, said: string) => {
    setBusy(true);
    await act(() => campCall("PUT", "/me/rsvp", body), said);
    setBusy(false);
  };
  const toggle = (d: string) => setDays((now) => view.mineDays.filter((x) => (x === d ? !now.includes(x) : now.includes(x))));
  const whole = view.mineDays.length > 1 && days.length < view.mineDays.length;
  const list = dayList(saved.days);

  return (
    <section className={answered ? CARD : CARD_FEATURED} aria-labelledby="camp-days">
      <p className={EYEBROW}>{answered ? <Trans context="camp">Your days</Trans> : <Trans context="camp">Start here</Trans>}</p>
      <h2 id="camp-days" className={`${STATEMENT} mt-2`}>
        {saved.reply === "coming" && saved.days.length ? (
          <Trans context="camp">You're in, {name}. See you {list}.</Trans>
        ) : saved.reply === "cant" ? (
          <Trans context="camp">Thank you for telling us, {name}. You'll be missed.</Trans>
        ) : view.mineDays.length === 1 ? (
          <Trans context="camp">Can you join us, {name}?</Trans>
        ) : (
          <Trans context="camp">Which days can you come, {name}?</Trans>
        )}
      </h2>
      <p className={`${NOTE} mt-2`}>
        {saved.reply === "cant" ? (
          <Trans context="camp">If things change, choose your days and save.</Trans>
        ) : answered ? (
          <Trans context="camp">Plans change. You can change your days here any time.</Trans>
        ) : core.length ? (
          <Trans context="camp">The core days hold the main work. Come for as many days as you can.</Trans>
        ) : view.mineDays.length > 1 ? (
          <Trans context="camp">Choose every day you could make. The three days in a row that most people can make become the core.</Trans>
        ) : null}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
        {view.mineDays.map((d) => {
          const on = days.includes(d);
          const n = view.perDay[d] ?? 0;
          const isCore = core.includes(d);
          return (
            <button key={d} type="button" className={DAY} aria-pressed={on} aria-label={longDay(d)} disabled={busy} onClick={() => toggle(d)}>
              <span className="flex w-full items-start justify-between gap-2">
                <span>
                  <span className="block font-display text-base leading-tight">{weekday(d)}</span>
                  <span className={HINT}>{shortDate(d)}</span>
                </span>
                <span aria-hidden="true" className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-open bg-open text-background" : "border-border"}`}>{on ? <Check className="size-3.5" /> : null}</span>
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-1 text-sm">
                {isCore ? <span className={CHIP_SOFT}><Trans context="camp, a core day">Core</Trans></span> : null}
                {n > 0 ? <span className="text-muted-foreground">{t({ message: plural(n, { one: "# can come", other: "# can come" }), context: "camp, people who can come on a day" })}</span> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {whole ? (
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setDays([...view.mineDays])}>
            <Trans context="camp">I can come every day</Trans>
          </button>
        ) : null}
        {saved.reply !== "cant" ? (
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void save({ reply: "cant" }, t({ message: "Thank you for telling us.", context: "camp" }))}>
            <Trans context="camp">I can't make it this time</Trans>
          </button>
        ) : null}
      </div>

      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className={TICK} checked={share} disabled={busy} onChange={(e) => setShare(e.target.checked)} />
        <span className="text-foreground"><Trans context="camp">Show my first name and my days to the other guests</Trans></span>
      </label>

      <button
        type="button"
        className={`${BTN_PRIMARY} mt-4 w-full sm:w-auto`}
        disabled={busy || !changed || (days.length === 0 && saved.reply !== "coming")}
        onClick={() => void save({ days, reply: days.length ? "coming" : "", shareName: share }, t({ message: "Saved. Thank you.", context: "camp" }))}
      >
        {answered ? <Trans context="camp">Save my changes</Trans> : <Trans context="camp">Save my days</Trans>}
      </button>

      {best && best.length > 0 && view.mineDays.length > 1 ? (
        <p className={`${HINT} mt-4`}>
          {best.length === 1 ? (
            <Trans context="camp">So far most people can make {weekday(best[0].from)} to {weekday(best[0].days[best[0].days.length - 1])}.</Trans>
          ) : (
            <Trans context="camp">So far it is close between a few sets of three days. Your answer helps.</Trans>
          )}
        </p>
      ) : null}
    </section>
  );
}
