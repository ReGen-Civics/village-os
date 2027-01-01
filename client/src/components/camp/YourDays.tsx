/**
 * The one thing the page asks first: can you come for the whole camp? One press says yes. Under it are the days, for
 * somebody who can't make it all (the lead, 31 Dec 2026: "Whole camp first, or pick which days would work for you").
 * Each day says what it holds and how many can be there. A guest asked for some days only is shown those. Somebody with
 * only a few hours tells the hosts which, in their words for the hosts: no day is chosen by it, and nobody counts them.
 */
import { useEffect, useState } from "react";
import { CalendarPlus, Check } from "lucide-react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { CAMP_PATH, CORE_DAYS, LIMITS, addDays, inLocale, type GuestView } from "@shared/camp";
import { calendarFile, daysTogether, googleLink } from "@shared/campCalendar";
import { CARD, CARD_FEATURED, CHIP_SOFT, EYEBROW, HINT, LABEL, NOTE, STATEMENT } from "@/components/journey/look";
import Vesica from "@/components/journey/nature/Vesica";
import { campCall } from "./campApi";
import { dayList, lead, longDay, runName, shortDate, weekday } from "./campDates";
import { Btn, Form, Go, LANDS, Line, Photo, ROW, Tick, type Act } from "./parts";

/** On a phone the calendars share a row, two by two; on a computer each is as wide as its words. */
const SIDE = "whitespace-nowrap max-sm:flex-1 max-sm:px-2";

const DAY =
  "jw-btn flex min-h-16 flex-wrap content-start items-start gap-3 overflow-hidden rounded-xl border-2 p-3 text-left text-foreground hover:border-notice";

/** One quiet line for somebody who can't give a whole day. What they say goes under the words the hosts already have from them, however many times they say it. */
function FewHours({ act, room }: { act: Act; room: number }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState(false);
  const [words, setWords] = useState("");
  const ask = t({ message: "Can only come for a few hours? Tell us which, and we'll plan around you.", context: "camp" });
  const only = t({ message: "Only for a few hours:", context: "camp, what the hosts read before the hours a guest typed" });
  return (
    <div className="mt-4">
      <p role="status" className="font-semibold text-open">{said ? t({ message: "Saved. The hosts can see it now.", context: "camp" }) : null}</p>
      {open ? (
        <Form
          x="max-w-xl"
          act={act}
          go={() => campCall("PUT", "/me/rsvp", { moreForHosts: `${only} ${words}` })}
          off={!words.trim()}
          save={t({ message: "Tell the hosts", context: "camp" })}
          onDone={() => { setWords(""); setSaid(true); setOpen(false); }}
          onCancel={() => setOpen(false)}
        >
          <Line label={ask} hint={t({ message: "The day and the hours, like Tuesday from 9 to 12.", context: "camp" })} name="hours" required autoFocus maxLength={Math.min(LIMITS.short, room) - only.length - 1} value={words} onText={setWords} />
        </Form>
      ) : (
        <button type="button" className={`${HINT} min-h-11 text-left underline underline-offset-2 hover:text-foreground`} onClick={() => { setSaid(false); setOpen(true); }}>{ask}</button>
      )}
    </div>
  );
}

