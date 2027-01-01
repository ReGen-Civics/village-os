/**
 * THE CROWDPOOL ROOM'S WORDS, through lingui at one place (design/STORE.md 2.17: a figure said with its unit; a read that
 * failed says so; a refusal names the power).
 *
 * Every code the contract sends is worded here in a `Record` keyed by its union: `RefusalCode`, `AcceptAllCode`,
 * `SettingsProblem`, `DeliveryState`, `OfferState`, `PartKind`, `Hold`. A code added to the contract fails the compiler
 * until it has words (plan.md section 8; CLAUDE.md "A hand-kept map typed Record<string, T>").
 *
 * White-label: no village's name, figure or currency. The figures are the village's own settings, said through
 * `formatMoney` in the campaign's currency.
 */
import { useLingui } from "@lingui/react/macro";
import { exponentOf, formatMoney } from "@shared/money";
import type { CampaignMode, LotAssignment, LotSource, OfferState, PartKind, SeatKind } from "@shared/crowdpool/model";
import type { PlaceVerdict, RefusalCode, SettingsProblem } from "@shared/crowdpool/checks";
import type { AcceptAllCode } from "@shared/crowdpool/tally";
import type { DeliveryState, OpenVerdict } from "@shared/crowdpool/states";
import type { LotRowProblem } from "@shared/crowdpool/lots";
import { CATEGORY_DESCRIPTION_MAX, type DescriptionRefusal } from "@shared/crowdpool/plainText";
import type { Hold } from "@shared/crowdpool/tokens";
import type { CampaignPhase, LeaseCode, MoneyInCode, MoneyInFact, MoneyInState, RoleMarkCode } from "./CrowdpoolApi";
import type { ChaseKey, TallyKey } from "./CrowdpoolFigures";
import { dayText } from "./storeWords";
import { zonePlace } from "@/components/crowdpool/format";
import { displayLocale } from "@/lib/displayLocale";

/**
 * The place a zone is named for, as a person says it: "Costa Rica" from "America/Costa_Rica" (the coordinator's walk 2,
 * W11). ONE copy: MEMBER's `zonePlace` (client/src/components/crowdpool/format.ts), re-exported here so the room and
 * the member pages name the village's zone the same way (folded at composition).
 */
export { zonePlace };

/**
 * A moment written in the village's zone, with the zone named by its place (research REC-41: read from anywhere, a
 * date reads the same and names the village's zone; W11: "Costa Rica", never the database name). PURE.
 */
export function whenText(iso: string, timeZone: string, locale = "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return `${d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone })} (${zonePlace(timeZone)})`;
  } catch {
    return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }
}

/** The Settings fields a problem's door opens, by the problem. The room gives each field this id. */
export const PROBLEM_FIELD: Record<SettingsProblem, string> = {
  mode: "cp-field-mode",
  currency: "cp-field-currency",
  maxYears: "cp-field-max-years",
  valuePerSeat: "cp-field-value-per-seat",
  seats: "cp-field-seats",
  categories: "cp-field-categories",
  lots: "cp-field-lots",
  cashTarget: "cp-field-cash-target",
  valueTarget: "cp-field-value-target",
  closeDate: "cp-field-close-date",
};

/** The part of the room a problem is fixed in: lots and categories live in Lots, the rest in Settings. */
export const PROBLEM_PART: Record<SettingsProblem, "settings" | "lots"> = {
  mode: "settings",
  currency: "settings",
  maxYears: "settings",
  valuePerSeat: "settings",
  seats: "settings",
  categories: "lots",
  lots: "lots",
  cashTarget: "settings",
  valueTarget: "settings",
  closeDate: "settings",
};

/**
 * W3 (the coordinator's walk, 13 Dec 2026): a whole amount reads without its cents ("$483,029", never "$483,029.00").
 * An amount with cents keeps every digit, since each figure the room shows is exact (R45).
 */
export function roomMoney(minor: number, currency: string, locale: string): string {
  const digits = exponentOf(currency);
  // Walk 4 (W29), MEMBER's rule: every figure a person reads is in whole units, rounded down unless it is asked or still
  // needed (`wholeUpMinor`, which the caller applies first). Only the text rounds; the figure handed in keeps its cents.
  const unit = 10 ** digits;
  // K44 b (the coordinator, 14 Dec 2026): a figure above 0 and under one whole unit shows its cents, so nothing that
  // counts ever reads 0 ("$0.40", never "$0"). Every other figure is whole, as above.
  const shown = minor > 0 && minor < unit ? minor : wholeMinor(minor, currency);
  const places = shown % unit === 0 ? 0 : digits;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: places, maximumFractionDigits: places }).format(shown / unit);
  } catch {
    return formatMoney(shown, currency, undefined, locale);
  }
}

/**
 * Walk 4 (W29), MEMBER's rule (`format.ts`): a figure a person reads, in whole units of the currency, rounded DOWN, so it
 * never shows more than counts: what a part is worth, what a person brings, a total, a tally, a delivery. Integer
 * arithmetic, so a negative figure rounds down too. The data and every comparison keep the exact minor units. PURE.
 */
export function wholeMinor(minor: number, currency: string): number {
  if (!Number.isFinite(minor)) return minor;
  const unit = 10 ** exponentOf(currency);
  const rem = ((minor % unit) + unit) % unit;
  return minor - rem;
}

/**
 * Walk 4 (W29), MEMBER's rule: what is ASKED or STILL NEEDED (a minimum, a floor, the cash still needed, a place's share
 * of it, a shortfall) in whole units rounded UP, so 40 cents short reads 1, never 0, and bringing the figure shown always
 * meets it. PURE.
 */
export function wholeUpMinor(minor: number, currency: string): number {
  if (!Number.isFinite(minor)) return minor;
  const unit = 10 ** exponentOf(currency);
  const rem = ((minor % unit) + unit) % unit;
  return rem === 0 ? minor : minor - rem + unit;
}

