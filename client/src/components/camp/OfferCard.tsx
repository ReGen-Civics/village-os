/** One offer or ask: what it is, who would come, and what its maker or a host may do with it. */
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { CampBlock, CampOffer } from "@shared/camp";
import { CHIP_SOFT, HINT, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { blockTime, weekday } from "./campDates";
import OfferForm from "./OfferForm";
import { AskTwice, Btn, Choice, Pick, ROW, Said, type Act } from "./parts";

export function Interest({ offer, act, canAct }: { offer: CampOffer; act: Act; canAct: boolean }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const Mark = offer.interested ? Check : Plus;
  return (
    <div className={ROW}>
      {offer.mine || !canAct ? null : (
        <Choice
          aria-pressed={offer.interested}
          aria-label={t({ message: `I'd come to ${offer.title}`, context: "camp" })}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await act(() => campCall("POST", `/offers/${offer.id}/interest`, { on: !offer.interested }));
            setBusy(false);
          }}
        >
          <Mark aria-hidden="true" className="size-4" />
          {t({ message: "I'd come", context: "camp" })}
        </Choice>
      )}
      {offer.interest > 0 ? <span className={HINT}>{t({ message: plural(offer.interest, { one: "# would come", other: "# would come" }), context: "camp, people who would come to a session" })}</span> : null}
    </div>
  );
}

export default function OfferCard({ offer, offers, blocks, host, canAct, act }: { offer: CampOffer; offers: readonly CampOffer[]; blocks: readonly CampBlock[]; host: boolean; canAct: boolean; act: Act }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const [holding, setHolding] = useState(false);
  const open = blocks.filter((b) => b.kind === "open");
  const placed = blocks.find((b) => b.offerId === offer.id);
  const hoped = blocks.find((b) => b.id === offer.forBlock);
  const joined = offers.find((o) => o.id === offer.mergedInto);
  const others = offers.filter((o) => o.id !== offer.id && o.state !== "merged");
  const when = (b: CampBlock) => `${weekday(b.day)}, ${blockTime(b)}`;
  const desk = (path: string, body: unknown, said: string) => void act(() => campCall("POST", `/desk/offers/${offer.id}/${path}`, body), said);

  if (editing) return <li><OfferForm open={open} offer={offer} act={act} onDone={() => setEditing(false)} /></li>;
  return (
    <li className={TILE}>
      <div className={ROW}>
        <span className={CHIP_SOFT}>{offer.kind === "ask" ? t({ message: "Ask", context: "camp, a session somebody asks for" }) : t({ message: "Offer", context: "camp, a session somebody offers" })}</span>
        {placed ? <span className={`${CHIP_SOFT} border-open text-open`}>{when(placed)}</span> : hoped ? <span className={HINT}>{t({ message: `Hoping for ${when(hoped)}`, context: "camp" })}</span> : null}
        {joined ? <span className={HINT}>{t({ message: `Joined with ${joined.title}`, context: "camp" })}</span> : null}
      </div>
      <h3 className="mt-2 break-words font-display text-xl text-foreground">{offer.title}</h3>
      <Said en={offer.text} x="mt-1" />
      <p className={`${HINT} mt-1`}>
        {[
          offer.mine ? t({ message: "Yours", context: "camp, an offer the reader made" }) : offer.by ? t({ message: `From ${offer.by}`, context: "camp" }) : "",
          offer.minutes ? t({ message: plural(offer.minutes, { one: "# minute", other: "# minutes" }), context: "camp, how long a session takes" }) : "",
          offer.needs ? t({ message: `Needs: ${offer.needs}`, context: "camp" }) : "",
        ].filter(Boolean).join(" · ")}
      </p>
      <div className={`${ROW} mt-3`}>
        {joined ? null : (
          <>
            <Interest offer={offer} act={act} canAct={canAct} />
            {offer.mine ? <Btn onClick={() => setEditing(true)}>{t({ message: "Edit", context: "camp" })}</Btn> : null}
            {host ? <Btn aria-expanded={holding} onClick={() => setHolding((h) => !h)}>{t({ message: "Place or join", context: "camp" })}</Btn> : null}
          </>
        )}
        {offer.mine || host ? (
          <AskTwice ask={t({ message: `Take down "${offer.title}"?`, context: "camp" })} yes={t({ message: "Take it down", context: "camp" })} onYes={() => void act(() => campCall("DELETE", `/offers/${offer.id}`), t({ message: "Taken down.", context: "camp" }))}>
            {t({ message: "Take down", context: "camp" })}
          </AskTwice>
        ) : null}
      </div>
      {holding && host ? (
        <div className="mt-3 grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
          <Pick
            label={t({ message: "Place it in an open time", context: "camp" })}
            hint={open.length ? undefined : t({ message: "Add an open time to the schedule first.", context: "camp" })}
            value={placed?.id ?? ""}
            disabled={!open.length}
            onText={(v) => desk("place", { blockId: v || null }, t({ message: "The schedule has changed.", context: "camp" }))}
            options={[["", t({ message: "Not placed", context: "camp, a session with no time yet" })], ...open.map((b) => {
              const taken = b.offerId !== offer.id && offers.find((o) => o.id === b.offerId)?.title;
              return [b.id, taken ? t({ message: `${when(b)} (now: ${taken})`, context: "camp, an open time that already holds a session" }) : when(b)] as const;
            })]}
          />
          {others.length ? (
            <Pick
              label={t({ message: "Join it with another", context: "camp" })}
              hint={t({ message: "Everyone who would come goes with it.", context: "camp" })}
              value=""
              onText={(into) => into && desk("merge", { into }, t({ message: "Joined.", context: "camp" }))}
              options={[["", t({ message: "Choose one", context: "camp" })], ...others.map((o) => [o.id, o.title] as const)]}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