export default function YourDays({ view, act }: { view: GuestView; act: Act }) {
  const { t, i18n } = useLingui();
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
  const name = view.me.name;

  const save = async (body: Record<string, unknown>, said: string) => {
    setBusy(true);
    await act(() => campCall("PUT", "/me/rsvp", body), said);
    setBusy(false);
  };
  const toggle = (d: string) => setDays((now) => view.mineDays.filter((x) => (x === d ? !now.includes(x) : now.includes(x))));
  /** Asked for every day of the camp, and there is more than one: then the whole of it is the first thing asked. */
  const all = view.mineDays.length > 1 && view.mineDays.length === view.days.length;
  const some = view.mineDays.length > 1 && days.length < view.mineDays.length;
  const list = dayList(saved.days);
  const coming = saved.reply === "coming" && saved.days.length > 0;
  /** How many letters still fit under what they have written to the hosts. */
  const room = LIMITS.text - saved.forHosts.length - 1;
  const plan = (d: string) => {
    const p = view.plan.find((x) => x.day === d);
    return p ? inLocale(p.text, p.textEs, i18n.locale) : "";
  };
  const entry = { title: view.title, url: `${window.location.origin}${CAMP_PATH}` };
  const kept = coming ? saved.days.filter((d) => view.days.includes(d)) : [];
  const together = daysTogether(kept);
  /** Made here, for every calendar but Google's. An iPhone offers "Add to calendar" for an address and only downloads this, so Apple's button takes the address when there is one. */
  const file = kept.length ? `data:text/calendar;charset=utf-8,${encodeURIComponent(calendarFile({ ...entry, days: kept }))}` : "";

  return (
    <section id="days" data-on-film="" className={`${answered ? CARD : CARD_FEATURED} ${LANDS}`} aria-labelledby="days-h">
      <p className={`${EYEBROW} flex items-center gap-3`}>
        {coming ? <span className="flex" style={{ width: "3.125rem", marginLeft: "-0.875rem" }}><Vesica met size="sm" label={t({ message: "Two circles meeting: you and the village", context: "camp" })} /></span> : null}
        {answered ? t({ message: "Your days", context: "camp" }) : t({ message: "Start here", context: "camp" })}
      </p>
      <h2 id="days-h" className={`${STATEMENT} mt-2`}>
        {coming && all && saved.days.length === view.days.length ? (
          t({ message: `You're in for the whole camp, ${name}.`, context: "camp" })
        ) : coming ? (
          t({ message: `You're in, ${name}. See you ${list}.`, context: "camp" })
        ) : saved.reply === "cant" ? (
          t({ message: `Thank you for telling us, ${name}. You'll be missed.`, context: "camp" })
        ) : all ? (
          t({ message: `Can you join us for the whole camp, ${name}?`, context: "camp" })
        ) : view.mineDays.length === 1 ? (
          t({ message: `Can you join us, ${name}?`, context: "camp" })
        ) : (
          t({ message: `Which days can you come, ${name}?`, context: "camp" })
        )}
      </h2>
      <p className={`${NOTE} mt-2 max-w-2xl`}>
        {saved.reply === "cant" ? (
          t({ message: "If things change, choose your days and save.", context: "camp" })
        ) : answered ? (
          t({ message: "Plans change. You can change your days here any time.", context: "camp" })
        ) : all ? (
          t({ message: "We'd love you with us from start to finish. If you can't make it all, pick the days that work for you.", context: "camp" })
        ) : view.mineDays.length > 1 ? (
          t({ message: "Choose every day you could make.", context: "camp" })
        ) : null}
      </p>

      {all && !answered ? (
        <>
          <Btn k="main" x="mt-5 w-full text-base sm:w-auto" disabled={busy} onClick={() => void save({ days: [...view.mineDays], reply: "coming", shareName: share }, t({ message: "Saved. Thank you.", context: "camp" }))}>
            <Check className="size-5" aria-hidden="true" />{t({ message: "Yes, the whole camp", context: "camp" })}
          </Btn>
          <p className="mt-6 font-semibold text-foreground">{t({ message: "Or pick the days that work for you", context: "camp" })}</p>
        </>
      ) : null}

      <div className={`${all && !answered ? "mt-3" : "mt-5"} grid gap-2 ${view.mineDays.length > 3 ? "sm:grid-cols-2 lg:grid-cols-5" : "sm:grid-cols-3"}`}>
        {view.mineDays.map((d) => {
          const on = days.includes(d);
          const n = view.perDay[d] ?? 0;
          return (
            <button key={d} type="button" className={`${DAY} ${on ? "border-open bg-open/15" : "border-border bg-muted"}`} aria-pressed={on} aria-label={longDay(d)} aria-describedby={`${d}-plan`} disabled={busy} onClick={() => toggle(d)}>
              <Photo p={view.pictures.find((x) => x.day === d)} x="-mx-3 -mt-3 h-28 w-[calc(100%+1.5rem)] max-w-none" />
              <span aria-hidden="true" className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-open bg-open text-background" : "border-border"}`}>{on ? <Check className="size-4" /> : null}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-muted-foreground">
                  <span><span className="font-display text-lg leading-snug text-foreground">{lead(weekday(d))}</span> <span className="whitespace-nowrap">{shortDate(d)}</span></span>
                  {n > 0 ? <span>{t({ message: plural(n, { one: "# can come", other: "# can come" }), context: "camp, people who can come on a day" })}</span> : null}
                </span>
                {core.includes(d) ? <span className={`${CHIP_SOFT} my-1`}>{t({ message: "Core", context: "camp, a core day" })}</span> : null}
                <span id={`${d}-plan`} className="mt-1 block text-sm leading-snug">{plan(d)}</span>
              </span>
            </button>
          );
        })}
      </div>

      {some && (answered || !all) ? (
        <Btn x="mt-3" disabled={busy} onClick={() => setDays([...view.mineDays])}>
          {t({ message: "I can come every day", context: "camp" })}
        </Btn>
      ) : null}

      <div className="mt-4"><Tick checked={share} disabled={busy} onTick={setShare}>{t({ message: "Show my first name and my days to the other guests", context: "camp" })}</Tick></div>

      {file && !changed ? (
        <div className="mt-5" role="group" aria-labelledby="days-calendar">
          <p id="days-calendar" className={`${LABEL} flex items-center gap-2`}><CalendarPlus className="size-4 text-notice" aria-hidden="true" />{t({ message: "Add my days to my calendar", context: "camp" })}</p>
          <div className={`${ROW} mt-2 gap-3 max-sm:gap-2`}>
            {together.map((run) => {
              const when = run.length > 1 ? runName({ days: run }, shortDate) : shortDate(run[0]);
              return (
                <Go key={run[0]} k="notice" x={SIDE} href={googleLink(entry, run)} target="_blank" rel="noopener noreferrer">
                  {together.length > 1 ? t({ message: `Google Calendar, ${when}`, context: "camp" }) : t({ message: "Google Calendar", context: "camp" })}
                </Go>
              );
            })}
            <Go k="notice" x={SIDE} href={view.me.calendar || file} download={view.me.calendar ? undefined : "camp.ics"}>{t({ message: "Apple Calendar", context: "camp" })}</Go>
            <Go x={SIDE} href={file} download="camp.ics">{t({ message: "Another calendar", context: "camp" })}</Go>
          </div>
        </div>
      ) : null}

      <div className={`${ROW} mt-4 gap-3`}>
        {answered && !changed ? null : (
          <Btn
            k={all && !answered && !changed ? "second" : "main"}
            x="w-full sm:w-auto"
            disabled={busy || !changed || (days.length === 0 && saved.reply !== "coming")}
            onClick={() => void save({ days, reply: days.length ? "coming" : "", shareName: share }, t({ message: "Saved. Thank you.", context: "camp" }))}
          >
            {answered ? t({ message: "Save my changes", context: "camp" }) : t({ message: "Save my days", context: "camp" })}
          </Btn>
        )}
        {saved.reply !== "cant" ? (
          <Btn disabled={busy} onClick={() => void save({ reply: "cant" }, t({ message: "Thank you for telling us.", context: "camp" }))}>
            {t({ message: "I can't make it this time", context: "camp" })}
          </Btn>
        ) : null}
        {changed && days.length ? <span className={HINT}>{t({ message: "Not saved yet.", context: "camp" })}</span> : null}
      </div>
      {saved.reply !== "cant" && room > 80 ? <FewHours act={act} room={room} /> : null}
    </section>
  );
}
