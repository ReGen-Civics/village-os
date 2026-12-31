/** The shape of the week, a few words a day, and the one answer everybody gives to each question guests ask. */
import { useRef, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_PATH, LIMITS, type DeskView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import { CHIP_SOFT, FIELD, HINT, LINK, TILE } from "@/components/journey/look";
import { useSaveSurface } from "@/lib/unsavedChanges";
import { campCall, whyNot } from "../campApi";
import { weekday } from "../campDates";
import { AskTwice, Btn, Panel, ROW, Said, Tick, useFields, type Act } from "../parts";
import { DeskForm } from "./DeskForm";

/** What each day holds, on the save bar with everything else: a box that did not save is counted and kept. */
export function WeekShape({ view, act }: { view: DeskView; act: Act }) {
  const { t } = useLingui();
  const [spanish, setSpanish] = useState(false);
  const words = useFields(Object.fromEntries(view.days.flatMap((d) => { const p = view.plan.find((x) => x.day === d); return [[d, p?.text ?? ""], [`${d}Es`, p?.textEs ?? ""]]; })) as Record<string, string>, () => true);
  const title = t({ message: "The shape of the week", context: "camp desk" });
  const inSpanish = (d: string) => { const name = weekday(d); return t({ message: `${name}, in Spanish`, context: "camp desk" }); };
  useSaveSurface({
    count: words.changed,
    // The Spanish boxes are folded away until they are asked for.
    changes: () => words.changes().map((c) => (c.at?.endsWith("Es") ? { ...c, open: () => setSpanish(true) } : c)),
    save: async () => {
      const mine = words.changedOnly();
      const failed: { label: string; reason: string }[] = [];
      for (const d of view.days) {
        const day = { ...(d in mine ? { text: mine[d]?.trim() } : {}), ...(`${d}Es` in mine ? { textEs: mine[`${d}Es`]?.trim() } : {}) };
        if (Object.keys(day).length) await campCall("PUT", `/desk/days/${d}`, day).catch((e) => { failed.push({ label: weekday(d), reason: whyNot(e) }); });
      }
      // Read again: what landed is the village's now, and what did not is still waiting.
      await act(async () => undefined);
      return failed.length ? { ok: false, failed } : { ok: true };
    },
    discard: words.reset,
    what: title,
  });
  const box = (k: string, label: string, lang?: string) => <GrowingTextField className={FIELD} {...words.mark(k, label)} aria-label={label} lang={lang} rows={3} maxLength={LIMITS.text} value={words.f[k] ?? ""} onChange={(e) => words.put({ [k]: e.target.value })} />;
  return (
    <Panel id="shape" title={title} note={<Trans context="camp desk">What each day holds, in a few words. Guests read this at the top of the day. Hosts set the times on <Link href={CAMP_PATH} className={LINK}>the guests' page</Link>.</Trans>}>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {view.days.map((d) => {
          const n = view.perDay[d];
          return (
            <div key={d} className={TILE}>
              <p className="mb-2 flex items-baseline justify-between gap-2"><span className="font-display text-lg text-foreground">{weekday(d)}</span><span className={HINT}>{t({ message: `${n} coming`, context: "camp desk, how many can come on a day" })}</span></p>
              {box(d, weekday(d))}
              {spanish ? <div className="mt-2">{box(`${d}Es`, inSpanish(d), "es")}</div> : null}
            </div>
          );
        })}
      </div>
      <Btn x="mt-4" aria-pressed={spanish} onClick={() => setSpanish((s) => !s)}>{spanish ? t({ message: "Hide the Spanish", context: "camp desk" }) : t({ message: "Show the Spanish", context: "camp desk" })}</Btn>
    </Panel>
  );
}

const EMPTY = { text: "", textEs: "", answer: "", answerEs: "", shown: false };

