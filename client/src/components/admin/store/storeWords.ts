/**
 * THE STORE'S WORDS (design/STORE.md 2.4 and 2.17), through lingui at one place, so every view and the rail say the
 * same thing the same way. A figure is said with its unit, where it was read and when; a figure that could not be
 * read says so; a refusal names the power and who holds it.
 */
import { useLingui } from "@lingui/react/macro";
import { formatMoney } from "@shared/money";
import type { Amount, ReadName } from "./picture";

export function amountText(a: Amount, locale = "en"): string {
  if (a.kind === "money") return formatMoney(a.minor, a.currency, undefined, locale);
  return `${a.amount.toLocaleString(locale, { maximumFractionDigits: 18 })} ${a.name}`;
}

/** A day as the site writes one ("Nov 9, 2026"), from a date-only string, read in UTC so it never shifts a day. */
export function dayText(iso: string, locale = "en"): string {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export const timeOf = (at: number, locale = "en") => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

export function useStoreWords() {
  const { t, i18n } = useLingui();
  const locale = i18n.locale || "en";
  const where: Record<ReadName, string> = {
    ledger: t({ message: "the ledger", context: "the Store, where a figure was read" }),
    tokens: t({ message: "the token list", context: "the Store, where a figure was read" }),
    budget: t({ message: "the cash budget", context: "the Store, where a figure was read" }),
    cash: t({ message: "the cash owed", context: "the Store, where a figure was read" }),
    moon: t({ message: "the moon review", context: "the Store, where a figure was read" }),
    board: t({ message: "the pay board", context: "the Store, where a figure was read" }),
  };
  return {
    locale,
    amount: (a: Amount) => amountText(a, locale),
    heading: t({ message: "What the village holds, owes and has promised", context: "the Store, Now: the page heading" }),
    lede: t({ message: "Every figure here is read from the village's own records, with the time it was read. Nothing here moves value.", context: "the Store, Now: the lede" }),
    holds: t({ message: "Holds", context: "the Store, Now: a panel" }),
    owes: t({ message: "Owes", context: "the Store, Now: a panel" }),
    promised: t({ message: "Promised", context: "the Store, Now: a panel" }),
    apart: t({ message: "Shown in each currency and each token. Different ones are never added together.", context: "the Store, Now: under Holds" }),
    heldBy: (name: string) => t({ message: `${name} held by members`, context: "the Store, Now: a token held" }),
    issued: (text: string) => t({ message: `Issued to date: ${text}.`, context: "the Store, Now: what a token's faucets issued" }),
    moonCash: t({ message: "This moon's cash", context: "the Store, Now: the budget figure" }),
    planned: t({ message: "Planned", context: "the Store, Now: a purse" }),
    committed: t({ message: "Already promised", context: "the Store, Now: a purse" }),
    left: t({ message: "Left this moon", context: "the Store, Now: a purse" }),
    overPlan: (text: string) => t({ message: `promised over the plan by ${text}`, context: "the Store, Now: beside Left, when more is promised than planned" }),
    day: (iso: string) => dayText(iso, locale),
    noBudgetFigure: t({ message: "No cash budget counts in this moon yet, so there is no figure.", context: "the Store, Now: the budget read has no figure" }),
    bank: t({ message: "The bank", context: "the Store, Now: a heading" }),
    bankLine: t({ message: "The village's bank balance is not kept here. The platform records what is owed and what was sent, and never holds cash.", context: "the Store, Now: the bank" }),
    cashOwed: t({ message: "Cash owed to members", context: "the Store, Now: a figure" }),
    lines: (n: number) => (n === 1 ? t({ message: "1 line", context: "the Store, Now: cash owed lines" }) : t({ message: `${n} lines`, context: "the Store, Now: cash owed lines" })),
    ofWhich: (text: string) => t({ message: `of which from approved Moon invoices: ${text}`, context: "the Store, Now: cash owed from invoices" }),
    ofWhichNone: t({ message: "none of it from approved Moon invoices", context: "the Store, Now: cash owed from invoices" }),
    nothingOwed: t({ message: "Nothing owed", context: "the Store, Now: no cash owed" }),
    invoicesWaiting: t({ message: "Moon invoices waiting for their approval", context: "the Store, Now: a figure" }),
    invoices: (n: number) => (n === 1 ? t({ message: "1 invoice. Not owed until it is approved.", context: "the Store, Now: waiting invoices" }) : t({ message: `${n} invoices. Not owed until they are approved.`, context: "the Store, Now: waiting invoices" })),
    noInvoices: t({ message: "None waiting this moon", context: "the Store, Now: no waiting invoices" }),
    tokenLines: t({ message: "Token lines not yet issued", context: "the Store, Now: a figure" }),
    noTokenLines: t({ message: "None waiting", context: "the Store, Now: no token lines" }),
    issuesAtLaunch: t({ message: "They issue at launch.", context: "the Store, Now: token lines before the Game starts" }),
    readFrom: (from: ReadName, at: number) => t({ message: `Read from ${where[from]} at ${timeOf(at, locale)}.`, context: "the Store, Now: where and when a figure was read" }),
    loading: t({ message: "Reading…", context: "the Store, Now: a read still out" }),
    unknown: (from: ReadName, why: string | null) =>
      why
        ? t({ message: `Could not be read from ${where[from]}: ${why}`, context: "the Store, Now: a read that failed, with the server's words" })
        : t({ message: `Could not be read from ${where[from]}, so it is not shown.`, context: "the Store, Now: a read that failed" }),
    refusedAdmin: (from: ReadName) => t({ message: `Only an admin reads ${where[from]}.`, context: "the Store, Now: a read only an admin makes" }),
    refusedPower: (title: string, holders: string) =>
      holders
        ? t({ message: `This needs the power "${title}", held by ${holders}.`, context: "the Store, Now: a read refused, the power and its holders" })
        : t({ message: `This needs the power "${title}", and nobody holds it yet.`, context: "the Store, Now: a read refused, nobody holds the power" }),
    refusedServer: (message: string) => t({ message: `Refused: ${message}`, context: "the Store, Now: the server's own refusal" }),
    sumsToZero: t({ message: "Every token sums to zero.", context: "the Store, Now: the ledger's verdict" }),
    notZero: t({ message: "The ledger's checks found a problem. Open the Ledger room.", context: "the Store, Now: the ledger's verdict" }),
    needsYou: t({ message: "Needs you", context: "the Store, the rail: a heading" }),
    needsNone: t({ message: "Nothing in the Store waits on you.", context: "the Store, the rail: nothing waits" }),
    needsUnknown: t({ message: "What waits could not be read.", context: "the Store, the rail: the waiting list failed" }),
    thisMoon: t({ message: "This moon", context: "the Store, the rail: a heading" }),
    moonDays: (from: string, to: string) => t({ message: `${from} to ${to}`, context: "the Store, the rail: the moon's first and last day" }),
  };
}

export type StoreWords = ReturnType<typeof useStoreWords>;
