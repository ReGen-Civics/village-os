/**
 * THE CROWDPOOL ROOM AFTER CONFIRMATION: deliveries over the years (ROOM-7), updates and the share switch (ROOM-8).
 *
 * DELIVERIES, on FLOW's routes (K15, `server/routes/crowdpoolDeliveries.ts`). Each scheduled delivery shows its
 * state (`deliveryState`, the contract's), what holds its tokens (FLOW's holds, sent with the row), and who recorded
 * it. The first key confirms it arrived, and for cash it carries the day it arrived (K8, never later than today).
 * Cash and goods then take a second key, money in's own sign-off, from someone other than the recorder (research
 * REC-38, K10): the room refuses the recorder's own second key before the press, and the server refuses it again.
 * Confirming is drawn as the kit's slip, because a confirmed delivery can issue tokens (never on pledge, R0).
 *
 * SHARING (C2). "Share on the hub" publishes the campaign's signed public document; the hub shows it with a button to
 * this village's own page, and never takes an offer itself.
 */
import { useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import type { KitSlipProps, SlipRecord } from "@/components/kit/KitSlip";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { OfferState } from "@shared/crowdpool/model";
import { CROWDPOOL_ROUTES, differsOf, getJson, isDeclined, isDeliveries, isDisowned, isReversed, issueBusy, MONEY_IN_STATES, postUpdate, pressDelivery, setShared, type DeliveryAct, type DeliveryPress, type DeliveryRow, type MoneyInState } from "./CrowdpoolApi";
import { SECOND_KEY_KINDS, type DeliveryFigure } from "./CrowdpoolFigures";
import { whenText } from "./CrowdpoolWords";
import { namesOf } from "./CrowdpoolBoard";
import { LeasesCard } from "./CrowdpoolLease";
import { DebtsCard, DeclineMoneyIn, MoneyInActs } from "./CrowdpoolMoneyIn";
import type { PartProps } from "./CrowdpoolRoom";
import { Labelled } from "./CrowdpoolLabelled";

type Said = { text: string; alert?: boolean } | null;
const SaidLine = ({ said }: { said: Said }) =>
  said ? (
    <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
      {said.text}
    </p>
  ) : null;

/** Days between two ISO moments, whole, for the update rhythm. PURE. */
export const daysSince = (iso: string, today: string): number => Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(iso)) / 86_400_000);

/** Co-founders hear from the village at least twice a year (research REC-37, Wefunder's floor). */
export const UPDATE_RHYTHM_DAYS = 183;

// ── Deliveries (ROOM-7) ─────────────────────────────────────────────────────

/** Village equity, the one token (R18), written at the registry's decimals (village equity is whole units). PURE. */
export const unitsText = (units: number, decimals: number, locale: string) =>
  (units / 10 ** decimals).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export function DeliveriesPart(props: PartProps) {
  const { board, fig, w } = props;
  const { t } = useLingui();
  const list = fig.deliveries ?? [];
  const byOffer = new Map<string, DeliveryFigure[]>();
  for (const d of list) byOffer.set(d.offerId, [...(byOffer.get(d.offerId) ?? []), d]);
  byOffer.forEach((rows) => rows.sort((a, b) => a.row.dueOn.localeCompare(b.row.dueOn)));
  // K60 G2: how many confirmed deliveries wait for a steward's press, cash and work together.
  const waiting = list.filter((d) => waitsForPress(d.row)).length;
  // K61: for this visit a row stays where the steward found it, in front or in a fold they opened, so what a press said
  // stays with it.
  const front = useRef(new Set<string>()).current;
  const opened = useRef(new Set<string>()).current;
  const waitingCount = t({ message: plural(waiting, { one: "# confirmed delivery", other: "# confirmed deliveries" }), context: "the Store, Crowdpool: a count of deliveries waiting for a press (K60)" });
  return (
    <section className="space-y-4" aria-labelledby="cp-deliveries-h" data-crowdpool-deliveries="">
      <h3 id="cp-deliveries-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "Deliveries", context: "the Store, Crowdpool: a section" })}</h3>
      <p className={HINT}>
        {t({ message: "Each part's schedule over the years. The person can say a part is delivered; a steward records it, and cash and goods take a second key from someone else. Only a confirmed delivery counts or earns village equity.", context: "the Store, Crowdpool: under deliveries" })}
      </p>
      {board.dials.cashTokensOn === false ? (
        <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`} data-crowdpool-cash-switch-off="">
          <p className="text-sm text-foreground">{t({ message: "The village's switch for cash tokens is off: cash is recorded and signed off, and its village equity and Voice wait until it is on.", context: "the Store, Crowdpool: the legal switch is off (R35)" })}</p>
          <button type="button" className={BTN_SECONDARY} onClick={() => props.go("settings", "cp-field-cash-switch")}>
            {t({ message: "Open the switch", context: "the Store, Crowdpool: the door to the legal switch" })}
          </button>
        </div>
      ) : null}
      {board.table.tokensPerUnit === null ? (
        <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`} data-crowdpool-rate-blank="">
          <p className="text-sm text-foreground">{t({ message: "No village equity issues yet: the village has not set its token rate. Each confirmed delivery waits as owed until it does.", context: "the Store, Crowdpool: deliveries before the token rate is set" })}</p>
          <button type="button" className={BTN_SECONDARY} onClick={() => props.go("settings", "cp-field-rate")}>
            {t({ message: "Set the token rate", context: "the Store, Crowdpool: the door to the token rate" })}
          </button>
        </div>
      ) : null}
      {waiting > 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-deliveries-waiting={waiting}>
          {t({ message: `Waiting for a steward's press: ${waitingCount}.`, context: "the Store, Crowdpool: deliveries waiting for a press (K60)" })}
        </p>
      ) : null}
      {fig.deliveries === null ? (
        <p className="text-sm text-foreground" data-crowdpool-deliveries-absent="">{t({ message: "Deliveries are not served by this village's server yet. They show here once they are.", context: "the Store, Crowdpool: deliveries not served yet" })}</p>
      ) : byOffer.size === 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-deliveries-empty="">{t({ message: "No delivery is scheduled yet. Schedules start when a person confirms.", context: "the Store, Crowdpool: no deliveries" })}</p>
      ) : (
        Array.from(byOffer.entries()).map(([offerId, rows]) => {
          if (!opened.has(offerId)) asksFirst(rows).forEach((id) => front.add(id));
          const left = fig.facts.get(offerId)?.left;
          return (
            <div key={offerId} className={`${CARD} space-y-3`} data-crowdpool-delivery-offer={offerId}>
              <h4 className="font-semibold text-foreground">{namesOf(board, offerId, w)}</h4>
              {left ? (
                <p className="text-sm text-foreground" data-crowdpool-delivery-left={left.lastDay}>
                  {t({ message: `Left. Their last day: ${w.day(left.lastDay)}`, context: "the Store, Crowdpool: a co-founder who left, with their last day (K63)" })}
                </p>
              ) : null}
              <DeliveryRows {...props} rows={rows.filter((d) => front.has(d.row.id))} />
              <RestOfDates {...props} rows={rows.filter((d) => !front.has(d.row.id))} onOpen={() => opened.add(offerId)} />
            </div>
          );
        })
      )}
      <LeasesCard token={props.token} board={board} w={w} />
      <DebtsCard token={props.token} board={board} w={w} />
    </section>
  );
}

