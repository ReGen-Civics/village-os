/** Offer a session, or ask the group for one: a name, a few words, how long, and an open time if there is one in mind. */
import { useState } from "react";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { LIMITS, inLocale, type CampBlock, type CampOffer, type OfferKind } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { blockTime, weekday } from "./campDates";
import { Choices, Field, type Act } from "./parts";

const LENGTHS = [30, 45, 60, 90, 120, 180];

export default function OfferForm({ open, offer, forBlock = "", act, onDone }: { open: readonly CampBlock[]; offer?: CampOffer; forBlock?: string; act: Act; onDone(): void }) {
  const { t, i18n } = useLingui();
  const [kind, setKind] = useState<OfferKind>(offer?.kind ?? "offer");
  const [title, setTitle] = useState(offer?.title ?? "");
  const [text, setText] = useState(offer?.text ?? "");
  const [minutes, setMinutes] = useState(offer?.minutes ?? 0);
  const [needs, setNeeds] = useState(offer?.needs ?? "");
  const [block, setBlock] = useState(offer?.forBlock ?? forBlock);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className={`${TILE} mt-4 grid gap-4`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body = { title, text, minutes, needs, forBlock: block || null };
        const ok = await act(
          () => (offer ? campCall("PATCH", `/offers/${offer.id}`, body) : campCall("POST", "/offers", { ...body, kind })),
          offer ? t({ message: "Saved.", context: "camp" }) : t({ message: "It's on the board.", context: "camp" }),
        );
        setBusy(false);
        if (ok) onDone();
      }}
    >
      {offer ? null : (
        <Choices<OfferKind>
          label={t({ message: "What is it?", context: "camp" })}
          clears={false}
          value={kind}
          onPick={(k) => k && setKind(k)}
          options={[
            { id: "offer", label: t({ message: "I can offer this", context: "camp" }) },
            { id: "ask", label: t({ message: "I'd love somebody to offer this", context: "camp" }) },
          ]}
        />
      )}
      <Field label={t({ message: "Give it a name", context: "camp" })}>
        <MicInput className={FIELD} required autoFocus maxLength={LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t({ message: "A few words about it", context: "camp" })}>
        <GrowingTextField className={FIELD} rows={3} maxLength={LIMITS.text} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t({ message: "How long", context: "camp" })}>
          <select className={FIELD} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            <option value={0}>{t({ message: "Not sure yet", context: "camp, how long a session takes" })}</option>
            {[...LENGTHS, ...(minutes && !LENGTHS.includes(minutes) ? [minutes] : [])].map((n) => (
              <option key={n} value={n}>{t({ message: plural(n, { one: "# minute", other: "# minutes" }), context: "camp, how long a session takes" })}</option>
            ))}
          </select>
        </Field>
        <Field label={t({ message: "When", context: "camp" })}>
          <select className={FIELD} value={block} onChange={(e) => setBlock(e.target.value)}>
            <option value="">{t({ message: "Any open time", context: "camp" })}</option>
            {open.map((b) => (
              <option key={b.id} value={b.id}>{`${weekday(b.day)}, ${blockTime(b)}${b.title ? `: ${inLocale(b.title, b.titleEs, i18n.locale)}` : ""}`}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t({ message: "What you'd need", context: "camp" })} hint={t({ message: "A shady spot, a table, two helpers.", context: "camp, an example of what a session needs" })}>
        <MicInput className={FIELD} maxLength={LIMITS.short} value={needs} onChange={(e) => setNeeds(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <button className={BTN_PRIMARY} disabled={busy || !title.trim()}>{offer ? <Trans context="camp">Save</Trans> : <Trans context="camp">Put it on the board</Trans>}</button>
        <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={onDone}><Trans context="camp">Cancel</Trans></button>
      </div>
    </form>
  );
}
