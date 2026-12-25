/** One offer or ask: what it is, who would come, and what its maker or a host may do with it. */
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { CampBlock, CampOffer } from "@shared/camp";
import { BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { blockTime, weekday } from "./campDates";
import OfferForm from "./OfferForm";
import { AskTwice, CHOICE, Field, type Act } from "./parts";

export function Interest({ offer, act, canAct }: { offer: CampOffer; act: Act; canAct: boolean }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const count = offer.interest > 0 ? t({ message: plural(offer.interest, { one: "# would come", other: "# would come" }), context: "camp, people who would come to a session" }) : "";
  if (offer.mine || !canAct) return count ? <p className={HINT}>{count}</p> : null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className={CHOICE}
        aria-pressed={offer.interested}
        aria-label={t({ message: `I'd come to ${offer.title}`, context: "camp" })}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await act(() => campCall("POST", `/offers/${offer.id}/interest`, { on: !offer.interested }));
          setBusy(false);
        }}
      >
        {offer.interested ? <Check aria-hidden="true" className="size-4" /> : <Plus aria-hidden="true" className="size-4" />}
        <Trans context="camp">I'd come</Trans>
      </button>
      {count ? <span className={HINT}>{count}</span> : null}
    </div>
  );
}

export default function OfferCard({ offer, offers, blocks, host, canAct, act }: { offer: CampOffer; offers: readonly CampOffer[]; blocks: readonly CampBlock[]; host: boolean; canAct: boolean; act: Act }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const [down, setDown] = useState(false);
  const [holding, setHolding] = useState(false);
  const open = blocks.filter((b) => b.kind === "open");
  const placed = blocks.find((b) => b.offerId === offer.id);
  const hoped = offer.forBlock ? blocks.find((b) => b.id === offer.forBlock) : undefined;
  const others = offers.filter((o) => o.id !== offer.id && (o.state === "open" || o.state === "placed"));
  const joined = offer.state === "merged" ? offers.find((o) => o.id === offer.mergedInto) : undefined;
  const when = (b: CampBlock) => `${weekday(b.day)}, ${blockTime(b)}`;

  if (editing) return <li><OfferForm open={open} offer={offer} act={act} onDone={() => setEditing(false)} /></li>;
  return (
    <li className={TILE}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={CHIP_SOFT}>{offer.kind === "ask" ? <Trans context="camp, a session somebody asks for">Ask</Trans> : <Trans context="camp, a session somebody offers">Offer</Trans>}</span>
        {placed ? <span className={`${CHIP_SOFT} border-open text-open`}>{when(placed)}</span> : hoped ? <span className={HINT}><Trans context="camp">Hoping for {when(hoped)}</Trans></span> : null}
        {joined ? <span className={HINT}><Trans context="camp">Joined with {joined.title}</Trans></span> : null}
      </div>
      <h3 className="mt-2 break-words font-display text-xl text-foreground">{offer.title}</h3>
      {offer.text ? <p className="mt-1 whitespace-pre-line break-words text-foreground">{offer.text}</p> : null}
      <p className={`${HINT} mt-1`}>
        {[
          offer.mine ? t({ message: "Yours", context: "camp, an offer the reader made" }) : offer.by ? t({ message: `From ${offer.by}`, context: "camp" }) : "",
          offer.minutes ? t({ message: plural(offer.minutes, { one: "# minute", other: "# minutes" }), context: "camp, how long a session takes" }) : "",
          offer.needs ? t({ message: `Needs: ${offer.needs}`, context: "camp" }) : "",
        ].filter(Boolean).join(" · ")}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {joined ? null : <Interest offer={offer} act={act} canAct={canAct} />}
        {offer.mine && !joined ? <button type="button" className={BTN_SECONDARY} onClick={() => setEditing(true)}><Trans context="camp">Edit</Trans></button> : null}
        {host && !joined ? (
          <button type="button" className={BTN_SECONDARY} aria-expanded={holding} onClick={() => setHolding((h) => !h)}><Trans context="camp">Place or join</Trans></button>
        ) : null}
        {offer.mine || host ? <button type="button" className={BTN_SECONDARY} onClick={() => setDown(true)}><Trans context="camp">Take down</Trans></button> : null}
      </div>
      {holding && host ? (
        <div className="mt-3 grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
          <Field label={t({ message: "Place it in an open time", context: "camp" })} hint={open.length ? undefined : t({ message: "Add an open time to the schedule first.", context: "camp" })}>
            <select className={FIELD} value={placed?.id ?? ""} disabled={!open.length} onChange={(e) => void act(() => campCall("POST", `/desk/offers/${offer.id}/place`, { blockId: e.target.value || null }), t({ message: "The schedule has changed.", context: "camp" }))}>
              <option value="">{t({ message: "Not placed", context: "camp, a session with no time yet" })}</option>
              {open.map((b) => {
                const taken = b.offerId && b.offerId !== offer.id ? offers.find((o) => o.id === b.offerId)?.title : "";
                return <option key={b.id} value={b.id}>{taken ? t({ message: `${when(b)} (now: ${taken})`, context: "camp, an open time that already holds a session" }) : when(b)}</option>;
              })}
            </select>
          </Field>
          {others.length ? (
            <Field label={t({ message: "Join it with another", context: "camp" })} hint={t({ message: "Everyone who would come goes with it.", context: "camp" })}>
              <select className={FIELD} value="" onChange={(e) => e.target.value && void act(() => campCall("POST", `/desk/offers/${offer.id}/merge`, { into: e.target.value }), t({ message: "Joined.", context: "camp" }))}>
                <option value="">{t({ message: "Choose one", context: "camp" })}</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
              </select>
            </Field>
          ) : null}
        </div>
      ) : null}
      <AskTwice open={down} ask={t({ message: `Take down "${offer.title}"?`, context: "camp" })} yes={t({ message: "Take it down", context: "camp" })} onYes={() => { setDown(false); void act(() => campCall("DELETE", `/offers/${offer.id}`), t({ message: "Taken down.", context: "camp" })); }} onNo={() => setDown(false)} />
    </li>
  );
}
