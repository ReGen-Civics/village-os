/**
 * THE CROWDPOOL ROOM'S WORK ON OFFERS: the queue with each offer's card and log (ROOM-4), the shortlist board with
 * "accept all" (ROOM-5), and confirmations with the waitlist (R12).
 *
 * ANSWERS. A steward shortlists (assigning a lot, by lots), waitlists or declines. The moves offered are the contract's
 * (`MOVES`, `canMove(from, to, "steward", reason)`): waitlisting and declining need a reason, and a decline also
 * carries one real alternative (research REC-27). The person hears by email (lane FLOW), so each answer is drawn as an
 * act that sends.
 *
 * ACCEPT ALL (R4, R11). The button exists only while the contract's `acceptAll(...).ok` is true. Shut, the room says why
 * in words, with the gap to each floor. Open, its preview lists exactly `acceptAll(...).toAccept`, and the press sends
 * that same list, so a server whose own list differs refuses before anyone is emailed.
 *
 * THE LOG names a role, never a stranger's name (REC-46).
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, HINT, LABEL } from "@/components/journey/look";
import { isCountedKind, type Offer, type OfferPart, type OfferState } from "@shared/crowdpool/model";
import { canMove, MOVES } from "@shared/crowdpool/states";
import { canPlace, shortlistCheck, type ShortlistVerdict } from "@shared/crowdpool/checks";
import { needsValuation, partValue, roleTakesFigure, subtotalsByHolder, WHOLE_OFFER } from "@shared/crowdpool/value";
import { acceptAllNow, CROWDPOOL_ROUTES, dayIn, getJson, holdLot, isOfferWithLog, leaseStateOf, markOf, moveOffer, offerPlace, type BoardRead, type Got, type OfferEvent } from "./CrowdpoolApi";
import { floorGap, queueOf } from "./CrowdpoolFigures";
import { ValueAgreement } from "./CrowdpoolValue";
import { RoleSeats } from "./CrowdpoolRoles";
import { whenText, type CrowdpoolWords } from "./CrowdpoolWords";
import type { PartProps } from "./CrowdpoolRoom";
import { Labelled } from "./CrowdpoolLabelled";
import { ConfirmedPeople } from "./CrowdpoolLeaving";

type Said = { text: string; alert?: boolean } | null;

const SaidLine = ({ said }: { said: Said }) =>
  said ? (
    <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
      {said.text}
    </p>
  ) : null;

/** The names on an offer, or the room's words for an offer with none on record. */
export function namesOf(board: BoardRead, offerId: string, w: CrowdpoolWords): string {
  const names = board.facts.find((f) => f.offerId === offerId)?.names ?? [];
  return names.length ? names.join(w.nameJoin) : w.noName;
}

const lotLabel = (board: BoardRead, id: string | null) => (id ? board.settings.lots.find((l) => l.id === id)?.label ?? id : null);
const categoryLabel = (board: BoardRead, id: string) => board.settings.categories.find((c) => c.id === id)?.label ?? id;

/** What the last accept all did (walk 3, W20). */
export interface LastAccept {
  /** The latest day any offer was accepted, YYYY-MM-DD in the village's zone. */
  day: string;
  /** Offers accepted that day. */
  offers: number;
  /** Of them, the ones still waiting for their person's yes. */
  toConfirm: number;
  /** The latest day those confirm by, in the village's zone; null when none has a window. */
  confirmBy: string | null;
}

/**
 * Walk 3 (W20): what the last accept all did, read from the offers themselves rather than from the press's note, so a
 * steward who comes back reads it too. Null when no offer was ever accepted. PURE.
 */
export function lastAcceptAll(board: Pick<BoardRead, "offers" | "facts" | "campaign">, confirmByOf: ReadonlyMap<string, string>): LastAccept | null {
  const zone = board.campaign.timeZone;
  const accepted = board.facts
    .filter((f) => typeof f.acceptedAt === "string" && f.acceptedAt !== "" && !Number.isNaN(Date.parse(f.acceptedAt)))
    .map((f) => ({ offerId: f.offerId, day: dayIn(zone, new Date(f.acceptedAt as string)) }));
  if (accepted.length === 0) return null;
  const day = accepted.map((a) => a.day).sort()[accepted.length - 1] as string;
  const that = accepted.filter((a) => a.day === day);
  const waiting = that.filter((a) => board.offers.find((o) => o.id === a.offerId)?.state === "accepted");
  const bys = waiting
    .map((a) => confirmByOf.get(a.offerId))
    .filter((b): b is string => typeof b === "string" && !Number.isNaN(Date.parse(b)))
    .map((b) => dayIn(zone, new Date(b)))
    .sort();
  return { day, offers: that.length, toConfirm: waiting.length, confirmBy: bys.length ? (bys[bys.length - 1] as string) : null };
}

function LastAcceptLine({ last, w }: { last: LastAccept; w: CrowdpoolWords }) {
  const { t } = useLingui();
  // The plurals are the count phrases alone; the sentence says each value once, by name (the edit-words shape rule).
  const offers = t({ message: plural(last.offers, { one: "# offer", other: "# offers" }), context: "the Store, Crowdpool: a count of offers" });
  const people = t({ message: plural(last.toConfirm, { one: "# person", other: "# people" }), context: "the Store, Crowdpool: a count of people to confirm (W20)" });
  const day = w.day(last.day);
  const by = last.confirmBy === null ? null : w.day(last.confirmBy);
  return (
    <p className="text-sm text-foreground" data-crowdpool-accepted-last={last.day}>
      {last.toConfirm === 0
        ? t({ message: `Accepted on ${day}: ${offers}. Nobody is left to confirm.`, context: "the Store, Crowdpool: what the last accept all did, every person answered (W20)" })
        : by !== null
          ? t({ message: `Accepted on ${day}: ${offers}. ${people} to confirm by ${by}.`, context: "the Store, Crowdpool: what the last accept all did (W20)" })
          : t({ message: `Accepted on ${day}: ${offers}. ${people} to confirm, with no deadline.`, context: "the Store, Crowdpool: what the last accept all did, no confirm window (W20)" })}
    </p>
  );
}

/** The moves a steward may make from this state, the ones answered in the queue (accept happens by accept all). PURE. */
export function stewardAnswers(state: OfferState): OfferState[] {
  const order: OfferState[] = ["shortlisted", "waitlisted", "declined", "submitted"];
  return order.filter((to) => (MOVES[state][to] ?? []).includes("steward"));
}

// ── Offers: the queue (ROOM-4) ──────────────────────────────────────────────

const QUEUE_FILTERS = ["all", "submitted", "shortlisted", "waitlisted", "accepted", "declined"] as const;
type QueueFilter = (typeof QUEUE_FILTERS)[number];