/**
 * K61: the rows a steward has something to do or read on, by id: everything but a finished one (its village equity
 * issued) and one still to come, of which each part keeps its next in view. A chase list opens a row that is due or behind, so it always finds it here.
 * K63: one that ended when its person left asks for nothing. PURE.
 */
export function asksFirst(rows: readonly DeliveryFigure[]): string[] {
  const next = new Set<string>();
  return rows
    .filter(({ row, state, waitingSecondKey }) => {
      if (state === "ended") return false;
      if (state !== "upcoming" || waitingSecondKey) return !row.issuedAt || isReversed(row);
      return !next.has(row.partId) && !!next.add(row.partId);
    })
    .map((d) => d.row.id);
}

const DeliveryRows = ({ rows, ...props }: PartProps & { rows: readonly DeliveryFigure[] }) => (
  <ul className="space-y-3">
    {rows.map((d) => (
      <li key={d.row.id}>
        <DeliveryLine {...props} d={d} />
      </li>
    ))}
  </ul>
);

/** K61: a seven-year role is some ninety dates. What is finished, and what comes after the next, waits in one fold. */
function RestOfDates({ onOpen, ...props }: PartProps & { rows: readonly DeliveryFigure[]; onOpen: () => void }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const count = props.rows.length;
  return count === 0 ? null : (
    <details data-crowdpool-deliveries-rest={count} onToggle={(e) => (setOpen(e.currentTarget.open), onOpen())}>
      <summary className="cursor-pointer text-sm font-semibold text-foreground">{t({ message: plural(count, { one: "# more date, finished or still to come", other: "# more dates, finished or still to come" }), context: "the Store, Crowdpool: the deliveries that ask for nothing now, folded (K61)" })}</summary>
      {open ? <DeliveryRows {...props} /> : null}
    </details>
  );
}

const CONFIRMED_STATES: readonly OfferState[] = ["confirmed", "delivering", "complete"];

/**
 * K35 d: money in keeps ONE record per delivery. When a later ask for this delivery carried other facts, money in
 * answered with the first record and named what differed; the room says which, and that the first record's figures
 * are the ones this delivery counts and earns by. Nothing to say when nothing differed.
 */
function MoneyInStatusLine({ row, w }: { row: DeliveryRow; w: PartProps["w"] }) {
  const { t } = useLingui();
  const status = row.moneyInStatus;
  if (typeof status !== "string" || status === "") return null;
  const word = (MONEY_IN_STATES as readonly string[]).includes(status) ? w.moneyInState[status as MoneyInState] : w.moneyInStateOther(status);
  return (
    <p className={HINT} data-crowdpool-delivery-money-in-status={status}>
      {t({ message: `Money in: ${word}.`, context: "the Store, Crowdpool: money in's state for a delivery's record" })}
    </p>
  );
}

/**
 * K41 c: the money-in records this delivery had before, each with how it ended, oldest first, so a delivery recorded
 * again keeps its earlier record in view. Nothing when none is served.
 */
