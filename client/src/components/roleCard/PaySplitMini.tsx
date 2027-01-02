/**
 * THE PAY SPLIT, SMALL (the lead, 23 Nov 2026): on a closed role card, in place of the "Open paid role ·" line, the
 * card's pay mix as a thin stacked bar with a one-line legend, "60% cash · 40% Amora tokens · 0% Village Credits, not
 * in use yet". Cash and the contribution token draw a segment only above 0%. The credits share always shows (the lead,
 * the same day: it points to the future): at 0% it has no segment, an empty ring in the legend and the words "not in
 * use yet", as the opened card's tiles still show a 0% share.
 *
 * WITH A CEILING (the lead, 1 Dec 2026, layout A): each part above 0% names its amount in place of its percent ("$3,600
 * cash · $2,400 in Amora tokens", frontWords.ts `frontPay`); the bar keeps the same widths. Only a reader who already
 * receives the card's ceiling has one here; with none, the legend reads as before.
 *
 * The shares are the ones the opened card's "How compensation works" piece shows (`cardPay`: the card's own shape,
 * else the village's default), with the village's own token names (frontWords.ts `payMixParts`). Each part keeps one
 * colour wherever it is drawn: cash the real-money green, the contribution token gold, credits the sheet's accent.
 * By day the token takes the day's own gold (`dash-token`, 22 Dec 2026): `dash-gold` is the teal accent there, which
 * read as one colour with the cash green.
 * The bar is decoration; the legend carries the words a screen reader hears.
 */
import { useLingui } from "@lingui/react/macro";
import { CreditsWord } from "@/components/ContributionWord";
import type { ShareNames } from "@shared/contributionToken";
import type { PayShare } from "@shared/roleCardSections";
import { noMixWords, payMixParts, type FrontPay, type MixPart } from "./frontWords";

/** Each part's colour, as a class; a share the card names in its own words takes the next in turn. */
const PART_FILL: Record<Exclude<MixPart["part"], "named">, string> = { cash: "bg-dash-cash", equity: "bg-dash-token", credits: "bg-notice" };
const NAMED_FILLS = ["bg-dash-cash", "bg-dash-gold", "bg-notice", "bg-muted-foreground"];

export function fillOf(p: MixPart, i: number): string {
  return p.part === "named" ? NAMED_FILLS[i % NAMED_FILLS.length] : PART_FILL[p.part];
}

export default function PaySplitMini({ shape, names, pay = null, className = "" }: { shape: readonly PayShare[]; names: ShareNames; /** Each part's amount, when this reader receives the card's ceiling (frontWords.ts `frontPay`). */ pay?: FrontPay | null; className?: string }) {
  const { t, i18n } = useLingui();
  const parts = payMixParts(i18n, shape, names, { withCredits: true });
  if (parts.length === 0) {
    return (
      <p className={`text-sm text-card-foreground ${className}`} data-pay-split-mini="" data-pay-split-words="">
        {noMixWords(i18n)}
      </p>
    );
  }
  const total = parts.reduce((n, p) => n + p.pct, 0) || 1;
  const drawn = parts.filter((p) => p.pct > 0);
  return (
    <div className={`grid max-w-sm gap-1.5 ${className}`} data-pay-split-mini="" data-pay-amounts={pay ? "" : undefined}>
      <span className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        {drawn.map((p, i) => (
          <span key={`${p.part}-${i}`} className={`block h-full ${fillOf(p, parts.indexOf(p))}`} style={{ width: `${(p.pct / total) * 100}%` }} data-pay-segment={p.part} />
        ))}
      </span>
      {/* THE DOT NEVER ENDS OR STARTS A LINE, at any width or in any language: each share after the first opens with its
          middle dot in a gutter of its own, and the row hangs one gutter past the clipped edge, so the dot of a share
          that opens a line falls outside it and the shares still line up on the left. */}
      <div className="overflow-x-clip">
        <p className="-ml-4 flex flex-wrap items-center text-sm text-card-foreground" data-pay-split-words="">
          {parts.map((p, i) => (
            <span key={`${p.part}-${i}`} className="relative inline-flex items-center gap-1.5 pl-4" data-pay-share={p.part}>
              {i > 0 && (
                <span className="absolute left-0 w-4 text-center text-muted-foreground" aria-hidden="true" data-pay-dot="">
                  ·
                </span>
              )}
              {p.pct > 0 ? <span className={`size-2 shrink-0 rounded-full ${fillOf(p, i)}`} aria-hidden="true" /> : <span className="size-2 shrink-0 rounded-full border border-muted-foreground" aria-hidden="true" />}
              {p.pct > 0 ? (
                (pay?.amounts[i] ?? p.words)
              ) : (
                // A 0% credits share: said, quietly, with the credits token's tip, and that it is not in use yet.
                <span className="text-muted-foreground" data-pay-share-zero={p.part}>
                  <CreditsWord>{p.words}</CreditsWord>
                  {t({ message: ", not in use yet", context: "role card front: after a 0% credits share in the pay split" })}
                </span>
              )}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
