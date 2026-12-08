/**
 * WHAT A QUEST OR A ROLE PAYS, ON ITS CARD (0265, Rye 2026-10-21).
 *
 * Every token assigned to the work, by its live name, or "Inquire for payment
 * details" when nothing is known. The value leads, in the village's currency,
 * with the same value converted for the viewer beside it. The figures are the
 * server's (`pay` on `/api/quests` and on a role at the terms tier), worked out
 * by the function the consent and the settlement pay from, so this renders and
 * decides nothing.
 *
 * Voice and badges (Rye, 2026-10-30: each quest and role shows its full pay,
 * cash, tokens, Voice and badge, before you take it on): a Voice line is a
 * token line, named for what it is on the full block, and a badge that
 * multiplies one of the lines is named beside it, never folded into the figure.
 *
 * `pay` ABSENT draws nothing: an older server, or a role payload below the
 * terms tier, where a reader may not know what a role pays.
 */
import { andList } from "@/lib/andList";
import { Bloom, OfferingHands, SeedPod } from "@/components/sacred/living";
import { useLingui, Trans } from "@lingui/react/macro";
import type { WorkPay } from "@shared/workValue";
import {
  agreementCashWords,
  badgeWords,
  cashPayWords,
  lineWords,
  linesWords,
  payHeadline,
  shownValue,
  valuedAtZero,
  useDisplayRates,
  valueWords,
  voiceNames,
} from "@/lib/workPay";

export default function WorkPayBlock({
  pay,
  variant = "card",
}: {
  pay: WorkPay | null | undefined;
  /** `card` is the compact chip a board shows; `full` is the detail page's paragraph. */
  variant?: "card" | "full";
}) {
  const { t } = useLingui();
  const rates = useDisplayRates();
  if (!pay) return null;
  const headline = payHeadline(pay);
  const shown = shownValue(pay);
  const value = shown ? valueWords(shown, rates) : null;
  const cash = agreementCashWords(pay);
  const cashNote = !pay.cashPay && pay.cash?.note ? pay.cash.note : null;
  // 0285: the cash the work itself pays, which the village owes and records.
  const ownCash = cashPayWords(pay, rates);
  const every = pay.cadence === "cycle" ? ` ${t({ message: "each cycle", context: "work pay block, the pay comes every cycle" })}` : "";
  const paidLead = pay.cadence === "cycle"
    ? t({ message: "Paid each cycle as", context: "work pay block, the start of the pay line when it comes every cycle" })
    : t({ message: "Paid as", context: "work pay block, the start of the pay line" });
  const badges = pay.badges ?? [];
  const voices = voiceNames(pay);
  const voicesText = andList(voices);

  if (variant === "card") {
    // Valued at zero and paying nothing else: there is nothing to put on a chip.
    if (valuedAtZero(pay) && pay.lines.length === 0 && !ownCash && badges.length === 0) return null;
    if (headline === "inquire") {
      return (
        <span data-work-pay="inquire" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-muted-foreground font-medium">
          <Trans context="WorkPayBlock, span"><OfferingHands className="w-3.5 h-3.5" aria-hidden="true" />
          Inquire for payment details
        </Trans></span>
      );
    }
    return (
      <span data-work-pay={headline} className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary font-semibold">
        <SeedPod className="w-3.5 h-3.5" aria-hidden="true" />
        {value && (
          <span>
            {value.own}
            {value.converted && <span className="font-normal opacity-80"> ({value.converted})</span>}
          </span>
        )}
        {(pay.lines.length > 0 || ownCash) && (
          <span className={value ? "font-normal" : undefined}>
            {value ? `${t({ message: "paid as", context: "work pay block, chip: what the work pays, after its value" })} ` : ""}
            {[ownCash?.own, pay.lines.length > 0 ? linesWords(pay.lines) : null].filter(Boolean).join(", ")}
            {every}
          </span>
        )}
        {badges.length > 0 && (
          <span data-work-pay-badges="" className="inline-flex items-center gap-1 font-normal">
            <Bloom className="w-3.5 h-3.5" aria-hidden="true" />
            {badges.map(badgeWords).join(", ")}
          </span>
        )}
      </span>
    );
  }

  return (
    <div data-work-pay={headline} className="space-y-1.5 text-sm">
      {headline === "inquire" ? (
        <p className="text-muted-foreground">
          <Trans context="WorkPayBlock, p"><OfferingHands className="inline w-4 h-4 mr-1 align-text-bottom" aria-hidden="true" />
          Inquire for payment details. A steward has not set what this pays yet.
        </Trans></p>
      ) : (
        <>
          {value ? (
            <p className="font-semibold text-foreground">
              <Trans context="work pay block, the value of the work, lead of the full line">Worth</Trans> {value.own}
              {value.converted && <span className="font-normal text-muted-foreground"> ({value.converted})</span>}
            </p>
          ) : cash ? (
            // The role states its cash, so the card leads with that and does not open on "no value": the cash line below is the pay.
            <p className="font-semibold text-foreground">
              {t({ message: `${cash} in cash, per the role agreement.`, context: "work pay cash line" })}
            </p>
          ) : valuedAtZero(pay) ? null : (
            <p className="text-muted-foreground"><Trans context="WorkPayBlock, p">No value set yet. Inquire for the full payment details.</Trans></p>
          )}
          {pay.lines.length > 0 || ownCash ? (
            <p className="text-foreground">
              {paidLead}{" "}
              {ownCash && (
                <span className="font-semibold">
                  {ownCash.own}
                  {ownCash.converted && <span className="font-normal text-muted-foreground"> ({ownCash.converted})</span>}
                </span>
              )}
              {pay.lines.map((l, i) => (
                <span key={l.token}>
                  {(i > 0 || ownCash) && ", "}
                  <span className="font-semibold">{lineWords(l)}</span>
                </span>
              ))}
              .
            </p>
          ) : (
            value && <p className="text-muted-foreground"><Trans context="WorkPayBlock, p">Paid in no tokens on this platform. Inquire for payment details.</Trans></p>
          )}
          {ownCash && (
            <p className="text-xs text-muted-foreground"><Trans context="WorkPayBlock, p">The village pays the cash itself, and keeps a record of what it owes you on your profile.</Trans></p>
          )}
          {pay.source === "standard" && pay.lines.length > 0 && (
            <p className="text-xs text-muted-foreground"><Trans context="WorkPayBlock, p">These are the village&apos;s standard amounts.</Trans></p>
          )}
          {cash && value && <p className="text-foreground"><Trans context="WorkPayBlock, p">Plus {cash} in cash, per the role agreement.</Trans></p>}
          {cashNote && <p data-work-pay-note="" className="text-sm text-muted-foreground">{cashNote}</p>}
          {pay.lines.filter((l) => l.meaning).map((l) => (
            <p key={`meaning:${l.token}`} data-work-pay-meaning="" className="text-xs text-muted-foreground">
              {l.name}: {l.meaning}
            </p>
          ))}
          {voices.length > 0 && (
            <p data-work-pay-voice="" className="text-xs text-muted-foreground">
              <Trans context="WorkPayBlock, p">{voicesText} is your say in the village&apos;s decisions.
            </Trans></p>
          )}
          {badges.length > 0 && (
            <ul data-work-pay-badges="" className="space-y-0.5">
              {badges.map((b) => (
                <li key={`${b.badge}:${b.token}`} className="text-foreground">
                  <Bloom className="inline w-4 h-4 mr-1 align-text-bottom text-primary" aria-hidden="true" />
                  {badgeWords(b)}.
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
