/** The shape of the week, a few words a day, and the one answer everybody gives to each question guests ask. */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_PATH, LIMITS, type DeskView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import { CHIP_SOFT, FIELD, HINT, LINK, TILE } from "@/components/journey/look";
import { confirmLeave } from "@/lib/unsavedChanges";
import { campCall } from "../campApi";
import { weekday } from "../campDates";
import { AskTwice, Btn, Panel, ROW, Said, Tick, useFields, type Act } from "../parts";
import { DeskForm } from "./deskParts";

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
  const save = (d: string, words: { text: string } | { textEs: string }) => void act(() => campCall("PUT", `/desk/days/${d}`, words), t({ message: "Saved.", context: "camp" }));
  return (
    <Panel id="shape" title={t({ message: "The shape of the week", context: "camp desk" })} note={<Trans context="camp desk">What each day holds, in a few words. Guests read this at the top of the day. Hosts set the times on <Link href={CAMP_PATH} className={LINK}>the guests' page</Link>.</Trans>}>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {view.days.map((d) => {
          const p = view.plan.find((x) => x.day === d);
          const name = weekday(d);
          const n = view.perDay[d];
          return (
            <div key={d} className={TILE}>
              <p className="mb-2 flex items-baseline justify-between gap-2"><span className="font-display text-lg text-foreground">{name}</span><span className={HINT}>{t({ message: `${n} coming`, context: "camp desk, how many can come on a day" })}</span></p>
              <Kept value={p?.text ?? ""} label={name} onSave={(text) => save(d, { text })} />
              {spanish ? <div className="mt-2"><Kept lang="es" value={p?.textEs ?? ""} label={t({ message: `${name}, in Spanish`, context: "camp desk" })} onSave={(textEs) => save(d, { textEs })} /></div> : null}
            </div>
          );
        })}
      </div>
      <Btn x="mt-4" aria-pressed={spanish} onClick={() => setSpanish((s) => !s)}>{spanish ? t({ message: "Hide the Spanish", context: "camp desk" }) : t({ message: "Show the Spanish", context: "camp desk" })}</Btn>
    </Panel>
  );
}

const EMPTY = { text: "", textEs: "", answer: "", answerEs: "", shown: false };

function AnswerForm({ a = EMPTY, act, onDone }: { a?: typeof EMPTY & { id?: string }; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const { f, put, line, long, changed, reset } = useFields(a);
  return (
    <DeskForm changed={changed} reset={reset} what={t({ message: "What we tell guests", context: "camp desk" })} act={act} go={() => campCall("POST", "/desk/answers", f)} said={t({ message: "Saved.", context: "camp" })} off={!f.text.trim()} onDone={onDone} onCancel={onDone}>
      {line("text", t({ message: "What guests ask", context: "camp desk" }), { required: true, autoFocus: true, maxLength: LIMITS.short })}
      {long("answer", t({ message: "What we say", context: "camp desk" }))}
      {line("textEs", t({ message: "The question in Spanish", context: "camp desk" }))}
      {long("answerEs", t({ message: "The answer in Spanish", context: "camp desk" }))}
      <Tick checked={f.shown} onTick={(shown) => put({ shown })}>{t({ message: "Show this on the guests' page", context: "camp desk" })}</Tick>
    </DeskForm>
  );
}

export function Answers({ view, act }: { view: DeskView; act: Act }) {
  const { t } = useLingui();
  const [open, setOpen] = useState("");
  const close = () => setOpen("");
  return (
    <Panel id="answers" title={t({ message: "What we tell guests", context: "camp desk" })} note={t({ message: "Write each answer once, so everyone says the same thing. Show the ones guests should read.", context: "camp desk" })}>
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {[...view.answers].sort((a, b) => a.sort - b.sort).map((a) => (
          <li key={a.id} className={TILE}>
            {open === a.id ? <AnswerForm a={a} act={act} onDone={close} /> : (
              <>
                <p className="font-semibold text-foreground">{a.text}</p>
                {a.answer ? <Said en={a.answer} x="mt-1" /> : <p className="mt-1 text-destructive">{t({ message: "Still open", context: "camp desk" })}</p>}
                <div className={`${ROW} mt-3`}>
                  <span className={CHIP_SOFT}>{a.shown && a.answer ? t({ message: "Guests see it", context: "camp desk" }) : t({ message: "Team only", context: "camp desk" })}</span>
                  <Btn onClick={() => { if (confirmLeave()) setOpen(a.id); }}>{t({ message: "Edit", context: "camp" })}</Btn>
                  <AskTwice ask={t({ message: "Remove this question and its answer?", context: "camp desk" })} yes={t({ message: "Remove it", context: "camp" })} onYes={() => void act(() => campCall("DELETE", `/desk/answers/${a.id}`), t({ message: "Removed.", context: "camp desk" }))}>{t({ message: "Remove", context: "camp" })}</AskTwice>
                </div>
              </>
            )}
          </li>
        ))}
        {open === "new" ? <li className={TILE}><AnswerForm act={act} onDone={close} /></li> : null}
      </ul>
      {open === "new" ? null : <Btn k="notice" x="mt-4" onClick={() => { if (confirmLeave()) setOpen("new"); }}>{t({ message: "Add a question", context: "camp desk" })}</Btn>}
    </Panel>
  );
}
