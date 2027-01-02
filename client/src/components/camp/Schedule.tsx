/**
 * The week as it stands: one day at a time, each time with its place, and the open times waiting for guests. The
 * hosts shape it here, on the page everybody is looking at.
 */
import { useEffect, useState } from "react";
import { Check, MapPin } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { byTime, clashes, clock, LIMITS, type CampBlock, type GuestView } from "@shared/camp";
import { CHIP_SOFT, HINT, TAB, TAB_ON, TILE } from "@/components/journey/look";
import MoonPhase from "@/components/journey/nature/MoonPhase";
import { campCall } from "./campApi";
import { blockTime, lead, longDay, shortDate, shortWeekday, villageNow, weekday } from "./campDates";
import BlockForm from "./BlockForm";
import { Interest } from "./OfferCard";
import OfferForm from "./OfferForm";
import { AskTwice, Btn, By, Form, Long, Panel, Photos, ROW, Said, titleOf, type Act } from "./parts";

const LEFT = ["learned", "needed", "carried"] as const;
const NOTHING = { learned: "", needed: "", carried: "" };

/** What came out of a session, written once it has begun. */
function Harvest({ block, view, past, act }: { block: CampBlock; view: GuestView; past: boolean; act: Act }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(NOTHING);
  const mine = view.harvest.filter((h) => h.blockId === block.id);
  if (!mine.length && !past) return null;
  const kept = {
    learned: t({ message: "We learned", context: "camp, what a session left behind" }),
    needed: t({ message: "What is needed", context: "camp, what a session left behind" }),
    carried: t({ message: "Who carries it on", context: "camp, what a session left behind" }),
  };
  const ask = {
    learned: t({ message: "What did we learn?", context: "camp" }),
    needed: t({ message: "What is needed next?", context: "camp" }),
    carried: t({ message: "Who carries it on?", context: "camp" }),
  };
  return (
    <div className="mt-3 border-t border-border pt-3">
      {mine.map((h) => (
        <div key={h.id} className="mb-3">
          {LEFT.map((k) => (h[k] ? <p key={k} className="whitespace-pre-line break-words text-foreground"><strong>{kept[k]}:</strong> {h[k]}</p> : null))}
          <p className={`${HINT} ${ROW}`}>
            <By w={h} />
            {h.mine || view.host ? <button type="button" className="min-h-11 font-medium text-notice underline underline-offset-2" onClick={() => void act(() => campCall("DELETE", `/harvest/${h.id}`), t({ message: "Taken down.", context: "camp" }))}>{t({ message: "Take down", context: "camp" })}</button> : null}
          </p>
        </div>
      ))}
      {!view.onList ? null : !open ? (
        <Btn onClick={() => setOpen(true)}>{t({ message: "Write what came out of it", context: "camp" })}</Btn>
      ) : (
        <Form
          act={act}
          go={() => campCall("POST", "/harvest", { ...f, blockId: block.id })}
          said={t({ message: "Kept. Thank you.", context: "camp" })}
          off={!LEFT.some((k) => f[k].trim())}
          save={t({ message: "Keep it", context: "camp" })}
          onDone={() => { setF(NOTHING); setOpen(false); }}
          onCancel={() => setOpen(false)}
        >
          {LEFT.map((k) => <Long key={k} label={ask[k]} rows={1} maxLength={LIMITS.note} value={f[k]} onText={(v) => setF({ ...f, [k]: v })} />)}
        </Form>
      )}
    </div>
  );
}

