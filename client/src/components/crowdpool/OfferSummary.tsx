/**
 * ONE OFFER, SUMMED UP (research REC-24): the place and its ranked lots, each part with its value, the total against
 * the minimum, the delivery plan with any proposed cash dates, and the one withdrawal rule. The builder shows it
 * above Send, and the status page shows the same component, so what a person sent and what they read back match.
 *
 * Every figure: `partValue`, `checkOffer` (contract). The values are the contract's; a part nobody can price yet
 * says so in words and never shows as a zero.
 */
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { checkOffer, isCountedKind, lotMinimumMinor, nameVerdict, needsValuation, partValue, type CampaignSettings, type OfferPart, type ValueTable } from "@shared/crowdpool";
import MicInput from "@/components/form/MicInput";
import { EYEBROW, FIELD, HINT, LABEL, NOTE, QUIET } from "@/components/journey/look";
import type { OfferDraft } from "./api";
import { moneyMinor, moneyNeeded, villageDay } from "./format";
import { MAKER_REF, asContractOffer, roleUnchosen } from "./offerDraft";
import { NAME_REFUSAL_WORDS, partKindWord, rankWord, withdrawRule } from "./words";

export function partTitle(i18n: Parameters<typeof partKindWord>[0], part: OfferPart, roleTitles: Record<string, string>): string {
  if (part.kind === "role") return roleTitles[part.roleId] ?? partKindWord(i18n, "role");
  if (part.kind === "cash") return partKindWord(i18n, "cash");
  const words = part.unit.trim();
  if (words === "") return partKindWord(i18n, part.kind);
  return isCountedKind(part.kind) ? `${partKindWord(i18n, part.kind)}: ${part.quantity} ${words}` : `${partKindWord(i18n, part.kind)}: ${words}`;
}