function EarlierMoneyIn({ row, w, you }: { row: DeliveryRow; w: PartProps["w"]; you: string | null }) {
  const { t } = useLingui();
  const earlier = Array.isArray(row.earlierMoneyIn) ? row.earlierMoneyIn.filter((e) => !!e && typeof e.id === "string" && e.id !== "") : [];
  if (earlier.length === 0) return null;
  return (
    <ul className="space-y-1" data-crowdpool-delivery-earlier-list="">
      {earlier.map((e) => {
        const status = typeof e.status === "string" ? e.status : "";
        const how = (MONEY_IN_STATES as readonly string[]).includes(status) ? w.moneyInState[status as MoneyInState] : w.moneyInStateOther(status);
        return (
          <li key={e.id} className={HINT} data-crowdpool-delivery-earlier={e.id}>
            {e.recordedBy
              ? e.recordedBy === you
                ? t({ message: `Earlier money in: ${how}. Recorded by you.`, context: "the Store, Crowdpool: an ended money-in record of a delivery recorded again (K41 c)" })
                : t({ message: `Earlier money in: ${how}. Recorded by another steward.`, context: "the Store, Crowdpool: an ended money-in record of a delivery recorded again (K41 c)" })
              : t({ message: `Earlier money in: ${how}.`, context: "the Store, Crowdpool: an ended money-in record of a delivery recorded again (K41 c)" })}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Signed off in money in and free to issue, yet its village equity has not issued: the issue lost a race (ADV round 3,
 * F3). FLOW's second-key route, pressed again, asks money in to issue what was signed; nothing new is signed. PURE.
 */
export const issueWaits = (row: Pick<DeliveryRow, "secondKeyBy" | "issuedAt" | "moneyInId" | "moneyInStatus">): boolean =>
  !!row.secondKeyBy && !row.issuedAt && !!row.moneyInId && row.moneyInStatus === "signed_off";

/**
 * K60 G1, G2: a confirmed delivery that waits for nothing but a steward's press, as the server reads it now: cash money in
 * holds no record of (recorded again with how it arrived), or work that issued nothing (its first key again pays it,
 * once). The server names what still waits (the rate, an account, the launch); an empty list is nothing. PURE.
 */
export const waitsForPress = (row: Pick<DeliveryRow, "waitsNow">): boolean => row.waitsNow !== undefined && row.waitsNow.length === 0;
/** One whose last press was refused: it may be pressed again once that is put right, and is never counted as ready (H2). */
const wasRefused = (row: Pick<DeliveryRow, "waitsNow">): boolean => row.waitsNow?.join() === "refused";

function DiffersLine({ row, w }: { row: DeliveryRow; w: PartProps["w"] }) {
  const { t } = useLingui();
  const differs = differsOf(row);
  if (!differs) return null;
  const facts = w.listOf([...differs.known.map((f) => w.moneyInFact[f]), ...differs.other.map((n) => w.moneyInFactOther(n))]);
  return (
    <p className="text-sm text-foreground" data-crowdpool-delivery-differs={[...differs.known, ...differs.other].join(" ")}>
      {t({ message: `Money in already held a record for this delivery and kept it. A later ask for it differed in ${facts}. The first record's figures stand: this delivery counts them and earns its village equity by them, and the later ask's figures are not kept.`, context: "the Store, Crowdpool: a delivery money in answered with its first record, naming what differed (K35)" })}
    </p>
  );
}

function DeliveryLine({ token, board, fig, w, reload, d }: PartProps & { d: DeliveryFigure }) {
  const { t } = useLingui();
  const row = d.row;
  const zone = board.campaign.timeZone;
  const [open, setOpen] = useState<DeliveryAct | null>(null);
  const [declining, setDeclining] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState(false);
  const kindWord = d.partKind in w.part ? w.part[d.partKind as keyof typeof w.part] : t({ message: "A part", context: "the Store, Crowdpool: a part of unknown kind" });
  const needsSecond = SECOND_KEY_KINDS.includes(d.partKind);
  const you = board.you.id;
  const isRecorder = !!row.recordedBy && you !== null && row.recordedBy === you;
  // K42: the second key, and its no, are for whoever holds `cash.pay`; unknown keys hide nothing (the server refuses).
  const mayKey = board.you.cashPay !== false;
  // K6, K9: nobody the offer names gives either key on it, and nothing is delivered before the person confirmed.
  const namedOnOffer = you !== null && (fig.facts.get(d.offerId)?.userIds ?? []).includes(you);
  const offerState = board.offers.find((o) => o.id === d.offerId)?.state;
  const notConfirmed = !offerState || !CONFIRMED_STATES.includes(offerState);
  const names = namesOf(board, d.offerId, w);
  // K61: a role period falls due at its end, and is confirmed from that day.
  const running = d.partKind === "role" && row.dueOn > board.today;
  // K63 (J4): it ended when its person left, so nothing is confirmed, paused or said to wait on it.
  const over = d.state === "ended";
  // K65: one the steward answered as they recorded the leaving says that, never that it ended with them.
  const left = fig.facts.get(d.offerId)?.left;
  const answered = over && left?.notDone.some((n) => n.deliveryId === row.id);
  const unconfirmed = !row.recordedBy && !row.confirmed && !row.paused && !over;
  const canConfirm = unconfirmed && !running;
  // K36 c: a record money in reversed never moves again, so no second key is asked for it and none is offered.
  const reversed = isReversed(row);
  // K39 e: a declined record is K38's twin. It never issued and never moves again, so it is read as declined.
  const declined = !reversed && isDeclined(row);
  // K39 e widened (FLOW 6fbae63f): a record the person disowned is declined's twin, read the same way.
  const disowned = !reversed && !declined && isDisowned(row);
  const ended = reversed || declined || disowned;
  // K66: once its person left, a payment that arrived is told by the day it arrived, never by a due day that will not come.
  const cameOn = left && row.confirmed && !ended && d.partKind !== "role" ? row.receivedOn : null;
  const waitingSecond = d.waitingSecondKey && !ended;
  // FLOW's second key is money in's sign-off: only once the first key put the delivery in money in (`moneyInId`).
  const canSecond = waitingSecond && !!row.moneyInId;
  const canPause = !row.confirmed && !row.recordedBy && !over;
  // K60 G5: confirmed with no record, the delivery keeps its day: the press opens on it and offers no other.
  const kept = row.confirmed && !row.moneyInId ? row.receivedOn : null;
  const [arrived, setArrived] = useState(kept ?? board.today);
  // K60 G1, G2: what an unpaid delivery waits for, read now, in place of what it waited for when it settled.
  const holds = row.waitsNow ?? row.holds;
  // K58 point 5 (F23): how cash arrived, chosen by the steward, none chosen for them.
  const cash = d.partKind === "cash";
  const [channel, setChannel] = useState("");
  const arrivedOk = /^\d{4}-\d{2}-\d{2}$/.test(arrived) && arrived <= board.today;
  // R30: somebody who left keeps what was confirmed before they left, so those rows keep their presses (H1), but not money
  // that ended, which would be recorded afresh (J2).
  const blocked = namedOnOffer ? "own" : notConfirmed && (!row.confirmed || ended) ? "unconfirmed" : null;
  // K42: the second key and Decline beside it go to exactly the same people: `cash.pay`, never the recorder, never anyone
  // the offer names, and only while a record waits for its sign-off.
  const mayKeys = canSecond && !isRecorder && !blocked && mayKey;
  // K41 c (the coordinator, 14 Dec 2026): a delivery whose record was declined or disowned goes back to waiting for money.
  // Its first key, pressed again, records a new money-in record (FLOW's route answers it, never ALREADY_CONFIRMED); the
  // ended record stays in its history. K44 c (FLOW 36987e9b): a reversed record is one of them too, issued or not.
  // K58 point 5 (F23): cash confirmed that money in holds no record of, and none ended, takes the same door.
  // K60 G2: not before the token rate, when recording it again changes nothing.
  const again = waitsForPress(row) || wasRefused(row);
  const unrecordedCash = cash && again;
  const recordAgain = (ended || unrecordedCash) && !blocked && !row.paused;
  // K60 G1: confirmed work that issued nothing: its first key again pays it, once.
  const issueNow = !cash && again;
  const decimals = row.tokenDecimals ?? 0;
  const tokenName = t({ message: "village equity", context: "the Store, Crowdpool: the one token a delivery earns (R18)" });

  /** Read the deliveries again and find this one: the slip's read-back, never "done" from the press alone. */
  const readBack = async (): Promise<SlipRecord> => {
    const g = await getJson(CROWDPOOL_ROUTES.deliveries(board.campaign.id), token, isDeliveries);
    reload();
    const again: DeliveryRow | undefined = g.phase === "ready" ? g.body.deliveries.find((x) => x.id === row.id) : undefined;
    if (!again) return { rows: [{ label: t({ message: "The press went through, and the record did not show yet. Read again.", context: "the Store, Crowdpool: a read-back that found nothing" }) }] };
    return {
      rows: [
        ...(again.recordedBy ? [{ label: again.recordedBy === you ? t({ message: "Recorded by you", context: "the Store, Crowdpool: who recorded a delivery" }) : t({ message: "Recorded by another steward", context: "the Store, Crowdpool: who recorded a delivery" }) }] : []),
        ...(again.secondKeyBy ? [{ label: again.secondKeyBy === you ? t({ message: "Second key by you", context: "the Store, Crowdpool: who gave the second key" }) : t({ message: "Second key by another steward", context: "the Store, Crowdpool: who gave the second key" }) }] : []),
        ...(again.receivedOn ? [{ label: t({ message: `Arrived ${w.day(again.receivedOn)}`, context: "the Store, Crowdpool: the day a delivery arrived (K8)" }) }] : []),
        ...(issueWaits(again) ? [{ label: t({ message: "Its village equity is being issued. If it does not show in a minute, press Issue it now.", context: "the Store, Crowdpool: a read-back, signed off and not issued yet" }) }] : []),
      ],
    };
  };

  const slipFor = (act: "confirm" | "second-key"): KitSlipProps => {
    const rateBlank = board.table.tokensPerUnit === null;
    const issuesNow = !rateBlank && holds.length === 0 && row.tokenUnits !== null && row.tokenUnits > 0 && (act === "second-key" || !needsSecond);
    const holdsWords = holds.map((h) => w.holdOf(h, !!row.issuedAt)).join(". ");
    return {
      title: act === "confirm" ? t({ message: `${kindWord} from ${names}, due ${w.day(row.dueOn)}`, context: "the Store, Crowdpool: the slip's heading" }) : t({ message: `Second key: ${kindWord} from ${names}`, context: "the Store, Crowdpool: the slip's heading" }),
      moves: issuesNow
        ? { lines: [{ from: { kind: "account", name: t({ message: "Minted new", context: "the Store, Crowdpool: where new tokens come from" }) }, to: { kind: "person", name: names }, amount: row.tokenUnits!, unit: { kind: "token", name: tokenName, decimals }, what: w.money(row.valueMinor) }] }
        : {
            none: rateBlank
              ? t({ message: "No village equity moves now: the village has not set its token rate, so this delivery waits as owed.", context: "the Store, Crowdpool: a delivery with no rate" })
              : act === "confirm" && needsSecond
                ? t({ message: "No village equity moves yet: a second key from someone else confirms it first.", context: "the Store, Crowdpool: a delivery waiting for its second key" })
                : holds.length
                  ? t({ message: `No village equity moves now. It is recorded, and its units wait: ${holdsWords}.`, context: "the Store, Crowdpool: a delivery whose units are held" })
                  : t({ message: "No village equity moves with this press: what it earns is worked out when it is recorded.", context: "the Store, Crowdpool: a delivery whose units are not yet worked out" }),
          },
      told: { nobody: true },
      undo: { kind: "no", confirm: act === "confirm" ? t({ message: `Confirm ${w.money(row.valueMinor)} delivered. It cannot be undone here.`, context: "the Store, Crowdpool: the slip's second confirmation" }) : t({ message: `Give the second key for ${w.money(row.valueMinor)}. It cannot be undone here.`, context: "the Store, Crowdpool: the slip's second confirmation" }) },
      power: {
        power: t({ message: "As holder of the power to run the crowdpool", context: "the Store, Crowdpool: the power a press uses" }),
        second: needsSecond && act === "confirm" ? t({ message: "Someone other than you gives the second key.", context: "the Store, Crowdpool: the second key" }) : undefined,
      },
      actLabel: act === "confirm" ? t({ message: `Confirm ${w.money(row.valueMinor)} delivered`, context: "the Store, Crowdpool: the slip's press" }) : t({ message: `Give the second key for ${w.money(row.valueMinor)}`, context: "the Store, Crowdpool: the slip's press" }),
      onAct: async () => {
        const press: DeliveryPress = act === "confirm" ? { act, receivedOn: needsSecond ? arrived : null, channel: cash ? channel : null } : { act };
        const r = await pressDelivery(token, row.id, press);
        // ECON's busy: the sign-off stands and its issue lost a race, so the read-back says it is issuing. Never a refusal.
        return r.ok || issueBusy(r) ? { ok: true } : { ok: false, said: w.pressRefused(r.code, r.message) };
      },
      readBack,
      onClose: () => setOpen(null),
    };
  };

  /**
   * Asks money in again to issue what the second key signed off (FLOW's second-key route, F3), or, K60 G1, presses the
   * first key again on confirmed work that issued nothing, which pays it once.
   */
  const issueAgain = async () => {
    setBusy(true);
    setSaid(null);
    const r = await pressDelivery(token, row.id, issueNow ? { act: "confirm", receivedOn: null, channel: null } : { act: "second-key" });
    setBusy(false);
    if (r.ok) {
      setSaid({ text: issueNow ? t({ message: "Pressed again. The lines above say what came of it.", context: "the Store, Crowdpool: confirmed work pressed again (K60)" }) : t({ message: "Money in was asked to issue it. The lines above say when it has.", context: "the Store, Crowdpool: an issue asked again" }) });
      reload();
    } else if (issueBusy(r)) setSaid({ text: w.issueBusy });
    else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };

  const pause = async (paused: boolean) => {
    setBusy(true);
    setSaid(null);
    const r = await pressDelivery(token, row.id, { act: "pause", paused });
    setBusy(false);
    if (r.ok) {
      setSaid({ text: paused ? t({ message: "Paused.", context: "the Store, Crowdpool: a delivery paused" }) : t({ message: "Resumed.", context: "the Store, Crowdpool: a delivery resumed" }) });
      reload();
    } else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };

  return (
    <div id={`cp-delivery-${row.id}`} tabIndex={-1} className="space-y-2" data-crowdpool-delivery={row.id} data-state={d.state}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-foreground">
          {kindWord}: {w.money(row.valueMinor)}, {cameOn ? t({ message: `arrived ${w.day(cameOn)}`, context: "the Store, Crowdpool: a delivery's date, once its person left (K66)" }) : t({ message: `due ${w.day(row.dueOn)}`, context: "the Store, Crowdpool: a delivery's date" })}
        </p>
        <span className={CHIP_SOFT} data-crowdpool-delivery-chip="">
          {reversed
            ? t({ message: "Reversed in money in", context: "the Store, Crowdpool: a delivery whose money-in record was reversed (K36 c)" })
            : declined
              ? t({ message: "Declined in money in", context: "the Store, Crowdpool: a delivery whose money-in record was declined (K39 e)" })
              : disowned
                ? t({ message: "Disowned by the person", context: "the Store, Crowdpool: a delivery whose money-in record the person disowned (K39 e)" })
                : waitingSecond
              ? t({ message: "Waiting for a second key", context: "the Store, Crowdpool: a delivery recorded once" })
              : answered
              ? d.partKind === "role"
                ? t({ message: "Recorded as not done", context: "the Store, Crowdpool: a role period answered when its person left (K65)" })
                : t({ message: "No arrival recorded", context: "the Store, Crowdpool: a payment or a thing answered when its person left (K66)" })
              : w.delivery[d.state]}
        </span>
      </div>
      {row.recordedBy || row.secondKeyBy ? (
        <p className={HINT} data-crowdpool-delivery-keys="">
          {row.recordedBy ? (row.recordedBy === you ? t({ message: "Recorded by you", context: "the Store, Crowdpool: who recorded a delivery" }) : t({ message: "Recorded by another steward", context: "the Store, Crowdpool: who recorded a delivery" })) : null}
          {row.secondKeyBy ? ` · ${row.secondKeyBy === you ? t({ message: "second key by you", context: "the Store, Crowdpool: who gave the second key" }) : t({ message: "second key by another steward", context: "the Store, Crowdpool: who gave the second key" })}` : null}
        </p>
      ) : null}
      {holds.length ? (
        <ul className="space-y-1">
          {holds.map((h) => (
            <li key={h} className={HINT} data-crowdpool-hold={h}>{w.holdOf(h, !!row.issuedAt)}</li>
          ))}
        </ul>
      ) : null}
      <MoneyInStatusLine row={row} w={w} />
      <DiffersLine row={row} w={w} />
      <EarlierMoneyIn row={row} w={w} you={you} />
      {recordAgain ? (
        <p className={HINT} data-crowdpool-delivery-waits-again="">
          {unrecordedCash
            ? kept
              ? t({ message: "Money in has no record of this cash yet, so nothing issues. Record it again with how it arrived; the day it arrived is kept.", context: "the Store, Crowdpool: cash confirmed that money in never recorded, its day kept (K60)" })
              : t({ message: "Money in has no record of this cash yet, so nothing issues. Record it again with the day and how it arrived.", context: "the Store, Crowdpool: cash confirmed that money in never recorded (K58)" })
            : t({ message: "Money in ended this record, so the delivery waits for its money again. Record it again when the money is in; the ended record stays in its history.", context: "the Store, Crowdpool: a declined or disowned delivery, waiting for its money again (K41 c)" })}
        </p>
      ) : null}
      {row.tokenUnits !== null && row.tokenUnits > 0 ? (
        <p className={HINT} data-crowdpool-delivery-tokens="">
          {reversed
            ? row.issuedAt
              ? row.receivedOn
                ? t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: arrived ${w.day(row.receivedOn)}, issued ${whenText(row.issuedAt, zone, w.locale)}, then reversed in money in`, context: "the Store, Crowdpool: units a delivery issued and money in then reversed, both dates (K36 c)" })
                : t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName} issued ${whenText(row.issuedAt, zone, w.locale)}, then reversed in money in`, context: "the Store, Crowdpool: units a delivery issued and money in then reversed (K36 c)" })
              : row.receivedOn
                ? t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: arrived ${w.day(row.receivedOn)}, then reversed in money in`, context: "the Store, Crowdpool: units a delivery earned, reversed in money in before they issued, with its arrival (K36 c)" })
                : t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: reversed in money in`, context: "the Store, Crowdpool: units a delivery earned, reversed in money in before they issued (K36 c)" })
          : declined && !row.issuedAt
            ? row.receivedOn
              ? t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: arrived ${w.day(row.receivedOn)}, then declined in money in`, context: "the Store, Crowdpool: units a delivery earned, declined in money in, with its arrival (K39 e)" })
              : t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: declined in money in`, context: "the Store, Crowdpool: units a delivery earned, declined in money in (K39 e)" })
          : disowned && !row.issuedAt
            ? row.receivedOn
              ? t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: arrived ${w.day(row.receivedOn)}, then disowned by the person`, context: "the Store, Crowdpool: units a delivery earned, disowned by the person, with its arrival (K39 e)" })
              : t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: disowned by the person`, context: "the Store, Crowdpool: units a delivery earned, disowned by the person (K39 e)" })
          : row.issuedAt
            ? row.receivedOn
              ? t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName}: arrived ${w.day(row.receivedOn)}, issued ${whenText(row.issuedAt, zone, w.locale)}`, context: "the Store, Crowdpool: units a delivery issued, both dates (K8)" })
              : t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName} issued ${whenText(row.issuedAt, zone, w.locale)}`, context: "the Store, Crowdpool: units a delivery issued" })
            : row.receivedOn
              ? t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName} owed: arrived ${w.day(row.receivedOn)}, not issued yet`, context: "the Store, Crowdpool: units a delivery earned and not yet issued, with its arrival (K8)" })
              : t({ message: `${unitsText(row.tokenUnits, decimals, w.locale)} ${tokenName} owed`, context: "the Store, Crowdpool: units a delivery earned and not yet issued" })}
        </p>
      ) : null}

      {unconfirmed && running && !blocked ? (
        <p className={HINT} data-crowdpool-delivery-running="">
          {t({ message: `Can be confirmed from ${w.day(row.dueOn)}, when this period ends.`, context: "the Store, Crowdpool: a role period still running (K61)" })}
        </p>
      ) : null}
      {blocked && (unconfirmed || canSecond || again) ? (
        <p className="text-sm text-foreground" data-crowdpool-delivery-blocked={blocked}>
          {blocked === "own" ? w.pressRefused("OWN_DELIVERY", null) : w.pressRefused("OFFER_NOT_CONFIRMED", null)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-start gap-2">
        {canConfirm && !blocked ? (
          <button type="button" className={BTN_SECONDARY} aria-expanded={open === "confirm"} onClick={() => setOpen(open === "confirm" ? null : "confirm")} data-crowdpool-delivery-open="confirm">
            {t({ message: "Confirm it arrived", context: "the Store, Crowdpool: a button" })}
          </button>
        ) : null}
        {recordAgain ? (
          <button type="button" className={BTN_SECONDARY} aria-expanded={open === "confirm"} onClick={() => setOpen(open === "confirm" ? null : "confirm")} data-crowdpool-delivery-open="record-again">
            {t({ message: "Record the money again", context: "the Store, Crowdpool: a button, a declined or disowned delivery recorded again (K41 c)" })}
          </button>
        ) : null}
        {mayKeys ? (
          <button type="button" className={BTN_SECONDARY} aria-expanded={open === "second-key"} onClick={() => setOpen(open === "second-key" ? null : "second-key")} data-crowdpool-delivery-open="second-key">
            {t({ message: "Give the second key", context: "the Store, Crowdpool: a button" })}
          </button>
        ) : null}
        {mayKeys ? (
          <button type="button" className={BTN_SECONDARY} aria-expanded={declining} onClick={() => setDeclining(!declining)} data-crowdpool-delivery-open="decline">
            {t({ message: "Decline the money", context: "the Store, Crowdpool: a button, the second key's no (K42)" })}
          </button>
        ) : null}
        {canPause && !row.paused ? (
          <KitAct
            kind="everyday"
            does={t({ message: "Pauses this delivery, agreed with the person: it stops reading as behind until it has new dates. What was already delivered keeps what it earned.", context: "the Store, Crowdpool: what pausing does" })}
            told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
            line={t({ message: "Pauses it. Nobody is told.", context: "the Store, Crowdpool: pausing, one line" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void pause(true)} data-crowdpool-delivery-pause={row.id}>
              {t({ message: "Pause", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        ) : null}
        {canPause && row.paused ? (
          <KitAct
            kind="everyday"
            does={t({ message: "Resumes this delivery: it reads as due or behind by its dates again.", context: "the Store, Crowdpool: what resuming does" })}
            told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
            line={t({ message: "Resumes it. Nobody is told.", context: "the Store, Crowdpool: resuming, one line" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void pause(false)} data-crowdpool-delivery-resume={row.id}>
              {t({ message: "Resume", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        ) : null}
      </div>
      {(issueWaits(row) || issueNow) && !blocked ? (
        <div className="space-y-2" data-crowdpool-delivery-issue-waits={row.id}>
          <p className="text-sm text-foreground">
            {issueNow
              ? wasRefused(row)
                ? t({ message: "It is confirmed, and its last press was refused. Once that is put right, pressing again issues it, once.", context: "the Store, Crowdpool: confirmed work whose last press was refused (K60)" })
                : t({ message: "Confirmed, and its village equity has not issued yet. Nothing it waited for is missing now: pressing again issues it, once. Nothing new is confirmed.", context: "the Store, Crowdpool: confirmed work not issued yet (K60)" })
              : t({ message: "The second key is in, and its village equity has not issued yet. Pressing again asks money in to issue it; nothing new is signed.", context: "the Store, Crowdpool: signed off and not issued yet (F3)" })}
          </p>
          <KitAct
            kind="everyday"
            does={issueNow ? t({ message: "Issues the village equity this confirmed delivery earned, once. Nothing new is confirmed.", context: "the Store, Crowdpool: what pressing confirmed work again does (K60)" }) : t({ message: "Asks money in to issue the village equity the second key signed off. Nothing new is signed.", context: "the Store, Crowdpool: what asking to issue again does" })}
            told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
            line={issueNow ? t({ message: "Issues it, once. Nobody is told.", context: "the Store, Crowdpool: pressing confirmed work again, one line (K60)" }) : t({ message: "Asks money in to issue it. Nobody is told.", context: "the Store, Crowdpool: asking to issue again, one line" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void issueAgain()} data-crowdpool-delivery-issue-again={row.id}>
              {t({ message: "Issue it now", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
        </div>
      ) : null}
      {mayKeys && declining ? <DeclineMoneyIn token={token} recordId={row.moneyInId!} w={w} reload={reload} /> : null}
      {canSecond && !isRecorder && !blocked && !mayKey ? (
        <p className={HINT} data-crowdpool-second-key-cash-pay="">
          {t({ message: "The second key, and declining the money, are for whoever holds the power to pay out cash.", context: "the Store, Crowdpool: the second key for a steward without cash.pay (K42)" })}
        </p>
      ) : null}
      {canSecond && isRecorder ? (
        <p className="text-sm text-foreground" data-crowdpool-second-key-refused="">
          {t({ message: "You recorded this, so someone other than you gives the second key. Second key: nobody yet.", context: "the Store, Crowdpool: the recorder cannot give the second key" })}
        </p>
      ) : null}
      {waitingSecond && !row.moneyInId && !cash ? (
        <p className={HINT} data-crowdpool-second-key-waits="">
          {t({ message: "Its second key waits until it is recorded as money in.", context: "the Store, Crowdpool: a second key with no money-in record yet" })}
        </p>
      ) : null}
      {open === "confirm" && needsSecond && !kept ? (
        <label className="block max-w-xs space-y-1">
          <span className={LABEL}>{t({ message: "The day it arrived", context: "the Store, Crowdpool: a delivery's arrival day (K8)" })}</span>
          <input type="date" className={FIELD} value={arrived} max={board.today} onChange={(e) => setArrived(e.target.value)} data-crowdpool-delivery-arrived={row.id} />
          {!arrivedOk ? <span className="block text-sm text-destructive" role="alert">{t({ message: "Choose a day up to today.", context: "the Store, Crowdpool: an arrival day in the future" })}</span> : null}
        </label>
      ) : null}
      {open === "confirm" && cash ? (
        <label className="block max-w-xs space-y-1">
          <span className={LABEL}>{t({ message: "How it arrived", context: "the Store, Crowdpool: how cash arrived (K58)" })}</span>
          <select className={FIELD} value={channel} onChange={(e) => setChannel(e.target.value)} data-crowdpool-delivery-channel={row.id}>
            <option value="" disabled>
              {t({ message: "Choose one", context: "the Store, Crowdpool: no way chosen yet (K58)" })}
            </option>
            <option value="bank">{t({ message: "Bank transfer", context: "the Store, Crowdpool: how cash arrived (K58)" })}</option>
            <option value="card">{t({ message: "Card", context: "the Store, Crowdpool: how cash arrived (K58)" })}</option>
            <option value="zeffy">Zeffy</option> {/* i18n-ok: Zeffy is the payment platform's own name */}
            <option value="cash">{t({ message: "Cash in hand", context: "the Store, Crowdpool: how cash arrived (K58)" })}</option>
          </select>
        </label>
      ) : null}
      {(open === "confirm" && (!needsSecond || arrivedOk) && (!cash || channel !== "")) || open === "second-key" ? <KitAct kind="moves-value" does={open === "confirm" ? t({ message: "Records that this part arrived as promised.", context: "the Store, Crowdpool: what confirming a delivery does" }) : t({ message: "Confirms someone else's record of this delivery, as the second key.", context: "the Store, Crowdpool: what the second key does" })} slip={slipFor(open)} /> : null}
      {/* K39 e: a declined record ends there (ECON moves it nowhere), so it offers no money-in act. */}
      {row.moneyInId && !declined && !disowned ? <MoneyInActs token={token} board={board} w={w} row={row} reload={reload} /> : null}
      <SaidLine said={said} />
    </div>
  );
}

// ── Updates and the share switch (ROOM-8) ──────────────────────────────────

export function SharePart({ token, board, w, reload }: PartProps) {
  const { t } = useLingui();
  const zone = board.campaign.timeZone;
  const updates = [...board.updates].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  const last = updates[0] ?? null;
  const late = last === null || daysSince(last.postedAt, board.today) > UPDATE_RHYTHM_DAYS;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [shareSaid, setShareSaid] = useState<Said>(null);
  const post = async () => {
    setBusy(true);
    setSaid(null);
    const r = await postUpdate(token, board.campaign.id, { title: title.trim(), body: body.trim() });
    setBusy(false);
    if (r.ok) {
      setTitle("");
      setBody("");
      setSaid({ text: t({ message: "Posted. It shows on the campaign page with today's date.", context: "the Store, Crowdpool: an update posted" }) });
      reload();
    } else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  const shared = board.campaign.shared;
  const flip = async () => {
    setBusy(true);
    setShareSaid(null);
    const r = await setShared(token, board.campaign.id, !shared);
    setBusy(false);
    if (r.ok) reload();
    else setShareSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  return (
    <section className="space-y-6" aria-labelledby="cp-share-h" data-crowdpool-share="">
      <h3 id="cp-share-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "Updates and sharing", context: "the Store, Crowdpool: a section" })}</h3>

      <div className={`${CARD} space-y-3`} data-crowdpool-updates={updates.length} data-late={late ? "yes" : "no"}>
        <h4 className="font-semibold text-foreground">{t({ message: "Updates to the co-founders", context: "the Store, Crowdpool: a group" })}</h4>
        <p className={late ? "text-sm text-destructive" : "text-sm text-foreground"} data-crowdpool-update-rhythm="">
          {last === null
            ? t({ message: "No update posted yet. Co-founders hear from the village at least twice a year.", context: "the Store, Crowdpool: no update yet" })
            : late
              ? t({ message: `The last update was ${whenText(last.postedAt, zone, w.locale)}, over six months ago. Co-founders hear from the village at least twice a year.`, context: "the Store, Crowdpool: the rhythm missed" })
              : t({ message: `The last update was ${whenText(last.postedAt, zone, w.locale)}.`, context: "the Store, Crowdpool: the last update" })}
        </p>
        {updates.length ? (
          <ul className="space-y-2">
            {updates.map((u) => (
              <li key={u.id} className="space-y-1">
                <p className="text-sm font-semibold text-foreground">{u.title}</p>
                <p className={HINT}>{whenText(u.postedAt, zone, w.locale)}</p>
              </li>
            ))}
          </ul>
        ) : null}
        <Labelled label={t({ message: "Its title", context: "the Store, Crowdpool: an update's title" })}>
          <MicInput className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </Labelled>
        <Labelled label={t({ message: "What happened", context: "the Store, Crowdpool: an update's body" })}>
          <KitTextBox className={FIELD} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
        </Labelled>
        <KitAct
          kind="sends"
          does={t({ message: "Posts the update on the campaign page, with its date. It stays there for everyone who reads the page.", context: "the Store, Crowdpool: what posting an update does" })}
          told={[t({ message: "Everyone who opens the campaign page reads it. Nobody is emailed by this press.", context: "the Store, Crowdpool: who an update reaches" })]}
        >
          <button type="button" className={BTN_PRIMARY} disabled={busy || !title.trim() || !body.trim()} onClick={() => void post()} data-crowdpool-post-update="">
            {t({ message: "Post the update", context: "the Store, Crowdpool: a button" })}
          </button>
        </KitAct>
        <SaidLine said={said} />
      </div>

      <div className={`${CARD} space-y-3`} data-crowdpool-share-switch={shared ? "on" : "off"}>
        <h4 className="font-semibold text-foreground">{t({ message: "Share on the hub", context: "the Store, Crowdpool: the share switch" })}</h4>
        <p className="text-sm text-foreground">
          {shared
            ? t({ message: "On. The hub shows this campaign from the village's signed public document, with a button that opens the village's own campaign page.", context: "the Store, Crowdpool: sharing is on" })
            : t({ message: "Off. The campaign shows only on the village's own site.", context: "the Store, Crowdpool: sharing is off" })}
        </p>
        {board.campaign.firstSharedAt ? (
          <p className={HINT}>{t({ message: `First shared ${whenText(board.campaign.firstSharedAt, zone, w.locale)}.`, context: "the Store, Crowdpool: when the campaign was first shared" })}</p>
        ) : null}
        <KitAct
          kind="sends"
          does={
            shared
              ? t({ message: "Withdraws the public document. The hub takes the campaign down on its next read.", context: "the Store, Crowdpool: what turning sharing off does" })
              : t({ message: "Publishes the campaign's signed public document: the totals the village shows in public, the lots and needs, the co-founder line, and names only of people who ticked to show them. The hub never takes an offer: its button opens the village's own page.", context: "the Store, Crowdpool: what turning sharing on does" })
          }
          told={[t({ message: "Nobody is emailed. Anyone reading the hub sees the change.", context: "the Store, Crowdpool: who the share switch reaches" })]}
        >
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void flip()} data-crowdpool-share-press={shared ? "off" : "on"}>
            {shared ? t({ message: "Stop sharing on the hub", context: "the Store, Crowdpool: a button" }) : t({ message: "Share on the hub", context: "the Store, Crowdpool: a button" })}
          </button>
        </KitAct>
        <SaidLine said={shareSaid} />
      </div>
    </section>
  );
}
