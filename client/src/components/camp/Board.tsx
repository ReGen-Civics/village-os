/** The board: what guests offer and what they ask for, in the order it came in. */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { GuestView } from "@shared/camp";
import { HINT } from "@/components/journey/look";
import OfferCard from "./OfferCard";
import OfferForm, { OfferStarts, type Start } from "./OfferForm";
import { Panel, type Act } from "./parts";

export default function Board({ view, act }: { view: GuestView; act: Act }) {
  const { t } = useLingui();
  const [adding, setAdding] = useState<Start | null>(null);
  const list = [...view.offers].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return (
    <Panel id="board" title={t({ message: "Offers and asks", context: "camp" })} note={t({ message: "What could you bring to the group, and what would you love to ask of it? Put it here now or on the day. The hosts place sessions in the open times.", context: "camp" })}>
      {adding ? <OfferForm open={view.blocks.filter((b) => b.kind === "open")} start={adding} act={act} onDone={() => setAdding(null)} /> : view.onList ? <OfferStarts onStart={setAdding} /> : null}
      {list.length ? (
        <ul className="mt-5 grid gap-3">{list.map((o) => <OfferCard key={o.id} offer={o} offers={view.offers} blocks={view.blocks} host={view.host} canAct={view.onList} act={act} />)}</ul>
      ) : (
        <p className={`${HINT} mt-4`}>{t({ message: "Nothing here yet. Yours can be the first.", context: "camp" })}</p>
      )}
    </Panel>
  );
}
