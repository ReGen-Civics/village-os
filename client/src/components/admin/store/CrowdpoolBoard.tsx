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
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { Offer, OfferPart, OfferState } from "@shared/crowdpool/model";
import { canMove, MOVES } from "@shared/crowdpool/states";
import { partValue } from "@shared/crowdpool/value";
import { acceptAllNow, moveOffer, offerPlace, type BoardRead } from "./CrowdpoolApi";
import { floorGap, queueOf } from "./CrowdpoolFigures";
import { whenText, type CrowdpoolWords } from "./CrowdpoolWords";
import type { PartProps } from "./CrowdpoolRoom";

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
  const [filter, setFilter] = useState<QueueFilter>("submitted");
  const queue = queueOf(board.offers, fig.facts);
  const shown = filter === "all" ? queue : queue.filter((o) => o.state === filter);
  const label = (f: QueueFilter) => (f === "all" ? t({ message: "Every offer", context: "the Store, Crowdpool: the queue's filter" }) : w.state[f]);
  return (
    <section className="space-y-4" aria-labelledby="cp-offers-h" data-crowdpool-offers="">
      <h3 id="cp-offers-h" className="font-display text-xl text-card-foreground">{t({ message: "The offers", context: "the Store, Crowdpool: a section" })}</h3>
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
    if (p.kind === "role") return t({ message: `${w.part.role} at ${p.commitmentPct}% for ${p.years} years: ${value}`, context: "the Store, Crowdpool: a role part" });
    if (p.kind === "cash") {
      const plan = p.instalments?.length ? t({ message: `, in ${p.instalments.length} payments the person proposed`, context: "the Store, Crowdpool: a cash part's instalments" }) : "";
      return t({ message: `${w.part.cash}: ${value}${plan}`, context: "the Store, Crowdpool: a cash part" });
    }
    const agreed = v.agreed ? t({ message: "agreed", context: "the Store, Crowdpool: a value a steward agreed" }) : t({ message: "as the person states it", context: "the Store, Crowdpool: a value not yet agreed" });
    return t({ message: `${w.part[p.kind]}: ${p.quantity} ${p.unit}, ${value}, ${agreed}`, context: "the Store, Crowdpool: a goods part" });
  })();
  return <>{text}</>;
}