export function useCrowdpoolWords(currency: string) {
  const { t, i18n } = useLingui();
  // The reader's own conventions for a figure and a date (a Costa Rican browser reads es-CR), as the member pages write
  // them (`displayLocale`), so one reader sees one money format on both.
  const locale = displayLocale(i18n.locale || "en");
  const money = (minor: number) =>
    currency ? roomMoney(minor, currency, locale) : t({ message: `${minor} (no currency set yet)`, context: "the Store, Crowdpool: an amount before the campaign has a currency" });
  /**
   * W29, MEMBER's rule: `money` writes whole units rounded down; `wholeUp`, what is asked or still needed, rounded up.
   * K44 b: above 0 and under one unit is exact either way (40 cents still needed reads "$0.40", never "$1").
   */
  const wholeUp = (minor: number) => (currency ? money(minor > 0 && minor < 10 ** exponentOf(currency) ? minor : wholeUpMinor(minor, currency)) : money(minor));
  const count = (n: number) => n.toLocaleString(locale);
  /** A calendar day (YYYY-MM-DD, already the village's), written the site's way. */
  const day = (iso: string) => dayText(iso, locale);

  const refusal: Record<RefusalCode, string> = {
    SETTINGS_INCOMPLETE: t({ message: "The campaign's settings have blanks, so it takes no offers yet.", context: "the Store, Crowdpool: an offer's check" }),
    PLACE_WRONG_MODE: t({ message: "It asks for a kind of place this campaign does not run.", context: "the Store, Crowdpool: an offer's check" }),
    UNKNOWN_CATEGORY: t({ message: "It names a lot category this campaign does not have.", context: "the Store, Crowdpool: an offer's check" }),
    UNKNOWN_LOT: t({ message: "It names a lot this campaign does not have, or one outside its category.", context: "the Store, Crowdpool: an offer's check" }),
    TOO_MANY_PREFERENCES: t({ message: "It ranks more lots than the campaign allows, or one lot twice.", context: "the Store, Crowdpool: an offer's check" }),
    APPROVALS_MISSING: t({ message: "The village has not recorded that its approvals are in place, so the campaign takes no offers yet.", context: "the Store, Crowdpool: an offer's check" }),
    CASH_ONLY: t({ message: "It brings cash and nothing else. Every co-founder brings a role; cash alone goes to the investor route.", context: "the Store, Crowdpool: an offer's check" }),
    CASH_NEEDS_ROLE: t({ message: "It brings cash with no role. Cash comes with a role here; cash alone goes to the investor route.", context: "the Store, Crowdpool: an offer's check" }),
    HOLDER_UNVERIFIED: t({ message: "Someone named on it has not confirmed their address yet, so no steward answers it until they do.", context: "the Store, Crowdpool: an offer's check (K16)" }),
    HOLDER_UNREACHABLE: t({ message: "Someone named on it has no account and no address, so nobody can send them the link and they can never confirm.", context: "the Store, Crowdpool: an offer's check (K33)" }),
    VALUE_NOT_AGREED: t({ message: "A part still awaits a steward's valuation.", context: "the Store, Crowdpool: an offer's check (K19)" }),
    ROLE_TOO_SMALL: t({ message: "A role here commits at least 10% of the time, and at most all of it.", context: "the Store, Crowdpool: an offer's check (K12)" }),
    VALUE_ABOVE_CAP: t({ message: "A part's value is above the most one part may count for.", context: "the Store, Crowdpool: an offer's check (K10)" }),
    NO_ROLE: t({ message: "It takes a place and holds no role. Every co-founder brings a role.", context: "the Store, Crowdpool: an offer's check" }),
    EMPTY_OFFER: t({ message: "It holds nothing yet.", context: "the Store, Crowdpool: an offer's check" }),
    NO_HOLDERS: t({ message: "It names nobody to hold its role.", context: "the Store, Crowdpool: an offer's check" }),
    ROLE_HOLDER_UNKNOWN: t({ message: "A role names someone who is not on the offer.", context: "the Store, Crowdpool: an offer's check" }),
    ROLE_TOO_SHORT: t({ message: "A role is offered for fewer years than the campaign's least.", context: "the Store, Crowdpool: an offer's check" }),
    ROLE_BELOW_CARD_MINIMUM: t({ message: "A role is below its card's own minimum commitment.", context: "the Store, Crowdpool: an offer's check" }),
    PART_TOO_LONG: t({ message: "A part takes longer to deliver than the campaign's most years.", context: "the Store, Crowdpool: an offer's check" }),
    VALUE_BELOW_MINIMUM: t({ message: "Its value is under its place's minimum.", context: "the Store, Crowdpool: an offer's check" }),
    CASH_BELOW_MINIMUM: t({ message: "Its cash is under the minimum cash per place.", context: "the Store, Crowdpool: an offer's check" }),
    BAD_PART: t({ message: "A part has a figure that cannot be read.", context: "the Store, Crowdpool: an offer's check" }),
  };

  const acceptCode = (code: AcceptAllCode, f: { valueHave: number; valueFloor: number; cashHave: number; cashFloor: number }): string => {
    const words: Record<AcceptAllCode, () => string> = {
      NOTHING_SHORTLISTED: () => t({ message: "Nothing is shortlisted yet.", context: "the Store, Crowdpool: why accept all is shut" }),
      VALUE_FLOOR_NOT_MET: () => {
        const have = money(f.valueHave);
        const floor = wholeUp(f.valueFloor);
        const gap = wholeUp(Math.max(0, f.valueFloor - f.valueHave));
        return t({ message: `Shortlisted value is ${have}, ${gap} short of the value floor of ${floor}.`, context: "the Store, Crowdpool: why accept all is shut" });
      },
      CASH_FLOOR_NOT_MET: () => {
        const have = money(f.cashHave);
        const floor = wholeUp(f.cashFloor);
        const gap = wholeUp(Math.max(0, f.cashFloor - f.cashHave));
        return t({ message: `Shortlisted cash is ${have}, ${gap} short of the cash floor of ${floor}.`, context: "the Store, Crowdpool: why accept all is shut" });
      },
      SHORTLISTED_OFFER_REFUSED: () => t({ message: "A shortlisted offer fails its own checks. Its card says which.", context: "the Store, Crowdpool: why accept all is shut" }),
      LOT_UNASSIGNED: () => t({ message: "A shortlisted offer has no lot assigned yet.", context: "the Store, Crowdpool: why accept all is shut" }),
      LOT_TWICE: () => t({ message: "One lot is assigned to two shortlisted offers.", context: "the Store, Crowdpool: why accept all is shut" }),
      SETTINGS_INCOMPLETE: () => t({ message: "The campaign's settings have blanks.", context: "the Store, Crowdpool: why accept all is shut" }),
      APPROVALS_MISSING: () => t({ message: "The village has not recorded that its approvals are in place.", context: "the Store, Crowdpool: why accept all is shut" }),
      COMMENT_WINDOW_OPEN: () => t({ message: "The members' comment window on the shortlist is still open.", context: "the Store, Crowdpool: why accept all is shut" }),
    };
    return words[code]();
  };

  const problem: Record<SettingsProblem, { line: string; door: string }> = {
    mode: { line: t({ message: "The campaign does not say whether it runs by lots or by places in the village.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Choose lots or places", context: "the Store, Crowdpool: the door to a blank setting" }) },
    currency: { line: t({ message: "No currency is set, so no figure can be worked out.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the currency", context: "the Store, Crowdpool: the door to a blank setting" }) },
    maxYears: { line: t({ message: "The most years a part may take is blank.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the most years", context: "the Store, Crowdpool: the door to a blank setting" }) },
    valuePerSeat: { line: t({ message: "The value each place brings is blank.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the value per place", context: "the Store, Crowdpool: the door to a blank setting" }) },
    seats: { line: t({ message: "The number of places is blank.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set how many places", context: "the Store, Crowdpool: the door to a blank setting" }) },
    categories: { line: t({ message: "The lot categories are missing, repeated, or one has no minimum.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Fix the categories in Lots", context: "the Store, Crowdpool: the door to a blank setting" }) },
    lots: { line: t({ message: "The lots are missing, repeated, or one names no category or minimum.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Fix the lots in Lots", context: "the Store, Crowdpool: the door to a blank setting" }) },
    cashTarget: { line: t({ message: "The cash target cannot be read.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the cash target", context: "the Store, Crowdpool: the door to a blank setting" }) },
    valueTarget: { line: t({ message: "The value target cannot be read.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the value target", context: "the Store, Crowdpool: the door to a blank setting" }) },
    closeDate: { line: t({ message: "The close date or its extension cannot be read, or the extension is not after the close.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the close date", context: "the Store, Crowdpool: the door to a blank setting" }) },
  };

  const state: Record<OfferState, string> = {
    draft: t({ message: "Draft", context: "the Store, Crowdpool: an offer's state" }),
    submitted: t({ message: "Waiting for an answer", context: "the Store, Crowdpool: an offer's state" }),
    shortlisted: t({ message: "Shortlisted", context: "the Store, Crowdpool: an offer's state" }),
    waitlisted: t({ message: "Waitlisted", context: "the Store, Crowdpool: an offer's state" }),
    declined: t({ message: "Declined", context: "the Store, Crowdpool: an offer's state" }),
    accepted: t({ message: "Accepted, waiting on the person", context: "the Store, Crowdpool: an offer's state" }),
    confirmed: t({ message: "Confirmed", context: "the Store, Crowdpool: an offer's state" }),
    delivering: t({ message: "Delivering", context: "the Store, Crowdpool: an offer's state" }),
    complete: t({ message: "Complete", context: "the Store, Crowdpool: an offer's state" }),
    withdrawn: t({ message: "Withdrawn", context: "the Store, Crowdpool: an offer's state" }),
    lapsed: t({ message: "Lapsed: not confirmed in time", context: "the Store, Crowdpool: an offer's state" }),
  };

  const part: Record<PartKind, string> = {
    role: t({ message: "Role", context: "the Store, Crowdpool: a kind of part" }),
    cash: t({ message: "Cash", context: "the Store, Crowdpool: a kind of part" }),
    equipment: t({ message: "Equipment", context: "the Store, Crowdpool: a kind of part" }),
    land: t({ message: "Land", context: "the Store, Crowdpool: a kind of part" }),
    materials: t({ message: "Materials", context: "the Store, Crowdpool: a kind of part" }),
    connections: t({ message: "Connections", context: "the Store, Crowdpool: a kind of part" }),
    knowledge: t({ message: "Know-how", context: "the Store, Crowdpool: a kind of part" }),
    other: t({ message: "Other", context: "the Store, Crowdpool: a kind of part" }),
  };

  const delivery: Record<DeliveryState, string> = {
    upcoming: t({ message: "Upcoming", context: "the Store, Crowdpool: a delivery's state" }),
    due: t({ message: "Due", context: "the Store, Crowdpool: a delivery's state" }),
    behind: t({ message: "Behind: time for a talk", context: "the Store, Crowdpool: a delivery's state" }),
    delivered: t({ message: "Delivered, says the person", context: "the Store, Crowdpool: a delivery's state" }),
    confirmed: t({ message: "Confirmed", context: "the Store, Crowdpool: a delivery's state" }),
    held: t({ message: "Confirmed, its units held", context: "the Store, Crowdpool: a delivery's state" }),
    paused: t({ message: "Paused", context: "the Store, Crowdpool: a delivery's state" }),
    ended: t({ message: "Ended when they left", context: "the Store, Crowdpool: a delivery's state, not confirmed when its person left (K63)" }),
  };

  const hold: Record<Hold, string> = {
    "legal-ruling": t({ message: "Waits for the village's switch for cash tokens", context: "the Store, Crowdpool: why a delivery's units wait" }),
    "money-in-unbuilt": t({ message: "Waits until the village can record money and goods in", context: "the Store, Crowdpool: why a delivery's units wait" }),
  };
  /**
   * FLOW's holds: the contract's, its owe reasons, `awaiting-money-in`, and `reversed` (K36 c), which is no wait: money
   * in reversed the record, so it never issues, or what it issued was taken back. One it does not know reads plainly.
   */
  const holdOf = (h: string, issued = false): string => {
    if (h in hold) return hold[h as Hold];
    if (h === "reversed")
      return issued
        ? t({ message: "Money in reversed it after it issued: its units were taken back, or stand as a debt", context: "the Store, Crowdpool: a delivery whose money-in record was reversed after it issued (K36 c)" })
        : t({ message: "Money in reversed it, so nothing issues for it", context: "the Store, Crowdpool: a delivery whose money-in record was reversed before it issued (K36 c)" });
    if (h === "declined") return t({ message: "Money in declined it, so nothing issues for it", context: "the Store, Crowdpool: a delivery whose money-in record was declined (K39 e)" });
    if (h === "disowned") return t({ message: "The person said it is not theirs, so nothing issues for it", context: "the Store, Crowdpool: a delivery whose money-in record the person disowned (K39 e)" });
    const flow: Record<string, string> = {
      "awaiting-money-in": t({ message: "Waits for the person's own yes and the second key", context: "the Store, Crowdpool: why a delivery's units wait" }),
      "rate-unset": t({ message: "Waits for the village's token rate", context: "the Store, Crowdpool: why a delivery's units wait" }),
      "no-account": t({ message: "Waits until the person has an account to receive it", context: "the Store, Crowdpool: why a delivery's units wait" }),
      "not-launched": t({ message: "Waits until the village's tokens are launched", context: "the Store, Crowdpool: why a delivery's units wait" }),
      refused: t({ message: "The ledger refused it; a steward looks at it", context: "the Store, Crowdpool: why a delivery's units wait" }),
    };
    return flow[h] ?? t({ message: "Waits on something the room has no words for yet", context: "the Store, Crowdpool: why a delivery's units wait, unknown" });
  };

  const tier: Record<TallyKey, { name: string; line: string }> = {
    offered: { name: t({ message: "Offered", context: "the Store, Crowdpool: a tally" }), line: t({ message: "Every offer sent and still live", context: "the Store, Crowdpool: a tally's line" }) },
    shortlisted: { name: t({ message: "Shortlisted", context: "the Store, Crowdpool: a tally" }), line: t({ message: "Shortlisted, accepted and confirmed together", context: "the Store, Crowdpool: a tally's line" }) },
    confirmed: { name: t({ message: "Confirmed", context: "the Store, Crowdpool: a tally" }), line: t({ message: "Offers the people have confirmed", context: "the Store, Crowdpool: a tally's line" }) },
    delivered: { name: t({ message: "Delivered", context: "the Store, Crowdpool: a tally" }), line: t({ message: "Value a steward confirmed as delivered", context: "the Store, Crowdpool: a tally's line" }) },
  };

  const phase: Record<CampaignPhase, string> = {
    draft: t({ message: "Not open yet", context: "the Store, Crowdpool: a campaign's phase" }),
    open: t({ message: "Taking offers", context: "the Store, Crowdpool: a campaign's phase" }),
    accepting: t({ message: "Accepted, waiting for confirmations", context: "the Store, Crowdpool: a campaign's phase" }),
    closed: t({ message: "Closed", context: "the Store, Crowdpool: a campaign's phase" }),
  };

  const chase: Record<ChaseKey, { name: string; line: string }> = {
    answer: { name: t({ message: "Waiting for an answer", context: "the Store, Crowdpool: a chase list" }), line: t({ message: "Offers sent and not yet answered", context: "the Store, Crowdpool: a chase list's line" }) },
    person: { name: t({ message: "Waiting on the person", context: "the Store, Crowdpool: a chase list" }), line: t({ message: "Accepted places not yet confirmed", context: "the Store, Crowdpool: a chase list's line" }) },
    due: { name: t({ message: "Due now", context: "the Store, Crowdpool: a chase list" }), line: t({ message: "Deliveries past their date and not yet in", context: "the Store, Crowdpool: a chase list's line" }) },
    behind: { name: t({ message: "Behind", context: "the Store, Crowdpool: a chase list" }), line: t({ message: "Deliveries past the check-in point: time to talk", context: "the Store, Crowdpool: a chase list's line" }) },
  };

  const mode: Record<CampaignMode, string> = {
    lots: t({ message: "By lots: each co-founder takes a lot, priced by its category or on its own", context: "the Store, Crowdpool: how a campaign runs" }),
    seats: t({ message: "By places: each co-founder takes a place in the village, all at one price", context: "the Store, Crowdpool: how a campaign runs" }),
  };

  const seatKind: Record<SeatKind, string> = {
    person: t({ message: "A person", context: "the Store, Crowdpool: who makes an offer" }),
    household: t({ message: "A household", context: "the Store, Crowdpool: who makes an offer" }),
    organisation: t({ message: "An organisation", context: "the Store, Crowdpool: who makes an offer" }),
  };

  const open: Record<Exclude<OpenVerdict, { ok: true }>["code"], string> = {
    APPROVALS_MISSING: t({ message: "Offers open once the village has recorded that its approvals are in place.", context: "the Store, Crowdpool: why offers cannot open" }),
    CAMPAIGN_CLOSED: t({ message: "The close date has passed, so the campaign takes no new offers.", context: "the Store, Crowdpool: why offers cannot open" }),
  };

  const assignment: Record<LotAssignment, string> = {
    "first-come": t({ message: "First come, first served: the earliest offer to commit gets its highest choice still free", context: "the Store, Crowdpool: how lots are given out" }),
    steward: t({ message: "By the stewards' published criteria, with first come as the tie-break", context: "the Store, Crowdpool: how lots are given out" }),
  };

  const source: Record<LotSource, string> = {
    hand: t({ message: "typed by hand", context: "the Store, Crowdpool: where a lot came from" }),
    csv: t({ message: "from the CSV", context: "the Store, Crowdpool: where a lot came from" }),
    "agent-draft": t({ message: "drafted by the founder's agent", context: "the Store, Crowdpool: where a lot came from" }),
  };

  const lotProblem: Record<LotRowProblem, string> = {
    MISSING_COLUMN: t({ message: "a required column is missing", context: "the Store, Crowdpool: a lot file's problem" }),
    EMPTY_FILE: t({ message: "the file holds no lots", context: "the Store, Crowdpool: a lot file's problem" }),
    MISSING_LOT: t({ message: "the lot has no name", context: "the Store, Crowdpool: a lot file's problem" }),
    MISSING_CATEGORY: t({ message: "the lot names no category", context: "the Store, Crowdpool: a lot file's problem" }),
    BAD_AMOUNT: t({ message: "an amount cannot be read: whole digits, no thousands separators", context: "the Store, Crowdpool: a lot file's problem" }),
    CATEGORY_MINIMUM_DIFFERS: t({ message: "this category's minimum differs from an earlier row's", context: "the Store, Crowdpool: a lot file's problem" }),
    DUPLICATE_LOT: t({ message: "the lot appears twice", context: "the Store, Crowdpool: a lot file's problem" }),
    BAD_ROW: t({ message: "the row cannot be read", context: "the Store, Crowdpool: a lot file's problem" }),
    BAD_DESCRIPTION: t({ message: "the category's description is refused", context: "the Store, Crowdpool: a lot file's problem (K34)" }),
    CATEGORY_DESCRIPTION_DIFFERS: t({ message: "this category's description differs from an earlier row's", context: "the Store, Crowdpool: a lot file's problem (K34)" }),
  };

  // K34: why the contract refuses a category's description, for the editor and the lot file alike.
  const descriptionMax = count(CATEGORY_DESCRIPTION_MAX);
  const descriptionRefused: Record<DescriptionRefusal, string> = {
    EMPTY: t({ message: "It has nothing a person can see. Leave the box empty to show the category's name alone.", context: "the Store, Crowdpool: a category description refused (K34)" }),
    TOO_LONG: t({ message: `It is longer than ${descriptionMax} characters. It is refused, never cut, since a sentence cut short says something else.`, context: "the Store, Crowdpool: a category description refused (K34)" }),
    HIDDEN_CHARACTER: t({ message: "It carries a character nobody can see. Type it again, or paste it as plain text.", context: "the Store, Crowdpool: a category description refused (K34)" }),
    CONTACT_DETAIL: t({ message: "It holds an @ or six or more digits close together, which reads as an address or a phone number. Write a price or a date in words.", context: "the Store, Crowdpool: a category description refused (K34)" }),
  };

  /**
   * A refusal from ENGINE or FLOW, by its code. Codes the room meets are worded here; anything else falls back to the
   * server's own words, then to one plain line, never to a raw code.
   */
  const pressRefused = (code: string | null, server: string | null): string => {
    const known: Record<string, string> = {
      OWN_OFFER: t({ message: "This is your own offer, so another steward, or the village, answers it.", context: "the Store, Crowdpool: a press refused" }),
      OWN_DELIVERY: t({ message: "You are named on this offer, so someone else gives the keys on its deliveries.", context: "the Store, Crowdpool: a press refused" }),
      OFFER_NOT_CONFIRMED: t({ message: "Nothing is delivered on an offer its person has not confirmed.", context: "the Store, Crowdpool: a press refused" }),
      PREVIEW_STALE: t({ message: "The shortlist changed since this preview, so nobody was emailed. Read the preview again.", context: "the Store, Crowdpool: a press refused" }),
      ACCEPT_ALL_SHUT: t({ message: "Accept all is shut on the server's own reading. Nobody was emailed.", context: "the Store, Crowdpool: a press refused" }),
      LOT_TAKEN: t({ message: "Another offer holds that lot.", context: "the Store, Crowdpool: a press refused" }),
      LOT_HELD: t({ message: "An offer holds one of those lots, so it cannot be taken out.", context: "the Store, Crowdpool: a press refused" }),
      LOT_UNASSIGNED: t({ message: "Choose the lot first.", context: "the Store, Crowdpool: a press refused" }),
      NOT_NEXT: t({ message: "A freed place goes to the first offer on the waitlist.", context: "the Store, Crowdpool: a press refused" }),
      NO_FREE_PLACE: t({ message: "No place is free for this offer.", context: "the Store, Crowdpool: a press refused" }),
      OFFER_REFUSED: t({ message: "The offer does not meet its place's minimum there.", context: "the Store, Crowdpool: a press refused" }),
      SETTINGS_INCOMPLETE: t({ message: "The settings have blanks, so offers cannot open.", context: "the Store, Crowdpool: a press refused" }),
      SETTINGS_LOCKED: t({ message: "Offers have been sent, so how it runs and the currency stay as they are.", context: "the Store, Crowdpool: a press refused" }),
      SLUG_TAKEN: t({ message: "Another campaign has that address.", context: "the Store, Crowdpool: a press refused" }),
      NOT_A_MOVE: t({ message: "That answer is not open from the offer's state.", context: "the Store, Crowdpool: a press refused" }),
      NOTHING_CHANGED: t({ message: "Nothing changed: it was already so.", context: "the Store, Crowdpool: a press refused" }),
      CASH_AT_FACE: t({ message: "Cash counts at its amount; it is never agreed.", context: "the Store, Crowdpool: a press refused" }),
      APPROVALS_MISSING: t({ message: "Offers open once the village has recorded that its approvals are in place.", context: "the Store, Crowdpool: why offers cannot open" }),
      BAD_BODY: t({ message: "Something in the form was missing or unreadable. Nothing changed.", context: "the Store, Crowdpool: a press refused" }),
      NO_CAMPAIGN: t({ message: "That campaign is not on record any more. Read the room again.", context: "the Store, Crowdpool: a press refused" }),
      NO_CATEGORY: t({ message: "That category is not in this campaign any more. Read the lots again.", context: "the Store, Crowdpool: a press refused (K34)" }),
      BAD_DESCRIPTION: t({ message: "The description was refused as it stands. Read it again, and write prices and dates in words.", context: "the Store, Crowdpool: a press refused (K34)" }),
      VALUE_LOCKED_AT_CONFIRM: t({ message: "Its person confirmed against these values, so they hold. A change is a new offer, or an add-on valued on its own.", context: "the Store, Crowdpool: a press refused (K32)" }),
      TEST_MARK_LOCKED: t({ message: "The campaign holds offers, so its test mark stays as it is. A test is a fresh campaign.", context: "the Store, Crowdpool: a press refused, the test mark after an offer (K46)" }),
      TEST_NOT_SHARED: t({ message: "A test campaign is never shared to the hub, and a shared campaign cannot become a test.", context: "the Store, Crowdpool: a press refused, the test mark and the hub (K46)" }),
      TEST_REMOVAL_UNWIRED: t({ message: "It was not removed: part of the village is not ready to remove a test campaign yet, so nothing was removed.", context: "the Store, Crowdpool: a press refused, a removal not wired yet (K46)" }),
      NOT_A_TEST_CAMPAIGN: t({ message: "Only a test campaign can be removed. This one is real, so it stays.", context: "the Store, Crowdpool: a press refused, removing a real campaign (K46)" }),
      CONFIRM_MISMATCH: t({ message: "The name typed does not match the campaign's, so nothing was removed.", context: "the Store, Crowdpool: a press refused, the removal's confirmation (K46)" }),
      TEST_REACHED_LEDGER: t({ message: "It was not removed: something from it reached a ledger, so it stays on record.", context: "the Store, Crowdpool: a press refused, a test campaign that reached a ledger (K46)" }),
      TEST_REMOVAL_BUSY: t({ message: "It was not removed: the village was busy with it just then, so nothing was removed. Press again.", context: "the Store, Crowdpool: a press refused, a removal that lost a race; pressing again is safe (K46)" }),
      VALUE_ZERO_CORE_PART: t({ message: "A part that counts is never valued at 0, so nothing changed. If it is worth nothing, the person takes it out of the offer.", context: "the Store, Crowdpool: a press refused, 0 on a core part (K41 a)" }),
      VALUE_ZERO_ADD_ON: t({ message: "The add-on was not accepted: its value is 0. An add-on worth nothing is declined, never accepted.", context: "the Store, Crowdpool: a press refused, an add-on accepted at 0 (K41 a)" }),
      VALUE_REQUIRED_AFTER_ACCEPT: t({ message: "This offer is accepted, so a value it counts can be changed to another figure above 0, and never emptied or set to 0: the person's yes needs every part valued. Nothing changed.", context: "the Store, Crowdpool: a press refused, a value cleared after acceptance (K36 b)" }),
      NO_OFFER: t({ message: "That offer is not on record any more. Read the room again.", context: "the Store, Crowdpool: a press refused" }),
      NOT_FOUND: t({ message: "That record is not on file any more. Read the room again.", context: "the Store, Crowdpool: a press refused" }),
      ACCEPT_THROUGH_ACCEPT_ALL: t({ message: "An offer is accepted through accept all, or by offering it a freed place.", context: "the Store, Crowdpool: a press refused" }),
      OWN_OFFER_NO_OTHER_HOLDER: t({ message: "You are named on this offer and nobody else holds the power to answer it. It waits for somebody else who holds the power.", context: "the Store, Crowdpool: a press refused, no notice could cover it (K49)" }),
      NOTICE_RUNNING: t({ message: "A member vote on this offer, or about you, still runs, so this waits until it closes. Nothing changed.", context: "the Store, Crowdpool: a press on an offer that names you (K51)" }),
      NOTICE_ENDED: t({ message: "The notice ended while members were being told, so nothing goes ahead on it. If its vote opened, it still runs and counts.", context: "the Store, Crowdpool: a press on an offer that names you (K52)" }),
      NOTICE_STOPPED: t({ message: "A village vote stopped this answer in this campaign: it stopped you, this offer, or somebody this offer names. Somebody who holds the power and is named on none of them answers it.", context: "the Store, Crowdpool: a press on an offer that names you (K51)" }),
      CAMPAIGN_GONE: t({ message: "This campaign was removed while the press waited, so nothing changed. Read the room again.", context: "the Store, Crowdpool: a press on a campaign removed meanwhile (K48)" }),
      OFFER_GONE: t({ message: "This offer was removed while the press waited, so nothing changed. Read the room again.", context: "the Store, Crowdpool: a press on an offer removed meanwhile (K48)" }),
      NOTICE_NEEDED: t({ message: "You are named on this offer, so the village is told before you answer it. Read what members will see below, and open the notice if you want to go on.", context: "the Store, Crowdpool: a press on an offer that names you (K49)" }),
      NOTICE_NOT_COVERED: t({ message: "A member notice covers agreeing values at or under the person's own figures, shortlisting, waitlisting and accepting, on the lot it names. Somebody else who holds the power gives this answer.", context: "the Store, Crowdpool: a press on an offer that names you (K49)" }),
      NOTICE_UNAVAILABLE: t({ message: "No member notice can open here now, because members cannot reach a vote. Somebody else who holds the power answers this offer.", context: "the Store, Crowdpool: a press on an offer that names you (K49)" }),
      NOTICE_WORDS_CHANGED: t({ message: "What members would read changed while you read it. Read it again before you open the notice.", context: "the Store, Crowdpool: a press on an offer that names you (K49)" }),
      NOTICE_NOT_NEEDED: t({ message: "This offer does not need a member notice: you are not named on it, or somebody else can answer it.", context: "the Store, Crowdpool: a press on an offer that names you (K49)" }),
      BUSY: t({ message: "The village was busy with this just then, so nothing changed. Press again.", context: "the Store, Crowdpool: a press whose lock was not granted in time (K53)" }),
      CURRENCY_AMOUNTS_HELD: t({ message: "Amounts here are in the old currency. Take them out first, or start a new campaign.", context: "the Store, Crowdpool: a currency with other decimals while amounts are stored (K57)" }),
      WITHDRAW_THROUGH_LEAVING: t({ message: "A confirmed co-founder leaves through \"They are leaving\" in Confirmations, which counts the part they worked. Nothing changed.", context: "the Store, Crowdpool: a press refused (K63)" }),
      LEAVING_NOT_CONFIRMED: t({ message: "Only a confirmed co-founder's leaving is recorded here. Nothing changed.", context: "the Store, Crowdpool: a press refused (K63)" }),
      LEAVING_REASON_NEEDED: t({ message: "A reason is needed to record that somebody is leaving.", context: "the Store, Crowdpool: a leaving waits for its reason (K63)" }),
      LEAVING_DAY_OUT_OF_RANGE: t({ message: "That last day cannot be given. It is never before they confirmed, before a role period already confirmed ends, or after today.", context: "the Store, Crowdpool: a press refused (K63)" }),
      LEAVING_PERIODS_OPEN: t({ message: "Something is still not confirmed. Confirm each one, or mark it as not done or with no arrival recorded, first. Nothing changed.", context: "the Store, Crowdpool: a press refused (K65)" }),
      PART_WORKED_SETTLED: t({ message: "What an unfinished role period counts for was settled when the campaign opened, so it stays.", context: "the Store, Crowdpool: a settings save refused, settled at opening (K63)" }),
      CURRENCY_SETTLED: t({ message: "The currency was settled when the campaign opened, so it stays. A campaign in another currency is a new campaign.", context: "the Store, Crowdpool: a settings save refused, the currency settled at opening (K56)" }),
      VALUE_MOVED: t({ message: "Another steward changed this value while the press waited, so nothing changed. Read the offer again.", context: "the Store, Crowdpool: a value moved since the steward read it (K53)" }),
      LOT_OUT_OF_REACH: t({ message: "The offer does not reach that lot's own minimum, so that lot cannot be held for it.", context: "the Store, Crowdpool: a press refused" }),
      LOTS_REFUSED: t({ message: "The file has problems, so no lot was kept. Read its dry run again.", context: "the Store, Crowdpool: a press refused" }),
      VALUE_OVER_CAP: t({ message: "That value is above what this part may be agreed at.", context: "the Store, Crowdpool: a press refused" }),
      SECOND_KEY_SAME_PERSON: t({ message: "You gave the first key, so someone else gives the second.", context: "the Store, Crowdpool: a press refused" }),
      HOLDER_UNVERIFIED: t({ message: "Someone named on the offer has not confirmed their address yet. It waits until they do.", context: "the Store, Crowdpool: a press refused (K16)" }),
      BAD_PART: t({ message: "A part of the offer cannot be read, so it cannot be shortlisted or accepted until the person fixes it.", context: "the Store, Crowdpool: a press refused" }),
      VALUE_ABOVE_CAP: t({ message: "A part is above the most one part may count for, so the offer cannot be shortlisted or accepted.", context: "the Store, Crowdpool: a press refused" }),
      VALUE_BELOW_MINIMUM: t({ message: "On agreed values the offer does not reach its place's minimum.", context: "the Store, Crowdpool: a press refused" }),
      OFFER_NOT_FOUND: t({ message: "That offer is not on record any more. Read the room again.", context: "the Store, Crowdpool: a press refused" }),
      CATEGORY_MINIMUM_DIFFERS: t({ message: "A category's minimum in the file differs from the one the campaign already has, so no lot was kept.", context: "the Store, Crowdpool: a press refused" }),
      PAUSED_REQUIRED: t({ message: "The press did not say whether to pause or resume. Nothing changed.", context: "the Store, Crowdpool: a press refused" }),
      CHANNEL_INVALID: t({ message: "Choose how the money arrived. Nothing changed.", context: "the Store, Crowdpool: a press refused, no way chosen (K58)" }),
      USER_ID_INVALID: t({ message: "The person named for the lease could not be read. Nothing changed.", context: "the Store, Crowdpool: a press refused" }),
      VALUE_NOT_AGREED: t({ message: "Agree the value of each part awaiting valuation first.", context: "the Store, Crowdpool: a press refused (K19)" }),
      // K55: a steward's press on an offer that changed since the page showed it (its `basedOn`). The person's yes answers the
      // same code on their own page (K35), where their own words say it.
      OFFER_CHANGED: t({ message: "This offer changed since this page showed it, so nothing was done. It is shown again as it stands now, and what you typed is kept.", context: "the Store, Crowdpool: a press on an offer that changed since the page showed it (K55)" }),
      VALUE_ABOVE_STATED: t({ message: "That is above what the person stated for this part. To go higher, the person edits their own offer.", context: "the Store, Crowdpool: a press refused (K18)" }),
      NOTICE_REQUIRED: t({ message: "Everyone who holds the power to give this key is named on this offer. No member notice stands in for a key on a delivery, so somebody else who holds it gives it.", context: "the Store, Crowdpool: a press refused, a key on an offer that names every holder (K49)" }),
      ALREADY_CONFIRMED: t({ message: "It was already confirmed. Nothing changed.", context: "the Store, Crowdpool: a press refused" }),
      ALREADY_SIGNED_OFF: t({ message: "Its second key was already given. Nothing changed.", context: "the Store, Crowdpool: a press refused" }),
      PAUSED: t({ message: "This delivery is paused. Resume it first.", context: "the Store, Crowdpool: a press refused" }),
      NOT_CONFIRMED: t({ message: "Its units issue once the delivery is confirmed.", context: "the Store, Crowdpool: a press refused" }),
      NOT_THROUGH_MONEY_IN: t({ message: "Only cash and goods take a second key.", context: "the Store, Crowdpool: a press refused" }),
      NOT_RECORDED_IN_MONEY_IN: t({ message: "Money in holds no record of it yet, so its second key waits.", context: "the Store, Crowdpool: a press refused" }),
      MONEY_IN_REFUSED: t({ message: "Money in refused the second key. Nothing issued.", context: "the Store, Crowdpool: a press refused" }),
      NOT_DUE: t({ message: "This period has not ended yet. It can be confirmed from the day it is due.", context: "the Store, Crowdpool: a press refused, a role period still running (K61)" }),
      RECEIVED_ON_REQUIRED: t({ message: "Cash needs the day it arrived.", context: "the Store, Crowdpool: a press refused" }),
      RECEIVED_ON_INVALID: t({ message: "The day it arrived must be a real day, up to today.", context: "the Store, Crowdpool: a press refused" }),
      NO_ACTOR: t({ message: "Your sign-in could not be read. Sign in again.", context: "the Store, Crowdpool: a press refused" }),
      TEST_CAMPAIGN: t({ message: "This is a test campaign, so nothing is issued, leased or signed off. Nothing changed.", context: "the Store, Crowdpool: a press refused on a test campaign's delivery or money (K46)" }),
    };
    if (code && code in known) return known[code]!;
    if (server && !/^[A-Z_]+$/.test(server) && !/^[a-z_]+$/.test(server)) return server;
    return t({ message: "It did not go through. Nothing changed.", context: "the Store, Crowdpool: a press refused" });
  };

  /** Why a lot cannot be given to an offer (K10's `canPlace`). */
  const place: Record<Extract<PlaceVerdict, { ok: false }>["code"], string> = {
    PLACE_WRONG_MODE: t({ message: "this campaign does not give lots", context: "the Store, Crowdpool: why a lot cannot be held for an offer (K10)" }),
    UNKNOWN_LOT: t({ message: "the lot is unconfirmed, missing, or in another category", context: "the Store, Crowdpool: why a lot cannot be held for an offer (K10)" }),
    VALUE_BELOW_MINIMUM: t({ message: "the offer does not reach the lot's own minimum", context: "the Store, Crowdpool: why a lot cannot be held for an offer (K10)" }),
    HOLDER_UNVERIFIED: t({ message: "someone named on the offer has not confirmed their address", context: "the Store, Crowdpool: why a lot cannot be held for an offer (K10)" }),
  };

  /** Why FLOW has not recorded a lot's lease, for stewards (R19, K17, K24). Keyed by FLOW's codes. */
  const lease: Record<LeaseCode, string> = {
    LEASE_UNITS_SHORT: t({ message: "They do not hold the lot's units yet, beyond what their other leases lock.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    LEASE_RATE_UNSET: t({ message: "The village has not set its token rate, so the lease's units cannot be worked out.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    LOT_NOT_HELD_FOR_PERSON: t({ message: "No confirmed offer holds this lot for this person.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    LOT_ALREADY_LEASED: t({ message: "Another lease already holds this lot.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    LEDGER_LOCK_REFUSED: t({ message: "The ledger refused to lock the lease's units.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    LOT_MINIMUM_UNSET: t({ message: "The lot has no minimum, so the lease has no size.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    NO_ACCOUNT: t({ message: "The person has no account to hold the units yet.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    TOKEN_UNREGISTERED: t({ message: "Village equity is not registered in the ledger yet.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    OFFER_HOLDS_NO_LOT: t({ message: "This offer holds no lot, so there is no lease to record.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
    PLACE_BUSY: t({ message: "Another press holds this lot's place right now. Nothing was written; record it again in a moment.", context: "the Store, Crowdpool: why a lot lease is not recorded (R19)" }),
  };

  /** ROLES' refusals of a role mark, keyed by their codes. */
  const roleMark: Record<RoleMarkCode, string> = {
    module_off: t({ message: "The crowdpool is switched off in this village, so no role can be marked.", context: "the Store, Crowdpool: a role mark refused (ROLES)" }),
    listed_boolean: t({ message: "The mark was neither on nor off. Nothing changed.", context: "the Store, Crowdpool: a role mark refused (ROLES)" }),
    no_such_role: t({ message: "That role is not on record any more. Read the room again.", context: "the Store, Crowdpool: a role mark refused (ROLES)" }),
    bad_id: t({ message: "That role's id could not be read. Nothing changed.", context: "the Store, Crowdpool: a role mark refused (ROLES)" }),
  };

  /** ECON's refusals of a money-in act (reverse, decline, write-off, restatement), keyed by their codes. */
  const moneyIn: Record<MoneyInCode, string> = {
    invalid: t({ message: "Something in the press could not be read: a write-off's first press needs a note, and a restated value must sit within the village's band.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    rate_unset: t({ message: "The village has not set its token rate, so this cannot be worked out.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    too_large: t({ message: "The figure is larger than the ledger can hold.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    duplicate_receipt: t({ message: "That receipt is already on record.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    not_found: t({ message: "That money-in record is not on file any more. Read the room again.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    not_yours: t({ message: "That record is not one this press can reach.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    not_the_record: t({ message: "That press is for a different record.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    wrong_state: t({ message: "The record is not in a state this press can change.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    signoff_self: t({ message: "The person the money came from does not decide on it.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    signoff_not_role: t({ message: "Only someone who holds the power to pay out cash can do this.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    signoff_recorder: t({ message: "You recorded this money, so someone else decides on it.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    held: t({ message: "The record is held, so this waits.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    ledger_refused: t({ message: "The ledger refused it. Nothing moved.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    writeoff_needs_two: t({ message: "A write-off takes two stewards, and you are not one of the village's stewards.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    currency_unset: t({ message: "The village has not set its currency, so this cannot be worked out.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    needs_two_stewards: t({ message: "This takes two different stewards: someone other than the first gives the second press.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    reason_required: t({ message: "Write the reason first. The person reads it.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    not_a_holder: t({ message: "Only someone who holds the power to pay out cash can reverse money in.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
    own_record: t({ message: "This is your own money in, so another steward acts on it.", context: "the Store, Crowdpool: a money-in act refused (ECON)" }),
  };

  /** K35 d: money in's names for what a second ask for one delivery carried differently (`MoneyInFact`). */
  const moneyInFact: Record<MoneyInFact, string> = {
    kind: t({ message: "the kind of money", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    form: t({ message: "the form it came in", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    userId: t({ message: "who it came from", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    amountMinor: t({ message: "the amount", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    currency: t({ message: "the currency", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    earmark: t({ message: "what it was for", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    receivedOn: t({ message: "the day it arrived", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
    rate: t({ message: "the token rate", context: "the Store, Crowdpool: a fact money in compares (K35)" }),
  };
  /** A name money in sends that the room has no words for yet: said as sent, never dropped. */
  const moneyInFactOther = (name: string): string => t({ message: `a fact named ${name}`, context: "the Store, Crowdpool: a fact money in compares that the room has no words for (K35)" });
  /** money in's state for a delivery's record, short, in money in's own terms (ECON's comment on `MONEY_IN_STATUSES`). */
  const moneyInState: Record<MoneyInState, string> = {
    awaiting_holder_yes: t({ message: "recorded, waiting for the person's yes", context: "the Store, Crowdpool: money in's state for a delivery" }),
    awaiting_signoff: t({ message: "the person said yes, waiting for the second key", context: "the Store, Crowdpool: money in's state for a delivery" }),
    in_notice: t({ message: "signed off, in its seven-day member notice, which a village vote can stop", context: "the Store, Crowdpool: money in's state for a delivery" }),
    held: t({ message: "signed off and held", context: "the Store, Crowdpool: money in's state for a delivery" }),
    signed_off: t({ message: "signed off, free to issue", context: "the Store, Crowdpool: money in's state for a delivery" }),
    issued: t({ message: "issued", context: "the Store, Crowdpool: money in's state for a delivery" }),
    reversed: t({ message: "reversed", context: "the Store, Crowdpool: money in's state for a delivery; the hold beside it says whether anything issued (K36 c)" }),
    disowned: t({ message: "disowned: the person said it is not theirs, and nothing issued", context: "the Store, Crowdpool: money in's state for a delivery" }),
    declined: t({ message: "declined, and nothing issued", context: "the Store, Crowdpool: money in's state for a delivery" }),
  };
  /** A state money in sends that the room has no words for yet: said as sent, never dropped. */
  const moneyInStateOther = (name: string): string => t({ message: `a state named ${name}`, context: "the Store, Crowdpool: money in's state the room has no words for" });
  /** The second key's `busy`: the sign-off stands and the issue lost a race. Never a refusal. */
  const issueBusy = t({ message: "Your key is in. The village equity is being issued; press again if it does not show in a minute.", context: "the Store, Crowdpool: the second key stands and its issue lost a race (ECON's busy)" });
  /** A list in the reader's own language ("a, b and c"). PURE. */
  const listOf = (items: readonly string[]): string => new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items);

  const noName = t({ message: "An offer with no name on record", context: "the Store, Crowdpool: an offer whose people have no name" });
  const nameJoin = t({ message: " and ", context: "the Store, Crowdpool: joining two names on one offer" });

  /**
   * K46 (ENGINE bc31a99b): what kept a test campaign from removal, from TEST_REACHED_LEDGER's `what` (items like
   * "money_in.issued:<recordId>"), worded by the part before ":", each said once, in the order first met; anything this
   * room has no words for reads "another record". Null when there is nothing to say. PURE but for the words.
   */
  const removalStood = (what: unknown): string | null => {
    if (!Array.isArray(what)) return null;
    const known: Record<string, string> = {
      "money_in.issued": t({ message: "money in that has issued its units", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
      "money_in.debt_or_write_off": t({ message: "money in that still owes units or had units written off", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
      "money_in.ledger_posting": t({ message: "money in posted to a ledger", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
      "money_in.lock_stands": t({ message: "units still locked on the strength of that money in", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
      "crowdpool_lot_leases": t({ message: "a lot's lease", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
      "crowdpool_deliveries.issued": t({ message: "a delivery that has issued its units", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
      "crowdpool_token_carry": t({ message: "a part of a unit left over from an issue", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" }),
    };
    const said: string[] = [];
    for (const item of what) {
      if (typeof item !== "string" || item.trim() === "") continue;
      const kind = item.split(":")[0].trim();
      const words = Object.prototype.hasOwnProperty.call(known, kind) ? known[kind] : t({ message: "another record", context: "the Store, Crowdpool: what kept a test campaign from removal (K46, ENGINE's `what`)" });
      if (!said.includes(words)) said.push(words);
    }
    if (said.length === 0) return null;
    const list = listOf(said);
    return t({ message: `What stands: ${{list}}.`, context: "the Store, Crowdpool: what kept a test campaign from removal, listed (K46)" });
  };

  return { removalStood, locale, money, wholeUp, count, day, noName, nameJoin, listOf, place, lease, roleMark, moneyIn, moneyInFact, moneyInFactOther, moneyInState, moneyInStateOther, issueBusy, open, assignment, source, lotProblem, descriptionRefused, pressRefused, refusal, acceptCode, problem, state, part, delivery, hold, holdOf, tier, phase, chase, mode, seatKind };
}

export type CrowdpoolWords = ReturnType<typeof useCrowdpoolWords>;
