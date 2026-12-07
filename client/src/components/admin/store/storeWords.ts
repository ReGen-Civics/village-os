/**
 * THE STORE'S WORDS (design/STORE.md 2.4 and 2.17), through lingui at one place, so every view and the rail say the
 * same thing the same way. A figure is said with its unit, where it was read and when; a figure that could not be
 * read says so; a refusal names the power and who holds it.
 */
import { useLingui } from "@lingui/react/macro";
import { formatMoney } from "@shared/money";
import type { Amount, ReadName } from "./picture";
import type { MoreReadName } from "./pictureMore";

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
  const where: Record<ReadName | MoreReadName | "audit", string> = {
    audit: t({ message: "the admin record", context: "the Store, where a figure was read" }),
    resources: t({ message: "the circle budgets", context: "the Store, where a figure was read" }),
    treasuries: t({ message: "the circle treasuries", context: "the Store, where a figure was read" }),
    accounts: t({ message: "the role accounts", context: "the Store, where a figure was read" }),
    owed: t({ message: "the postings owed", context: "the Store, where a figure was read" }),
    redemptions: t({ message: "members' redemptions", context: "the Store, where a figure was read" }),
    orgRedemptions: t({ message: "role accounts' redemptions", context: "the Store, where a figure was read" }),
    exits: t({ message: "the departures", context: "the Store, where a figure was read" }),
    economy: t({ message: "the economy's rules", context: "the Store, where a figure was read" }),
    grants: t({ message: "the mint's grants", context: "the Store, where a figure was read" }),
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
    readFrom: (from: ReadName | MoreReadName | "audit", at: number) => t({ message: `Read from ${where[from]} at ${timeOf(at, locale)}.`, context: "the Store, Now: where and when a figure was read" }),
    loading: t({ message: "Reading…", context: "the Store, Now: a read still out" }),
    unknown: (from: ReadName | MoreReadName | "audit", why: string | null) =>
      // A bare machine code (`module_disabled`, `not_found`) is never shown to a person: the plain sentence is said instead.
      why && !/^[a-z0-9_.-]+$/.test(why.trim())
        ? t({ message: `Could not be read from ${where[from]}: ${why}`, context: "the Store, Now: a read that failed, with the server's words" })
        : t({ message: `Could not be read from ${where[from]}, so it is not shown.`, context: "the Store, Now: a read that failed" }),
    refusedAdmin: (from: ReadName | MoreReadName) => t({ message: `Only an admin reads ${where[from]}.`, context: "the Store, Now: a read only an admin makes" }),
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
    circleBudgets: t({ message: "Circle budgets", context: "the Store, Now: a heading" }),
    noCircleBudgets: t({ message: "No circle has a budget yet.", context: "the Store, Now: no circle budgets" }),
    budgetCap: t({ message: "the most it may issue in a season", context: "the Store, Now: a circle budget that runs as a cap" }),
    budgetBalance: t({ message: "held in its treasury", context: "the Store, Now: a circle budget that runs as a treasury" }),
    roleAccounts: t({ message: "Role accounts", context: "the Store, Now: a heading" }),
    noRoleAccounts: t({ message: "No role account is open.", context: "the Store, Now: no role accounts" }),
    empty: t({ message: "Nothing held", context: "the Store, Now: an account holding nothing" }),
    postingsOwed: t({ message: "Postings owed", context: "the Store, Now: a heading" }),
    postings: (n: number) => (n === 1 ? t({ message: "1 posting that did not go through.", context: "the Store, Now: postings owed" }) : t({ message: `${n} postings that did not go through.`, context: "the Store, Now: postings owed" })),
    noPostings: t({ message: "None owed", context: "the Store, Now: no postings owed" }),
    redemptionsWaiting: t({ message: "Redemptions waiting", context: "the Store, Now: a heading" }),
    members: (n: number) => (n === 1 ? t({ message: "Members': 1 waiting.", context: "the Store, Now: members' redemptions" }) : t({ message: `Members': ${n} waiting.`, context: "the Store, Now: members' redemptions" })),
    accountsWaiting: (n: number) => (n === 1 ? t({ message: "Role accounts': 1 waiting, paid in money for the credits it holds.", context: "the Store, Now: role accounts' redemptions" }) : t({ message: `Role accounts': ${n} waiting, paid in money for the credits they hold.`, context: "the Store, Now: role accounts' redemptions" })),
    accountsNone: t({ message: "Role accounts': none waiting.", context: "the Store, Now: no role account redemptions" }),
    noneWaiting: t({ message: "None waiting", context: "the Store, Now: no redemptions" }),
    departing: t({ message: "Departing members", context: "the Store, Now: a heading" }),
    noDepartures: t({ message: "Nothing to settle", context: "the Store, Now: no departures" }),
    departureState: (name: string, state: string) => t({ message: `${name}: ${state}`, context: "the Store, Now: one departure and its state" }),
    departingBalances: t({ message: "No read gives their balances here. Each person's balances are on Departures, one person at a time.", context: "the Store, Now: departures, where the balances are" }),
    nextSettlement: t({ message: "The next settlement would release", context: "the Store, Now: a heading" }),
    nothingReleased: t({ message: "Nothing, as the rules stand", context: "the Store, Now: the next settlement releases nothing" }),
    grantsWaiting: t({ message: "Grants waiting for a second signer", context: "the Store, Now: a heading" }),
    grants: (n: number) => (n === 1 ? t({ message: "1 grant. Nothing moves until a second signer agrees.", context: "the Store, Now: grants waiting" }) : t({ message: `${n} grants. Nothing moves until a second signer agrees.`, context: "the Store, Now: grants waiting" })),
    noGrants: t({ message: "None waiting", context: "the Store, Now: no grants" }),
    // ── The record ──
    recordHeading: t({ message: "What moved, by whom and when", context: "the Store, the record: the page heading" }),
    recordLede: t({ message: "From the records the village already keeps: cash sent, token lines issued, grants signed, hand mints, redemptions and departures. There is no readable ledger yet, so a transfer between members is not listed here.", context: "the Store, the record: the lede" }),
    recordAll: t({ message: "Everything", context: "the Store, the record: no filter" }),
    recordKind: {
      cash: t({ message: "Cash sent", context: "the Store, the record: a filter" }),
      tokens: t({ message: "Tokens issued", context: "the Store, the record: a filter" }),
      grants: t({ message: "Grants", context: "the Store, the record: a filter" }),
      redemptions: t({ message: "Redemptions", context: "the Store, the record: a filter" }),
      departures: t({ message: "Departures", context: "the Store, the record: a filter" }),
    },
    recordAct: {
      "cash-sent": t({ message: "Cash marked sent", context: "the Store, the record: an act" }),
      "line-issued": t({ message: "Token line issued", context: "the Store, the record: an act" }),
      "grant-signed": t({ message: "Grant signed", context: "the Store, the record: an act" }),
      "grant-declined": t({ message: "Grant turned down", context: "the Store, the record: an act" }),
      "hand-mint": t({ message: "Minted by hand", context: "the Store, the record: an act" }),
      "grant-asked": t({ message: "Grant asked for", context: "the Store, the record: an act" }),
      "redemption-asked": t({ message: "Redemption asked for", context: "the Store, the record: an act" }),
      "redemption-decided": t({ message: "Redemption decided", context: "the Store, the record: an act" }),
      departure: t({ message: "Departure opened", context: "the Store, the record: an act" }),
    },
    byWhom: (who: string) => t({ message: `by ${who}`, context: "the Store, the record: who did it" }),
    forWhom: (who: string) => t({ message: `for ${who}`, context: "the Store, the record: whom it was for" }),
    recordNone: t({ message: "Nothing on the record for this choice.", context: "the Store, the record: no rows" }),
    recordPerson: t({ message: "Only this person", context: "the Store, the record: the person filter" }),
    anyone: t({ message: "Anyone", context: "the Store, the record: no person filter" }),
    open: t({ message: "Open", context: "the Store: a door to where a thing is kept today" }),
    whenRead: (at: string) => new Date(at).toLocaleString(locale, { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }),
    // ── A person ──
    findPerson: t({ message: "Find a person", context: "the Store, the rail: a heading" }),
    pickPerson: t({ message: "Pick a person", context: "the Store, the rail: the field's first choice" }),
    personHeading: (name: string) => t({ message: `${name}'s money`, context: "the Store, one person: the page heading" }),
    personLede: t({ message: "Read from the pages that keep each part today, as you.", context: "the Store, one person: the lede" }),
    personCash: t({ message: "Cash owed to them", context: "the Store, one person: a heading" }),
    personPaid: t({ message: "Cash sent to them", context: "the Store, one person: a heading" }),
    personLines: t({ message: "Their token lines", context: "the Store, one person: a heading" }),
    personRedemptions: t({ message: "Their redemptions waiting", context: "the Store, one person: a heading" }),
    personDeparture: t({ message: "Their departure", context: "the Store, one person: a heading" }),
    personHeld: t({ message: "What they hold in tokens", context: "the Store, one person: a heading" }),
    personHeldGap: t({ message: "No read gives one member's ledger to someone else yet. Only the cash pay holder will read it, and the member will see who did.", context: "the Store, one person: the held-tokens gap" }),
    personNone: t({ message: "None", context: "the Store, one person: an empty part" }),
    personRefused: t({ message: "Only the holder of the cash pay power reads one member's money.", context: "the Store, one person: refused" }),
    personUnknown: t({ message: "No such person on the roster.", context: "the Store, one person: an id that is not a member" }),
    thisMoon: t({ message: "This moon", context: "the Store, the rail: a heading" }),
    moonMembersOnly: t({ message: "Open to members of the village.", context: "the Store, the rail: This moon, when the budget is read by members only and this person is not one yet" }),
    moonSign: t({ message: "Sign to open it", context: "the Store, the rail: This moon, the door to where the membership agreement is signed" }),
    roads: t({ message: "Pay roads with a move left", context: "the Store, Now: a heading" }),
    openRoad: (name: string) => t({ message: `Open ${name}'s pay road`, context: "the Store, Now: a door to one recap's road" }),
    moonDays: (from: string, to: string) => t({ message: `${from} to ${to}`, context: "the Store, the rail: the moon's first and last day" }),
  };
}

export type StoreWords = ReturnType<typeof useStoreWords>;
