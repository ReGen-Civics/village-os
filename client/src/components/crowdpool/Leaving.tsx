/**
 * ONCE A CONFIRMED PERSON LEFT (K63): their last day, and what was counted of each role period that was running. On the maker's
 * offer page, and for somebody named on the offer, whose own period was counted too.
 *
 * The rule and the figures are the server's (`LeftOffer`), never worked out here. That what they delivered before keeps
 * what it earned is the state's own next line on the page (`offerStateWords`).
 */
import { useLingui } from "@lingui/react/macro";
import type { LeftOffer } from "@shared/crowdpool";
import { NOTE } from "@/components/journey/look";
import { moneyMinor, villageDay } from "./format";

export function LeftNote({ left, currency }: { left: LeftOffer; currency: string }) {
  const { t } = useLingui();
  return (
    <div className="mt-2 grid gap-1" data-left="">
      <p className={NOTE}>{t({ message: `Your last day was ${villageDay(left.lastDay)}.`, context: "crowdpool status: the person left after confirming, K63" })}</p>
      {left.running.map((p) => {
        const began = villageDay(p.startOn);
        // A period with no day worked in it has nothing to say.
        return p.paused || p.daysWorked > 0 ? (
          <p key={p.deliveryId} className={NOTE}>
            {p.paused
              ? t({ message: `Your role period that began on ${began} was paused, so no days in it are counted.`, context: "crowdpool status: a paused role period when the person left, K63" })
              : left.rule === "lost"
                ? t({ message: `Your role period that began on ${began} was left unfinished, and this campaign does not count an unfinished period.`, context: "crowdpool status: the part worked is not counted, K63" })
                : t({ message: `You worked ${p.daysWorked} of the ${p.daysInPeriod} days of the role period that began on ${began}. That part is counted: ${moneyMinor(p.countedMinor, currency)}.`, context: "crowdpool status: the part worked is counted, K63" })}
          </p>
        ) : null;
      })}
    </div>
  );
}
