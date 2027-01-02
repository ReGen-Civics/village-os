/**
 * THE CAMPAIGN PAGE'S PIECES (MEMBER-1): the ask in one panel, the public tallies, the lot table by category, the
 * cash line with its worked example, and what each need still lacks.
 *
 * Every figure is a contract function's output: the server sends `publicTally`, `publicCashPerOpenPlace` and
 * `needFill` (api.ts `CampaignRead`), and this file reads `effectiveTargets` and `lotMinimumMinor` itself. It
 * groups and labels those figures; it never adds two tiers together (the tiers nest, so a sum counts an offer
 * twice) and never works out a figure the contract does not give.
 *
 * The bar is linear with no percentage headline and no countdown colour (research REC-42); every date names the
 * village's zone (REC-41).
 */
import { useId, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import type { I18n, MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { effectiveTargets, floorOf, lotMinimumMinor, publishableDescription, type CampaignSettings, type PublicBasis, type PublicTally } from "@shared/crowdpool";
import { CARD, CARD_FEATURED, EYEBROW, H2, HINT, LINK, NOTE, QUIET, STATEMENT, TILE } from "@/components/journey/look";
import type { CampaignRead, CashView, NeedView } from "./api";
import { DOOR_FILLED, DoorPair, InvestorDoor } from "./Cofounder";
import { moneyMinor, moneyNeeded, villageDay, villageMoment, zonePlace } from "./format";
import { categoryAsksMore } from "./words";
import { categoryHref } from "./offerDraft";

// ── The ask (research REC-04, REC-05, REC-29) ────────────────────────────────

/** R51: a category card as a choice. `jw-btn` gives it the focus ring and the 44px floor; the edge turns gold on hover. */
const CHOOSE_CATEGORY = "jw-btn flex w-full flex-col items-start rounded-xl border border-border bg-muted px-3 py-2 hover:border-notice";

export function AskPanel({ read, href }: { read: CampaignRead; href: string }) {
  const { t } = useLingui();
  const { settings: s, campaign } = read;
  const cur = s.currency;
  const zone = zonePlace(campaign.timezone);
  const close = villageDay(campaign.closesOn);
  const extended = campaign.extendedTo !== null;
  const takesOffers = campaign.takesOffers;
  const choosing = s.mode === "lots" && takesOffers && s.categories.length > 0;
  return (
    <section className={CARD_FEATURED} aria-labelledby="cp-ask-heading" data-ask-panel="">
      {choosing ? (
        // R51 (Rye, 15 Dec 2026): by lots, while offers are taken, the ask is a choice: "Choose your lot".
        <h2 id="cp-ask-heading" className={STATEMENT} data-ask-choose="">
          {t({ message: "Choose your lot", context: "crowdpool campaign: the ask by lots, each category a choice, R51" })}
        </h2>
      ) : (
        <>
          <p className={EYEBROW}>{t({ message: "The ask", context: "crowdpool campaign: eyebrow over the ask panel" })}</p>
          <h2 id="cp-ask-heading" className={`${STATEMENT} mt-2`}>
            {s.mode === "lots"
              ? t({ message: "Each lot asks a minimum value.", context: "crowdpool campaign: the ask, by lots, research section 13" })
              : t({ message: `Each place in the village asks ${moneyNeeded(s.valuePerSeatMinor, cur)} of value.`, context: "crowdpool campaign: the ask, by places, research section 13" })}
          </h2>
        </>
      )}

      {s.mode === "lots" && s.categories.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-2" data-ask-categories="">
          {s.categories.map((c) => {
            // Walk 2, W9: "from" when a lot in the category is priced on its own above the category's minimum.
            const figure = categoryAsksMore(c, s)
              ? t({ message: `from ${moneyNeeded(c.minimumMinor, cur)}`, context: "crowdpool campaign: a category's minimum when a lot in it asks more, walk W9" })
              : moneyNeeded(c.minimumMinor, cur);
            const shown = (
              <>
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="block text-sm font-medium text-foreground">{c.label}</span>
                  {choosing && <ArrowRight className="size-4 shrink-0 text-notice" aria-hidden="true" />}
                </span>
                {/* A space between the two lines, so the card's words read as words to anything that reads its text. */}{" "}
                <span className="block font-display text-lg text-notice" data-category-figure="" data-category-from={categoryAsksMore(c, s) ? "" : undefined}>
                  {figure}
                </span>
              </>
            );
            return (
              <li key={c.id} className="flex" data-ask-category={c.id}>
                {choosing ? (
                  // R51: a real link into the builder with this category chosen, named for what it does.
                  <Link
                    href={categoryHref(href, c.id)}
                    className={CHOOSE_CATEGORY}
                    // Its name starts with the words drawn on it, so a person who says what they see reaches it.
                    aria-label={t({ message: `${c.label} ${figure}: choose this category`, context: "crowdpool campaign: a category card's name, its visible words first; opens the builder with it chosen, R51" })}
                    data-choose-category={c.id}
                  >
                    {shown}
                  </Link>
                ) : (
                  <span className="w-full rounded-xl border border-border bg-muted px-3 py-2">{shown}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ul className={`${NOTE} mt-4 grid gap-2`}>
        <li data-ask-role="">
          {/* Live QA, 23 Dec 2026: it said "at the role's pay", and on a village whose cards list no pay the person proposes the value (R55). */
          t({ message: `Every co-founder takes a role. What it is worth over the years you offer, up to ${s.maxYears}, counts toward your place.`, context: "crowdpool campaign: the role-required line, research section 13" })}
        </li>
        <li data-ask-close="">
          {close
            ? extended
              ? t({ message: `Offers close on ${close}, ${zone} time, after the one extension.`, context: "crowdpool campaign: the extended close date with the village's zone, Q22" })
              : t({ message: `Offers close on ${close}, ${zone} time.`, context: "crowdpool campaign: the close date with the village's zone" })
            : t({ message: "The village has not set a closing date yet.", context: "crowdpool campaign: no close date" })}
        </li>
        <li data-ask-offer-parts="">
          {s.mode === "lots"
            ? t({ message: "Choose a category, rank the lots you'd like most, and build your offer from a role plus anything else you can bring: cash, equipment, land, materials, connections and know-how.", context: "crowdpool campaign: how to build an offer, by lots" })
            : t({ message: "Build your offer from a role plus anything else you can bring: cash, equipment, land, materials, connections and know-how.", context: "crowdpool campaign: how to build an offer, by places" })}
        </li>
      </ul>

      <div className="mt-6">
        <DoorPair>
          {takesOffers ? (
            <Link href={href} className={DOOR_FILLED} data-start-offer="">
              {t({ message: "Start my offer", context: "crowdpool campaign: the co-founder door" })}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : (
            <span className={`${DOOR_FILLED} opacity-50`} aria-disabled="true" data-start-offer="closed">
              {t({ message: "Not taking offers now", context: "crowdpool campaign: the co-founder door while offers are closed" })}
            </span>
          )}
          <InvestorDoor url={campaign.disclaimer.investorUrl} />
        </DoorPair>
      </div>

      <ul className={`${HINT} mt-4 grid gap-2`}>
        {s.minCashPerPlaceMinor > 0 && (
          <li data-ask-min-cash="">{t({ message: `Each place brings at least ${moneyNeeded(s.minCashPerPlaceMinor, cur)} in cash.`, context: "crowdpool campaign: the minimum cash per place, R2" })}</li>
        )}
        <li data-ask-floors="">
          {t({
            message: "If the shortlist has not reached the village's minimums by the closing date, the stewards may extend it once and tell everyone. If it still falls short, every offer is released and nothing is asked of anyone.",
            context: "crowdpool campaign: what happens if the minimums are not reached, research REC-05",
          })}
        </li>
        {campaign.answerWithinDays !== null && (
          <li data-ask-answer-time="">
            {t({ message: `${plural(campaign.answerWithinDays, { one: "The stewards answer each offer within # day.", other: "The stewards answer each offer within # days." })}`, context: "crowdpool campaign: how long an answer takes, research REC-29" })}
          </li>
        )}
      </ul>
    </section>
  );
}

// ── The tallies (R29 item 7; research REC-39, REC-42) ────────────────────────

/** The tiers this page draws, in the order it draws them. */
export type ShownTier = "offered" | "shortlisted" | "confirmed" | "delivered";

export interface TierRow {
  tier: ShownTier;
  offers: number;
  places: number | null;
  /** Null below the public floor: the count shows and the totals do not. */
  valueMinor: number | null;
  cashMinor: number | null;
}

function tierWords(i18n: I18n, tier: ShownTier): { title: string; line: string } {
  const words: Record<ShownTier, { title: MessageDescriptor; line: MessageDescriptor }> = {
    offered: {
      title: msg({ message: "Offered", context: "crowdpool tally: tier name" }),
      line: msg({ message: "Offers sent and still live.", context: "crowdpool tally: what the offered tier counts" }),
    },
    shortlisted: {
      title: msg({ message: "Shortlisted", context: "crowdpool tally: tier name" }),
      line: msg({ message: "Offers the stewards are holding for a place.", context: "crowdpool tally: what the shortlisted tier counts" }),
    },
    confirmed: {
      title: msg({ message: "Confirmed", context: "crowdpool tally: tier name" }),
      line: msg({ message: "Co-founders who confirmed their place.", context: "crowdpool tally: what the confirmed tier counts" }),
    },
    delivered: {
      title: msg({ message: "Delivered", context: "crowdpool tally: tier name" }),
      line: msg({ message: "Value already handed over and confirmed by a steward.", context: "crowdpool tally: what the delivered tier counts" }),
    },
  };
  return { title: i18n._(words[tier].title), line: i18n._(words[tier].line) };
}

/**
 * The four tallies (R29 item 7), each shown only when the village made it public: `publicTally` reads a private one
 * as null, and a null tier is left out here, never drawn as a zero. Offered and confirmed are public by default.
 */
export function publicTierRows(tally: PublicTally): TierRow[] {
  const rows: TierRow[] = [];
  for (const tier of ["offered", "shortlisted", "confirmed"] as const) {
    const t = tally[tier];
    if (t !== null) rows.push({ tier, offers: t.offers, places: t.places, valueMinor: t.valueMinor, cashMinor: t.cashMinor });
  }
  if (tally.delivered !== null) rows.push({ tier: "delivered", offers: tally.delivered.offers, places: null, valueMinor: tally.delivered.valueMinor, cashMinor: tally.delivered.cashMinor });
  return rows;
}

/** A linear bar: its width is the figure over the target, and nothing else (research REC-42). */
function Bar({ value, of, label }: { value: number; of: number; label: string }) {
  const width = of > 0 ? Math.min(100, (value / of) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={label} data-bar-width={width.toFixed(4)}>
      <div className="h-full rounded-full bg-notice" style={{ width: `${width}%` }} />
    </div>
  );
}

export function TallyPanel({ read }: { read: CampaignRead }) {
  const { t, i18n } = useLingui();
  const { settings: s, tally, campaign } = read;
  const cur = s.currency;
  const targets = effectiveTargets(s);
  const rows = publicTierRows(tally);
  const zone = zonePlace(campaign.timezone);
  const asOf = villageMoment(read.updatedAt, campaign.timezone);
  return (
    <section className={CARD} aria-labelledby="cp-tally-heading" data-tally-panel="">
      <h2 id="cp-tally-heading" className={H2}>
        {t({ message: "Where the village stands", context: "crowdpool campaign: the tallies' heading" })}
      </h2>
      <p className={`${HINT} mt-1`}>
        {t({ message: "Each number counts something different, so they are never added together.", context: "crowdpool campaign: why the tallies are shown apart" })}
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {rows.map((r) => {
          const w = tierWords(i18n, r.tier);
          return (
            <li key={r.tier} className={TILE} data-tier={r.tier}>
              <p className={EYEBROW}>{w.title}</p>
              <p className="mt-1 font-display text-2xl text-card-foreground" data-tier-offers="">
                {t({ message: `${plural(r.offers, { one: "# offer", other: "# offers" })}`, context: "crowdpool tally: how many offers in a tier" })}
              </p>
              {r.valueMinor !== null && r.cashMinor !== null ? (
                <div className="mt-2 grid gap-2">
                  <p className="text-sm text-foreground" data-tier-value="">
                    {t({ message: `${moneyMinor(r.valueMinor, cur)} of value, ${moneyMinor(r.cashMinor, cur)} of it cash`, context: "crowdpool tally: a tier's value, with the cash inside it" })}
                  </p>
                  <Bar value={r.valueMinor} of={targets.valueMinor} label={t({ message: `${moneyMinor(r.valueMinor, cur)} of the ${moneyNeeded(targets.valueMinor, cur)} the village needs`, context: "crowdpool tally: the value bar, read aloud" })} />
                </div>
              ) : (
                <p className={`${HINT} mt-2`} data-tier-below-floor="">
                  {t({ message: `The totals show once ${tally.floor} offers are here, so nobody's own figures can be read off them.`, context: "crowdpool tally: below the public floor" })}
                </p>
              )}
              <p className={`${HINT} mt-2`}>{w.line}</p>
            </li>
          );
        })}
      </ul>
      {tally.waitingOnPerson !== null && tally.waitingOnPerson > 0 && (
        <p className={`${NOTE} mt-4`} data-waiting-on-person="">
          {t({ message: `${plural(tally.waitingOnPerson, { one: "# accepted place is waiting for its co-founder to confirm.", other: "# accepted places are waiting for their co-founders to confirm." })}`, context: "crowdpool tally: waiting on the person, research REC-39" })}
        </p>
      )}
      <p className={`${HINT} mt-4`} data-tally-target="">
        {t({ message: `The village needs ${moneyNeeded(targets.valueMinor, cur)} of value, ${moneyNeeded(targets.cashMinor, cur)} of it in cash.`, context: "crowdpool tally: the targets" })}
      </p>
      {asOf && (
        <p className={`${HINT} mt-1`} data-updated="">
          {t({ message: `Figures as of ${asOf}, ${zone} time.`, context: "crowdpool tally: when the figures were read, with the village's zone" })}
        </p>
      )}
    </section>
  );
}

// ── Lots by category (research REC-08, REC-09) ───────────────────────────────

export function LotTable({ read }: { read: CampaignRead }) {
  const { t } = useLingui();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const { settings: s, cash, tally, lotStates } = read;
  if (s.mode !== "lots") return null;
  const cur = s.currency;
  // A lot's state in words, never colour alone (REC-09): open, held for someone on the shortlist, or confirmed.
  const stateWord = (state: "shortlisted" | "confirmed" | null) =>
    state === "confirmed"
      ? t({ message: "Confirmed", context: "crowdpool lot state: a co-founder confirmed it" })
      : state === "shortlisted"
        ? t({ message: "Held for someone", context: "crowdpool lot state: a shortlisted offer holds it" })
        : t({ message: "Open", context: "crowdpool lot state: nobody holds it" });
  return (
    <section className={CARD} aria-labelledby="cp-lots-heading" data-lot-table="">
      <h2 id="cp-lots-heading" className={H2}>
        {t({ message: "The lots", context: "crowdpool campaign: the lot table's heading" })}
      </h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {s.categories.map((c) => {
          const lots = s.lots.filter((l) => l.categoryId === c.id);
          const openHere = lots.filter((l) => (lotStates[l.id] ?? null) === null).length;
          // Null when the village keeps the confirmed tally in admin: then the line says no confirmed count at all.
          const confirmedHere = tally.confirmed === null ? null : (tally.confirmed.placesByCategory[c.id] ?? 0);
          const share = cash.perLot.find((l) => l.categoryId === c.id && l.minimumMinor === c.minimumMinor) ?? cash.perLot.find((l) => l.categoryId === c.id) ?? null;
          // K34: the village's own line on what a place here buys, as plain text; one the contract refuses shows nothing.
          const about = publishableDescription(c.description);
          return (
            <li key={c.id} className={TILE} data-lot-category={c.id}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold text-foreground">{c.label}</p>
                <p className="shrink-0 whitespace-nowrap font-display text-lg text-notice" data-category-figure="" data-category-from={categoryAsksMore(c, s) ? "" : undefined}>
                  {categoryAsksMore(c, s)
                    ? t({ message: `from ${moneyNeeded(c.minimumMinor, cur)}`, context: "crowdpool campaign: a category's minimum when a lot in it asks more, walk W9" })
                    : moneyNeeded(c.minimumMinor, cur)}
                </p>
              </div>
              {about !== null && (
                <p className={`${HINT} mt-1`} data-category-description="">
                  {about}
                </p>
              )}
              <p className="mt-1 text-sm text-foreground" data-lot-counts="">
                {confirmedHere !== null
                  ? t({ message: `${plural(lots.length, { one: "# lot", other: "# lots" })}: ${openHere} open, ${confirmedHere} confirmed`, context: "crowdpool lot table: lots in a category, open and confirmed" })
                  : t({ message: `${plural(lots.length, { one: "# lot", other: "# lots" })}: ${openHere} open`, context: "crowdpool lot table: lots in a category and open, the confirmed tally private" })}
              </p>
              {share && (
                <p className={`${HINT} mt-1`} data-lot-cash-share="">
                  {t({ message: `Cash share of an open lot at this minimum: ${moneyNeeded(share.shareMinor, cur)}`, context: "crowdpool lot table: one open lot's share of the cash still needed, research REC-10" })}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className={`mt-4 inline-flex min-h-11 items-center gap-2 ${LINK}`} aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)} data-lot-list-toggle="">
        {open ? t({ message: "Hide each lot", context: "crowdpool lot table: close the list of lots" }) : t({ message: "See each lot", context: "crowdpool lot table: open the list of lots" })}
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <ul id={listId} className="mt-2 grid gap-1" data-lot-list="">
          {s.lots.map((l) => {
            const state = lotStates[l.id] ?? null;
            const own = l.minimumMinor !== null ? lotMinimumMinor(l, s.categories) : null;
            const share = cash.perLot.find((p) => p.lotId === l.id);
            return (
              <li key={l.id} className={`${QUIET} flex flex-wrap items-baseline justify-between gap-2`} data-lot={l.id} data-lot-state={state ?? "open"}>
                <span className="font-medium text-foreground">{l.label}</span>
                <span className="text-sm text-muted-foreground">
                  {stateWord(state)}
                  {own !== null && ` · ${t({ message: `its own minimum ${moneyNeeded(own, cur)}`, context: "crowdpool lot: a lot priced apart from its category, R9" })}`}
                  {share && ` · ${t({ message: `cash share ${moneyNeeded(share.shareMinor, cur)}`, context: "crowdpool lot: this open lot's share of the cash still needed" })}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ── The cash line (R2, C6; research REC-10, REC-23) ──────────────────────────

export function CashLine({ settings: s, cash }: { settings: CampaignSettings; cash: CashView }) {
  const { t } = useLingui();
  const howId = useId();
  const [how, setHow] = useState(false);
  const cur = s.currency;
  if (effectiveTargets(s).cashMinor <= 0) return null;
  const love = t({
    message: "We love and value people whose wealth is in other gifts: roles, tools, land, skills and connections.",
    context: "crowdpool cash line: the R2 line, research section 13",
  });
  if (cash.cashStillNeededMinor === 0) {
    return (
      <p className={NOTE} data-cash-line="met">
        {t({ message: "The village's cash need is met for now.", context: "crowdpool cash line: nothing still needed" })} {love}
      </p>
    );
  }
  if (s.mode === "seats") {
    return (
      <div className={QUIET} data-cash-line="seats">
        <p className={NOTE}>
          {cash.perSeatMinor !== null
            ? t({ message: `Each open place carries about ${moneyNeeded(cash.perSeatMinor, cur)} of the cash the village still needs. Offers that bring at least that much cash are more likely to be accepted.`, context: "crowdpool cash line: by places, research section 13" })
            : t({ message: "Offers that bring cash are welcome beside the role every co-founder takes.", context: "crowdpool cash line: by places, no open place" })}{" "}
          {love}
        </p>
      </div>
    );
  }
  const floor = floorOf(s);
  const sorted = [...cash.perLot].sort((a, b) => a.minimumMinor - b.minimumMinor);
  const small = sorted[0] ?? null;
  const large = sorted.length > 1 && sorted[sorted.length - 1].minimumMinor !== small?.minimumMinor ? sorted[sorted.length - 1] : null;
  return (
    <div className={QUIET} data-cash-line="lots">
      <p className={NOTE}>
        {cash.cashStillNeededMinor !== null
          ? t({ message: `The village still needs ${moneyNeeded(cash.cashStillNeededMinor, cur)} in cash. Each open lot carries a share of it, and offers that bring at least their lot's share are more likely to be accepted.`, context: "crowdpool cash line: by lots, research section 13" })
          : t({ message: "Each open lot carries a share of the cash the village still needs, and offers that bring at least their lot's share are more likely to be accepted.", context: "crowdpool cash line: by lots, without the public total (S7)" })}{" "}
        {love}
      </p>
      <button type="button" className={`mt-2 inline-flex min-h-11 items-center gap-2 ${LINK}`} aria-expanded={how} aria-controls={howId} onClick={() => setHow((o) => !o)} data-cash-how="">
        {t({ message: "How this is worked out", context: "crowdpool cash line: opens the rule, research REC-10" })}
        <ChevronDown className={`size-4 transition-transform ${how ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {how && (
        <div id={howId} className={`${NOTE} mt-2 grid gap-2`} data-cash-how-panel="">
          <p>
            {t({ message: "The cash still needed is shared across the open lots in proportion to their minimums, rounded up to the next whole amount.", context: "crowdpool cash line: the rule" })}
          </p>
          {/* K37 b: below the public floor the read works the shares from the whole cash target (basis null), so pledged
              cash stays out of the public figure and nobody's can be worked back out. The floor is the contract's. */}
          {cash.basis === null && (
            <p data-cash-below-floor={floor}>
              {s.publicBasis === "shortlisted"
                ? t({ message: `${plural(floor, { one: "Until # offer is shortlisted, the shares are worked from the whole cash target, so a share can rise as lots are taken.", other: "Until # offers are shortlisted, the shares are worked from the whole cash target, so a share can rise as lots are taken." })}`, context: "crowdpool cash line: shares worked from the whole target below the public floor, by shortlisted offers, K37 b" })
                : t({ message: `${plural(floor, { one: "Until # offer is confirmed, the shares are worked from the whole cash target, so a share can rise as lots are taken.", other: "Until # offers are confirmed, the shares are worked from the whole cash target, so a share can rise as lots are taken." })}`, context: "crowdpool cash line: shares worked from the whole target below the public floor, by confirmed offers, K37 b" })}
            </p>
          )}
          {small && (
            <p data-cash-example="">
              {large
                ? t({ message: `For example, an open lot with a minimum of ${moneyNeeded(small.minimumMinor, cur)} carries ${moneyNeeded(small.shareMinor, cur)}, and one with a minimum of ${moneyNeeded(large.minimumMinor, cur)} carries ${moneyNeeded(large.shareMinor, cur)}.`, context: "crowdpool cash line: a worked example with two real lots" })
                : t({ message: `For example, an open lot with a minimum of ${moneyNeeded(small.minimumMinor, cur)} carries ${moneyNeeded(small.shareMinor, cur)}.`, context: "crowdpool cash line: a worked example with one real lot" })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── What each need has so far (research REC-11, REC-12) ──────────────────────

export function NeedsList({ needs, basis, currency }: { needs: NeedView[]; basis: PublicBasis | null; currency: string }) {
  const { t } = useLingui();
  if (needs.length === 0) return null;
  return (
    <section className={CARD} aria-labelledby="cp-needs-heading" data-needs="">
      <h2 id="cp-needs-heading" className={H2}>
        {t({ message: "What the village still needs", context: "crowdpool campaign: the needs' heading" })}
      </h2>
      <ul className="mt-4 grid gap-2">
        {needs.map((n) => {
          const amount = (x: number) => (n.kind === "cash" ? moneyMinor(x, currency) : String(x));
          // What is wanted is asked, so it rounds up (W29); what is in hand rounds to the nearest.
          const wanted = (x: number) => (n.kind === "cash" ? moneyNeeded(x, currency) : String(x));
          // The count of the tally the village reads its public figures against (R30: confirmed), else the offered one.
          const which: "confirmed" | "shortlisted" | "offered" = basis ?? "offered";
          const have = n[which];
          if (have === null) return null;
          return (
            <li key={n.id} className={`${QUIET} flex flex-wrap items-baseline justify-between gap-2`} data-need={n.id} data-need-have={have}>
              <span className="font-medium text-foreground">{n.label}</span>
              <span className="text-sm text-muted-foreground">
                {which === "confirmed"
                  ? t({ message: `${amount(have)} of ${wanted(n.wanted)} confirmed`, context: "crowdpool need: how much is confirmed against what is wanted" })
                  : which === "shortlisted"
                    ? t({ message: `${amount(have)} of ${wanted(n.wanted)} shortlisted`, context: "crowdpool need: how much is shortlisted against what is wanted" })
                    : t({ message: `${amount(have)} of ${wanted(n.wanted)} offered`, context: "crowdpool need: how much is offered against what is wanted" })}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