export default function Schedule({ view, act }: { view: GuestView; act: Act }) {
  const { t, i18n } = useLingui();
  /** The village's own clock, kept while the page is open. */
  const [at, setAt] = useState(() => new Date());
  useEffect(() => {
    const every = window.setInterval(() => setAt(new Date()), 30_000);
    return () => window.clearInterval(every);
  }, []);
  const now = villageNow(view.timezone, at);
  const [day, setDay] = useState(() => (view.days.includes(now.day) ? now.day : (view.coreFrom ?? (view.mineDays[0] || view.days[0]))));
  /** The one form open in this day: a new time, a time being changed, or an offer for a time. */
  const [form, setForm] = useState("");
  const close = () => setForm("");
  const chosen = view.days.includes(day) ? day : view.days[0];
  const all = [...view.blocks].sort(byTime);
  const clash = new Set(view.host ? clashes(view.blocks).flat() : []);
  const plan = view.plan.find((p) => p.day === chosen);
  const name = (b: CampBlock) => titleOf(b, view.offers, i18n.locale);
  const blocks = all.filter((b) => b.day === chosen);
  const today = all.filter((b) => b.day === now.day);
  const current = today.filter((b) => b.start <= now.min && now.min < b.end);
  const next = today.find((b) => b.start > now.min);

  return (
    <Panel id="week" title={t({ message: "The week", context: "camp" })} note={now.day <= view.endsOn ? t({ message: "This is a tentative schedule, subject to change as we co-create it.", context: "camp" }) : undefined}>
      {current.length || next ? (
        <div className={`${TILE} mt-4 border-open text-foreground`} role="status">
          {current.map((b) => <p key={b.id}><Trans context="camp, on the schedule"><strong>Now:</strong> {name(b)}, until {clock(b.end)}</Trans>{b.place ? ` · ${b.place}` : ""}</p>)}
          {next ? <p><Trans context="camp, on the schedule"><strong>Next:</strong> {name(next)}, at {clock(next.start)}</Trans>{next.place ? ` · ${next.place}` : ""}</p> : null}
        </div>
      ) : null}

      <div className="mt-4 grid gap-1 overflow-x-auto rounded-xl border border-border p-1" style={{ gridTemplateColumns: `repeat(${view.days.length}, minmax(3rem, 1fr))` }} role="group" aria-label={t({ message: "Choose a day", context: "camp" })}>
        {view.days.map((d) => (
          <button key={d} type="button" aria-pressed={d === chosen} aria-label={longDay(d)} className={`${d === chosen ? TAB_ON : TAB} max-sm:px-1! flex-col gap-0 py-1`} onClick={() => { setDay(d); close(); }}>
            <span className="inline-flex items-center gap-1">{shortWeekday(d)}{view.me.rsvp.days.includes(d) ? <Check aria-hidden="true" className="size-3.5" /> : null}</span>
            <span className="whitespace-nowrap text-xs font-normal">{shortDate(d)}</span>
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="font-display text-xl text-foreground sm:text-2xl">{lead(longDay(chosen))}</h3>
        <p className={`${HINT} flex items-center gap-2`}><span aria-hidden="true"><MoonPhase size="sm" date={new Date(`${chosen}T23:59:00Z`)} /></span>{t({ message: "The moon that night", context: "camp" })}</p>
      </div>
      {plan ? <Said en={plan.text} es={plan.textEs} quiet x="mt-1" /> : null}
      <Photos all={view.pictures} day={chosen} />

      {blocks.length ? (
        <ol className="mt-5 grid gap-4">
          {blocks.map((b, i) => {
            const offer = view.offers.find((o) => o.id === b.offerId);
            const free = b.kind === "open" && !offer;
            const waiting = free ? view.offers.filter((o) => o.forBlock === b.id && o.state === "open") : [];
            const past = b.day < now.day || (b.day === now.day && b.start <= now.min);
            const over = b.day < now.day || (b.day === now.day && b.end <= now.min);
            if (form === b.id) return <li key={b.id}><BlockForm days={view.days} day={b.day} block={b} act={act} onDone={close} /></li>;
            return (
              <li key={b.id} className="relative grid gap-2 pl-7 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
                {/* A stepping stone for each time: a ring once it is behind us, filled while it happens. */}
                {i < blocks.length - 1 ? <span aria-hidden="true" className="absolute -bottom-4 left-2 top-6 w-px bg-border sm:mt-5" /> : null}
                <span aria-hidden="true" className={`absolute left-0 top-1 size-4 rounded-full border-2 sm:mt-5 ${over ? "border-notice" : past ? "border-notice bg-notice" : "border-border"}`} />
                <p className="font-semibold tabular-nums text-foreground sm:pt-5">{blockTime(b)}</p>
                <div className={`${TILE} min-w-0 ${free ? "border-dashed border-open" : ""}`}>
                  <p className={ROW}>
                    <span className="break-words font-display text-lg leading-snug text-foreground">{name(b)}</span>
                    {free ? <span className={`${CHIP_SOFT} border-open text-open`}>{t({ message: "Open", context: "camp, a time with nothing in it yet" })}</span> : null}
                    {b.kind === "meal" ? <span className={CHIP_SOFT}>{t({ message: "Meal", context: "camp, a time on the schedule" })}</span> : null}
                  </p>
                  {b.place ? <p className={`${HINT} mt-1 flex items-center gap-1`}><MapPin aria-hidden="true" className="size-4" />{b.place}</p> : null}
                  {clash.has(b.id) ? <p className="mt-1 text-sm text-destructive">{t({ message: `Something else is in ${b.place} at this time.`, context: "camp" })}</p> : null}
                  <Said en={offer ? offer.text : b.text} es={offer ? "" : b.textEs} x="mt-1" />
                  {offer ? (
                    <div className="grid gap-2">
                      <p className={HINT}>{offer.mine ? t({ message: "You're holding this one", context: "camp" }) : offer.by ? t({ message: `Held by ${offer.by}`, context: "camp" }) : null}</p>
                      <Interest offer={offer} act={act} canAct={view.onList} />
                    </div>
                  ) : null}
                  {waiting.length ? <p className={`${HINT} mt-2`}>{t({ message: `Offered for this time: ${waiting.map((o) => o.title).join(", ")}`, context: "camp" })}</p> : null}
                  {form === `for ${b.id}` ? (
                    <OfferForm open={all.filter((x) => x.kind === "open")} forBlock={b.id} act={act} onDone={close} />
                  ) : free && view.onList ? (
                    <Btn k="notice" x="mt-3" onClick={() => setForm(`for ${b.id}`)}>{t({ message: "Offer something here", context: "camp" })}</Btn>
                  ) : null}
                  <Harvest block={b} view={view} past={past} act={act} />
                  {view.host ? (
                    <div className={`${ROW} mt-3`}>
                      <Btn onClick={() => setForm(b.id)}>{t({ message: "Edit", context: "camp" })}</Btn>
                      <AskTwice ask={t({ message: "Remove this time from the schedule?", context: "camp" })} yes={t({ message: "Remove it", context: "camp" })} onYes={() => void act(() => campCall("DELETE", `/desk/blocks/${b.id}`), t({ message: "The schedule has changed.", context: "camp" }))}>{t({ message: "Remove", context: "camp" })}</AskTwice>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={`${HINT} mt-4`}>{t({ message: `No times set for ${weekday(chosen)} yet. Offer something, and it can take shape around you.`, context: "camp" })}</p>
      )}

      {!view.host ? null : form === "new" ? <BlockForm days={view.days} day={chosen} act={act} onDone={close} /> : <Btn k="notice" x="mt-4" onClick={() => setForm("new")}>{t({ message: `Add a time to ${weekday(chosen)}`, context: "camp" })}</Btn>}
    </Panel>
  );
}