function OfferCard({ token, board, fig, w, reload, offer }: PartProps & { offer: Offer }) {
  const { t } = useLingui();
  const check = fig.checks.get(offer.id)!;
  const facts = fig.facts.get(offer.id);
  const events = board.events.filter((e) => e.offerId === offer.id).sort((a, b) => a.at.localeCompare(b.at));
  const zone = board.campaign.timeZone;
  const place = offer.place;
  return (
    <article id={`cp-offer-${offer.id}`} tabIndex={-1} className={`${CARD} space-y-3`} data-crowdpool-offer={offer.id} data-state={offer.state}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-foreground">{namesOf(board, offer.id, w)}</p>
          <p className={HINT}>
            {w.seatKind[offer.seatKind]}
            {facts?.sentAt ? ` · ${t({ message: `sent ${whenText(facts.sentAt, zone, w.locale)}`, context: "the Store, Crowdpool: when an offer was sent" })}` : ""}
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
            ? t({ message: "Takes a seat.", context: "the Store, Crowdpool: an offer's place" }) // voice-ok: R10, a seat is a place in the village, never a role
            : t({ message: "Takes no place: a partner bringing things.", context: "the Store, Crowdpool: an offer's place" })}
      </p>

      <ul className="space-y-1" data-crowdpool-offer-parts="">
        {offer.parts.map((p) => (
          <li key={p.id} className="text-sm text-foreground">
            <PartLine p={p} board={board} w={w} />
            {p.addOn ? ` · ${p.addOn === "pending" ? t({ message: "an add-on waiting for an answer", context: "the Store, Crowdpool: an add-on part" }) : p.addOn === "accepted" ? t({ message: "an accepted add-on", context: "the Store, Crowdpool: an add-on part" }) : t({ message: "a declined add-on, counted nowhere", context: "the Store, Crowdpool: an add-on part" })}` : ""}
          </li>
        ))}
      </ul>

      <p className="text-sm text-foreground" data-crowdpool-offer-total="">
        {t({ message: `Value ${w.money(check.valueMinor)}, of it cash ${w.money(check.cashMinor)}, against a minimum of ${w.money(check.needValueMinor)}.`, context: "the Store, Crowdpool: an offer against its minimum" })}{" "}
        {check.gapMinor > 0 ? t({ message: `${w.money(check.gapMinor)} short.`, context: "the Store, Crowdpool: an offer under its minimum" }) : null}
      </p>
      {facts?.heldValueMinor !== undefined && facts?.heldValueMinor !== null ? (
        <p className="text-sm text-foreground" data-crowdpool-offer-held="">
          {t({ message: `Already holds ${w.money(facts.heldValueMinor)} in the village's token, which counts toward the minimum.`, context: "the Store, Crowdpool: tokens the person already holds (R25)" })}
        </p>
      ) : null}

      {check.ok ? (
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

      <details className="space-y-2" data-crowdpool-offer-log="">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">{t({ message: plural(events.length, { one: "Its log: # entry", other: "Its log: # entries" }), context: "the Store, Crowdpool: an offer's log" })}</summary>
        {events.length === 0 ? (
          <p className={HINT}>{t({ message: "Nothing logged yet.", context: "the Store, Crowdpool: an empty log" })}</p>
        ) : (
          <ol className="space-y-1">
            {events.map((e) => (
              <li key={e.id} className={HINT} data-crowdpool-log-entry={e.id}>
                {whenText(e.at, zone, w.locale)} · {e.actorRole ?? t({ message: "the village", context: "the Store, Crowdpool: a log entry with no role" })} · {e.fromState && e.toState ? `${w.state[e.fromState]} → ${w.state[e.toState]}` : e.kind}
                {e.note ? ` · ${e.note}` : ""}
              </li>
            ))}
          </ol>
        )}
      </details>

      <AnswerBox token={token} board={board} w={w} reload={reload} offer={offer} />
    </article>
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
  const [lotId, setLotId] = useState<string>(place.kind === "lot" ? place.assignedLotId ?? place.preferredLotIds[0] ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  if (answers.length === 0) return null;
  const names = namesOf(board, offer.id, w);
  const needsLot = to === "shortlisted" && place.kind === "lot";
  const verdict = to ? canMove(offer.state, to, "steward", reason) : null;
  const ready = !!verdict?.ok && (to !== "declined" || alternative.trim() !== "") && (!needsLot || lotId !== "");
  const lotChoices = place.kind === "lot" ? board.settings.lots.filter((l) => l.categoryId === place.categoryId) : [];
  const answerWord = (s: OfferState) =>
    s === "shortlisted" ? t({ message: "Shortlist", context: "the Store, Crowdpool: an answer" }) : s === "waitlisted" ? t({ message: "Waitlist", context: "the Store, Crowdpool: an answer" }) : s === "declined" ? t({ message: "Decline", context: "the Store, Crowdpool: an answer" }) : t({ message: "Back to waiting", context: "the Store, Crowdpool: an answer that takes an offer off the shortlist" });
  const does =
    to === "shortlisted"
      ? needsLot && lotId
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
    const r = await moveOffer(token, offer.id, { to, reason: reason.trim() || null, alternative: to === "declined" ? alternative.trim() : null, lotId: needsLot ? lotId : null });
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: `Done: ${w.state[to]}.`, context: "the Store, Crowdpool: an answer went through" }) });
      setTo(null);
      setReason("");
      setAlternative("");
      reload();
    } else setSaid({ text: r.message || t({ message: "The answer did not go through. Nothing changed.", context: "the Store, Crowdpool: an answer failed" }), alert: true });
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
          {needsLot ? (
            <label className="block space-y-1">
              <span className={LABEL}>{t({ message: "The lot it is held for", context: "the Store, Crowdpool: assigning a lot" })}</span>
              <select className={FIELD} value={lotId} onChange={(e) => setLotId(e.target.value)} data-crowdpool-answer-lot="">
                <option value="">{t({ message: "Choose a lot", context: "the Store, Crowdpool: assigning a lot" })}</option>
                {lotChoices.map((l) => {
                  const rank = place.kind === "lot" ? place.preferredLotIds.indexOf(l.id) : -1;
                  return (
                    <option key={l.id} value={l.id}>
                      {rank >= 0 ? t({ message: `${l.label}, their choice ${rank + 1}`, context: "the Store, Crowdpool: a lot the person ranked" }) : l.label}
                    </option>
                  );
                })}
              </select>
            </label>
          ) : null}
          <label className="block space-y-1">
            <span className={LABEL}>
              {to === "waitlisted" || to === "declined" ? t({ message: "Your reason, which the person reads (needed)", context: "the Store, Crowdpool: the reason box" }) : t({ message: "Your reason, which the person reads", context: "the Store, Crowdpool: the reason box" })}
            </span>
            <KitTextBox className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={600} data-crowdpool-answer-reason="" />
          </label>
          {to === "declined" ? (
            <label className="block space-y-1">
              <span className={LABEL}>{t({ message: "One real alternative for them (needed)", context: "the Store, Crowdpool: the alternative box" })}</span>
              <KitTextBox className={FIELD} value={alternative} onChange={(e) => setAlternative(e.target.value)} maxLength={300} data-crowdpool-answer-alternative="" />
              <span className={HINT}>{t({ message: "For example a role still open, or a partner place that takes no lot.", context: "the Store, Crowdpool: under the alternative box" })}</span>
            </label>
          ) : null}
          {!ready ? (
            <p className={HINT} data-crowdpool-answer-needs="">
              {verdict && !verdict.ok && verdict.code === "REASON_REQUIRED"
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

export function ShortlistPart({ token, board, fig, w, reload }: PartProps) {
  const { t } = useLingui();
  const accept = fig.accept;
  const sl = fig.tally.shortlisted;
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const days = board.settings.confirmWindowDays;
  const press = async () => {
    if (!accept.ok) return;
    setBusy(true);
    setSaid(null);
    const r = await acceptAllNow(token, board.campaign.id, accept.toAccept);
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: plural(accept.toAccept.length, { one: "Done. # person was emailed to confirm.", other: "Done. # people were emailed to confirm." }), context: "the Store, Crowdpool: accept all went through" }) });
      reload();
    } else setSaid({ text: r.message || t({ message: "Accept all did not go through. Nobody was emailed.", context: "the Store, Crowdpool: accept all failed" }), alert: true });
  };
  const ia = accept.ifAllConfirm;
  return (
    <section className="space-y-6" aria-labelledby="cp-shortlist-h" data-crowdpool-shortlist="">
      <h3 id="cp-shortlist-h" className="font-display text-xl text-card-foreground">{t({ message: "The shortlist", context: "the Store, Crowdpool: a section" })}</h3>

      <div className={`${CARD} space-y-3`} data-crowdpool-accept={accept.ok ? "open" : "shut"}>
        <h4 className="font-semibold text-foreground">{t({ message: "Accept all shortlisted offers", context: "the Store, Crowdpool: the accept all act" })}</h4>
        {accept.ok ? (
          <>
            <p className="text-sm text-foreground">
              {days !== null
                ? t({ message: plural(accept.toAccept.length, { one: `This emails this # person to confirm their place within ${days} days:`, other: `This emails these # people to confirm their place within ${days} days:` }), context: "the Store, Crowdpool: accept all's preview" })
                : t({ message: plural(accept.toAccept.length, { one: "This emails this # person to confirm their place:", other: "This emails these # people to confirm their place:" }), context: "the Store, Crowdpool: accept all's preview, no window" })}
            </p>
            <ul className="space-y-1" data-crowdpool-to-accept="">
              {accept.toAccept.map((id) => {
                const o = board.offers.find((x) => x.id === id)!;
                return (
                  <li key={id} className="text-sm text-foreground" data-crowdpool-to-accept-offer={id}>
                    {namesOf(board, id, w)}
                    {o.place.kind === "lot" && o.place.assignedLotId ? ` · ${lotLabel(board, o.place.assignedLotId)}` : ""}
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-foreground" data-crowdpool-if-all-confirm="">
              {t({ message: `If everyone confirms, the confirmed tally becomes ${ia.offers} offers and ${ia.places} places: ${w.money(ia.valueMinor)}, of it cash ${w.money(ia.cashMinor)}.`, context: "the Store, Crowdpool: accept all's preview totals" })}
            </p>
            <KitAct
              kind="sends"
              does={t({ message: "Accepts every shortlisted offer together and opens each person's window to confirm. A place nobody confirms in time goes to the waitlist, in order.", context: "the Store, Crowdpool: what accept all does" })}
              told={[t({ message: plural(accept.toAccept.length, { one: "# person, by email, with their lot, their offer, the deadline in the village's zone, and the co-founder agreement.", other: "# people, by email, each with their lot, their offer, the deadline in the village's zone, and the co-founder agreement." }), context: "the Store, Crowdpool: who accept all tells" })]}
            >
              <button type="button" className={BTN_NOTICE} disabled={busy} onClick={() => void press()} data-crowdpool-accept-press="">
                {t({ message: plural(accept.toAccept.length, { one: "Accept the # shortlisted offer", other: "Accept all # shortlisted offers" }), context: "the Store, Crowdpool: the accept all button" })}
              </button>
            </KitAct>
          </>
        ) : (
          <>
            <p className="text-sm text-foreground">{t({ message: "It opens when all of these are true. Until then there is no button.", context: "the Store, Crowdpool: accept all is shut" })}</p>
            <ul className="space-y-1" data-crowdpool-accept-why="">
              {accept.codes.map((code) => (
                <li key={code} className="text-sm text-foreground" data-crowdpool-accept-code={code}>
                  {w.acceptCode(code, { valueHave: sl.valueMinor, valueFloor: accept.floors.valueMinor, cashHave: sl.cashMinor, cashFloor: accept.floors.cashMinor })}
                </li>
              ))}
            </ul>
            <p className={HINT}>
              {t({ message: `Still to gather: ${w.money(floorGap(sl.valueMinor, accept.floors.valueMinor))} of value and ${w.money(floorGap(sl.cashMinor, accept.floors.cashMinor))} of cash.`, context: "the Store, Crowdpool: the gaps to the floors" })}
            </p>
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
        board.settings.categories.map((c) => (
          <div key={c.id} className={`${CARD} space-y-3`} data-crowdpool-board-category={c.id}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="font-semibold text-foreground">{c.label}</h4>
              <span className={HINT}>{t({ message: plural(fig.lots.filter((l) => l.lot.categoryId === c.id).length, { one: `${sl.placesByCategory[c.id] ?? 0} shortlisted of # lot`, other: `${sl.placesByCategory[c.id] ?? 0} shortlisted of # lots` }), context: "the Store, Crowdpool: a category's places on the shortlist" })}</span>
            </div>
            <ul className="space-y-2">
              {fig.lots
                .filter((l) => l.lot.categoryId === c.id)
                .map((l) => {
                  const holder = board.offers.find((o) => o.place.kind === "lot" && o.place.assignedLotId === l.lot.id && ["shortlisted", "accepted", "confirmed", "delivering", "complete"].includes(o.state));
                  return (
                    <li key={l.lot.id} className="space-y-1" data-crowdpool-board-lot={l.lot.id}>
                      <p className="text-sm text-foreground">
                        <span className="font-semibold">{l.lot.label}</span>
                        {l.minimumMinor !== null ? ` · ${w.money(l.minimumMinor)}` : ""}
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
          </div>
        ))
      ) : (
        <p className="text-sm text-foreground">{t({ message: `${sl.places} of ${fig.targets.places} places are shortlisted.`, context: "the Store, Crowdpool: places on the shortlist" })}</p>
      )}
      <p className={HINT}>{t({ message: "Each lot's queue is read by rank, then by the day the offer became complete when the village keeps that tie-break. The stewards assign the lot when they shortlist.", context: "the Store, Crowdpool: how a lot's queue is read" })}</p>
    </section>
  );
}

// ── Confirmations and the waitlist (R12) ────────────────────────────────────

export function ConfirmPart({ token, board, fig, w, reload }: PartProps) {
  const { t } = useLingui();
  const zone = board.campaign.timeZone;
  const waiting = board.offers.filter((o) => o.state === "accepted");
  const lapsed = board.offers.filter((o) => o.state === "lapsed");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const next = fig.waitlist[0] ?? null;
  const freeFor = (o: Offer): boolean => {
    if (o.place.kind === "lot") {
      const cat = o.place.categoryId;
      return fig.lots.some((l) => l.lot.categoryId === cat && l.held === "open");
    }
    if (o.place.kind === "seat") return fig.tally.shortlisted.places < fig.targets.places;
    return true;
  };
  const offer = async (id: string) => {
    setBusy(true);
    setSaid(null);
    const r = await offerPlace(token, id);
    setBusy(false);
    if (r.ok) {
      setSaid({ text: t({ message: "Done. The place was offered.", context: "the Store, Crowdpool: a place offered from the waitlist" }) });
      reload();
    } else setSaid({ text: r.message || t({ message: "The place was not offered. Nothing changed.", context: "the Store, Crowdpool: offering a place failed" }), alert: true });
  };
  return (
    <section className="space-y-6" aria-labelledby="cp-confirm-h" data-crowdpool-confirm="">
      <h3 id="cp-confirm-h" className="font-display text-xl text-card-foreground">{t({ message: "Confirmations", context: "the Store, Crowdpool: a section" })}</h3>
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
                        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void offer(id)} data-crowdpool-offer-place={id}>
                          {t({ message: "Offer them the place", context: "the Store, Crowdpool: a button" })}
                        </button>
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
