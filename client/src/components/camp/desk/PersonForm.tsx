/** Add somebody, or edit their details. A host also keeps the address their invitation goes to. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { GROUPS, LIMITS, type CampGroup, type CampPerson, type DeskView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL } from "@/components/journey/look";
import { campCall } from "../campApi";
import { longDay, shortWeekday } from "../campDates";
import { AskTwice, CHOICE, Field, type Act } from "../parts";
import { GROUP_WORDS, say } from "./deskWords";

export default function PersonForm({ view, person, email = "", act, onDone }: { view: DeskView; person?: CampPerson; email?: string; act: Act; onDone(removed?: boolean): void }) {
  const { t } = useLingui();
  const [f, setF] = useState({
    name: person?.name ?? "",
    role: person?.role ?? "",
    group: (person?.group ?? "first") as CampGroup,
    seats: person?.seats ?? 1,
    greet: person?.greet ?? "",
    note: person?.note ?? "",
    invitedDays: person?.invitedDays ?? [],
  });
  const [mail, setMail] = useState(email);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const put = (p: Partial<typeof f>) => setF((now) => ({ ...now, ...p }));
  const name = person?.name ?? "";
  return (
    <form
      className={`${CARD} grid gap-4`}
      aria-labelledby="camp-person-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body = { ...f, seats: Math.max(1, Number(f.seats) || 1), ...(view.host && mail !== email ? { email: mail } : {}) };
        const ok = await act(() => (person ? campCall("PATCH", `/desk/people/${person.id}`, body) : campCall("POST", "/desk/people", body)), person ? t({ message: "Details saved.", context: "camp desk" }) : t({ message: `${f.name} added.`, context: "camp desk" }));
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <h2 id="camp-person-form" className={H2}>{person ? <Trans context="camp desk">Edit details</Trans> : <Trans context="camp desk">Add a person</Trans>}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t({ message: "Name", context: "camp desk, a person's name" })}><MicInput className={FIELD} required autoFocus maxLength={LIMITS.name} autoComplete="off" value={f.name} onChange={(e) => put({ name: e.target.value })} /></Field>
        <Field label={t({ message: "Role we are exploring", context: "camp desk" })}><MicInput className={FIELD} maxLength={LIMITS.role} value={f.role} onChange={(e) => put({ role: e.target.value })} /></Field>
        <Field label={t({ message: "Round", context: "camp desk, which group a person is in" })}>
          <select className={FIELD} disabled={!view.host && f.group === "core"} value={f.group} onChange={(e) => put({ group: e.target.value as CampGroup })}>{GROUPS.filter((g) => view.host || g !== "core" || f.group === "core").map((g) => <option key={g} value={g}>{say(GROUP_WORDS[g].name)}</option>)}</select>
        </Field>
        <Field label={t({ message: "How many people", context: "camp desk" })}><input type="number" min={1} max={60} inputMode="numeric" className={FIELD} value={f.seats} onChange={(e) => put({ seats: Number(e.target.value) })} /></Field>
        <Field label={t({ message: "Name to use in the invite", context: "camp desk" })} hint={t({ message: "Leave it empty to use their first name.", context: "camp desk" })}><MicInput className={FIELD} maxLength={60} value={f.greet} onChange={(e) => put({ greet: e.target.value })} /></Field>
        {view.host ? (
          <Field label={t({ message: "Email", context: "camp desk, a person's address" })} hint={t({ message: "Only the hosts see it. It is also how they get in.", context: "camp desk" })}><input type="email" autoComplete="off" className={FIELD} value={mail} onChange={(e) => setMail(e.target.value)} /></Field>
        ) : null}
      </div>
      <Field label={t({ message: "Note", context: "camp desk, about a person" })} hint={t({ message: "Facts only. Everyone on the planning team can read it, and the person never does.", context: "camp desk" })}><GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.note} value={f.note} onChange={(e) => put({ note: e.target.value })} /></Field>
      <div role="group" aria-label={t({ message: "Days they are asked for", context: "camp desk" })}>
        <p className={LABEL}><Trans context="camp desk">Days they are asked for</Trans></p>
        <p className={HINT}><Trans context="camp desk">Choose none to ask for the whole camp.</Trans></p>
        <div className="mt-2 flex flex-wrap gap-2">
          {view.days.map((d) => <button key={d} type="button" className={CHOICE} aria-pressed={f.invitedDays.includes(d)} aria-label={longDay(d)} onClick={() => put({ invitedDays: view.days.filter((x) => (x === d ? !f.invitedDays.includes(x) : f.invitedDays.includes(x))) })}>{shortWeekday(d)}</button>)}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={BTN_PRIMARY} disabled={busy || !f.name.trim()}><Trans context="camp desk">Save</Trans></button>
        <button type="button" className={BTN_SECONDARY} onClick={() => onDone()}><Trans context="camp desk">Cancel</Trans></button>
        {person && view.host ? <button type="button" className={BTN_DANGER} onClick={() => setRemoving(true)}><Trans context="camp desk">Remove</Trans></button> : null}
      </div>
      {person ? (
        <AskTwice open={removing} ask={t({ message: `Remove ${name} from the camp? Their answers go too.`, context: "camp desk" })} yes={t({ message: "Yes, remove them", context: "camp desk" })} onNo={() => setRemoving(false)} onYes={async () => { setRemoving(false); if (await act(() => campCall("DELETE", `/desk/people/${person.id}`), t({ message: `${name} removed.`, context: "camp desk" }))) onDone(true); }} />
      ) : null}
    </form>
  );
}
