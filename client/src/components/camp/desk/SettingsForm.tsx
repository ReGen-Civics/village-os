/** The camp's dates and every word about it, on one form. Also how the first camp is started, and how a list comes in. */
import { useState } from "react";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { EMPTY_DESK_WORDS, EMPTY_WORDS, LIMITS, daysOf, runsOf, type CampDeskWords, type CampWords, type DeskView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, NOTE } from "@/components/journey/look";
import { campCall } from "../campApi";
import { weekday } from "../campDates";
import { Field, type Act } from "../parts";

/** The marks an invitation is written with (shared/camp.ts `fillMessage`). */
const MARKS = { name: "{name}", role: "{role}", from: "{from}", link: "{link}" }; // i18n-ok: marks the server fills in, the same in every language

export default function SettingsForm({ view, act, onDone }: { view?: DeskView; act: Act; onDone?(): void }) {
  const { t } = useLingui();
  const [title, setTitle] = useState(view?.title ?? "");
  const [startsOn, setStarts] = useState(view?.startsOn ?? "");
  const [endsOn, setEnds] = useState(view?.endsOn ?? "");
  const [core, setCore] = useState(view?.coreFrom ?? "");
  const [w, setW] = useState<CampWords>(view?.words ?? EMPTY_WORDS);
  const [d, setD] = useState<CampDeskWords>(view?.desk ?? EMPTY_DESK_WORDS);
  const [leads, setLeads] = useState((view?.desk.leads ?? []).join(", "));
  const [busy, setBusy] = useState(false);
  const all = daysOf(startsOn, endsOn);
  const runs = runsOf(all, []);
  const short = (k: keyof CampWords, label: string, hint?: string) => (
    <Field label={label} hint={hint}><MicInput className={FIELD} lang={k.endsWith("Es") ? "es" : undefined} maxLength={LIMITS.short} value={w[k]} onChange={(e) => setW({ ...w, [k]: e.target.value })} /></Field>
  );
  const long = (k: keyof CampWords, label: string, hint?: string) => (
    <Field label={label} hint={hint}><GrowingTextField className={FIELD} lang={k.endsWith("Es") ? "es" : undefined} rows={3} maxLength={LIMITS.long} value={w[k]} onChange={(e) => setW({ ...w, [k]: e.target.value })} /></Field>
  );
  const step = (k: "stepVote" | "stepDecide" | "stepInvite" | "stepReply", label: string) => (
    <Field label={label}><MicInput className={FIELD} maxLength={LIMITS.short} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></Field>
  );
  return (
    <form
      className={`${CARD} grid gap-5`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body = { title, startsOn, endsOn, coreFrom: core && all.includes(core) ? core : null, words: w, desk: { ...d, leads: leads.split(",") } };
        const ok = await act(() => (view ? campCall("PUT", "/desk/settings", body) : campCall("POST", "/desk/start", body)), view ? t({ message: "Settings saved.", context: "camp desk" }) : t({ message: "The camp is started. Now add people.", context: "camp desk" }));
        setBusy(false);
        if (ok) onDone?.();
      }}
    >
      <h2 className={H2}>{view ? <Trans context="camp desk">Camp settings</Trans> : <Trans context="camp desk">Start a camp</Trans>}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t({ message: "Its name", context: "camp desk, the camp's name" })} hint={t({ message: "Anyone at the door can read it, so leave out the dates and the place.", context: "camp desk" })}><MicInput className={FIELD} required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label={t({ message: "First day", context: "camp desk" })}><input type="date" required className={FIELD} value={startsOn} onChange={(e) => setStarts(e.target.value)} /></Field>
        <Field label={t({ message: "Last day", context: "camp desk" })}><input type="date" required min={startsOn} className={FIELD} value={endsOn} onChange={(e) => setEnds(e.target.value)} /></Field>
      </div>
      {runs.length > 1 ? (
        <Field label={t({ message: "The core days", context: "camp desk" })} hint={t({ message: "Leave this open until enough people have answered.", context: "camp desk" })}>
          <select className={FIELD} value={core} onChange={(e) => setCore(e.target.value)}>
            <option value="">{t({ message: "Not chosen yet", context: "camp desk, the core days" })}</option>
            {runs.map((r) => { const a = weekday(r.from); const b = weekday(r.days[r.days.length - 1]); return <option key={r.from} value={r.from}>{t({ message: `${a} to ${b}`, context: "camp desk, three days in a row" })}</option>; })}
          </select>
        </Field>
      ) : null}
      <fieldset className="grid gap-4 border-t border-border pt-4">
        <legend className="pr-3 font-display text-xl text-foreground"><Trans context="camp desk">What guests read</Trans></legend>
        {short("doorLine", t({ message: "One line at the door", context: "camp desk" }), t({ message: "Anyone can read this one. Leave out dates, places and names.", context: "camp desk" }))}
        {long("purpose", t({ message: "What the camp is for", context: "camp desk" }))}
        {long("purposeEs", t({ message: "What the camp is for, in Spanish", context: "camp desk" }))}
        {long("about", t({ message: "How the days work", context: "camp desk" }))}
        {long("aboutEs", t({ message: "How the days work, in Spanish", context: "camp desk" }))}
        {long("expect", t({ message: "What this is and is not yet", context: "camp desk" }), t({ message: "Pay, roles, travel, what is covered.", context: "camp desk" }))}
        {long("expectEs", t({ message: "What this is and is not yet, in Spanish", context: "camp desk" }))}
        <div className="grid gap-4 sm:grid-cols-2">
          {short("host", t({ message: "Who holds the camp", context: "camp desk" }))}
          {short("hostEs", t({ message: "Who holds the camp, in Spanish", context: "camp desk" }))}
          {short("place", t({ message: "Where it is", context: "camp desk" }))}
          {short("contact", t({ message: "Who to call or write to", context: "camp desk" }))}
        </div>
      </fieldset>
      <fieldset className="grid gap-4 border-t border-border pt-4">
        <legend className="pr-3 font-display text-xl text-foreground"><Trans context="camp desk">For the planning team</Trans></legend>
        <Field label={t({ message: "Notice at the top of the desk", context: "camp desk" })}><GrowingTextField className={FIELD} rows={1} maxLength={LIMITS.text} value={d.notice} onChange={(e) => setD({ ...d, notice: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {step("stepVote", t({ message: "Vote: who and by when", context: "camp desk" }))}
          {step("stepDecide", t({ message: "Decide: who and by when", context: "camp desk" }))}
          {step("stepInvite", t({ message: "Invite: who and by when", context: "camp desk" }))}
          {step("stepReply", t({ message: "Reply: who and by when", context: "camp desk" }))}
        </div>
        <Field label={t({ message: "Who reaches out", context: "camp desk" })} hint={t({ message: "Names with a comma between them.", context: "camp desk" })}><MicInput className={FIELD} maxLength={400} value={leads} onChange={(e) => setLeads(e.target.value)} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 border-t border-border pt-4">
        <legend className="pr-3 font-display text-xl text-foreground"><Trans context="camp desk">The invitation</Trans></legend>
        <p className={NOTE}><Trans context="camp desk, the words in curly brackets stay as they are">These fill in for each person: {MARKS.name}, {MARKS.role}, {MARKS.from} and {MARKS.link}. A line with {MARKS.role} is left out when no role is being explored.</Trans></p>
        <Field label={t({ message: "Email subject", context: "camp desk" })}><MicInput className={FIELD} maxLength={LIMITS.short} value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} /></Field>
        <Field label={t({ message: "Email", context: "camp desk, the words of the invitation" })} hint={t({ message: "Their own link is added at the end when you leave it out.", context: "camp desk" })}><GrowingTextField className={FIELD} rows={6} maxLength={LIMITS.long} value={d.message} onChange={(e) => setD({ ...d, message: e.target.value })} /></Field>
        <Field label={t({ message: "Where replies go", context: "camp desk, the address a guest's reply to the invitation lands at" })} hint={t({ message: "An inbox somebody reads. The planning team can see it. Leave it empty and replies go to the address the village sends from.", context: "camp desk" })}><input type="email" autoComplete="off" className={FIELD} value={d.replyTo} onChange={(e) => setD({ ...d, replyTo: e.target.value })} /></Field>
        <Field label={t({ message: "Short text for WhatsApp", context: "camp desk" })}><GrowingTextField className={FIELD} rows={3} maxLength={LIMITS.text} value={d.shortText} onChange={(e) => setD({ ...d, shortText: e.target.value })} /></Field>
        <p className={HINT}><Trans context="camp desk">Saving sends nothing.</Trans></p>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button className={BTN_PRIMARY} disabled={busy || !title.trim() || !startsOn || !endsOn}>{view ? <Trans context="camp desk">Save</Trans> : <Trans context="camp desk">Start the camp</Trans>}</button>
        {onDone ? <button type="button" className={BTN_SECONDARY} onClick={onDone}><Trans context="camp desk">Cancel</Trans></button> : null}
      </div>
    </form>
  );
}

