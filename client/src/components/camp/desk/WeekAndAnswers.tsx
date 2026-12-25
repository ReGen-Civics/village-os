/** The shape of the week, a few words a day, and the one answer everybody gives to each question guests ask. */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_PATH, LIMITS, comingOf, perDay, type CampAnswer, type DeskView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, H2, HINT, LINK, NOTE, TICK, TILE } from "@/components/journey/look";
import { campCall } from "../campApi";
import { weekday } from "../campDates";
import { AskTwice, Field, type Act } from "../parts";

/** A box that saves when it is left, and takes up what somebody else saved while nobody is writing in it. */
function Kept({ value, label, rows = 3, lang, onSave }: { value: string; label: string; rows?: number; lang?: string; onSave(v: string): void }) {
  const [v, setV] = useState(value);
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    if (!writing) setV(value);
    // Somebody else's save is taken up when it arrives; leaving the box is handled by its own save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <GrowingTextField className={FIELD} aria-label={label} lang={lang} rows={rows} maxLength={LIMITS.text} value={v} onFocus={() => setWriting(true)} onChange={(e) => setV(e.target.value)} onBlur={() => { setWriting(false); if (v.trim() !== value) onSave(v.trim()); }} />;
}

export function WeekShape({ view, act }: { view: DeskView; act: Act }) {
  const { t } = useLingui();
  const [spanish, setSpanish] = useState(false);
  const each = perDay(view.days, comingOf(view.people));
  const said = t({ message: "Saved.", context: "camp desk" });
  return (
    <section className={CARD} aria-labelledby="camp-shape">
      <h2 id="camp-shape" className={H2}><Trans context="camp desk">The shape of the week</Trans></h2>
      <p className={`${NOTE} mt-1`}><Trans context="camp desk">What each day holds, in a few words. Guests read this at the top of the day. Hosts set the times on <Link href={CAMP_PATH} className={LINK}>the guests' page</Link>.</Trans></p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {view.days.map((d) => {
          const p = view.plan.find((x) => x.day === d);
          const name = weekday(d);
          const n = each[d];
          return (
            <div key={d} className={TILE}>
              <p className="mb-2 flex items-baseline justify-between gap-2"><span className="font-display text-lg text-foreground">{name}</span><span className={HINT}><Trans context="camp desk, how many can come on a day">{n} coming</Trans></span></p>
              <Kept value={p?.text ?? ""} label={name} onSave={(text) => void act(() => campCall("PUT", `/desk/days/${d}`, { text }), said)} />
              {spanish ? <div className="mt-2"><Kept lang="es" value={p?.textEs ?? ""} label={t({ message: `${name}, in Spanish`, context: "camp desk" })} onSave={(textEs) => void act(() => campCall("PUT", `/desk/days/${d}`, { textEs }), said)} /></div> : null}
            </div>
          );
        })}
      </div>
      <button type="button" className={`${BTN_SECONDARY} mt-4`} aria-pressed={spanish} onClick={() => setSpanish((s) => !s)}>{spanish ? <Trans context="camp desk">Hide the Spanish</Trans> : <Trans context="camp desk">Show the Spanish</Trans>}</button>
    </section>
  );
}

function AnswerForm({ a, act, onDone }: { a?: CampAnswer; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const [f, setF] = useState({ text: a?.text ?? "", textEs: a?.textEs ?? "", answer: a?.answer ?? "", answerEs: a?.answerEs ?? "", shown: a?.shown ?? false });
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<typeof f>) => setF((now) => ({ ...now, ...p }));
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const ok = await act(() => campCall("POST", "/desk/answers", { ...f, id: a?.id }), t({ message: "Saved.", context: "camp desk" })); setBusy(false); if (ok) onDone(); }}>
      <Field label={t({ message: "What guests ask", context: "camp desk" })}><MicInput className={FIELD} required autoFocus maxLength={LIMITS.short} value={f.text} onChange={(e) => put({ text: e.target.value })} /></Field>
      <Field label={t({ message: "What we say", context: "camp desk" })}><GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.text} value={f.answer} onChange={(e) => put({ answer: e.target.value })} /></Field>
      <Field label={t({ message: "The question in Spanish", context: "camp desk" })}><MicInput lang="es" className={FIELD} maxLength={LIMITS.short} value={f.textEs} onChange={(e) => put({ textEs: e.target.value })} /></Field>
      <Field label={t({ message: "The answer in Spanish", context: "camp desk" })}><GrowingTextField lang="es" className={FIELD} rows={2} maxLength={LIMITS.text} value={f.answerEs} onChange={(e) => put({ answerEs: e.target.value })} /></Field>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground"><input type="checkbox" className={TICK} checked={f.shown} onChange={(e) => put({ shown: e.target.checked })} /><Trans context="camp desk">Show this on the guests' page</Trans></label>
      <div className="flex flex-wrap gap-2"><button className={BTN_PRIMARY} disabled={busy || !f.text.trim()}><Trans context="camp desk">Save</Trans></button><button type="button" className={BTN_SECONDARY} onClick={onDone}><Trans context="camp desk">Cancel</Trans></button></div>
    </form>
  );
}

export function Answers({ view, act }: { view: DeskView; act: Act }) {
  const { t } = useLingui();
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState("");
  const list = [...view.answers].sort((a, b) => a.sort - b.sort);
  return (
    <section className={CARD} aria-labelledby="camp-answers-desk">
      <h2 id="camp-answers-desk" className={H2}><Trans context="camp desk">What we tell guests</Trans></h2>
      <p className={`${NOTE} mt-1`}><Trans context="camp desk">Write each answer once, so everyone says the same thing. Show the ones guests should read.</Trans></p>
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {list.map((a) => (
          <li key={a.id} className={TILE}>
            {open === a.id ? <AnswerForm a={a} act={act} onDone={() => setOpen(null)} /> : (
              <>
                <p className="font-semibold text-foreground">{a.text}</p>
                <p className={`mt-1 whitespace-pre-line break-words ${a.answer ? "text-foreground" : "text-destructive"}`}>{a.answer || <Trans context="camp desk">Still open</Trans>}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className={CHIP_SOFT}>{a.shown && a.answer ? <Trans context="camp desk">Guests see it</Trans> : <Trans context="camp desk">Team only</Trans>}</span>
                  <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(a.id)}><Trans context="camp desk">Edit</Trans></button>
                  <button type="button" className={BTN_SECONDARY} onClick={() => setRemoving(a.id)}><Trans context="camp desk">Remove</Trans></button>
                </div>
                <AskTwice open={removing === a.id} ask={t({ message: "Remove this question and its answer?", context: "camp desk" })} yes={t({ message: "Remove it", context: "camp desk" })} onNo={() => setRemoving("")} onYes={() => { setRemoving(""); void act(() => campCall("DELETE", `/desk/answers/${a.id}`), t({ message: "Removed.", context: "camp desk" })); }} />
              </>
            )}
          </li>
        ))}
        {open === "new" ? <li className={TILE}><AnswerForm act={act} onDone={() => setOpen(null)} /></li> : null}
      </ul>
      {open === "new" ? null : <button type="button" className={`${BTN_NOTICE} mt-4`} onClick={() => setOpen("new")}><Trans context="camp desk">Add a question</Trans></button>}
    </section>
  );
}
