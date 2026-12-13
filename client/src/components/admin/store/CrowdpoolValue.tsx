/**
 * THE CROWDPOOL ROOM: A PART'S VALUE (K18, "stewards value down, never up"). Each part a steward may value shows its
 * ceiling from the contract's `agreedValueCeiling`: what the person stated, or, where they stated nothing, the
 * campaign's largest place minimum with a second key from another steward. The room never offers a figure above the
 * ceiling, and ENGINE refuses one again (`VALUE_ABOVE_STATED`, `VALUE_OVER_CAP`). A proposed figure waits on the card
 * for someone other than its proposer, who agrees that same figure (`SECOND_KEY_SAME_PERSON` otherwise). Cash is
 * never agreed. Nobody values an offer while someone named on it is unverified (K16).
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_SECONDARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { Offer, OfferPart, OfferState } from "@shared/crowdpool/model";
import { agreedValueCeiling } from "@shared/crowdpool/value";
import { agreePart, type BoardRead } from "./CrowdpoolApi";
import { toMinor } from "./CrowdpoolSetup";
import type { CrowdpoolWords } from "./CrowdpoolWords";

type Said = { text: string; alert?: boolean } | null;

/** The states in which a steward still values a part: before the offer is accepted. */
const VALUED_IN: readonly OfferState[] = ["submitted", "shortlisted", "waitlisted"];

export function ValueAgreement({ token, board, w, reload, offer }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void; offer: Offer }) {
  const { t } = useLingui();
  if (!VALUED_IN.includes(offer.state)) return null;
  const parts = offer.parts.filter((p) => p.kind !== "cash" && agreedValueCeiling(p, board.settings).ceilingMinor !== null);
  if (parts.length === 0) return null;
  const facts = board.facts.find((f) => f.offerId === offer.id);
  const pendingAny = parts.some((p) => facts?.pending[p.id]);
  return (
    <details className="space-y-2" open={pendingAny || undefined} data-crowdpool-value-agreement={offer.id}>
      <summary className="cursor-pointer text-sm font-semibold text-foreground">{t({ message: "Agree a part's value", context: "the Store, Crowdpool: the value box's heading (K18)" })}</summary>
      <ul className="space-y-3">
        {parts.map((p) => (
          <li key={p.id}>
            <PartValueBox token={token} board={board} w={w} reload={reload} offer={offer} part={p} />
          </li>
        ))}
      </ul>
    </details>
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
  const fits = minor !== null && Number.isFinite(minor) && minor >= 0 && minor <= max;
  const kindWord = w.part[part.kind];

  const send = async (body: { valueMinor: number; secondKey?: true }) => {
    setBusy(true);
    setSaid(null);
    const r = await agreePart(token, offer.id, part.id, body);
    setBusy(false);
    if (r.ok) {
      setText("");
      setSaid({
        text: (r.body as { secondKeyNeeded?: unknown } | null)?.secondKeyNeeded === true
          ? t({ message: "Proposed. Someone other than you gives the second key.", context: "the Store, Crowdpool: a value proposed (K18)" })
          : t({ message: "Agreed.", context: "the Store, Crowdpool: a value agreed (K18)" }),
      });
      reload();
    } else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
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
              told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
              line={t({ message: "Agrees the proposed figure. Nobody is told.", context: "the Store, Crowdpool: the value's second key, one line (K18)" })}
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
            told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
            line={t({ message: "Sets the part's value. Nobody is told.", context: "the Store, Crowdpool: agreeing a value, one line (K18)" })}
          >
            <button type="button" className={BTN_SECONDARY} disabled={busy || !fits} onClick={() => fits && void send({ valueMinor: minor! })} data-crowdpool-part-value-press={part.id}>
              {ceiling.needsSecondKey ? t({ message: "Propose it", context: "the Store, Crowdpool: a button (K18)" }) : t({ message: "Agree it", context: "the Store, Crowdpool: a button (K18)" })}
            </button>
          </KitAct>
          {text.trim() !== "" && !fits ? (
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