export function BringIn({ act, onDone }: { act: Act; onDone(): void }) {
  const { t } = useLingui();
  const [list, setList] = useState("");
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState("");
  return (
    <form
      className={`${CARD} grid gap-4`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        let n = { added: 0, updated: 0, filled: 0 };
        const ok = await act(async () => { n = await campCall<{ added: number; updated: number; filled: number }>("POST", "/desk/import", { list }); });
        setBusy(false);
        if (!ok) return;
        setList("");
        const added = t({ message: plural(n.added, { one: "# person added", other: "# people added" }), context: "camp desk" });
        const updated = t({ message: plural(n.updated, { one: "# email filled in", other: "# emails filled in" }), context: "camp desk" });
        const filled = t({ message: plural(n.filled, { one: "# empty place filled in", other: "# empty places filled in" }), context: "camp desk, words and days that came in with a camp file" });
        setTold(`${[added, updated, ...(n.filled ? [filled] : [])].join(", ")}.`);
      }}
    >
      <h2 className={H2}><Trans context="camp desk">Bring in a list</Trans></h2>
      <p className={NOTE}><Trans context="camp desk">One person a line: name, email. Somebody already here keeps everything they have, and gets an email only if theirs is missing.</Trans></p>
      <p className={HINT}><Trans context="camp desk">A camp file works here too. It fills in the words, days and answers that are still empty, and changes nothing you have written.</Trans></p>
      <Field label={t({ message: "The list", context: "camp desk" })}><GrowingTextField className={FIELD} rows={6} value={list} onChange={(e) => setList(e.target.value)} /></Field>
      {told ? <p role="status" className="font-semibold text-open">{told}</p> : null}
      <div className="flex flex-wrap gap-2"><button className={BTN_NOTICE} disabled={busy || !list.trim()}><Trans context="camp desk">Bring them in</Trans></button><button type="button" className={BTN_SECONDARY} onClick={onDone}><Trans context="camp desk">Close</Trans></button></div>
    </form>
  );
}
