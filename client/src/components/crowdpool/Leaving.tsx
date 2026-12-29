/**
 * ONCE A CONFIRMED PERSON LEFT (K63, K65): their last day, what was counted of each role period that was running, and each
 * thing not done or with no arrival recorded, a sentence each. On the maker's offer page, and for somebody named on the
 * offer, whose own part was counted too (the server sends each reader their own, `leftFor`).
 *
 * `about` names a part, and whose it is when it is somebody else's: every sentence starts with it. The rule and the figures
 * are the server's (`LeftOffer`), never worked out here. That what they delivered before keeps what it earned is the
 * state's own next line on the page (`offerStateWords`).
 */
import { useLingui } from "@lingui/react/macro";
import type { LeftOffer } from "@shared/crowdpool";
import { NOTE } from "@/components/journey/look";
import { moneyMinor, villageDay } from "./format";

/**
 * What a page still lists: every delivery while the offer stands, and once its person left only what was confirmed (K65).
 * K66: never one the steward answered instead, a payment whose record had ended among them: the note above says it.
 */
export const keptRows = <D extends { id: string; confirmed: boolean }>(rows: readonly D[], left: LeftOffer | null | undefined): D[] =>
  rows.filter((d) => !left || (d.confirmed && !left.notDone.some((n) => n.deliveryId === d.id)));

/** The day a row opens with: its due day, or once its person left the day a payment or a thing arrived (K66), never a due day that will not come. */
export const rowDay = (d: { kind: string; dueOn: string; receivedOn?: string | null }, left: LeftOffer | null | undefined): string | null =>
  left && d.kind !== "role" ? villageDay(d.receivedOn) : (villageDay(d.dueOn) ?? d.dueOn);

export function LeftNote({ left, currency, about }: { left: LeftOffer; currency: string; about: (partId: string) => string }) {
  const { t } = useLingui();
  const said = [
    t({ message: `Your last day was ${villageDay(left.lastDay)}. What was still to come has ended.`, context: "crowdpool status: the person left after confirming, K65" }),
    ...left.running.map((p) => {
      const what = about(p.partId);
      const began = villageDay(p.startOn);
      return p.paused
        ? t({ message: `${what}: the period that began on ${began} was paused, so no days in it are counted.`, context: "crowdpool status: a paused role period when the person left, K65" })
        : p.daysWorked < 1
          ? "" // no day of it was worked, so there is nothing to say
          : left.rule === "lost"
            ? t({ message: `${what}: the period that began on ${began} was left unfinished, and this campaign does not count an unfinished period.`, context: "crowdpool status: the part worked is not counted, K65" })
            : t({ message: `${what}: ${p.daysWorked} of the ${p.daysInPeriod} days of the period that began on ${began} were worked. That part is counted: ${moneyMinor(p.countedMinor, currency)}.`, context: "crowdpool status: the part worked is counted, K65" });
    }),
    ...left.notDone.map((d) => {
      const what = about(d.partId);
      const due = villageDay(d.dueOn);
      return d.kind === "role"
        ? t({ message: `${what}, the period due ${due}: recorded as not done.`, context: "crowdpool status: a role period recorded as not done when the person left, K65" })
        : t({ message: `${what}, due ${due}: no arrival recorded.`, context: "crowdpool status: a payment or a thing with no arrival recorded when the person left, K66" });
    }),
  ];
  return (
    <div data-left="">
      {said.map((s, i) => s && <p key={i} className={`${NOTE} mt-2`}>{s}</p>)}
    </div>
  );
}