function AnswerForm({ a = EMPTY, gone, act, onDone }: { a?: typeof EMPTY & { id?: string }; gone?: boolean; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const fields = useFields(a, () => true);
  const { f, put, line, long, mark } = fields;
  const shownWords = t({ message: "Show this on the guests' page", context: "camp desk" });
  const guests = t({ message: "What we tell guests", context: "camp desk" });
  return (
    <DeskForm guards={gone} fresh={!a.id || gone} fields={[fields]} what={a.text ? `${guests}: ${a.text}` : guests} act={act} go={() => campCall("POST", "/desk/answers", a.id && !gone ? { id: a.id, ...fields.changedOnly() } : { ...f, id: undefined })} said={t({ message: "Saved.", context: "camp" })} off={!f.text.trim()} onDone={onDone} onCancel={onDone}>
      {gone ? <p role="status" className="text-foreground">{(fields.changed ? t({ message: "Somebody removed this question while you were writing. Your words are still here. Save adds it again.", context: "camp desk" }) : t({ message: "Somebody removed this question. Save adds it again.", context: "camp desk" }))}</p> : null}
      {line("text", t({ message: "What guests ask", context: "camp desk" }), { required: true, autoFocus: true, maxLength: LIMITS.short })}
      {long("answer", t({ message: "What we say", context: "camp desk" }))}
      {line("textEs", t({ message: "The question in Spanish", context: "camp desk" }))}
      {long("answerEs", t({ message: "The answer in Spanish", context: "camp desk" }))}
      <Tick {...mark("shown", shownWords, (on) => (on ? t({ message: "Yes", context: "camp desk, a tick box in the list of changes" }) : t({ message: "No", context: "camp desk, a tick box in the list of changes" })))} checked={f.shown} onTick={(shown) => put({ shown })}>{shownWords}</Tick>
    </DeskForm>
  );
}

export function Answers({ view, act }: { view: DeskView; act: Act }) {
  const { t } = useLingui();
  /** The ones being written, by id. Several can be open, and the save bar saves them together. */
  const [open, setOpen] = useState<readonly string[]>([]);
  /** Each question as it was last read, so one that somebody removes stays open for whoever is writing in it. */
  const known = useRef(new Map<string, DeskView["answers"][number]>());
  view.answers.forEach((a) => known.current.set(a.id, a));
  const here = new Set(view.answers.map((a) => a.id));
  const gone = open.flatMap((id) => (here.has(id) ? [] : known.current.get(id) ?? []));
  const write = (id: string) => setOpen((ids) => [...ids, id]);
  const close = (id: string) => setOpen((ids) => ids.filter((one) => one !== id));
  return (
    <Panel id="answers" title={t({ message: "What we tell guests", context: "camp desk" })} note={t({ message: "Write each answer once, so everyone says the same thing. Show the ones guests should read.", context: "camp desk" })}>
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {[...view.answers, ...gone].sort((a, b) => a.sort - b.sort).map((a) => (
          <li key={a.id} className={TILE}>
            {open.includes(a.id) ? <AnswerForm a={a} gone={!here.has(a.id)} act={act} onDone={() => close(a.id)} /> : (
              <>
                <p className="font-semibold text-foreground">{a.text}</p>
                {a.answer ? <Said en={a.answer} x="mt-1" /> : <p className="mt-1 text-destructive">{t({ message: "Still open", context: "camp desk" })}</p>}
                <div className={`${ROW} mt-3`}>
                  <span className={CHIP_SOFT}>{a.shown && a.answer ? t({ message: "Guests see it", context: "camp desk" }) : t({ message: "Team only", context: "camp desk" })}</span>
                  <Btn onClick={() => write(a.id)}>{t({ message: "Edit", context: "camp" })}</Btn>
                  <AskTwice ask={t({ message: "Remove this question and its answer?", context: "camp desk" })} yes={t({ message: "Remove it", context: "camp" })} onYes={() => void act(() => campCall("DELETE", `/desk/answers/${a.id}`), t({ message: "Removed.", context: "camp desk" }))}>{t({ message: "Remove", context: "camp" })}</AskTwice>
                </div>
              </>
            )}
          </li>
        ))}
        {open.includes("new") ? <li className={TILE}><AnswerForm act={act} onDone={() => close("new")} /></li> : null}
      </ul>
      {open.includes("new") ? null : <Btn k="notice" x="mt-4" onClick={() => write("new")}>{t({ message: "Add a question", context: "camp desk" })}</Btn>}
    </Panel>
  );
}
