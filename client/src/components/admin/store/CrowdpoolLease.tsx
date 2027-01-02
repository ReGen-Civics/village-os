/**
 * THE CROWDPOOL ROOM: LOT LEASES (R19, K17, K24; lane FLOW's lease). Once a confirmed person holds their lot's units,
 * FLOW records the lot's lease after each press that issues units, and writes every attempt to the offer's history as
 * kind `lease`: the lease (`<leaseId>: N units`, with `, locked` when the ledger locked them) or why not (a code). The
 * room reads each offer-with-a-lot's history, shows the state of its NEWEST `lease` entry in words, and offers
 * "Record the lease", FLOW's steward retry (`POST /admin/crowdpool/offers/:id/lease`), reading the history again after.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_SECONDARY, CARD, HINT } from "@/components/journey/look";
import type { Offer, OfferState } from "@shared/crowdpool/model";
import { CROWDPOOL_ROUTES, getJson, isOfferWithLog, leaseStateOf, LEASE_CODES, recordLease, type BoardRead, type LeaseCode, type LeaseState } from "./CrowdpoolApi";
import { whenText, type CrowdpoolWords } from "./CrowdpoolWords";
import { namesOf } from "./CrowdpoolBoard";

/** The states in which a lease is due: the person confirmed, and units issue on delivery. */
const LEASE_STATES: readonly OfferState[] = ["confirmed", "delivering", "complete"];

/** The offers whose lot lease the stewards follow: confirmed or later, with a lot assigned. PURE. */
export function leaseOffers(offers: readonly Offer[]): Offer[] {
  return offers.filter((o) => LEASE_STATES.includes(o.state) && o.place.kind === "lot" && !!o.place.assignedLotId);
}

export function LeasesCard({ token, board, w }: { token: string; board: BoardRead; w: CrowdpoolWords }) {
  const { t } = useLingui();
  const offers = leaseOffers(board.offers);
  if (board.settings.mode !== "lots") return null;
  return (
    <div className={`${CARD} space-y-3`} data-crowdpool-leases={offers.length}>
      <h4 className="font-semibold text-foreground">{t({ message: "Lot leases", context: "the Store, Crowdpool: a group (R19)" })}</h4>
      <p className={HINT}>
        {t({ message: "Once a confirmed person holds their lot's units, the lot's lease is recorded after each delivery that issues units. Each line is the newest attempt.", context: "the Store, Crowdpool: under lot leases (R19)" })}
      </p>
      {offers.length === 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-leases-none="">{t({ message: "No confirmed offer holds a lot yet.", context: "the Store, Crowdpool: no lot leases yet (R19)" })}</p>
      ) : (
        <ul className="space-y-3">
          {offers.map((o) => (
            <li key={o.id}>
              <LeaseLine token={token} board={board} w={w} offer={o} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Read = { phase: "loading" } | { phase: "ready"; state: LeaseState } | { phase: "unread" };

function LeaseLine({ token, board, w, offer }: { token: string; board: BoardRead; w: CrowdpoolWords; offer: Offer }) {
  const { t } = useLingui();
  const [read, setRead] = useState<Read>({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; alert?: boolean } | null>(null);
  const [again, setAgain] = useState(0);
  const zone = board.campaign.timeZone;
  useEffect(() => {
    let live = true;
    void getJson(CROWDPOOL_ROUTES.offer(offer.id), token, isOfferWithLog).then((g) => {
      if (!live) return;
      setRead(g.phase === "ready" ? { phase: "ready", state: leaseStateOf(g.body.log) } : { phase: "unread" });
    });
    return () => {
      live = false;
    };
  }, [token, offer.id, again]);
  const lotId = offer.place.kind === "lot" ? offer.place.assignedLotId : null;
  const lot = board.settings.lots.find((l) => l.id === lotId);
  const where = t({ message: `${namesOf(board, offer.id, w)}, lot ${lot?.label ?? lotId ?? ""}`, context: "the Store, Crowdpool: whose lot lease a line is (R19)" });

  const record = async () => {
    setBusy(true);
    setSaid(null);
    const r = await recordLease(token, offer.id);
    setBusy(false);
    if (r.ok) {
      setSaid({ text: r.body.duplicate ? t({ message: "It was already recorded. Nothing changed.", context: "the Store, Crowdpool: a lease already on record (R19)" }) : t({ message: "Recorded.", context: "the Store, Crowdpool: a lease recorded (R19)" }) });
    } else {
      const code = r.code && (LEASE_CODES as readonly string[]).includes(r.code) ? (r.code as LeaseCode) : null;
      setSaid({ text: code ? w.lease[code] : w.pressRefused(r.code, r.message), alert: true });
    }
    setAgain((n) => n + 1);
  };

  const state = read.phase === "ready" ? read.state : null;
  return (
    <div className="space-y-2" data-crowdpool-lease={offer.id} data-state={state ? state.kind : read.phase}>
      <p className="text-sm font-semibold text-foreground">{where}</p>
      <p className="text-sm text-foreground" data-crowdpool-lease-line="">
        {read.phase === "loading"
          ? t({ message: "Reading its history.", context: "the Store, Crowdpool: a lease line loading (R19)" })
          : read.phase === "unread"
            ? t({ message: "Its history could not be read, so its lease is not shown.", context: "the Store, Crowdpool: a lease line with no history (R19)" })
            : state!.kind === "none"
              ? t({ message: "No lease is on record yet.", context: "the Store, Crowdpool: no lease attempt yet (R19)" })
              : state!.kind === "leased"
                ? state!.locked
                  ? t({ message: `Leased: ${w.count(state!.units)} village equity locked for this lot, ${whenText(state!.at, zone, w.locale)}.`, context: "the Store, Crowdpool: a lease recorded and locked (R19)" })
                  : t({ message: `Leased: ${w.count(state!.units)} village equity recorded for this lot, ${whenText(state!.at, zone, w.locale)}; the ledger has not locked them yet.`, context: "the Store, Crowdpool: a lease recorded with no ledger lock (R19)" })
                : state!.code
                  ? t({ message: `Not leased, ${whenText(state!.at, zone, w.locale)}: ${w.lease[state!.code]}`, context: "the Store, Crowdpool: why a lease is not recorded, worded (R19)" })
                  : t({ message: `Not leased, ${whenText(state!.at, zone, w.locale)}: ${state!.note}`, context: "the Store, Crowdpool: why a lease is not recorded, in the server's words (R19)" })}
      </p>
      {state && state.kind !== "leased" ? (
        <KitAct
          kind="everyday"
          does={t({ message: "Asks again to record this lot's lease. If the person now holds the lot's units, they are locked for the lot; if not, the reason is written to the offer's history.", context: "the Store, Crowdpool: what recording a lease does (R19)" })}
          told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
          line={t({ message: "Records the lease if it is due. Nobody is told.", context: "the Store, Crowdpool: recording a lease, one line (R19)" })}
        >
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void record()} data-crowdpool-lease-press={offer.id}>
            {t({ message: "Record the lease", context: "the Store, Crowdpool: a button (R19)" })}
          </button>
        </KitAct>
      ) : null}
      {said ? (
        <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
          {said.text}
        </p>
      ) : null}
    </div>
  );
}