export function OffersPart(props: PartProps) {
  const { board, fig, w } = props;
  const { t } = useLingui();
  // A door that names one offer's card opens the queue on every offer, so the card is on the page to land on.
  const [filter, setFilter] = useState<QueueFilter>(() => (props.anchor && board.offers.some((o) => `cp-offer-${o.id}` === props.anchor) ? "all" : "submitted"));
  const queue = queueOf(board.offers, fig.facts);
  const shown = filter === "all" ? queue : queue.filter((o) => o.state === filter);
  const label = (f: QueueFilter) => (f === "all" ? t({ message: "Every offer", context: "the Store, Crowdpool: the queue's filter" }) : w.state[f]);
  return (
    <section className="space-y-4" aria-labelledby="cp-offers-h" data-crowdpool-offers="">
      <h3 id="cp-offers-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "The offers", context: "the Store, Crowdpool: a section" })}</h3>
      <p className={HINT}>{t({ message: "Oldest sent first. Each card shows the offer, how it stands against its place's minimum, and its log. Every answer carries a reason the person reads.", context: "the Store, Crowdpool: under the offers" })}</p>
      <ul className="flex flex-wrap gap-2">
        {QUEUE_FILTERS.map((f) => {
          const n = f === "all" ? queue.length : queue.filter((o) => o.state === f).length;
          return (
            <li key={f}>
              <button type="button" className={BTN_SECONDARY} aria-pressed={filter === f} onClick={() => setFilter(f)} data-crowdpool-queue-filter={f} data-count={n}>
                {label(f)}: {w.count(n)}
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-queue-empty="">{t({ message: "No offer is in this list now.", context: "the Store, Crowdpool: an empty queue" })}</p>
      ) : (
        <ul className="space-y-4">
          {shown.map((o) => (
            <li key={o.id}>
              <OfferCard {...props} offer={o} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PartLine({ p, board, w }: { p: OfferPart; board: BoardRead; w: CrowdpoolWords }) {
  const { t } = useLingui();
  const text = ((): string => {
    const v = partValue(p, board.settings, board.table);
    const value = v.valueMinor === null ? t({ message: "value not set yet: a steward agrees it", context: "the Store, Crowdpool: a part nobody can price yet" }) : w.money(v.valueMinor);
    // Walk 3 (W18): the role by its own name, from ROLES' list; the word "Role" until that is read.
    const roleName = p.kind === "role" ? board.roleNames?.[p.roleId] ?? w.part.role : w.part.role;
    const agreed = v.agreed ? t({ message: "agreed", context: "the Store, Crowdpool: a value a steward agreed" }) : t({ message: "as the person states it", context: "the Store, Crowdpool: a value not yet agreed" });
    if (p.kind === "role") {
      const line = t({ message: `${roleName} at ${p.commitmentPct}% for ${p.years} years: ${value}`, context: "the Store, Crowdpool: a role part, by the role's name (W18)" });
      // R55: a role its card does not price stands at a figure, so the line says whose: the person's, or one agreed.
      return v.valueMinor !== null && roleTakesFigure(p, board.settings) ? `${line}, ${agreed}` : line;
    }
    if (p.kind === "cash") {
      const plan = p.instalments?.length ? t({ message: `, in ${p.instalments.length} payments the person proposed`, context: "the Store, Crowdpool: a cash part's instalments" }) : "";
      return t({ message: `${w.part.cash}: ${value}${plan}`, context: "the Store, Crowdpool: a cash part" });
    }
    // Know-how and connections carry no count (contract `SHARED_KINDS`).
    if (!isCountedKind(p.kind)) {
      const kind = p.unit.trim() === "" ? w.part[p.kind] : `${w.part[p.kind]} (${p.unit.trim()})`;
      return t({ message: `${kind}: ${value}, ${agreed}`, context: "the Store, Crowdpool: a know-how or connections part, which has no count" });
    }
    return t({ message: `${w.part[p.kind]}: ${p.quantity} ${p.unit}, ${value}, ${agreed}`, context: "the Store, Crowdpool: a goods part" });
  })();
  return <>{text}</>;
}

function OfferCard({ token, board, fig, w, reload, offer }: PartProps & { offer: Offer }) {
  const { t } = useLingui();
  const check = fig.checks.get(offer.id)!;
  const value = fig.values.get(offer.id);
  const facts = fig.facts.get(offer.id);
  const zone = board.campaign.timeZone;
  const place = offer.place;
  // K19: parts at the person's own figure until a steward values them; they count for nothing until then.
  const awaiting = new Set(needsValuation(offer, board.settings, board.table));
  // The plural is the count phrase alone; the sentence says each value once, by name (the edit-words shape rule).
  const awaitingWords = w.money(value?.awaitingMinor ?? 0);
  const partCount = t({ message: plural(awaiting.size, { one: "# part", other: "# parts" }), context: "the Store, Crowdpool: a count of parts" });
  return (
    <article id={`cp-offer-${offer.id}`} tabIndex={-1} className={`${CARD} space-y-3`} data-crowdpool-offer={offer.id} data-state={offer.state}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-foreground">{namesOf(board, offer.id, w)}</p>
          {facts?.makerEmail ? (
            <p className={HINT} data-crowdpool-offer-contact="">
              {t({ message: `Their address: ${facts.makerEmail}`, context: "the Store, Crowdpool: how a steward reaches the person who made an offer (W17)" })}
            </p>
          ) : null}
          <p className={HINT}>
            {w.seatKind[offer.seatKind]}
            {(offer.committedAt ?? facts?.committedAt) ? ` · ${t({ message: `in line since ${whenText((offer.committedAt ?? facts?.committedAt)!, zone, w.locale)}`, context: "the Store, Crowdpool: when an offer was first sent passing its checks" })}` : ""}
          </p>
        </div>
        <span className={CHIP_SOFT}>{w.state[offer.state]}</span>
      </div>

      <p className="text-sm text-foreground" data-crowdpool-offer-place="">
        {place.kind === "lot" ? (
          <>
            {categoryLabel(board, place.categoryId)}.{" "}
            {place.preferredLotIds.length
              ? t({ message: `Ranked: ${place.preferredLotIds.map((id, i) => `${i + 1}. ${lotLabel(board, id)}`).join(", ")}.`, context: "the Store, Crowdpool: the lots an offer ranked" })
              : t({ message: "No lot ranked.", context: "the Store, Crowdpool: an offer that ranked no lot" })}
            {place.assignedLotId ? ` ${t({ message: `Assigned: ${lotLabel(board, place.assignedLotId)}.`, context: "the Store, Crowdpool: the lot a steward assigned" })}` : null}
          </>
        ) : place.kind === "seat"
            ? t({ message: "Takes a place in the village.", context: "the Store, Crowdpool: an offer's place" })
            : t({ message: "Takes no place: a partner bringing things.", context: "the Store, Crowdpool: an offer's place" })}
      </p>

      <ul className="space-y-1" data-crowdpool-offer-parts="">
        {offer.parts.map((p) => (
          <li key={p.id} className="text-sm text-foreground">
            <PartLine p={p} board={board} w={w} />
            {awaiting.has(p.id) ? <span data-crowdpool-part-awaiting={p.id}>{` · ${t({ message: "awaiting valuation", context: "the Store, Crowdpool: a part a steward has not valued yet (K19)" })}`}</span> : null}
            {p.addOn ? ` · ${p.addOn === "pending" ? t({ message: "an add-on waiting for an answer", context: "the Store, Crowdpool: an add-on part" }) : p.addOn === "accepted" ? t({ message: "an accepted add-on", context: "the Store, Crowdpool: an add-on part" }) : t({ message: "a declined add-on, counted nowhere", context: "the Store, Crowdpool: an add-on part" })}` : ""}
          </li>
        ))}
      </ul>

      <p className="text-sm text-foreground" data-crowdpool-offer-total="">
        {t({ message: `Value ${w.money(check.valueMinor)}, of it cash ${w.money(check.cashMinor)}, against a minimum of ${w.wholeUp(check.needValueMinor)}.`, context: "the Store, Crowdpool: an offer against its minimum" })}{" "}
        {check.gapMinor > 0 ? t({ message: `${w.wholeUp(check.gapMinor)} short.`, context: "the Store, Crowdpool: an offer under its minimum" }) : null}
      </p>
      {awaiting.size > 0 && value ? (
        <p className="text-sm text-foreground" data-crowdpool-offer-awaiting={Array.from(awaiting).join(" ")}>
          {t({ message: `Awaiting valuation: ${partCount}, stated at ${awaitingWords}. Each counts once a steward agrees its value, and only then is the offer shortlisted.`, context: "the Store, Crowdpool: parts awaiting a steward's valuation (K19)" })}
        </p>
      ) : null}
      {value && value.heldMinor > 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-offer-held="">
          {t({ message: `Already holds village equity worth ${w.money(value.heldMinor)} at the village's rate, which counts toward the minimum.`, context: "the Store, Crowdpool: village equity the person already holds (R25)" })}
        </p>
      ) : value?.heldUnpriced ? (
        <p className={HINT} data-crowdpool-offer-held="unpriced">
          {t({ message: "Already holds village equity, which counts toward the minimum once the village sets its token rate.", context: "the Store, Crowdpool: held equity with no rate (R25)" })}
        </p>
      ) : null}
      <HolderFigures board={board} w={w} offer={offer} />
      <RoleSeats token={token} board={board} w={w} offer={offer} />
      <Acknowledged board={board} w={w} offerId={offer.id} />
      {facts && facts.unverified.length > 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-offer-unverified={facts.unverified.join(" ")}>
          {t({ message: `Waiting for ${facts.unverified.map((ref) => facts.people.find((p) => p.ref === ref)?.name ?? w.noName).join(w.nameJoin)} to confirm their address. Until then no steward shortlists, values, places or accepts this offer.`, context: "the Store, Crowdpool: holders not yet verified (K16)" })}
        </p>
      ) : null}
      {facts?.notice ? (
        <p className="text-sm text-foreground" data-crowdpool-offer-notice="">
          {facts.notice.stoppedAt
            ? t({ message: `A member notice on this offer was stopped ${whenText(facts.notice.stoppedAt, zone, w.locale)}.`, context: "the Store, Crowdpool: a K6 notice that a vote stopped" })
            : t({ message: `A steward is named on this offer, so a member notice runs until ${whenText(facts.notice.endsAt, zone, w.locale)}. A village vote can stop it.`, context: "the Store, Crowdpool: a K6 notice running" })}
        </p>
      ) : null}

      {check.ok && awaiting.size > 0 ? (
        // Sending asks only for the person's own figures (K19), so an offer that passes is not yet one to shortlist.
        <p className="text-sm text-foreground" data-crowdpool-offer-check="valuation">{t({ message: "Passes the checks for sending. Agree the values above to shortlist it.", context: "the Store, Crowdpool: an offer with no refusal whose parts still await valuation (K19)" })}</p>
      ) : check.ok ? (
        <p className="text-sm text-foreground" data-crowdpool-offer-check="ok">{t({ message: "Passes every check.", context: "the Store, Crowdpool: an offer with no refusal" })}</p>
      ) : (
        <ul className="space-y-1" data-crowdpool-offer-check="refused">
          {Array.from(new Set(check.refusals.map((r) => r.code))).map((code) => (
            <li key={code} className="text-sm text-destructive" data-crowdpool-refusal={code}>{w.refusal[code]}</li>
          ))}
        </ul>
      )}
      {check.preferredLotsOutOfReach.length ? (
        <p className={HINT}>{t({ message: `Its value does not reach these ranked lots' own minimums: ${check.preferredLotsOutOfReach.map((id) => lotLabel(board, id)).join(", ")}.`, context: "the Store, Crowdpool: ranked lots out of reach" })}</p>
      ) : null}
      {facts?.stateReason ? <p className="text-sm text-foreground">{t({ message: `The stewards' reason: ${facts.stateReason}`, context: "the Store, Crowdpool: the reason given with an answer" })}</p> : null}
      {facts?.alternative ? <p className="text-sm text-foreground">{t({ message: `The alternative offered: ${facts.alternative}`, context: "the Store, Crowdpool: the alternative given with a decline" })}</p> : null}

      <ValueAgreement token={token} board={board} w={w} reload={reload} offer={offer} />

      <OfferLog token={token} board={board} w={w} offerId={offer.id} />

      <AnswerBox token={token} board={board} w={w} reload={reload} offer={offer} />
    </article>
  );
}

/**
 * A household's or an organisation's figures per holder (research REC-17), as the contract adds them up
 * (`subtotalsByHolder`), so the room and the household's own page agree: what counts for the village (`countedMinor`,
 * agreed values only, K19), of it cash, what still awaits valuation, and village equity already held. Parts with no
 * named holder sit under the offer as a whole. Drawn only for an offer with more than one holder.
 */
function HolderFigures({ board, w, offer }: { board: BoardRead; w: CrowdpoolWords; offer: Offer }) {
  const { t } = useLingui();
  if ((offer.holders ?? []).length < 2) return null;
  const subtotals = subtotalsByHolder(offer, board.settings, board.table);
  const people = board.facts.find((f) => f.offerId === offer.id)?.people ?? [];
  const keys = [...offer.holders.map((h) => h.ref).filter((ref) => subtotals[ref]), ...(subtotals[WHOLE_OFFER] ? [WHOLE_OFFER] : [])];
  if (keys.length === 0) return null;
  return (
    <ul className="space-y-1" data-crowdpool-holder-figures={offer.id}>
      {keys.map((key) => {
        const sub = subtotals[key]!;
        const who = key === WHOLE_OFFER ? t({ message: "Shared by the offer", context: "the Store, Crowdpool: parts no one holder brings" }) : people.find((p) => p.ref === key)?.name ?? w.noName;
        const counted = t({ message: `${w.money(sub.countedMinor)} counted, of it ${w.money(sub.cashMinor)} cash`, context: "the Store, Crowdpool: one holder's counted value (K19)" });
        const awaiting = sub.awaitingMinor > 0 ? `; ${t({ message: `${w.money(sub.awaitingMinor)} awaiting valuation`, context: "the Store, Crowdpool: one holder's stated value not yet counted (K19)" })}` : "";
        const held = sub.heldMinor > 0 ? `; ${t({ message: `already holds ${w.money(sub.heldMinor)} in village equity`, context: "the Store, Crowdpool: one holder's village equity already held (R25)" })}` : "";
        return (
          <li key={key} className="text-sm text-foreground" data-crowdpool-holder={key} data-counted={sub.countedMinor} data-awaiting={sub.awaitingMinor}>
            {who}: {counted}
            {awaiting}
            {held}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Each person the offer names, and whether they acknowledged the co-founder words now in force (R32). ENGINE answers
 * per person with the moment they acknowledged THIS version, or null: an acknowledgement of older words reads as none,
 * because a new version asks everybody again.
 */
function Acknowledged({ board, w, offerId }: { board: BoardRead; w: CrowdpoolWords; offerId: string }) {
  const { t } = useLingui();
  const facts = board.facts.find((f) => f.offerId === offerId);
  const zone = board.campaign.timeZone;
  if (!facts || facts.acknowledgements === null || facts.acknowledgements === undefined) {
    return <p className={HINT} data-crowdpool-offer-ack="absent">{t({ message: "Who acknowledged the co-founder words is not served yet.", context: "the Store, Crowdpool: acknowledgements not served (R32)" })}</p>;
  }
  const version = board.campaign.ackVersion;
  return (
    <div className="space-y-1" data-crowdpool-offer-ack="">
      {version ? (
        <p className={HINT} data-crowdpool-ack-version={version}>
          {t({ message: `The co-founder words in force are version ${version.slice(0, 12)}.`, context: "the Store, Crowdpool: which acknowledgement words are in force (R32)" })}
        </p>
      ) : null}
      <ul className="space-y-1">
        {facts.acknowledgements.map((a) => {
          // Walk 3 (W18): the person by name, "Mira acknowledged the co-founder words on ...".
          const name =
            (a.who === "maker" ? facts.maker ?? facts.people.find((p) => p.ref === "self")?.name ?? null : facts.people.find((p) => p.ref === a.who)?.name ?? null) ??
            (a.who === "maker" ? t({ message: "The person who made the offer", context: "the Store, Crowdpool: the maker of an offer with no name on record, in an acknowledgement line (W18)" }) : t({ message: "Someone on the offer", context: "the Store, Crowdpool: a holder with no name on record, in an acknowledgement line (W18)" }));
          const done = a.acknowledgedAt !== null;
          return (
            <li key={a.who} className={HINT} data-crowdpool-ack-person={a.who} data-current={done ? "yes" : "no"}>
              {done
                ? t({ message: `${name} acknowledged the co-founder words on ${whenText(a.acknowledgedAt!, zone, w.locale)}.`, context: "the Store, Crowdpool: an acknowledgement of the words in force (R32, W18)" })
                : t({ message: `${name} has not acknowledged the co-founder words yet, and is asked before the crowdpool opens to them.`, context: "the Store, Crowdpool: a person with no acknowledgement of the words in force (R32, W18)" })}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The offer's log, read when it is opened (`GET /admin/crowdpool/offers/:id`): by a role, never a stranger's name (REC-46). */
function OfferLog({ token, board, w, offerId }: { token: string; board: BoardRead; w: CrowdpoolWords; offerId: string }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [got, setGot] = useState<Got<{ log: OfferEvent[] }>>({ phase: "loading" });
  const zone = board.campaign.timeZone;
  // A lease attempt (FLOW, R19) in words: the lease and its units, or why it was not recorded.
  const leaseEntry = (e: OfferEvent): string => {
    const s = leaseStateOf([e]);
    if (s.kind === "leased")
      return s.locked
        ? t({ message: `lot lease recorded, ${w.count(s.units)} village equity, locked`, context: "the Store, Crowdpool: a lease in an offer's log, locked (R19)" })
        : t({ message: `lot lease recorded, ${w.count(s.units)} village equity, not locked yet`, context: "the Store, Crowdpool: a lease in an offer's log, not locked (R19)" });
    if (s.kind === "refused") return t({ message: `lot lease not recorded: ${s.code ? w.lease[s.code] : s.note}`, context: "the Store, Crowdpool: a lease refusal in an offer's log (R19)" });
    return e.kind;
  };
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getJson(CROWDPOOL_ROUTES.offer(offerId), token, isOfferWithLog).then((g) => live && setGot(g));
    return () => {
      live = false;
    };
  }, [open, offerId, token]);
  const events = got.phase === "ready" ? [...got.body.log].sort((a, b) => a.at.localeCompare(b.at)) : [];
  return (
    <details className="space-y-2" data-crowdpool-offer-log={got.phase} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-sm font-semibold text-foreground">
        {got.phase === "ready" ? t({ message: plural(events.length, { one: "Its log: # entry", other: "Its log: # entries" }), context: "the Store, Crowdpool: an offer's log" }) : t({ message: "Its log", context: "the Store, Crowdpool: an offer's log, before it is read" })}
      </summary>
      {!open ? null : got.phase === "loading" ? (
        <p className={HINT} role="status">{t({ message: "Reading the log.", context: "the Store, Crowdpool: while an offer's log loads" })}</p>
      ) : got.phase !== "ready" ? (
        <p className="text-sm text-destructive">{t({ message: "The log could not be read just now.", context: "the Store, Crowdpool: an offer's log failed" })}</p>
      ) : events.length === 0 ? (
        <p className={HINT}>{t({ message: "Nothing logged yet.", context: "the Store, Crowdpool: an empty log" })}</p>
      ) : (
        <ol className="space-y-1">
          {events.map((e) => (
            <li key={e.id} className={HINT} data-crowdpool-log-entry={e.id}>
              {whenText(e.at, zone, w.locale)} · {e.actorRole ?? t({ message: "the village", context: "the Store, Crowdpool: a log entry with no role" })} · {e.kind === "lease" ? leaseEntry(e) : e.fromState && e.toState ? `${w.state[e.fromState]} → ${w.state[e.toState]}` : e.kind}
              {e.note && e.kind !== "lease" ? ` · ${e.note}` : ""}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

/**
 * One answer at a time: shortlist (a lot, by lots), waitlist or decline, each with its reason; a decline with one
 * alternative. The press stays shut until `canMove` says yes, so a waitlist or decline with no reason never leaves.
 */
export function AnswerBox({ token, board, w, reload, offer }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void; offer: Offer }) {
  const { t } = useLingui();
  const answers = stewardAnswers(offer.state);
  const [to, setTo] = useState<OfferState | null>(null);
  const [reason, setReason] = useState("");
  const [alternative, setAlternative] = useState("");
  const place = offer.place;
  const firstCome = board.settings.lotAssignment === "first-come";
  // No lot is chosen for the steward: their first choice may be held by another offer.
  const [lotId, setLotId] = useState<string>(place.kind === "lot" ? place.assignedLotId ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  if (answers.length === 0) return null;
  // A steward named on the offer never answers it (the server refuses the press), so the card says who does and
  // draws no answer to press.
  const you = board.you.id;
  if (you !== null && (board.facts.find((f) => f.offerId === offer.id)?.userIds ?? []).includes(you)) {
    return (
      <p className="border-t border-border pt-3 text-sm text-foreground" data-crowdpool-own-offer={offer.id}>
        {w.pressRefused("OWN_OFFER", null)}
      </p>
    );
  }
  const names = namesOf(board, offer.id, w);
  const choosesLot = to === "shortlisted" && place.kind === "lot";
  // First come gives the lot at accept all (R27); by the stewards' criteria, they hold one when they shortlist.
  const needsLot = choosesLot && !firstCome;
  // K16, K19: the contract's `shortlistCheck` decides a shortlist: everyone verified, every part valued, and the
  // place's minimum reached on agreed values.
  const listed = to === "shortlisted" ? shortlistCheck(offer, board.settings, board.table) : null;
  const shortlistShut = listed !== null && !listed.ok;
  const verdict = to ? canMove(offer.state, to, "steward", reason) : null;
  const ready = !!verdict?.ok && !shortlistShut && (to !== "declined" || alternative.trim() !== "") && (!needsLot || lotId !== "");
  // K10: only a confirmed lot of its category whose own minimum the offer reaches (`canPlace`) is offered.
  const categoryLots = place.kind === "lot" ? board.settings.lots.filter((l) => l.categoryId === place.categoryId && l.confirmed === true) : [];
  const lotChoices = categoryLots.filter((l) => canPlace(offer, l.id, board.settings, board.table).ok);
  const outOfReach = categoryLots.filter((l) => {
    const v = canPlace(offer, l.id, board.settings, board.table);
    return !v.ok && v.code === "VALUE_BELOW_MINIMUM";
  });
  // Why the contract's `shortlistCheck` holds the shortlist, one case per code: a code added there fails to compile here.
  const partNames = (ids: string[]) => ids.map((id) => w.part[offer.parts.find((p) => p.id === id)?.kind ?? "other"]).join(", ");
  const shortlistWords = (v: Exclude<ShortlistVerdict, { ok: true }>): string => {
    switch (v.code) {
      case "HOLDER_UNVERIFIED":
        return t({ message: "Someone named on it has not confirmed their address yet, so it cannot be shortlisted.", context: "the Store, Crowdpool: a shortlist waiting on a holder (K16)" });
      case "VALUE_NOT_AGREED":
        return t({ message: `Agree the value of each part awaiting valuation first: ${partNames(v.partIds)}.`, context: "the Store, Crowdpool: a shortlist waiting on a valuation (K19)" });
      case "VALUE_ABOVE_CAP":
        return t({ message: `${partNames(v.partIds)}: above the most one part may count for, so it cannot be shortlisted. The person lowers it, or the village raises the cap.`, context: "the Store, Crowdpool: a shortlist held by the part cap (K20)" });
      case "BAD_PART":
        return t({ message: `${partNames(v.partIds)}: its amount cannot be read, so it cannot be shortlisted until the person fixes their offer.`, context: "the Store, Crowdpool: a shortlist held by an unreadable part" });
      case "VALUE_BELOW_MINIMUM":
        return t({ message: "On agreed values it does not reach its place's minimum yet.", context: "the Store, Crowdpool: a shortlist below the minimum on agreed values (K19)" });
    }
  };
  const answerWord = (s: OfferState) =>
    s === "shortlisted" ? t({ message: "Shortlist", context: "the Store, Crowdpool: an answer" }) : s === "waitlisted" ? t({ message: "Waitlist", context: "the Store, Crowdpool: an answer" }) : s === "declined" ? t({ message: "Decline", context: "the Store, Crowdpool: an answer" }) : t({ message: "Back to waiting", context: "the Store, Crowdpool: an answer that takes an offer off the shortlist" });
  const does =
    to === "shortlisted"
      ? choosesLot && lotId
        ? t({ message: `Shortlists the offer for ${lotLabel(board, lotId)}. It is held while the village gathers the rest; nothing is asked of the person yet.`, context: "the Store, Crowdpool: what shortlisting for a lot does" })
        : t({ message: "Shortlists the offer. It is held while the village gathers the rest; nothing is asked of the person yet.", context: "the Store, Crowdpool: what shortlisting does" })
      : to === "waitlisted"
        ? t({ message: "Puts the offer on the waitlist, at the end. It is offered a place in order when one opens.", context: "the Store, Crowdpool: what waitlisting does" })
        : to === "declined"
          ? t({ message: "Declines the offer. Nothing they offered is taken or recorded, and this cannot be undone here.", context: "the Store, Crowdpool: what declining does" })
          : t({ message: "Takes the offer off the shortlist, back to waiting for an answer.", context: "the Store, Crowdpool: what moving back does" });
  const told = [t({ message: `${names}, by email, with your reason and what happens next.`, context: "the Store, Crowdpool: who is told of an answer" })];
  const press = async () => {
    if (!to || !ready) return;
    setBusy(true);
    setSaid(null);
    const r = await moveOffer(token, offer.id, { to, reason: reason.trim() || null, alternative: to === "declined" ? alternative.trim() : null, ...(choosesLot && lotId ? { lotId } : {}), basedOn: markOf(board, offer.id) });
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: `Done: ${w.state[to]}.`, context: "the Store, Crowdpool: an answer went through" }) });
      setTo(null);
      setReason("");
      setAlternative("");
      reload();
    } else {
      setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
      // K55 point 3: the offer changed since this page showed it: it is read again, and what was typed stays.
      if (r.code === "OFFER_CHANGED") reload();
    }
  };
  return (
    <div className="space-y-3 border-t border-border pt-3" data-crowdpool-answer={offer.id}>
      <div className="flex flex-wrap gap-2">
        {answers.map((a) => (
          <button key={a} type="button" className={BTN_SECONDARY} aria-pressed={to === a} onClick={() => setTo(to === a ? null : a)} data-crowdpool-answer-choose={a}>
            {answerWord(a)}
          </button>
        ))}
      </div>
      {to ? (
        <div className="space-y-3">
          {choosesLot ? (
            <Labelled label={t({ message: "The lot it is held for", context: "the Store, Crowdpool: assigning a lot" })}>
              <select className={FIELD} value={lotId} onChange={(e) => setLotId(e.target.value)} data-crowdpool-answer-lot="">
                <option value="">
                  {firstCome
                    ? t({ message: "Leave it to first come at accept all", context: "the Store, Crowdpool: shortlisting without holding a lot" })
                    : t({ message: "Choose a lot", context: "the Store, Crowdpool: assigning a lot" })}
                </option>
                {lotChoices.map((l) => {
                  const rank = place.kind === "lot" ? place.preferredLotIds.indexOf(l.id) : -1;
                  return (
                    <option key={l.id} value={l.id}>
                      {rank >= 0 ? t({ message: `${l.label}, their choice ${rank + 1}`, context: "the Store, Crowdpool: a lot the person ranked" }) : l.label}
                    </option>
                  );
                })}
              </select>
              {outOfReach.length ? (
                <span className={HINT} data-crowdpool-answer-out-of-reach={outOfReach.map((l) => l.id).join(" ")}>
                  {t({ message: `Out of this offer's reach: ${outOfReach.map((l) => l.label).join(", ")}. Its value does not meet their own minimums.`, context: "the Store, Crowdpool: lots an offer cannot be held for (K10)" })}
                </span>
              ) : null}
            </Labelled>
          ) : null}
          <label className="block space-y-1">
            <span className={LABEL}>
              {to === "waitlisted" || to === "declined" ? t({ message: "Your reason, which the person reads (needed)", context: "the Store, Crowdpool: the reason box" }) : t({ message: "Your reason, which the person reads", context: "the Store, Crowdpool: the reason box" })}
            </span>
            <KitTextBox className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={600} data-crowdpool-answer-reason="" />
          </label>
          {to === "declined" ? (
            <Labelled label={t({ message: "One real alternative for them (needed)", context: "the Store, Crowdpool: the alternative box" })}>
              <KitTextBox className={FIELD} value={alternative} onChange={(e) => setAlternative(e.target.value)} maxLength={300} data-crowdpool-answer-alternative="" />
              <span className={HINT}>{t({ message: "For example a role still open, or a partner place that takes no lot.", context: "the Store, Crowdpool: under the alternative box" })}</span>
            </Labelled>
          ) : null}
          {!ready ? (
            <p className={HINT} data-crowdpool-answer-needs="">
              {listed && !listed.ok
                ? shortlistWords(listed)
                : verdict && !verdict.ok && verdict.code === "REASON_REQUIRED"
                ? t({ message: "A reason is needed to waitlist or decline.", context: "the Store, Crowdpool: an answer missing its reason" })
                : to === "declined" && alternative.trim() === ""
                  ? t({ message: "A decline carries one real alternative.", context: "the Store, Crowdpool: a decline missing its alternative" })
                  : needsLot && lotId === ""
                    ? t({ message: "Choose the lot it is held for.", context: "the Store, Crowdpool: a shortlist missing its lot" })
                    : t({ message: "This answer is not open from here.", context: "the Store, Crowdpool: an answer the states do not allow" })}
            </p>
          ) : null}
          <KitAct kind="sends" does={does} told={told}>
            <button type="button" className={to === "declined" ? BTN_SECONDARY : BTN_PRIMARY} disabled={!ready || busy} onClick={() => void press()} data-crowdpool-answer-send={to}>
              {t({ message: `${answerWord(to)} and tell ${names}`, context: "the Store, Crowdpool: the answer's button" })}
            </button>
          </KitAct>
        </div>
      ) : null}
      <SaidLine said={said} />
    </div>
  );
}

// ── The shortlist board and accept all (ROOM-5) ─────────────────────────────

export function ShortlistPart({ token, board, fig, w, reload, go }: PartProps) {
  const { t } = useLingui();
  const accept = fig.accept;
  const sl = fig.tally.shortlisted;
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  // Accept all emails people and stops new offers, so its button asks once more before anything is sent.
  const [asking, setAsking] = useState(false);
  const days = board.settings.confirmWindowDays;
  // People and offers are counted apart: one person may hold two shortlisted offers, and reads one count of each.
  const emailed = new Set(accept.toAccept.map((id) => board.facts.find((f) => f.offerId === id)?.makerEmail?.trim().toLowerCase() || id));
  const press = async () => {
    if (!accept.ok) return;
    setBusy(true);
    setSaid(null);
    setAsking(false);
    // K57 C5: each offer as the board that drew its figures showed it.
    const r = await acceptAllNow(token, board.campaign.id, accept.toAccept, Object.fromEntries(accept.toAccept.map((id) => [id, markOf(board, id)])));
    setBusy(false);
    if (r.ok) {
      // K50 finding 6: the count is the server's, of the offers it accepted, never the list the press sent.
      const accepted = Array.isArray(r.body.accepted) ? r.body.accepted.length : 0;
      setSaid({ text: t({ message: plural(accepted, { one: "Done. # person was emailed to confirm.", other: "Done. # people were emailed to confirm." }), context: "the Store, Crowdpool: accept all went through" }) });
      reload();
    } else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  const ia = accept.ifAllConfirm;
  // Walk 3 (W19): each count is its own plural phrase, so the sentence never reads "1 offers and 1 places".
  const iaOffers = t({ message: plural(ia.offers, { one: "# offer", other: "# offers" }), context: "the Store, Crowdpool: a count of offers" });
  const iaPlaces = t({ message: plural(ia.places, { one: "# place", other: "# places" }), context: "the Store, Crowdpool: a count of places" });
  const toAcceptOffers = t({ message: plural(accept.toAccept.length, { one: "# offer", other: "# offers" }), context: "the Store, Crowdpool: a count of offers" });
  const toEmail = t({ message: plural(emailed.size, { one: "# person", other: "# people" }), context: "the Store, Crowdpool: a count of people" });
  // Walk 3 (W20): what the last accept all did, read from the offers themselves, so it stays after the press's note.
  const last = lastAcceptAll(board, fig.confirmByOf);
  const gapValue = floorGap(sl.valueMinor, accept.floors.valueMinor);
  const gapCash = floorGap(sl.cashMinor, accept.floors.cashMinor);
  return (
    <section className="space-y-6" aria-labelledby="cp-shortlist-h" data-crowdpool-shortlist="">
      <h3 id="cp-shortlist-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "The shortlist", context: "the Store, Crowdpool: a section" })}</h3>

      <div className={`${CARD} space-y-3`} data-crowdpool-accept={accept.ok ? "open" : "shut"}>
        <h4 className="font-semibold text-foreground">{t({ message: "Accept all shortlisted offers", context: "the Store, Crowdpool: the accept all act" })}</h4>
        {last ? <LastAcceptLine last={last} w={w} /> : null}
        {accept.ok ? (
          <>
            <p className="text-sm text-foreground">
              {days !== null
                ? t({ message: plural(emailed.size, { one: `This emails this # person to confirm their place within ${days} days:`, other: `This emails these # people to confirm their place within ${days} days:` }), context: "the Store, Crowdpool: accept all's preview" })
                : t({ message: plural(emailed.size, { one: "This emails this # person to confirm their place:", other: "This emails these # people to confirm their place:" }), context: "the Store, Crowdpool: accept all's preview, no window" })}
            </p>
            <ul className="space-y-1" data-crowdpool-to-accept="">
              {accept.toAccept.map((id) => {
                const o = board.offers.find((x) => x.id === id)!;
                const planned = accept.plannedLots.find((p) => p.offerId === id);
                return (
                  <li key={id} className="text-sm text-foreground" data-crowdpool-to-accept-offer={id} data-planned-lot={planned?.lotId ?? ""}>
                    {namesOf(board, id, w)}
                    {planned
                      ? // v1.2.12 (K33): rank 0 is an offer that ranked no lot, given its category's first free lot.
                        planned.rank === 0
                        ? ` · ${t({ message: `${lotLabel(board, planned.lotId)}, assigned the first free lot (they ranked none)`, context: "the Store, Crowdpool: the lot first come gives an offer that ranked none (K33)" })}`
                        : ` · ${t({ message: `${lotLabel(board, planned.lotId)}, their choice ${planned.rank}, by first come`, context: "the Store, Crowdpool: the lot first come gives an offer" })}`
                      : o.place.kind === "lot" && o.place.assignedLotId
                        ? ` · ${lotLabel(board, o.place.assignedLotId)}`
                        : ""}
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-foreground" data-crowdpool-if-all-confirm="">
              {t({ message: `If everyone confirms, the confirmed tally becomes ${iaOffers} and ${iaPlaces}: ${w.money(ia.valueMinor)}, of it cash ${w.money(ia.cashMinor)}.`, context: "the Store, Crowdpool: accept all's preview totals (W19)" })}
            </p>
            <KitAct
              kind="sends"
              does={t({ message: "Accepts every shortlisted offer together and opens each person's window to confirm. A place nobody confirms in time goes to the waitlist, in order.", context: "the Store, Crowdpool: what accept all does" })}
              told={[t({ message: plural(emailed.size, { one: "# person, by email, with their lot, their offer, the deadline in the village's zone, and the co-founder agreement.", other: "# people, by email, each with their lot, their offer, the deadline in the village's zone, and the co-founder agreement." }), context: "the Store, Crowdpool: who accept all tells" })]}
            >
              <button type="button" className={BTN_NOTICE} disabled={busy || asking} aria-expanded={asking} onClick={() => setAsking(true)} data-crowdpool-accept-press="">
                {t({ message: plural(accept.toAccept.length, { one: "Accept the # shortlisted offer", other: "Accept all # shortlisted offers" }), context: "the Store, Crowdpool: the accept all button" })}
              </button>
            </KitAct>
            {asking ? (
              <div className="space-y-2 border-t border-border pt-3" role="group" aria-labelledby="cp-accept-ask" data-crowdpool-accept-ask="">
                <p id="cp-accept-ask" className="text-sm text-foreground">
                  {t({ message: `Accept ${toAcceptOffers} and email ${toEmail} now? Each person is asked to confirm, and the campaign takes no new offers until you open it again in Settings.`, context: "the Store, Crowdpool: accept all asks once more, with what it sends and what stops" })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={BTN_NOTICE} disabled={busy} onClick={() => void press()} data-crowdpool-accept-yes="">
                    {t({ message: "Yes, accept and email them", context: "the Store, Crowdpool: accept all, the second press" })}
                  </button>
                  <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(false)} data-crowdpool-accept-no="">
                    {t({ message: "Not yet", context: "the Store, Crowdpool: stepping back from a press that sends" })}
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <p className="text-sm text-foreground">{t({ message: "It opens when all of these are true. Until then there is no button.", context: "the Store, Crowdpool: accept all is shut" })}</p>
            <ul className="space-y-1" data-crowdpool-accept-why="">
              {accept.codes.map((code) => (
                <li key={code} className="text-sm text-foreground" data-crowdpool-accept-code={code}>
                  {code === "NOTHING_SHORTLISTED" && last
                    ? t({ message: "Nothing new is shortlisted since then.", context: "the Store, Crowdpool: why accept all is shut, after an accept all (W20)" })
                    : w.acceptCode(code, { valueHave: sl.valueMinor, valueFloor: accept.floors.valueMinor, cashHave: sl.cashMinor, cashFloor: accept.floors.cashMinor })}
                  {code === "LOT_UNASSIGNED" && accept.unassigned.length > 0 ? (
                    <ul className="mt-2 space-y-2" data-crowdpool-unassigned={accept.unassigned.join(" ")}>
                      {accept.unassigned.map((id) => (
                        <li key={id} className="flex flex-wrap items-center justify-between gap-3">
                          <span>{t({ message: `${namesOf(board, id, w)}: no lot yet. Hold a lot for this offer, or take it off the shortlist from its card.`, context: "the Store, Crowdpool: a shortlisted offer with no lot, by name" })}</span>
                          <button type="button" className={BTN_SECONDARY} onClick={() => go("offers", `cp-offer-${id}`)} data-crowdpool-unassigned-door={id}>
                            {t({ message: "Open this offer", context: "the Store, Crowdpool: the door to one offer's card" })}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
            {/* W20: "Still to gather: $0 of value and $0 of cash" says nothing, so it shows only while something is still to gather. */}
            {gapValue > 0 || gapCash > 0 ? (
              <p className={HINT} data-crowdpool-accept-gaps="">
                {t({ message: `Still to gather: ${w.wholeUp(gapValue)} of value and ${w.wholeUp(gapCash)} of cash.`, context: "the Store, Crowdpool: the gaps to the floors" })}
              </p>
            ) : null}
          </>
        )}
        {accept.refused.length ? (
          <ul className="space-y-1">
            {accept.refused.map((r) => (
              <li key={r.offerId} className="text-sm text-destructive">{namesOf(board, r.offerId, w)}: {Array.from(new Set(r.codes)).map((c) => w.refusal[c]).join(" ")}</li>
            ))}
          </ul>
        ) : null}
        <SaidLine said={said} />
      </div>

      {fig.conflicts.length ? (
        <div className={`${CARD} space-y-2`} data-crowdpool-conflicts={fig.conflicts.length}>
          <h4 className="font-semibold text-foreground">{t({ message: "Lot conflicts", context: "the Store, Crowdpool: a group" })}</h4>
          <ul className="space-y-1">
            {fig.conflicts.map((c) => (
              <li key={c.lotId} className="text-sm text-foreground" data-crowdpool-conflict={c.lotId}>
                {t({ message: `${lotLabel(board, c.lotId)} is the first choice of ${c.offerIds.map((id) => namesOf(board, id, w)).join("; ")}.`, context: "the Store, Crowdpool: a lot ranked first by two offers" })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {board.settings.mode === "lots" ? (
        board.settings.categories.map((c) => {
          // The plural is the count phrase alone; the sentence says each value once, by name (the edit-words shape rule).
          const shortlisted = sl.placesByCategory[c.id] ?? 0;
          const lotCount = t({ message: plural(fig.lots.filter((l) => l.lot.categoryId === c.id && !l.draft).length, { one: "# lot", other: "# lots" }), context: "the Store, Crowdpool: a count of lots" });
          return (
          // W8 (the coordinator's walk, 13 Dec 2026): a campaign of 143 lots read one per line. Each category folds, closed
          // until opened, its name and its count in the line that opens it.
          <details key={c.id} className={CARD} data-crowdpool-board-category={c.id}>
            <summary className="min-h-[44px] cursor-pointer py-2 text-foreground" data-crowdpool-board-category-head="">
              <span className="font-semibold">{c.label}</span>{" "}
              <span className="text-sm text-muted-foreground" data-crowdpool-board-category-count="">{t({ message: `${shortlisted} taken of ${lotCount}`, context: "the Store, Crowdpool: a category's places shortlisted, accepted or confirmed (W20)" })}</span>
            </summary>
            {/* The gap under the head is the list's own, so a closed fold keeps none. */}
            <ul className="mt-3 space-y-2">
              {fig.lots
                .filter((l) => l.lot.categoryId === c.id && !l.draft)
                .map((l) => {
                  const holder = board.offers.find((o) => o.place.kind === "lot" && o.place.assignedLotId === l.lot.id && ["shortlisted", "accepted", "confirmed", "delivering", "complete"].includes(o.state));
                  return (
                    <li key={l.lot.id} className="space-y-1" data-crowdpool-board-lot={l.lot.id}>
                      <p className="text-sm text-foreground">
                        <span className="font-semibold">{l.lot.label}</span>
                        {l.minimumMinor !== null ? ` · ${w.wholeUp(l.minimumMinor)}` : ""}
                        {" · "}
                        {holder ? t({ message: `held by ${namesOf(board, holder.id, w)} (${w.state[holder.state]})`, context: "the Store, Crowdpool: who holds a lot" }) : t({ message: "open", context: "the Store, Crowdpool: a lot nobody holds" })}
                      </p>
                      {l.queue.length ? (
                        <p className={HINT} data-crowdpool-lot-queue={l.queue.join(",")}>
                          {t({ message: `Wanted by, in order: ${l.queue.map((id) => namesOf(board, id, w)).join("; ")}`, context: "the Store, Crowdpool: a lot's queue" })}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
            </ul>
          </details>
          );
        })
      ) : (
        <p className="text-sm text-foreground">{t({ message: `${sl.places} of ${fig.targets.places} places are shortlisted.`, context: "the Store, Crowdpool: places on the shortlist" })}</p>
      )}
      {board.settings.mode === "lots" && board.settings.lotAssignment === "steward" ? <HoldLots token={token} board={board} w={w} reload={reload} /> : null}
      <p className={HINT} data-crowdpool-queue-rule={board.settings.lotAssignment}>
        {board.settings.lotAssignment === "first-come"
          ? t({ message: "Each lot's queue is read by when each offer first committed, then by rank. At accept all, the earliest offer to commit gets its highest choice still free.", context: "the Store, Crowdpool: how a lot's queue is read, first come" })
          : t({ message: "Each lot's queue is read by rank, with first come as the tie-break. The stewards hold a lot for each shortlisted offer.", context: "the Store, Crowdpool: how a lot's queue is read, by the stewards' criteria" })}
      </p>
    </section>
  );
}

/** By the stewards' criteria: the shortlisted offers still waiting for a lot, each with a press to hold one (ENGINE's `/lot`). */
function HoldLots({ token, board, w, reload }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void }) {
  const { t } = useLingui();
  const waiting = board.offers.filter((o) => o.state === "shortlisted" && o.place.kind === "lot" && !o.place.assignedLotId);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState(false);
  if (waiting.length === 0) return null;
  const held = new Set(board.offers.filter((o) => o.place.kind === "lot" && o.place.assignedLotId && ["shortlisted", "accepted", "confirmed", "delivering", "complete"].includes(o.state)).map((o) => (o.place as { assignedLotId: string }).assignedLotId));
  const hold = async (offerId: string) => {
    const lotId = pick[offerId];
    if (!lotId) return;
    setBusy(true);
    setSaid(null);
    const r = await holdLot(token, offerId, lotId, markOf(board, offerId));
    setBusy(false);
    if (r.ok) reload();
    else {
      setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
      // K55 point 3: read again; the lot picked stays.
      if (r.code === "OFFER_CHANGED") reload();
    }
  };
  return (
    <div className={`${CARD} space-y-3`} data-crowdpool-hold-lots={waiting.length}>
      <h4 className="font-semibold text-foreground">{t({ message: "Shortlisted, waiting for a lot", context: "the Store, Crowdpool: a group" })}</h4>
      <ul className="space-y-3">
        {waiting.map((o) => {
          const place = o.place as Extract<typeof o.place, { kind: "lot" }>;
          // K10: a free, confirmed lot of its category whose own minimum the offer reaches.
          const free = board.settings.lots.filter((l) => l.confirmed === true && l.categoryId === place.categoryId && !held.has(l.id) && canPlace(o, l.id, board.settings, board.table).ok);
          return (
            <li key={o.id} className="flex flex-wrap items-end gap-2" data-crowdpool-hold-lot={o.id}>
              <label className="block min-w-48 flex-1 space-y-1">
                <span className={LABEL}>{namesOf(board, o.id, w)}</span>
                <select className={FIELD} value={pick[o.id] ?? ""} onChange={(e) => setPick((p) => ({ ...p, [o.id]: e.target.value }))}>
                  <option value="">{t({ message: "Choose a lot", context: "the Store, Crowdpool: assigning a lot" })}</option>
                  {free.map((l) => {
                    const rank = place.preferredLotIds.indexOf(l.id);
                    return (
                      <option key={l.id} value={l.id}>
                        {rank >= 0 ? t({ message: `${l.label}, their choice ${rank + 1}`, context: "the Store, Crowdpool: a lot the person ranked" }) : l.label}
                      </option>
                    );
                  })}
                </select>
              </label>
              <button type="button" className={BTN_SECONDARY} disabled={busy || !pick[o.id]} onClick={() => void hold(o.id)} data-crowdpool-hold-press={o.id}>
                {t({ message: "Hold this lot", context: "the Store, Crowdpool: a button" })}
              </button>
            </li>
          );
        })}
      </ul>
      <p className={HINT}>{t({ message: "Holding a lot tells nobody: the person hears at accept all.", context: "the Store, Crowdpool: under holding a lot" })}</p>
      <SaidLine said={said} />
    </div>
  );
}

// ── Confirmations and the waitlist (R12) ────────────────────────────────────

export function ConfirmPart(props: PartProps) {
  const { token, board, fig, w, reload } = props;
  const { t } = useLingui();
  const zone = board.campaign.timeZone;
  const waiting = board.offers.filter((o) => o.state === "accepted");
  const lapsed = board.offers.filter((o) => o.state === "lapsed");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  // Offering a place emails the person and opens their window, so its button asks once more before anything is sent.
  const [asking, setAsking] = useState(false);
  const next = fig.waitlist[0] ?? null;
  /** The lot a freed place would be: the one it holds, else its highest choice still open, else any open lot of its category. */
  const lotFor = (o: Offer): string | null => {
    if (o.place.kind !== "lot") return null;
    if (o.place.assignedLotId) return o.place.assignedLotId;
    const open = fig.lots.filter((l) => !l.draft && l.held === "open" && l.lot.categoryId === (o.place as { categoryId: string }).categoryId);
    return o.place.preferredLotIds.find((id) => open.some((l) => l.lot.id === id)) ?? open[0]?.lot.id ?? null;
  };
  const freeFor = (o: Offer): boolean => {
    if (o.place.kind === "lot") return lotFor(o) !== null;
    if (o.place.kind === "seat") return fig.tally.shortlisted.places < fig.targets.places;
    return true;
  };
  const offer = async (id: string, lotId: string | null) => {
    setBusy(true);
    setSaid(null);
    setAsking(false);
    const r = await offerPlace(token, id, lotId, markOf(board, id));
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: "Done. The place was offered.", context: "the Store, Crowdpool: a place offered from the waitlist" }) });
      reload();
    } else {
      setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
      // K55 point 3: read again.
      if (r.code === "OFFER_CHANGED") reload();
    }
  };
  return (
    <section className="space-y-6" aria-labelledby="cp-confirm-h" data-crowdpool-confirm="">
      <h3 id="cp-confirm-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "Confirmations", context: "the Store, Crowdpool: a section" })}</h3>
      <div className={`${CARD} space-y-2`} data-crowdpool-waiting={waiting.length}>
        <h4 className="font-semibold text-foreground">{t({ message: `Waiting on the person: ${waiting.length}`, context: "the Store, Crowdpool: accepted, not yet confirmed" })}</h4>
        {waiting.length === 0 ? (
          <p className="text-sm text-foreground">{t({ message: "Nobody is waiting to confirm.", context: "the Store, Crowdpool: no accepted offers waiting" })}</p>
        ) : (
          <ul className="space-y-1">
            {waiting.map((o) => {
              const by = fig.confirmByOf.get(o.id);
              return (
                <li key={o.id} id={`cp-offer-${o.id}`} tabIndex={-1} className="text-sm text-foreground" data-crowdpool-waiting-offer={o.id}>
                  {namesOf(board, o.id, w)}
                  {by ? ` · ${t({ message: `confirms by ${whenText(by, zone, w.locale)}`, context: "the Store, Crowdpool: an accepted offer's deadline" })}` : ` · ${t({ message: "no window: it never lapses", context: "the Store, Crowdpool: an accepted offer with no window" })}`}
                </li>
              );
            })}
          </ul>
        )}
        <p className={HINT}>{t({ message: "Reminders go on day 7, on day 12 and on the last morning. A place not confirmed in time goes to the waitlist, in order.", context: "the Store, Crowdpool: the confirmation rhythm" })}</p>
      </div>

      <div className={`${CARD} space-y-3`} data-crowdpool-waitlist={fig.waitlist.join(",")}>
        <h4 className="font-semibold text-foreground">{t({ message: "The waitlist, in order", context: "the Store, Crowdpool: a group" })}</h4>
        {fig.waitlist.length === 0 ? (
          <p className="text-sm text-foreground">{t({ message: "Nobody is on the waitlist.", context: "the Store, Crowdpool: an empty waitlist" })}</p>
        ) : (
          <ol className="space-y-2">
            {fig.waitlist.map((id, i) => {
              const o = board.offers.find((x) => x.id === id)!;
              return (
                <li key={id} className="space-y-1" data-crowdpool-waitlist-offer={id}>
                  <p className="text-sm text-foreground">
                    {i + 1}. {namesOf(board, id, w)}
                    {o.place.kind === "lot" ? ` · ${categoryLabel(board, o.place.categoryId)}` : ""}
                  </p>
                  {id === next ? (
                    freeFor(o) ? (
                      <KitAct
                        kind="sends"
                        does={t({ message: "Offers them the freed place. Their window to confirm opens now.", context: "the Store, Crowdpool: what offering a place does" })}
                        told={[t({ message: `${namesOf(board, id, w)}, by email, with the deadline in the village's zone.`, context: "the Store, Crowdpool: who is told of an offered place" })]}
                      >
                        <button type="button" className={BTN_PRIMARY} disabled={busy || asking} aria-expanded={asking} onClick={() => setAsking(true)} data-crowdpool-offer-place={id}>
                          {t({ message: "Offer them the place", context: "the Store, Crowdpool: a button" })}
                        </button>
                        {asking ? (
                          <div className="w-full space-y-2" role="group" aria-labelledby="cp-place-ask" data-crowdpool-place-ask={id}>
                            <p id="cp-place-ask" className="text-sm text-foreground">
                              {(() => {
                                const who = namesOf(board, id, w);
                                const lot = lotLabel(board, lotFor(o));
                                return lot
                                  ? t({ message: `Offer ${lot} to ${who} and email them now? The lot is held for them while they decide.`, context: "the Store, Crowdpool: offering a lot from the waitlist asks once more" })
                                  : t({ message: `Offer the place to ${who} and email them now? The place is held for them while they decide.`, context: "the Store, Crowdpool: offering a place from the waitlist asks once more" });
                              })()}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void offer(id, lotFor(o))} data-crowdpool-place-yes={id}>
                                {t({ message: "Yes, offer it and email them", context: "the Store, Crowdpool: offering a place, the second press" })}
                              </button>
                              <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(false)} data-crowdpool-place-no="">
                                {t({ message: "Not yet", context: "the Store, Crowdpool: stepping back from a press that sends" })}
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </KitAct>
                    ) : (
                      <p className={HINT}>{t({ message: "First in line. No place is free for them yet.", context: "the Store, Crowdpool: the first on the waitlist, nothing free" })}</p>
                    )
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
        <SaidLine said={said} />
      </div>

      <ConfirmedPeople {...props} />

      {lapsed.length ? (
        <div className={`${CARD} space-y-2`}>
          <h4 className="font-semibold text-foreground">{t({ message: "Lapsed", context: "the Store, Crowdpool: a group" })}</h4>
          <ul className="space-y-1">
            {lapsed.map((o) => (
              <li key={o.id} className="text-sm text-foreground">{namesOf(board, o.id, w)}</li>
            ))}
          </ul>
          <p className={HINT}>{t({ message: "They may ask to join the waitlist again from their offer page.", context: "the Store, Crowdpool: under lapsed" })}</p>
        </div>
      ) : null}
    </section>
  );
}
