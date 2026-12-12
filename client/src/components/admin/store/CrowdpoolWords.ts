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
import { formatMoney } from "@shared/money";
import type { CampaignMode, OfferState, PartKind, SeatKind } from "@shared/crowdpool/model";
import type { RefusalCode, SettingsProblem } from "@shared/crowdpool/checks";
import type { AcceptAllCode } from "@shared/crowdpool/tally";
import type { DeliveryState } from "@shared/crowdpool/states";
import type { Hold } from "@shared/crowdpool/tokens";
import type { CampaignPhase } from "./CrowdpoolApi";
import type { ChaseKey, TallyKey } from "./CrowdpoolFigures";
import { dayText } from "./storeWords";

/**
 * A moment written in the village's zone, with the zone named (research REC-41: read from anywhere, a date reads the
 * same and names the village's zone). PURE.
 */
export function whenText(iso: string, timeZone: string, locale = "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return `${d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone })} (${timeZone})`;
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

export function useCrowdpoolWords(currency: string) {
  const { t, i18n } = useLingui();
  const locale = i18n.locale || "en";
  const money = (minor: number) =>
    currency ? formatMoney(minor, currency, undefined, locale) : t({ message: `${minor} (no currency set yet)`, context: "the Store, Crowdpool: an amount before the campaign has a currency" });
  const count = (n: number) => n.toLocaleString(locale);
  /** A calendar day (YYYY-MM-DD, already the village's), written the site's way. */
  const day = (iso: string) => dayText(iso, locale);

  const refusal: Record<RefusalCode, string> = {
    SETTINGS_INCOMPLETE: t({ message: "The campaign's settings have blanks, so it takes no offers yet.", context: "the Store, Crowdpool: an offer's check" }),
    PLACE_WRONG_MODE: t({ message: "It asks for a kind of place this campaign does not run.", context: "the Store, Crowdpool: an offer's check" }),
    UNKNOWN_CATEGORY: t({ message: "It names a lot category this campaign does not have.", context: "the Store, Crowdpool: an offer's check" }),
    UNKNOWN_LOT: t({ message: "It names a lot this campaign does not have, or one outside its category.", context: "the Store, Crowdpool: an offer's check" }),
    TOO_MANY_PREFERENCES: t({ message: "It ranks more lots than the campaign allows, or one lot twice.", context: "the Store, Crowdpool: an offer's check" }),
    CASH_ONLY: t({ message: "It brings cash and nothing else. Every co-founder brings a role; cash alone goes to the investor route.", context: "the Store, Crowdpool: an offer's check" }),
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
        const floor = money(f.valueFloor);
        const gap = money(Math.max(0, f.valueFloor - f.valueHave));
        return t({ message: `Shortlisted value is ${have}, ${gap} short of the value floor of ${floor}.`, context: "the Store, Crowdpool: why accept all is shut" });
      },
      CASH_FLOOR_NOT_MET: () => {
        const have = money(f.cashHave);
        const floor = money(f.cashFloor);
        const gap = money(Math.max(0, f.cashFloor - f.cashHave));
        return t({ message: `Shortlisted cash is ${have}, ${gap} short of the cash floor of ${floor}.`, context: "the Store, Crowdpool: why accept all is shut" });
      },
      SHORTLISTED_OFFER_REFUSED: () => t({ message: "A shortlisted offer fails its own checks. Its card says which.", context: "the Store, Crowdpool: why accept all is shut" }),
      LOT_UNASSIGNED: () => t({ message: "A shortlisted offer has no lot assigned yet.", context: "the Store, Crowdpool: why accept all is shut" }),
      LOT_TWICE: () => t({ message: "One lot is assigned to two shortlisted offers.", context: "the Store, Crowdpool: why accept all is shut" }),
      SETTINGS_INCOMPLETE: () => t({ message: "The campaign's settings have blanks.", context: "the Store, Crowdpool: why accept all is shut" }),
      COMMENT_WINDOW_OPEN: () => t({ message: "The members' comment window on the shortlist is still open.", context: "the Store, Crowdpool: why accept all is shut" }),
    };
    return words[code]();
  };

  const problem: Record<SettingsProblem, { line: string; door: string }> = {
    mode: { line: t({ message: "The campaign does not say whether it runs by lots or by seats.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Choose lots or seats", context: "the Store, Crowdpool: the door to a blank setting" }) }, // voice-ok: R10, a campaign runs by lots or by seats; a seat here is a place in the village, never a role
    currency: { line: t({ message: "No currency is set, so no figure can be worked out.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the currency", context: "the Store, Crowdpool: the door to a blank setting" }) },
    maxYears: { line: t({ message: "The most years a part may take is blank.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the most years", context: "the Store, Crowdpool: the door to a blank setting" }) },
    valuePerSeat: { line: t({ message: "The value each seat brings is blank.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set the value per seat", context: "the Store, Crowdpool: the door to a blank setting" }) }, // voice-ok: R10, a seat is a place in the village, never a role
    seats: { line: t({ message: "The number of seats is blank.", context: "the Store, Crowdpool: a blank setting" }), door: t({ message: "Set how many seats", context: "the Store, Crowdpool: the door to a blank setting" }) }, // voice-ok: R10, a seat is a place in the village, never a role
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
    knowledge: t({ message: "Knowledge", context: "the Store, Crowdpool: a kind of part" }),
    other: t({ message: "Other", context: "the Store, Crowdpool: a kind of part" }),
  };

  const delivery: Record<DeliveryState, string> = {
    upcoming: t({ message: "Upcoming", context: "the Store, Crowdpool: a delivery's state" }),
    due: t({ message: "Due", context: "the Store, Crowdpool: a delivery's state" }),
    behind: t({ message: "Behind: time for a talk", context: "the Store, Crowdpool: a delivery's state" }),
    delivered: t({ message: "Delivered, says the person", context: "the Store, Crowdpool: a delivery's state" }),
    confirmed: t({ message: "Confirmed", context: "the Store, Crowdpool: a delivery's state" }),
    paused: t({ message: "Paused", context: "the Store, Crowdpool: a delivery's state" }),
  };

  const hold: Record<Hold, string> = {
    "legal-ruling": t({ message: "Held until counsel rules on cash tokens", context: "the Store, Crowdpool: why a delivery's tokens wait" }),
    "money-in-unbuilt": t({ message: "Held until the village can record money and goods in", context: "the Store, Crowdpool: why a delivery's tokens wait" }),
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
    seats: t({ message: "By seats: each co-founder takes a seat, all at one price", context: "the Store, Crowdpool: how a campaign runs" }), // voice-ok: R10, a seat is a place in the village, never a role
  };

  const seatKind: Record<SeatKind, string> = {
    person: t({ message: "A person", context: "the Store, Crowdpool: who makes an offer" }),
    household: t({ message: "A household", context: "the Store, Crowdpool: who makes an offer" }),
    organisation: t({ message: "An organisation", context: "the Store, Crowdpool: who makes an offer" }),
  };

  const noName = t({ message: "An offer with no name on record", context: "the Store, Crowdpool: an offer whose people have no name" });
  const nameJoin = t({ message: " and ", context: "the Store, Crowdpool: joining two names on one offer" });

  return { locale, money, count, day, noName, nameJoin, refusal, acceptCode, problem, state, part, delivery, hold, tier, phase, chase, mode, seatKind };
}

export type CrowdpoolWords = ReturnType<typeof useCrowdpoolWords>;
