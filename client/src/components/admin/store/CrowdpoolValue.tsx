/**
 * THE CROWDPOOL ROOM: A PART'S VALUE (K18, "stewards value down, never up"). Each part a steward may value shows its
 * ceiling from the contract's `agreedValueCeiling`: what the person stated, or, where they stated nothing, the
 * campaign's largest place minimum with a second key from another steward. The room never offers a figure above the
 * ceiling, and ENGINE refuses one again (`VALUE_ABOVE_STATED`, `VALUE_OVER_CAP`). A proposed figure waits on the card
 * for someone other than its proposer, who agrees that same figure (`SECOND_KEY_SAME_PERSON` otherwise). Cash is
 * never agreed. Nobody values an offer while someone named on it is unverified (K16).
 *
 * K35. Before the person confirms, a value a steward changes emails them (ENGINE's `offer-value-changed`, FLOW's
 * letter), and a yes they give on the offer as they read it before is refused (`OFFER_CHANGED`) until they read it
 * again; each press says so where it applies. An add-on's answer moves the value version too, so it refuses a stale
 * yes the same way; it emits ENGINE's `add-on-answered`, and FLOW emails the person the answer in every state. An
 * add-on (a part added after acceptance, research REC-18) is valued here like any part and then answered: it is
 * accepted only once its value is agreed (`VALUE_NOT_AGREED`), read as the contract reads it once accepted, so
 * nothing is locked unvalued. Cash counts at face and a role priced by its card is priced, so neither waits.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_SECONDARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { Offer, OfferPart, OfferState, ValueTable } from "@shared/crowdpool/model";
import type { RefusalCode } from "@shared/crowdpool/checks";
import { inTier } from "@shared/crowdpool/states";
import { agreedValueCeiling, needsValuation, partCounts, partValue } from "@shared/crowdpool/value";
import { agreePart, markOf, type BoardRead, type Pressed } from "./CrowdpoolApi";
import { toMinor } from "./CrowdpoolSetup";
import type { CrowdpoolWords } from "./CrowdpoolWords";

type Said = { text: string; alert?: boolean } | null;

/** The states in which a steward still values a part: before the offer is accepted. */
const VALUED_IN: readonly OfferState[] = ["submitted", "shortlisted", "waitlisted"];
/** The states an add-on is added and answered in: after acceptance, while the offer runs (REC-18). */
const ADD_ON_IN: readonly OfferState[] = ["accepted", "confirmed", "delivering"];

/** K35 a: whether the person's yes is still to come, so a changed value emails them and refuses a stale yes. PURE. */
export const beforeConfirm = (state: OfferState): boolean => !inTier(state, "confirmed");

/**
 * K35 b: whether a pending add-on still awaits a steward's valuation, read as the contract reads it once accepted
 * (`needsValuation` on the offer with this add-on counted), since a pending add-on counts toward nothing and the
 * contract sets it aside. PURE.
 */
export function addOnAwaitsValuation(offer: Pick<Offer, "parts" | "heldUnits">, partId: string, settings: BoardRead["settings"], table: ValueTable): boolean {
  const withIt = { ...offer, parts: offer.parts.map((p) => (p.id === partId ? { ...p, addOn: "accepted" as const } : p)) };
  return needsValuation(withIt, settings, table).includes(partId);
}

