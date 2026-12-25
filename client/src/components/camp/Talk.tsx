/** Words to the hosts, or to everyone: what would make this better, before it starts and while it runs. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_CLEAR_DAYS, LIMITS, byTime, inLocale, type CampFeedback, type GuestView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, H2, HINT, NOTE, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { shortWeekday } from "./campDates";
import { Choices, Field, type Act } from "./parts";

function Line({ f, view, act }: { f: CampFeedback; view: GuestView; act: Act }) {
  const { t, i18n } = useLingui();
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState(f.answer);
  const block = view.blocks.find((b) => b.id === f.about);
  return (
    <li className={TILE}>
      <p className="whitespace-pre-line break-words text-foreground">{f.text}</p>
      <p className={`${HINT} mt-1 flex flex-wrap items-center gap-2`}>
        {f.mine ? <Trans context="camp">Written by you</Trans> : f.by ? <Trans context="camp">Written by {f.by}</Trans> : null}
        {block ? <span className={CHIP_SOFT}>{`${shortWeekday(block.day)}: ${inLocale(block.title, block.titleEs, i18n.locale)}`}</span> : null}
        {f.open ? null : <span className={CHIP_SOFT}><Trans context="camp">Hosts only</Trans></span>}
      </p>
      {f.answer && !answering ? <p className="mt-3 whitespace-pre-line break-words border-l-2 border-notice pl-3 text-foreground"><span className="font-semibold"><Trans context="camp">The hosts:</Trans></span> {f.answer}</p> : null}
      {answering ? (
        <div className="mt-3 grid gap-2">
          <Field label={t({ message: "Your answer", context: "camp" })}><GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.text} value={answer} onChange={(e) => setAnswer(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} onClick={async () => { if (await act(() => campCall("POST", `/desk/feedback/${f.id}/answer`, { answer }), t({ message: "Answered.", context: "camp" }))) setAnswering(false); }}><Trans context="camp">Save</Trans></button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setAnswering(false)}><Trans context="camp">Cancel</Trans></button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {view.host ? <button type="button" className={BTN_SECONDARY} onClick={() => { setAnswer(f.answer); setAnswering(true); }}>{f.answer ? <Trans context="camp">Change the answer</Trans> : <Trans context="camp">Answer</Trans>}</button> : null}
          {f.mine || view.host ? <button type="button" className={BTN_SECONDARY} onClick={() => void act(() => campCall("DELETE", `/feedback/${f.id}`), t({ message: "Taken down.", context: "camp" }))}><Trans context="camp">Take down</Trans></button> : null}
        </div>
      )}
    </li>
  );
}

export default function Talk({ view, act }: { view: GuestView; act: Act }) {
  const { t, i18n } = useLingui();
  const [text, setText] = useState("");
  const [about, setAbout] = useState("camp");
  const [who, setWho] = useState<"hosts" | "all">("hosts");
  const [busy, setBusy] = useState(false);
  return (
    <section id="talk" className={CARD} aria-labelledby="camp-talk">
      <h2 id="camp-talk" className={H2}><Trans context="camp">Help us make it better</Trans></h2>
      <p className={`${NOTE} mt-1`}><Trans context="camp">A suggestion, a question, something that felt off or went well. Write it before the camp or while we're in it.</Trans></p>
      {view.onList ? (
        <form
          className="mt-4 grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const ok = await act(() => campCall("POST", "/feedback", { text, about, open: who === "all" }), who === "all" ? t({ message: "Shared with everyone. Thank you.", context: "camp" }) : t({ message: "Sent to the hosts. Thank you.", context: "camp" }));
            setBusy(false);
            if (ok) setText("");
          }}
        >
          <Field label={t({ message: "Your words", context: "camp" })}><GrowingTextField className={FIELD} rows={3} maxLength={LIMITS.text} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t({ message: "About", context: "camp, what feedback is about" })}>
              <select className={FIELD} value={about} onChange={(e) => setAbout(e.target.value)}>
                <option value="camp">{t({ message: "The whole camp", context: "camp, what feedback is about" })}</option>
                {[...view.blocks].sort(byTime).map((b) => <option key={b.id} value={b.id}>{`${shortWeekday(b.day)}: ${view.offers.find((o) => o.id === b.offerId)?.title ?? inLocale(b.title, b.titleEs, i18n.locale)}`}</option>)}
              </select>
            </Field>
            <Choices<"hosts" | "all"> label={t({ message: "Who can read it", context: "camp" })} clears={false} value={who} onPick={(w) => w && setWho(w)} options={[{ id: "hosts", label: t({ message: "Only the hosts", context: "camp" }) }, { id: "all", label: t({ message: "Everyone here", context: "camp" }) }]} />
          </div>
          {who === "hosts" ? <p className={HINT}><Trans context="camp">Words to the hosts only are cleared {CAMP_CLEAR_DAYS} days after the camp.</Trans></p> : null}
          <button className={`${BTN_PRIMARY} w-full justify-self-start sm:w-auto`} disabled={busy || !text.trim()}><Trans context="camp">Send it</Trans></button>
        </form>
      ) : null}
      {view.feedback.length ? <ul className="mt-5 grid gap-3">{view.feedback.map((f) => <Line key={f.id} f={f} view={view} act={act} />)}</ul> : null}
    </section>
  );
}
