/**
 * THE SECOND KEY'S DOOR (K43, the coordinator, 14 Dec 2026; seen live as Tess on Amora).
 *
 * In a two-key village the stewards record money in and the cash key holders sign it off. A `cash.pay` holder who is not
 * a crowdpool steward opens the Crowdpool room and every one of its reads refuses them (they need `crowdpool.manage`), so
 * before this nobody could give the second key, or decline, from a page. When the room's campaign read is refused, this
 * door asks FLOW's `cash.pay`-gated read of the money records waiting for a second key (`second-key-waits`: records whose
 * person has said yes, leaving out the caller's own, recorded by them, paying them or naming them) and shows only those,
 * each with Give the second key and Decline, and nothing else of the room. A reader FLOW refuses too reads the room's own "read by" line.
 *
 * The presses are the ones the full room uses: FLOW's second-key route and ECON's decline (`DeclineMoneyIn`), both
 * behind `cash.pay` alone (FLOW's `SIGNOFF`, ECON 77a01dc5).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_SECONDARY, CARD, CHIP_SOFT, HINT } from "@/components/journey/look";
import { CROWDPOOL_ROUTES, getJson, isSecondKeyWaits, issueBusy, pressDelivery, type Got, type SecondKeyWait } from "./CrowdpoolApi";
import { DeclineMoneyIn } from "./CrowdpoolMoneyIn";
import { roomMoney, useCrowdpoolWords, type CrowdpoolWords } from "./CrowdpoolWords";

type Said = { text: string; alert?: boolean } | null;

export function SecondKeyDoor({ token, refused }: { token: string; refused: ReactNode }) {
  const { t } = useLingui();
  const [turn, setTurn] = useState(0);
  const [got, setGot] = useState<Got<{ waiting: SecondKeyWait[] }>>({ phase: "loading" });
  const first = useRef(true);
  useEffect(() => {
    let live = true;
    // As the room's own reads (W19): a reload keeps the list on screen while the fresh read is in flight.
    if (first.current) setGot({ phase: "loading" });
    first.current = false;
    void getJson(CROWDPOOL_ROUTES.secondKeyWaits, token, isSecondKeyWaits).then((g) => {
      if (live) setGot(g);
    });
    return () => {
      live = false;
    };
  }, [token, turn]);
  if (got.phase === "loading") return <p className={HINT} role="status">{t({ message: "Reading what waits for your second key.", context: "the Store, Crowdpool: the second key's door while it reads (K43)" })}</p>;
  if (got.phase !== "ready") return <>{refused}</>;
  return <SecondKeyWaits token={token} waiting={got.body.waiting} reload={() => setTurn((n) => n + 1)} />;
}

function SecondKeyWaits({ token, waiting, reload }: { token: string; waiting: readonly SecondKeyWait[]; reload: () => void }) {
  const { t } = useLingui();
  const w = useCrowdpoolWords("");
  return (
    <section aria-labelledby="cp-second-key-h" className="space-y-4" data-crowdpool-second-key-door={waiting.length}>
      <h3 id="cp-second-key-h" tabIndex={-1} className="font-display text-xl text-card-foreground">
        {t({ message: "Waiting for your second key", context: "the Store, Crowdpool: the second key's door, a heading (K43)" })}
      </h3>
      <p className={HINT}>
        {t({ message: "Money a steward recorded, waiting for a second key from someone who holds the power to pay out cash. Give it once the money is in, or decline it with a reason the person reads.", context: "the Store, Crowdpool: under the second key's door (K43)" })}
      </p>
      {waiting.length === 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-second-key-none="">
          {t({ message: "Nothing waits for your second key.", context: "the Store, Crowdpool: the second key's door, empty (K43)" })}
        </p>
      ) : (
        <ul className="space-y-3">
          {waiting.map((r) => (
            <li key={r.deliveryId}>
              <SecondKeyCard token={token} wait={r} w={w} reload={reload} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SecondKeyCard({ token, wait, w, reload }: { token: string; wait: SecondKeyWait; w: CrowdpoolWords; reload: () => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [declining, setDeclining] = useState(false);
  const kindWord = wait.kind in w.part ? w.part[wait.kind as keyof typeof w.part] : t({ message: "A part", context: "the Store, Crowdpool: a part of unknown kind" });
  const amount = roomMoney(wait.amountMinor, wait.currency, w.locale);
  const who = wait.person ?? t({ message: "A person with no name on record", context: "the Store, Crowdpool: the second key's door, a record whose person has no name (K43)" });
  const unit = typeof wait.unit === "string" && wait.unit.trim() !== "" ? wait.unit.trim() : null;
  // K46: only `true` marks a record as a test campaign's.
  const test = wait.test === true;
  const recorder = wait.recordedByName ?? t({ message: "a steward", context: "the Store, Crowdpool: the second key's door, a recorder with no name on record (K43)" });

  const give = async () => {
    setBusy(true);
    setSaid(null);
    const r = await pressDelivery(token, wait.deliveryId, { act: "second-key" });
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: "Your key is in. Money in signs it off, and its village equity issues to the person.", context: "the Store, Crowdpool: the second key given from its door (K43)" }) });
      reload();
    } else if (issueBusy(r)) setSaid({ text: w.issueBusy });
    else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };

  return (
    <article className={`${CARD} space-y-2`} data-crowdpool-second-key-wait={wait.deliveryId}>
      {test ? (
        <p className="text-sm text-foreground" data-crowdpool-second-key-test="">
          <span className={CHIP_SOFT}>{t({ message: "TEST", context: "the Store, Crowdpool: the mark on a test campaign's record at the second key's door (K46); PRUEBA in Spanish" })}</span>{" "}
          {t({ message: "This record belongs to a test campaign, so no second key is given and nothing is issued. Decline it to take it off this list.", context: "the Store, Crowdpool: a test campaign's record at the second key's door (K46)" })}
        </p>
      ) : null}
      <p className="font-semibold text-foreground">
        {unit
          ? t({ message: `${who}: ${kindWord} (${unit}), ${amount}`, context: "the Store, Crowdpool: the second key's door, one record of goods with its own word (K43)" })
          : t({ message: `${who}: ${kindWord}, ${amount}`, context: "the Store, Crowdpool: the second key's door, one record (K43)" })}
      </p>
      <p className={HINT} data-crowdpool-second-key-facts="">
        {wait.receivedOn
          ? t({ message: `Arrived ${w.day(wait.receivedOn)}, recorded by ${recorder}, for ${wait.campaignTitle}.`, context: "the Store, Crowdpool: the second key's door, a record's facts (K43)" })
          : t({ message: `Recorded by ${recorder}, for ${wait.campaignTitle}.`, context: "the Store, Crowdpool: the second key's door, a record's facts with no arrival day (K43)" })}
      </p>
      <div className="flex flex-wrap items-start gap-2">
        {test ? null : (
          <KitAct
            kind="cannot-undo"
            does={t({ message: "Gives the second key: money in signs this money off, and its village equity issues to the person.", context: "the Store, Crowdpool: what the second key does from its door (K43)" })}
            told={[t({ message: "Money in keeps the record of this press; the room tells nobody.", context: "the Store, Crowdpool: who a money-in press tells (ECON)" })]}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void give()} data-crowdpool-second-key-give={wait.deliveryId}>
              {t({ message: "Give the second key", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        )}
        <button type="button" className={BTN_SECONDARY} aria-expanded={declining} onClick={() => setDeclining(!declining)} data-crowdpool-second-key-decline={wait.deliveryId}>
          {t({ message: "Decline the money", context: "the Store, Crowdpool: a button, the second key's no (K42)" })}
        </button>
      </div>
      {declining ? <DeclineMoneyIn token={token} recordId={wait.moneyInId} w={w} reload={reload} /> : null}
      {said ? (
        <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
          {said.text}
        </p>
      ) : null}
    </article>
  );
}
