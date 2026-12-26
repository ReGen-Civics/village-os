/**
 * "Which days can you come?", the one thing the page asks first. Each day shows how many can be there, so a guest
 * sees where the group is gathering. A guest asked for some days only is shown those.
 */
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { CORE_DAYS, addDays, bestRuns, type GuestView } from "@shared/camp";
import { CARD, CARD_FEATURED, CHIP_SOFT, EYEBROW, HINT, NOTE, STATEMENT } from "@/components/journey/look";
import { campCall } from "./campApi";
import { dayList, longDay, shortDate, weekday } from "./campDates";
import { Btn, ROW, Tick, type Act } from "./parts";

const DAY =
  "jw-btn flex min-h-24 flex-col items-start justify-between rounded-xl border-2 p-3 hover:border-notice text-left text-foreground";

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
  const { coreFrom } = view;
  const core = coreFrom ? view.days.filter((d) => d >= coreFrom && d < addDays(coreFrom, CORE_DAYS)) : [];
  const best = coreFrom ? null : bestRuns(view.runs);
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
    <section className={answered ? CARD : CARD_FEATURED} aria-labelledby="days-h">
      <p className={EYEBROW}>{answered ? t({ message: "Your days", context: "camp" }) : t({ message: "Start here", context: "camp" })}</p>
      <h2 id="days-h" className={`${STATEMENT} mt-2`}>
        {saved.reply === "coming" && saved.days.length ? (
          t({ message: `You're in, ${name}. See you ${list}.`, context: "camp" })
        ) : saved.reply === "cant" ? (
          t({ message: `Thank you for telling us, ${name}. You'll be missed.`, context: "camp" })
        ) : view.mineDays.length === 1 ? (
          t({ message: `Can you join us, ${name}?`, context: "camp" })
        ) : (
          t({ message: `Which days can you come, ${name}?`, context: "camp" })
        )}
      </h2>
      <p className={`${NOTE} mt-2`}>
        {saved.reply === "cant" ? (
          t({ message: "If things change, choose your days and save.", context: "camp" })
        ) : answered ? (
          t({ message: "Plans change. You can change your days here any time.", context: "camp" })
        ) : core.length ? (
          t({ message: "The core days hold the main work. Come for as many days as you can.", context: "camp" })
        ) : view.mineDays.length > 1 ? (
          t({ message: "Choose every day you could make. The three days in a row that most people can make become the core.", context: "camp" })
        ) : null}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {view.mineDays.map((d) => {
          const on = days.includes(d);
          const n = view.perDay[d] ?? 0;
          const isCore = core.includes(d);
          return (
            <button key={d} type="button" className={`${DAY} ${on ? "border-open bg-open/15" : "border-border bg-muted"}`} aria-pressed={on} aria-label={longDay(d)} disabled={busy} onClick={() => toggle(d)}>
              <span className="flex w-full items-start justify-between gap-2">
                <span>
                  <span className="block font-display text-base leading-tight">{weekday(d)}</span>
                  <span className={HINT}>{shortDate(d)}</span>
                </span>
                <span aria-hidden="true" className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-open bg-open text-background" : "border-border"}`}>{on ? <Check className="size-3.5" /> : null}</span>
              </span>
              <span className="mt-2 flex flex-wrap items-center gap-1 text-sm">
                {isCore ? <span className={CHIP_SOFT}>{t({ message: "Core", context: "camp, a core day" })}</span> : null}
                {n > 0 ? <span className="text-muted-foreground">{t({ message: plural(n, { one: "# can come", other: "# can come" }), context: "camp, people who can come on a day" })}</span> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className={`${ROW} mt-4`}>
        {whole ? (
          <Btn disabled={busy} onClick={() => setDays([...view.mineDays])}>
            {t({ message: "I can come every day", context: "camp" })}
          </Btn>
        ) : null}
        {saved.reply !== "cant" ? (
          <Btn disabled={busy} onClick={() => void save({ reply: "cant" }, t({ message: "Thank you for telling us.", context: "camp" }))}>
            {t({ message: "I can't make it this time", context: "camp" })}
          </Btn>
        ) : null}
      </div>

      <div className="mt-4"><Tick checked={share} disabled={busy} onTick={setShare}>{t({ message: "Show my first name and my days to the other guests", context: "camp" })}</Tick></div>

      <Btn
        k="main"
        x="mt-4 w-full sm:w-auto"
        disabled={busy || !changed || (days.length === 0 && saved.reply !== "coming")}
        onClick={() => void save({ days, reply: days.length ? "coming" : "", shareName: share }, t({ message: "Saved. Thank you.", context: "camp" }))}
      >
        {answered ? t({ message: "Save my changes", context: "camp" }) : t({ message: "Save my days", context: "camp" })}
      </Btn>

      {best && best.length > 0 && view.mineDays.length > 1 ? (
        <p className={`${HINT} mt-4`}>
          {best.length === 1 ? (
            t({ message: `So far most people can make ${weekday(best[0].from)} to ${weekday(best[0].days[best[0].days.length - 1])}.`, context: "camp" })
          ) : (
            t({ message: "So far it is close between a few sets of three days. Your answer helps.", context: "camp" })
          )}
        </p>
      ) : null}
    </section>
  );
}