export function ValueAgreement({ token, board, w, reload, offer }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void; offer: Offer }) {
  const { t } = useLingui();
  const beforeAcceptance = VALUED_IN.includes(offer.state);
  if (!beforeAcceptance && !ADD_ON_IN.includes(offer.state)) return null;
  // K36 b (the coordinator, ratified 14 Dec 2026): a race at offer-place or accept can leave an accepted offer with a
  // counted part unvalued, and its person's yes is refused VALUE_NOT_AGREED until a steward values it. Its box is here.
  const awaiting = offer.state === "accepted" ? needsValuation(offer, board.settings, board.table) : [];
  // Before acceptance every part a steward may value; after it, an add-on still waiting for its answer, and a counted
  // part an accepted offer still awaits a value for.
  const parts = offer.parts.filter((p) => p.kind !== "cash" && (beforeAcceptance || p.addOn === "pending" || awaiting.includes(p.id)) && agreedValueCeiling(p, board.settings).ceilingMinor !== null);
  const addOns = offer.parts.filter((p) => p.addOn === "pending");
  if (parts.length === 0 && addOns.length === 0) return null;
  const facts = board.facts.find((f) => f.offerId === offer.id);
  const pendingAny = parts.some((p) => facts?.pending[p.id]);
  return (
    <>
      {parts.length > 0 ? (
        <details className="space-y-2" open={pendingAny || awaiting.length > 0 || undefined} data-crowdpool-value-agreement={offer.id}>
          <summary className="cursor-pointer text-sm font-semibold text-foreground">{t({ message: "Agree a part's value", context: "the Store, Crowdpool: the value box's heading (K18)" })}</summary>
          <ul className="space-y-3">
            {parts.map((p) => (
              <li key={p.id} className="space-y-1">
                {awaiting.includes(p.id) ? (
                  <p className="text-sm text-foreground" data-crowdpool-value-awaits-after-accept={p.id}>
                    {t({ message: "Accepted with no agreed value on this part. The person's yes waits until a steward agrees it.", context: "the Store, Crowdpool: a counted part left unvalued on an accepted offer (K36 b)" })}
                  </p>
                ) : null}
                <PartValueBox token={token} board={board} w={w} reload={reload} offer={offer} part={p} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {addOns.length > 0 ? (
        <ul className="space-y-3" data-crowdpool-addons={offer.id}>
          {addOns.map((p) => (
            <li key={p.id}>
              <AddOnAnswer token={token} board={board} w={w} reload={reload} offer={offer} part={p} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/**
 * K35 b: one pending add-on's answer. Accept waits, shut, while its value awaits a steward; ENGINE refuses it again
 * with `VALUE_NOT_AGREED`. Decline needs no value: a declined add-on counts toward nothing.
 */
function AddOnAnswer({ token, board, w, reload, offer, part }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void; offer: Offer; part: OfferPart }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const facts = board.facts.find((f) => f.offerId === offer.id);
  const unverified = (facts?.unverified.length ?? 0) > 0;
  const awaits = addOnAwaitsValuation(offer, part.id, board.settings, board.table);
  // K41 a: an add-on may be valued 0 while it waits, and is never accepted at 0: Accept waits for a figure above 0.
  const valuedZero = !awaits && partValue(part, board.settings, board.table).valueMinor === 0;
  const kindWord = w.part[part.kind];
  // K35: an answer moves the offer's value version, so before the confirm a yes on the offer as read before is refused.
  // It emits ENGINE's `add-on-answered` (never `offer-value-changed`), and FLOW emails the person the answer in every
  // state (`5eae769b`), once per answer.
  const staleYes = beforeConfirm(offer.state);

  /** A refused answer in the room's words: the add-on's own `VALUE_NOT_AGREED`, the offer's check by its codes, or the shared table. */
  const refused = (r: Extract<Pressed<unknown>, { ok: false }>): string => {
    if (r.code === "VALUE_NOT_AGREED") return t({ message: "The add-on was not accepted: its value is still to be agreed. Agree its value above first. An add-on is accepted only once its value is agreed, so nothing is ever locked unvalued.", context: "the Store, Crowdpool: accepting an add-on refused until its value is agreed (K35)" });
    const codes = Array.isArray(r.extra.codes) ? r.extra.codes.filter((c): c is RefusalCode => typeof c === "string" && c in w.refusal) : [];
    if (r.code === "OFFER_REFUSED" && codes.length > 0) {
      const why = w.listOf(Array.from(new Set(codes)).map((c) => w.refusal[c]));
      return t({ message: `The offer would not pass with this add-on, so it was not accepted: ${why}`, context: "the Store, Crowdpool: accepting an add-on refused by the offer's check" });
    }
    return w.pressRefused(r.code, r.message);
  };

  const answer = async (addOn: "accepted" | "declined") => {
    setBusy(true);
    setSaid(null);
    const r = await agreePart(token, offer.id, part.id, { addOn, basedOn: facts?.mark ?? undefined });
    setBusy(false);
    if (r.ok) {
      setSaid({
        text: addOn === "accepted"
          ? t({ message: "Accepted. It counts toward the offer from now on.", context: "the Store, Crowdpool: an add-on accepted" })
          : t({ message: "Declined. It counts toward nothing.", context: "the Store, Crowdpool: an add-on declined" }),
      });
      reload();
    } else {
      setSaid({ text: refused(r), alert: true });
      // K55 point 3: the offer changed since this page showed it: it is read again.
      if (r.code === "OFFER_CHANGED") reload();
    }
  };

  const told = t({ message: "The person who made the offer is emailed the answer.", context: "the Store, Crowdpool: who an add-on's answer tells (K35)" });

  return (
    <div className="space-y-2" data-crowdpool-addon={part.id} data-awaits={awaits ? "yes" : "no"}>
      <p className="text-sm text-foreground">
        {t({ message: `${kindWord}: an add-on, waiting for a steward's answer. It counts toward the offer once accepted, and toward nothing if declined.`, context: "the Store, Crowdpool: a pending add-on (REC-18)" })}
      </p>
      {valuedZero ? (
        <p className={HINT} data-crowdpool-addon-zero={part.id}>
          {t({ message: "Its value is 0, so it is not accepted. Agree a figure above 0 first, or decline it.", context: "the Store, Crowdpool: an add-on valued 0 is never accepted (K41 a)" })}
        </p>
      ) : null}
      {awaits ? (
        <p className={HINT} data-crowdpool-addon-awaits={part.id}>
          {t({ message: "Agree its value first. An add-on is accepted only once its value is agreed.", context: "the Store, Crowdpool: an add-on awaiting valuation (K35)" })}
        </p>
      ) : null}
      {unverified ? (
        <p className={HINT}>{t({ message: "Answered once everyone named on the offer has confirmed their address.", context: "the Store, Crowdpool: an add-on waiting on a holder (K16)" })}</p>
      ) : (
        <div className="flex flex-wrap items-start gap-2">
          <KitAct
            kind="everyday"
            does={staleYes
              ? t({ message: "Accepts the add-on at its agreed value. It counts toward the offer from now on, so a yes the person gives on the offer as they read it before is refused, and they read it again.", context: "the Store, Crowdpool: what accepting an add-on does before the confirm (K35)" })
              : t({ message: "Accepts the add-on at its agreed value. It counts toward the offer from now on.", context: "the Store, Crowdpool: what accepting an add-on does (K35)" })}
            told={told}
            line={t({ message: "Accepts the add-on. The person is emailed.", context: "the Store, Crowdpool: accepting an add-on, one line (K35)" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy || awaits || valuedZero} onClick={() => void answer("accepted")} data-crowdpool-addon-press="accepted">
              {t({ message: "Accept the add-on", context: "the Store, Crowdpool: a button (REC-18)" })}
            </button>
          </KitAct>
          <KitAct
            kind="everyday"
            does={staleYes
              ? t({ message: "Declines the add-on. It counts toward nothing and the rest of the offer stands as it is, so a yes the person gives on the offer as they read it before is refused, and they read it again.", context: "the Store, Crowdpool: what declining an add-on does before the confirm (K35)" })
              : t({ message: "Declines the add-on. It counts toward nothing, and the rest of the offer stands as it is.", context: "the Store, Crowdpool: what declining an add-on does" })}
            told={told}
            line={t({ message: "Declines the add-on. The person is emailed.", context: "the Store, Crowdpool: declining an add-on, one line (K35)" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void answer("declined")} data-crowdpool-addon-press="declined">
              {t({ message: "Decline the add-on", context: "the Store, Crowdpool: a button (REC-18)" })}
            </button>
          </KitAct>
        </div>
      )}
      {said ? (
        <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
          {said.text}
        </p>
      ) : null}
    </div>
  );
}

function PartValueBox({ token, board, w, reload, offer, part }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void; offer: Offer; part: OfferPart }) {
  const { t } = useLingui();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const ceiling = agreedValueCeiling(part, board.settings);
  const facts = board.facts.find((f) => f.offerId === offer.id);
  const unverified = (facts?.unverified.length ?? 0) > 0;
  const pending = facts?.pending[part.id] ?? null;
  const you = board.you.id;
  const max = ceiling.ceilingMinor!;
  const minor = toMinor(text, board.settings.currency);
  // K41 a (the coordinator, 14 Dec 2026; K39 d before it): nothing that counts is worth 0, in any state. A part that
  // counts (a core part, or an accepted add-on) is never agreed at 0, so the box holds 0 back before the press; a waiting
  // add-on may still be valued 0, and a part worth nothing is declined or taken out instead.
  const zeroRefused = partCounts(part) && minor === 0;
  const fits = minor !== null && Number.isFinite(minor) && minor >= 0 && minor <= max && !zeroRefused;
  const kindWord = w.part[part.kind];
  // K35 a: before the confirm, a value that changes (agreed, or a second key landing a proposed one) emails the person.
  // A proposal alone changes nothing counted until its second key, so it tells nobody.
  const letter = beforeConfirm(offer.state);
  const letterTold = t({ message: "The person is emailed that a value on their offer changed. A yes they give on the offer as they read it before is refused, and they read it again.", context: "the Store, Crowdpool: who a value press before the confirm tells (K35)" });

  const send = async (body: { valueMinor: number; secondKey?: true }) => {
    setBusy(true);
    setSaid(null);
    const r = await agreePart(token, offer.id, part.id, { ...body, basedOn: markOf(board, offer.id) });
    setBusy(false);
    if (r.ok) {
      setText("");
      setSaid({
        text: (r.body as { secondKeyNeeded?: unknown } | null)?.secondKeyNeeded === true
          ? t({ message: "Proposed. Someone other than you gives the second key.", context: "the Store, Crowdpool: a value proposed (K18)" })
          : t({ message: "Agreed.", context: "the Store, Crowdpool: a value agreed (K18)" }),
      });
      reload();
    } else {
      setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
      // K55 point 3: read again; the figure typed stays.
      if (r.code === "OFFER_CHANGED") reload();
    }
  };

  return (
    <div className="space-y-2" data-crowdpool-part-value={part.id} data-ceiling={max} data-second-key={ceiling.needsSecondKey ? "yes" : "no"}>
      <p className="text-sm text-foreground">
        {ceiling.needsSecondKey
          ? t({ message: `${kindWord}: the person stated no figure. A steward may propose up to ${w.money(max)}, the campaign's largest place minimum, and another steward's second key agrees it.`, context: "the Store, Crowdpool: a part's ceiling with no stated figure (K18)" })
          : t({ message: `${kindWord}: a steward may agree up to ${w.money(max)}, what the person stated. To go higher, the person edits their own offer.`, context: "the Store, Crowdpool: a part's ceiling (K18)" })}
      </p>
      {pending ? (
        pending.by !== null && pending.by === you ? (
          <p className={HINT} data-crowdpool-part-value-pending="yours">
            {t({ message: `You proposed ${w.money(pending.valueMinor)}. Someone other than you gives the second key.`, context: "the Store, Crowdpool: your own proposed value (K18)" })}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2" data-crowdpool-part-value-pending="other">
            <p className="text-sm text-foreground">{t({ message: `Another steward proposed ${w.money(pending.valueMinor)}.`, context: "the Store, Crowdpool: a value waiting for a second key (K18)" })}</p>
            <KitAct
              kind="everyday"
              does={t({ message: "Agrees the proposed figure as the second key. It counts toward the offer from now on.", context: "the Store, Crowdpool: what the value's second key does (K18)" })}
              told={letter ? letterTold : t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
              line={letter
                ? t({ message: "Agrees the proposed figure. The person is emailed.", context: "the Store, Crowdpool: the value's second key, one line (K35)" })
                : t({ message: "Agrees the proposed figure. Nobody is told.", context: "the Store, Crowdpool: the value's second key, one line (K18)" })}
            >
              <button type="button" className={BTN_SECONDARY} disabled={busy || unverified} onClick={() => void send({ valueMinor: pending.valueMinor, secondKey: true })} data-crowdpool-part-value-second-key={part.id}>
                {t({ message: `Give the second key for ${w.money(pending.valueMinor)}`, context: "the Store, Crowdpool: a button (K18)" })}
              </button>
            </KitAct>
          </div>
        )
      ) : null}
      {unverified ? (
        <p className={HINT}>{t({ message: "Valued once everyone named on the offer has confirmed their address.", context: "the Store, Crowdpool: a value waiting on a holder (K16)" })}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block min-w-40 space-y-1">
            <span className={LABEL}>{t({ message: `Its value, in ${board.settings.currency}`, context: "the Store, Crowdpool: the value box (K18)" })}</span>
            <input className={FIELD} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} data-crowdpool-part-value-input={part.id} />
          </label>
          <KitAct
            kind="everyday"
            does={
              ceiling.needsSecondKey
                ? t({ message: "Proposes this figure for the part. It counts once another steward gives the second key.", context: "the Store, Crowdpool: what proposing a value does (K18)" })
                : t({ message: "Agrees this figure for the part, at or under what the person stated. It counts toward the offer from now on.", context: "the Store, Crowdpool: what agreeing a value does (K18)" })
            }
            told={letter && !ceiling.needsSecondKey ? letterTold : t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
            line={letter && !ceiling.needsSecondKey
              ? t({ message: "Sets the part's value. The person is emailed.", context: "the Store, Crowdpool: agreeing a value, one line (K35)" })
              : t({ message: "Sets the part's value. Nobody is told.", context: "the Store, Crowdpool: agreeing a value, one line (K18)" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy || !fits} onClick={() => fits && void send({ valueMinor: minor! })} data-crowdpool-part-value-press={part.id}>
              {ceiling.needsSecondKey ? t({ message: "Propose it", context: "the Store, Crowdpool: a button (K18)" }) : t({ message: "Agree it", context: "the Store, Crowdpool: a button (K18)" })}
            </button>
          </KitAct>
          {zeroRefused ? (
            <p className="w-full text-sm text-destructive" role="alert" data-crowdpool-part-value-zero={part.id}>
              {t({ message: "Above 0: a part that counts is never valued at 0. If it is worth nothing, the person takes it out of the offer.", context: "the Store, Crowdpool: 0 on a part that counts, in any state (K41 a)" })}
            </p>
          ) : text.trim() !== "" && !fits ? (
            <p className="w-full text-sm text-destructive" role="alert" data-crowdpool-part-value-over={part.id}>
              {t({ message: `Up to ${w.money(max)}, in whole digits.`, context: "the Store, Crowdpool: a value above its ceiling (K18)" })}
            </p>
          ) : null}
        </div>
      )}
      {said ? (
        <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
          {said.text}
        </p>
      ) : null}
    </div>
  );
}
