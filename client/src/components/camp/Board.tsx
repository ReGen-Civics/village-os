/** The board: what guests offer and what they ask for, in the order it came in. */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { GuestView } from "@shared/camp";
import { BTN_NOTICE, BTN_PRIMARY, CARD, H2, HINT, NOTE } from "@/components/journey/look";
import OfferCard from "./OfferCard";
import OfferForm from "./OfferForm";
import type { Act } from "./parts";

export default function Board({ view, act }: { view: GuestView; act: Act }) {
  const { t } = useLingui();
  const [adding, setAdding] = useState(false);
  const open = view.blocks.filter((b) => b.kind === "open");
  const list = [...view.offers].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return (
    <section id="board" className={CARD} aria-labelledby="camp-board">
      <h2 id="camp-board" className={H2}><Trans context="camp">Offers and asks</Trans></h2>
      <p className={`${NOTE} mt-1`}>
        <Trans context="camp">What could you bring to the group, and what would you love to ask of it? Put it here now or on the day. The hosts place sessions in the open times.</Trans>
      </p>
      {view.onList && !adding ? (
        <button type="button" className={`${list.length ? BTN_NOTICE : BTN_PRIMARY} mt-4`} onClick={() => setAdding(true)}><Trans context="camp">Offer or ask for something</Trans></button>
      ) : null}
      {adding ? <OfferForm open={open} act={act} onDone={() => setAdding(false)} /> : null}
      {list.length ? (
        <ul className="mt-5 grid gap-3" aria-label={t({ message: "Offers and asks", context: "camp" })}>
          {list.map((o) => <OfferCard key={o.id} offer={o} offers={view.offers} blocks={view.blocks} host={view.host} canAct={view.onList} act={act} />)}
        </ul>
      ) : (
        <p className={`${HINT} mt-4`}><Trans context="camp">Nothing here yet. Yours can be the first.</Trans></p>
      )}
    </section>
  );
}
