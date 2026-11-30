/**
 * THE COMMAND CENTRE'S WORDS (the Store's 6D slice 2), through lingui at one place: the six tiles, the flow picture, the
 * rooms and Lately. A figure is always said with its unit; a count of one is said as one.
 */
import { useLingui } from "@lingui/react/macro";
import { formatMoney } from "@shared/money";
import type { Money } from "@shared/storeVitals";
import type { TileWords } from "./vitalTiles";
import type { StoreTileId } from "./vitalTiles";

export function useCommandWords(tokenName: (slug: string) => string) {
  const { t, i18n } = useLingui();
  const locale = i18n.locale || "en";
  const money = (m: Money) => formatMoney(m.minor, m.currency, undefined, locale);
  const tiles: TileWords = {
    money,
    token: (amount, slug) => `${amount.toLocaleString(locale, { maximumFractionDigits: 18 })} ${tokenName(slug)}`,
    notKnown: t({ message: "Not known", context: "the Store, a vital: its read failed" }),
    closed: t({ message: "Closed to you", context: "the Store, a vital: the room behind it is closed to this person" }),
    reading: t({ message: "Reading", context: "the Store, a vital: still being read" }),
    readAt: (iso) => {
      const at = new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
      return t({ message: `Read at ${at}`, context: "the Store, a vital: when it was read" });
    },
    purseLine: (planned, promised) => t({ message: `of ${planned} planned. ${promised} promised.`, context: "the Store, the Left this moon vital: its line" }),
    noMoon: t({ message: "No budget this moon", context: "the Store, the Left this moon vital: no cash budget is set" }),
    owedLine: (people, lines) => {
      const p = people === 1 ? t({ message: "1 person", context: "the Store, the Payouts waiting vital" }) : t({ message: `${people} people`, context: "the Store, the Payouts waiting vital" });
      const l = lines === 1 ? t({ message: "1 line of cash owed", context: "the Store, the Payouts waiting vital" }) : t({ message: `${lines} lines of cash owed`, context: "the Store, the Payouts waiting vital" });
      return `${p}, ${l}`;
    },
    nothingOwed: t({ message: "Nothing owed", context: "the Store, the Payouts waiting vital: no cash owed" }),
    invoicesValue: (n, atLeast) => (atLeast ? t({ message: `At least ${n}`, context: "the Store, the Invoices waiting vital: a floor" }) : String(n)),
    invoicesLine: t({ message: "Moon invoices waiting for approval", context: "the Store, the Invoices waiting vital: its line" }),
    outstandingValue: (first, more) => (more === 0 ? first : t({ message: `${first} and ${more} more`, context: "the Store, the Outstanding vital: the first token and how many more" })),
    outstandingLine: (launch) =>
      launch
        ? t({ message: "Token lines not yet issued. They issue at launch.", context: "the Store, the Outstanding vital: its line before launch" })
        : t({ message: "Token lines approved or waiting, not yet issued", context: "the Store, the Outstanding vital: its line" }),
    nothingOutstanding: t({ message: "Nothing outstanding", context: "the Store, the Outstanding vital: no token lines" }),
    flowValue: (out) => (out ? t({ message: `${out} out`, context: "the Store, the This moon in and out vital: what went out" }) : t({ message: "Nothing out yet", context: "the Store, the This moon in and out vital" })),
    flowLine: (inn, returned) =>
      returned
        ? t({ message: `In: ${inn}. Reversed: ${returned}.`, context: "the Store, the This moon in and out vital: its line" })
        : t({ message: `In: ${inn}.`, context: "the Store, the This moon in and out vital: its line" }),
    nothingMoved: t({ message: "Nothing yet", context: "the Store, the This moon in and out vital: no money moved" }),
    investorsValue: (n) => (n === 1 ? t({ message: "1 holds a key", context: "the Store, the Investors vital" }) : t({ message: `${n} hold a key`, context: "the Store, the Investors vital" })),
    investorsLine: t({ message: "to the investor page. No new interest waits.", context: "the Store, the Investors vital: its line when no investor answer waits for a decision" }),
    investorsWaiting: (n) =>
      n === 1
        ? t({ message: "to the investor page. 1 investor waits for an answer.", context: "the Store, the Investors vital: its line, one investor answer waiting for a decision" })
        : t({ message: `to the investor page. ${n} investors wait for an answer.`, context: "the Store, the Investors vital: its line, investor answers waiting for a decision" }),
    andMore: (first, more) => t({ message: `${first} and ${more} more`, context: "the Store, a vital: the first currency and how many more" }),
  };
  const names: Record<StoreTileId, string> = {
    "store.purse": t({ message: "Left this moon", context: "the Store, a vital's name" }),
    "store.owed": t({ message: "Payouts waiting", context: "the Store, a vital's name" }),
    "store.invoices": t({ message: "Invoices waiting", context: "the Store, a vital's name" }),
    "store.outstanding": t({ message: "Outstanding", context: "the Store, a vital's name" }),
    "store.flow": t({ message: "This moon in and out", context: "the Store, a vital's name" }),
    "store.investors": t({ message: "Investors", context: "the Store, a vital's name" }),
  };
  const where: Record<StoreTileId, string> = {
    "store.purse": t({ message: "Open what is held", context: "the Store, where a vital's door goes" }),
    "store.owed": t({ message: "Open what is owed", context: "the Store, where a vital's door goes" }),
    "store.invoices": t({ message: "Open what is promised", context: "the Store, where a vital's door goes" }),
    "store.outstanding": t({ message: "Open what is promised", context: "the Store, where a vital's door goes" }),
    "store.flow": t({ message: "Open the record", context: "the Store, where a vital's door goes" }),
    "store.investors": t({ message: "Open Investors", context: "the Store, where a vital's door goes" }),
  };
  return {
    locale,
    money,
    tiles,
    names,
    where,
    vitals: t({ message: "Vitals", context: "the Store, the command centre: the tiles' heading" }),
    again: t({ message: "Try again", context: "the Store, a vital: read it again" }),
    heading: t({ message: "The Store", context: "the Store, the command centre: the page heading" }),
    needs: t({ message: "Needs you here", context: "the Store, the command centre: a section" }),
    flow: t({ message: "Money in and out, this moon", context: "the Store, the command centre: the picture's heading" }),
    inn: t({ message: "In", context: "the Store, the flow picture: money in" }),
    purse: t({ message: "The village's purse", context: "the Store, the flow picture: the middle" }),
    out: t({ message: "Out", context: "the Store, the flow picture: money out" }),
    payments: (n: number) => (n === 1 ? t({ message: "1 payment", context: "the Store, the flow picture" }) : t({ message: `${n} payments`, context: "the Store, the flow picture" })),
    leftOf: (left: string) => t({ message: `${left} left`, context: "the Store, the flow picture: the purse" }),
    bank: t({ message: "The bank balance is not kept here.", context: "the Store, the flow picture: under the purse" }),
    waiting: t({ message: "Payouts waiting", context: "the Store, the flow picture: the cards' heading" }),
    owedFor: (lines: number) => (lines === 1 ? t({ message: "1 line owed", context: "the Store, a payout card" }) : t({ message: `${lines} lines owed`, context: "the Store, a payout card" })),
    toPay: t({ message: "Open to pay", context: "the Store, a payout card: opens the cash desk, where the payment is recorded" }),
    moreWaiting: (n: number) => t({ message: `and ${n} more waiting`, context: "the Store, the flow picture: payout cards not drawn" }),
    inWords: (out: string, left: string, owed: string) => t({ message: `In words: this moon ${out} went out, ${left} of the plan is left, and ${owed} waits to be paid.`, context: "the Store, the flow picture: the same in a sentence" }),
    rooms: t({ message: "Rooms, in the order the work goes", context: "the Store, the command centre: a section" }),
    roomName: {
      pay: t({ message: "Pay", context: "the Store, a room's name: the cash desk" }),
      books: t({ message: "Held, owed, promised", context: "the Store, a room's name: the three panels of figures" }),
      mint: t({ message: "Tokens and the mint", context: "the Store, a room's name" }),
      record: t({ message: "The record", context: "the Store, a room's name" }),
      investors: t({ message: "Investors", context: "the Store, a room's name" }),
      plans: t({ message: "Capital plans", context: "the Store, a room's name" }),
    } as Record<"pay" | "books" | "mint" | "record" | "investors" | "plans", string>,
    roomLine: {
      pay: t({ message: "From approved work to people paid: invoices, token lines, cash.", context: "the Store, a room's line" }),
      books: t({ message: "Every figure the village holds, owes and has promised, with where it was read.", context: "the Store, a room's line" }),
      mint: t({ message: "Issue a token by hand, and sign a grant.", context: "the Store, a room's line" }),
      record: t({ message: "What moved, by whom and when.", context: "the Store, a room's line" }),
      investors: t({ message: "Who holds a key, and what an investor may see.", context: "the Store, a room's line" }),
      plans: t({ message: "The village's own planning documents, linked.", context: "the Store, a room's line" }),
    } as Record<"pay" | "books" | "mint" | "record" | "investors" | "plans", string>,
    lately: t({ message: "Lately", context: "the Store, the command centre: a section" }),
    latelyNone: t({ message: "Nothing has moved yet.", context: "the Store, the command centre: Lately is empty" }),
    openRecord: t({ message: "Open the whole record", context: "the Store, the command centre: under Lately" }),
  };
}

export type CommandWords = ReturnType<typeof useCommandWords>;