export default function OfferSummary({
  draft,
  settings,
  table,
  roleTitles,
  showRule = true,
  hiddenRoleIds = [],
  check: given,
  asOf = null,
}: {
  draft: Pick<OfferDraft, "seatKind" | "holders" | "place" | "parts" | "holderLabels" | "heldUnits" | "holderVerified">;
  settings: CampaignSettings;
  table: ValueTable;
  roleTitles: Record<string, string>;
  showRule?: boolean;
  /** Roles whose band this reader may not read: valued by the server, shown with no figure. */
  hiddenRoleIds?: readonly string[];
  /** The check to read the total from, when the page has a better one than this draft's own (the server's). */
  check?: ReturnType<typeof checkOffer>;
  /** The village's today for `checkOffer` (v1.2.2). The summary reads only the total and the minimum, which it does not move. */
  asOf?: string | null;
}) {
  const { t, i18n } = useLingui();
  const cur = settings.currency;
  const check = given ?? checkOffer(asContractOffer(draft), settings, table, asOf ?? undefined);
  // K19: the parts still awaiting a steward's valuation, as the contract lists them.
  const awaiting = new Set(needsValuation(draft, settings, table));
  const hidden = (p: OfferPart) => p.kind === "role" && hiddenRoleIds.includes(p.roleId);
  const anyHidden = draft.parts.some(hidden);
  const place = draft.place;
  const category = place.kind === "lot" ? settings.categories.find((c) => c.id === place.categoryId) ?? null : null;
  const holderName = (ref: string) => draft.holderLabels[ref] || (ref === MAKER_REF ? t({ message: "You", context: "crowdpool offer: the maker, in a household's list" }) : ref);
  return (
    <div className="grid gap-4" data-offer-summary="">
      <div>
        <p className={EYEBROW}>{t({ message: "Your place", context: "crowdpool summary: the place" })}</p>
        {place.kind === "lot" && (
          <>
            <p className="mt-1 text-foreground" data-summary-category="">
              {category
                ? t({ message: `${category.label}, minimum ${moneyNeeded(category.minimumMinor, cur)}`, context: "crowdpool summary: the lot category and its minimum" })
                : t({ message: "No category chosen yet", context: "crowdpool summary: no category" })}
            </p>
            {place.preferredLotIds.length > 0 && (
              <ol className="mt-1 grid gap-1" data-summary-lots="">
                {place.preferredLotIds.map((id, i) => {
                  const lot = settings.lots.find((l) => l.id === id);
                  const own = lot && lot.minimumMinor !== null ? lotMinimumMinor(lot, settings.categories) : null;
                  return (
                    <li key={id} className={HINT} data-summary-lot={id}>
                      {rankWord(i18n, i + 1)}: {lot?.label ?? id}
                      {own !== null && `, ${t({ message: `its own minimum ${moneyNeeded(own, cur)}`, context: "crowdpool summary: a lot priced apart" })}`}
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
        {place.kind === "seat" && <p className="mt-1 text-foreground">{t({ message: `One place in the village, minimum ${moneyNeeded(settings.valuePerSeatMinor, cur)}`, context: "crowdpool summary: a place by places" })}</p>}
        {place.kind === "none" && <p className="mt-1 text-foreground">{t({ message: "No place: you are a partner bringing what you can", context: "crowdpool summary: a partner taking no place, clarify Q15" })}</p>}
      </div>

      <div>
        <p className={EYEBROW}>{t({ message: "What you bring", context: "crowdpool summary: the parts" })}</p>
        {draft.parts.length === 0 ? (
          <p className={`${HINT} mt-1`}>{t({ message: "Nothing yet", context: "crowdpool summary: no parts" })}</p>
        ) : (
          <ul className="mt-1 grid gap-1">
            {draft.parts.map((p) => {
              const v = partValue(p, settings, table);
              const shown = roleUnchosen(p) ? "unchosen" : hidden(p) ? "hidden" : v.valueMinor === null ? "unpriced" : v.valueMinor;
              return (
                <li key={p.id} className={`${QUIET} grid gap-1`} data-summary-part={p.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {partTitle(i18n, p, roleTitles)}
                      {p.holderRef && draft.holders.length > 1 && ` (${holderName(p.holderRef)})`}
                    </span>
                    <span className="text-foreground" data-summary-part-value={shown}>
                      {shown === "unchosen"
                        ? t({ message: "Choose a role to see what it counts toward your place.", context: "crowdpool builder: a role part with no role chosen yet, walk W30" })
                        : shown === "hidden"
                        ? t({ message: "Valued by the village", context: "crowdpool summary: a role whose band this reader may not read" })
                        : v.valueMinor === null
                          ? awaiting.has(p.id)
                            ? t({ message: "Awaiting a steward's valuation", context: "crowdpool summary: a part with no figure until a steward values it, K19" })
                            : t({ message: "Not counted until it is fixed", context: "crowdpool summary: a part with a malformed amount or above the cap" })
                          : moneyMinor(v.valueMinor, cur)}
                    </span>
                  </div>
                  {shown !== "hidden" && shown !== "unchosen" && v.valueMinor !== null && awaiting.has(p.id) && (
                    <p className={HINT} data-summary-awaiting="">
                      {t({ message: "The value you gave, awaiting a steward's valuation", context: "crowdpool summary: a stated value until a steward values it, K19" })}
                    </p>
                  )}
                  <p className={HINT}>
                    {p.kind === "role"
                      ? t({ message: `${p.commitmentPct}% for ${plural(p.years, { one: "# year", other: "# years" })}`, context: "crowdpool summary: a role's commitment and years" })
                      : t({ message: `Delivered within ${plural(p.years, { one: "# year", other: "# years" })}`, context: "crowdpool summary: when a part is delivered" })}
                    {p.kind !== "role" && p.kind !== "cash" && isCountedKind(p.kind) && ` · ${p.mode === "lend" ? t({ message: "lent", context: "crowdpool summary: goods lent" }) : t({ message: "given", context: "crowdpool summary: goods given" })}`}
                  </p>
                  {p.kind === "cash" && p.instalments && p.instalments.length > 0 && (
                    <ul className="grid gap-0.5" data-summary-instalments="">
                      {p.instalments.map((i, n) => (
                        <li key={n} className={HINT}>
                          {villageDay(i.dueOn) ?? i.dueOn}: {moneyMinor(i.amountMinor, cur)}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-border bg-muted px-4 py-3" data-summary-total="">
        <span className="font-semibold text-foreground">{t({ message: "Total", context: "crowdpool summary: the offer's total" })}</span>
        <span className="font-display text-xl text-notice">
          {anyHidden
            ? place.kind === "none"
              ? t({ message: "Worked out by the village", context: "crowdpool summary: a total with a hidden role band" })
              : t({ message: `Worked out by the village, against a minimum of ${moneyNeeded(check.needValueMinor, cur)}`, context: "crowdpool summary: a total with a hidden role band, against the minimum" })
            : place.kind === "none"
              ? moneyMinor(check.valueMinor, cur)
              : t({ message: `${moneyMinor(check.valueMinor, cur)} against a minimum of ${moneyNeeded(check.needValueMinor, cur)}`, context: "crowdpool summary: total against the minimum" })}
        </span>
      </div>

      {showRule && <p className={NOTE} data-withdraw-rule="">{withdrawRule(i18n)}</p>}
    </div>
  );
}

/**
 * The name to show on the public list (R15), with the contract's own name rule (`nameVerdict`, v1.2.9): when it
 * refuses a name the field says why, in the sentence for the contract's reason (hidden characters, a contact detail,
 * a word in two alphabets); when it would publish a different form (control characters out, cut to the longest a name
 * may be) the field shows that form. A blank name says nothing. The builder and the status page share it.
 */
export function NameField({ id, value, onChange, className = "" }: { id: string; value: string; onChange: (v: string) => void; className?: string }) {
  const { t, i18n } = useLingui();
  const typed = value.trim();
  const verdict = typed === "" ? null : nameVerdict(value);
  const shown = verdict && verdict.ok ? verdict.name : null;
  const reason = verdict && !verdict.ok && verdict.reason !== "EMPTY" ? verdict.reason : null;
  const refused = reason !== null;
  const cleaned = shown !== null && shown !== typed;
  return (
    <div className={`grid gap-1 ${className}`} data-display-name="">
      <label htmlFor={id} className={LABEL}>{t({ message: "The name to show", context: "crowdpool builder: the public name, R15" })}</label>
      <MicInput id={id} className={FIELD} maxLength={60} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={refused || undefined} aria-describedby={refused || cleaned ? `${id}-why` : undefined} />
      {refused && (
        <p id={`${id}-why`} className={HINT} data-name-refused={reason}>
          {i18n._(NAME_REFUSAL_WORDS[reason])}
        </p>
      )}
      {cleaned && (
        <p id={`${id}-why`} className={HINT} data-name-shown="">
          {t({ message: `It will be shown as: ${shown}`, context: "crowdpool: the public name as the name rule will publish it, v1.2.5" })}
        </p>
      )}
    </div>
  );
}
