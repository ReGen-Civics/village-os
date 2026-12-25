/** A host adds or changes one time on the schedule. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { LIMITS, minutesOf, type BlockKind, type CampBlock, type Day } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { field, longDay } from "./campDates";
import { Choices, Field, type Act } from "./parts";

export default function BlockForm({ days, day, block, act, onDone }: { days: readonly Day[]; day: Day; block?: CampBlock; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const [f, setF] = useState({
    day: block?.day ?? day,
    start: field(block?.start ?? 9 * 60),
    end: field(block?.end ?? 10 * 60),
    kind: (block?.kind ?? "held") as BlockKind,
    title: block?.title ?? "",
    titleEs: block?.titleEs ?? "",
    text: block?.text ?? "",
    textEs: block?.textEs ?? "",
    place: block?.place ?? "",
  });
  const [spanish, setSpanish] = useState(!!(block?.titleEs || block?.textEs));
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<typeof f>) => setF((now) => ({ ...now, ...p }));
  const start = minutesOf(f.start);
  const end = minutesOf(f.end);
  const backwards = start !== null && end !== null && end <= start;
  return (
    <form
      className={`${TILE} mt-3 grid gap-4`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await act(() => campCall(block ? "PATCH" : "POST", block ? `/desk/blocks/${block.id}` : "/desk/blocks", { ...f, start, end }), t({ message: "The schedule has changed.", context: "camp" }));
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <Choices<BlockKind>
        label={t({ message: "What kind of time", context: "camp" })}
        clears={false}
        value={f.kind}
        onPick={(kind) => kind && put({ kind })}
        options={[
          { id: "held", label: t({ message: "Held by the hosts", context: "camp, a time on the schedule" }) },
          { id: "open", label: t({ message: "Open for guests", context: "camp, a time on the schedule" }) },
          { id: "meal", label: t({ message: "A meal", context: "camp, a time on the schedule" }) },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem_9rem]">
        <Field label={t({ message: "Day", context: "camp" })}>
          <select className={FIELD} value={f.day} onChange={(e) => put({ day: e.target.value })}>
            {days.map((d) => <option key={d} value={d}>{longDay(d)}</option>)}
          </select>
        </Field>
        <Field label={t({ message: "Starts", context: "camp" })}><input type="time" required className={FIELD} value={f.start} onChange={(e) => put({ start: e.target.value })} /></Field>
        <Field label={t({ message: "Ends", context: "camp" })}><input type="time" required className={FIELD} value={f.end} onChange={(e) => put({ end: e.target.value })} /></Field>
      </div>
      {backwards ? <p className="text-sm text-destructive"><Trans context="camp">The end has to come after the start.</Trans></p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t({ message: "Name", context: "camp, the name of a time on the schedule" })}><MicInput className={FIELD} required maxLength={LIMITS.title} value={f.title} onChange={(e) => put({ title: e.target.value })} /></Field>
        <Field label={t({ message: "Where", context: "camp" })}><MicInput className={FIELD} maxLength={LIMITS.place} value={f.place} onChange={(e) => put({ place: e.target.value })} /></Field>
      </div>
      <Field label={t({ message: "What happens", context: "camp" })}><GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.text} value={f.text} onChange={(e) => put({ text: e.target.value })} /></Field>
      {spanish ? (
        <>
          <Field label={t({ message: "Name in Spanish", context: "camp" })}><MicInput lang="es" className={FIELD} maxLength={LIMITS.title} value={f.titleEs} onChange={(e) => put({ titleEs: e.target.value })} /></Field>
          <Field label={t({ message: "What happens, in Spanish", context: "camp" })}><GrowingTextField lang="es" className={FIELD} rows={2} maxLength={LIMITS.text} value={f.textEs} onChange={(e) => put({ textEs: e.target.value })} /></Field>
        </>
      ) : (
        <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => setSpanish(true)}><Trans context="camp">Add the Spanish</Trans></button>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className={BTN_PRIMARY} disabled={busy || !f.title.trim() || start === null || end === null || backwards}><Trans context="camp">Save</Trans></button>
        <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={onDone}><Trans context="camp">Cancel</Trans></button>
        <span className={HINT}><Trans context="camp">Guests see it straight away.</Trans></span>
      </div>
    </form>
  );
}
