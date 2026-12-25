/**
 * The week as it stands: one day at a time, each time with its place, and the open times waiting for guests. The
 * hosts shape it here, on the page everybody is looking at.
 */
import { useEffect, useMemo, useState } from "react";
import { MapPin } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { byTime, clashes, clock, inLocale, LIMITS, type CampBlock, type GuestView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, H2, HINT, NOTE, TAB, TAB_ON, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { blockTime, longDay, shortDate, shortWeekday, villageNow, weekday } from "./campDates";
import BlockForm from "./BlockForm";
import { Interest } from "./OfferCard";
import OfferForm from "./OfferForm";
import { AskTwice, Field, Said, type Act } from "./parts";

/** The minute on the village's clock, kept while the page is open. */
function useVillageNow(timezone: string) {
  const [now, setNow] = useState(() => villageNow(timezone));
  useEffect(() => {
    setNow(villageNow(timezone));
    const every = window.setInterval(() => setNow(villageNow(timezone)), 30_000);
    return () => window.clearInterval(every);
  }, [timezone]);
  return now;
}

function Harvest({ block, view, past, act }: { block: CampBlock; view: GuestView; past: boolean; act: Act }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ learned: "", needed: "", carried: "" });
  const [busy, setBusy] = useState(false);
  const mine = view.harvest.filter((h) => h.blockId === block.id);
  if (!mine.length && !past) return null;
  const lines = (h: { learned: string; needed: string; carried: string }) =>
    [
      [t({ message: "We learned", context: "camp, what a session left behind" }), h.learned],
      [t({ message: "What is needed", context: "camp, what a session left behind" }), h.needed],
      [t({ message: "Who carries it on", context: "camp, what a session left behind" }), h.carried],
    ].filter(([, v]) => v);
  return (
    <div className="mt-3 border-t border-border pt-3">
      {mine.map((h) => (
        <div key={h.id} className="mb-3">
          {lines(h).map(([k, v]) => (
            <p key={k} className="whitespace-pre-line break-words text-foreground"><span className="font-semibold">{k}:</span> {v}</p>
          ))}
          <p className={HINT}>
            {h.mine ? <Trans context="camp">Written by you</Trans> : h.by ? <Trans context="camp">Written by {h.by}</Trans> : null}
            {h.mine || view.host ? (
              <button type="button" className="ml-2 min-h-11 font-medium text-notice underline underline-offset-2" onClick={() => void act(() => campCall("DELETE", `/harvest/${h.id}`), t({ message: "Taken down.", context: "camp" }))}><Trans context="camp">Take down</Trans></button>
            ) : null}
          </p>
        </div>
      ))}
      {!view.onList ? null : !open ? (
        <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(true)}><Trans context="camp">Write what came out of it</Trans></button>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const ok = await act(() => campCall("POST", "/harvest", { ...f, blockId: block.id }), t({ message: "Kept. Thank you.", context: "camp" }));
            setBusy(false);
            if (ok) {
              setF({ learned: "", needed: "", carried: "" });
              setOpen(false);
            }
          }}
        >
          <Field label={t({ message: "What did we learn?", context: "camp" })}><GrowingTextField className={FIELD} rows={1} maxLength={LIMITS.note} value={f.learned} onChange={(e) => setF({ ...f, learned: e.target.value })} /></Field>
          <Field label={t({ message: "What is needed next?", context: "camp" })}><GrowingTextField className={FIELD} rows={1} maxLength={LIMITS.note} value={f.needed} onChange={(e) => setF({ ...f, needed: e.target.value })} /></Field>
          <Field label={t({ message: "Who carries it on?", context: "camp" })}><GrowingTextField className={FIELD} rows={1} maxLength={LIMITS.note} value={f.carried} onChange={(e) => setF({ ...f, carried: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-2">
            <button className={BTN_PRIMARY} disabled={busy || !(f.learned.trim() || f.needed.trim() || f.carried.trim())}><Trans context="camp">Keep it</Trans></button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(false)}><Trans context="camp">Cancel</Trans></button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function Schedule({ view, act }: { view: GuestView; act: Act }) {
  const { t, i18n } = useLingui();
  const now = useVillageNow(view.timezone);
  const [day, setDay] = useState(() => (view.days.includes(now.day) ? now.day : (view.coreFrom ?? (view.mineDays[0] || view.days[0]))));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState("");
  const [removing, setRemoving] = useState("");
  const [offering, setOffering] = useState("");
  const chosen = view.days.includes(day) ? day : view.days[0];
  const blocks = useMemo(() => view.blocks.filter((b) => b.day === chosen).sort(byTime), [view.blocks, chosen]);
  const clash = useMemo(() => new Set(view.host ? clashes(view.blocks).flat() : []), [view.blocks, view.host]);
  const plan = view.plan.find((p) => p.day === chosen);
  const open = view.blocks.filter((b) => b.kind === "open");
  const titleOf = (b: CampBlock) => (b.offerId && view.offers.find((o) => o.id === b.offerId)?.title) || inLocale(b.title, b.titleEs, i18n.locale);

  const today = view.blocks.filter((b) => b.day === now.day).sort(byTime);
  const current = today.filter((b) => b.start <= now.min && now.min < b.end);
  const next = today.find((b) => b.start > now.min);

  return (
    <section id="week" className={CARD} aria-labelledby="camp-week">
      <h2 id="camp-week" className={H2}><Trans context="camp">The week</Trans></h2>
      <p className={`${NOTE} mt-1`}><Trans context="camp">This changes as people offer things. What you see is how it stands now.</Trans></p>

      {current.length || next ? (
        <div className={`${TILE} mt-4 border-open`} role="status">
          {current.map((b) => <p key={b.id} className="text-foreground"><Trans context="camp, on the schedule"><strong>Now:</strong> {titleOf(b)}, until {clock(b.end)}</Trans>{b.place ? ` · ${b.place}` : ""}</p>)}
          {next ? <p className="text-foreground"><Trans context="camp, on the schedule"><strong>Next:</strong> {titleOf(next)}, at {clock(next.start)}</Trans>{next.place ? ` · ${next.place}` : ""}</p> : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-1 rounded-xl border border-border p-1" role="group" aria-label={t({ message: "Choose a day", context: "camp" })}>
        {view.days.map((d) => (
          <button key={d} type="button" aria-pressed={d === chosen} aria-label={longDay(d)} className={`${d === chosen ? TAB_ON : TAB} max-sm:px-1! flex-col gap-0 py-1`} onClick={() => { setDay(d); setAdding(false); setEditing(""); setOffering(""); }}>
            <span>{shortWeekday(d)}</span>
            <span className="whitespace-nowrap text-xs font-normal">{shortDate(d)}</span>
          </button>
        ))}
      </div>

      <h3 className="mt-5 font-display text-xl text-foreground">{longDay(chosen)}</h3>
      {plan ? <Said en={plan.text} es={plan.textEs} className={`${NOTE} mt-1`} /> : null}

      {blocks.length ? (
        <ol className="mt-4 grid gap-3">
          {blocks.map((b) => {
            const offer = b.offerId ? view.offers.find((o) => o.id === b.offerId) : undefined;
            const waiting = b.kind === "open" && !offer ? view.offers.filter((o) => o.forBlock === b.id && o.state === "open") : [];
            const past = b.day < now.day || (b.day === now.day && b.start <= now.min);
            if (editing === b.id) return <li key={b.id}><BlockForm days={view.days} day={b.day} block={b} act={act} onDone={() => setEditing("")} /></li>;
            return (
              <li key={b.id} className={`${TILE} ${b.kind === "open" && !offer ? "border-dashed border-open" : ""} grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:gap-4`}>
                <p className="font-semibold tabular-nums text-foreground">{blockTime(b)}</p>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="break-words font-display text-lg leading-snug text-foreground">{offer ? offer.title : inLocale(b.title, b.titleEs, i18n.locale)}</span>
                    {b.kind === "open" && !offer ? <span className={`${CHIP_SOFT} border-open text-open`}><Trans context="camp, a time with nothing in it yet">Open</Trans></span> : null}
                    {b.kind === "meal" ? <span className={CHIP_SOFT}><Trans context="camp, a time on the schedule">Meal</Trans></span> : null}
                  </p>
                  {b.place ? <p className={`${HINT} mt-1 flex items-center gap-1`}><MapPin aria-hidden="true" className="size-4" />{b.place}</p> : null}
                  {clash.has(b.id) ? <p className="mt-1 text-sm text-destructive"><Trans context="camp">Something else is in {b.place} at this time.</Trans></p> : null}
                  {offer ? (
                    <>
                      {offer.text ? <p className="mt-1 whitespace-pre-line break-words text-foreground">{offer.text}</p> : null}
                      <p className={HINT}>{offer.mine ? <Trans context="camp">You're holding this one</Trans> : offer.by ? <Trans context="camp">Held by {offer.by}</Trans> : null}</p>
                      <div className="mt-2"><Interest offer={offer} act={act} canAct={view.onList} /></div>
                    </>
                  ) : (
                    <Said en={b.text} es={b.textEs} className="mt-1 text-foreground" />
                  )}
                  {waiting.length ? <p className={`${HINT} mt-2`}><Trans context="camp">Offered for this time: {waiting.map((o) => o.title).join(", ")}</Trans></p> : null}
                  {b.kind === "open" && !offer && view.onList && offering !== b.id ? (
                    <button type="button" className={`${BTN_NOTICE} mt-3`} onClick={() => setOffering(b.id)}><Trans context="camp">Offer something here</Trans></button>
                  ) : null}
                  {offering === b.id ? <OfferForm open={open} forBlock={b.id} act={act} onDone={() => setOffering("")} /> : null}
                  <Harvest block={b} view={view} past={past} act={act} />
                  {view.host ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className={BTN_SECONDARY} onClick={() => setEditing(b.id)}><Trans context="camp">Edit</Trans></button>
                      <button type="button" className={BTN_SECONDARY} onClick={() => setRemoving(b.id)}><Trans context="camp">Remove</Trans></button>
                    </div>
                  ) : null}
                  <AskTwice open={removing === b.id} ask={t({ message: "Remove this time from the schedule?", context: "camp" })} yes={t({ message: "Remove it", context: "camp" })} onYes={() => { setRemoving(""); void act(() => campCall("DELETE", `/desk/blocks/${b.id}`), t({ message: "The schedule has changed.", context: "camp" })); }} onNo={() => setRemoving("")} />
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={`${HINT} mt-4`}><Trans context="camp">No times set for {weekday(chosen)} yet. Offer something, and it can take shape around you.</Trans></p>
      )}

      {view.host ? (
        adding ? <BlockForm days={view.days} day={chosen} act={act} onDone={() => setAdding(false)} /> : (
          <button type="button" className={`${BTN_NOTICE} mt-4`} onClick={() => setAdding(true)}><Trans context="camp">Add a time to {weekday(chosen)}</Trans></button>
        )
      ) : null}
    </section>
  );
}
