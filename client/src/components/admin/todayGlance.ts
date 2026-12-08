/**
 * One sentence for today, and what changed since this person last looked on this device.
 *
 * THE NUMBER IS THE ONE COUNT: decisions waiting on you, as the server defines it for the person reading
 * (shared/reviewInbox.ts, `decisionCounts`). This file never works a count out; it is handed one, or null when the
 * count did not load, and a count that did not load is never said as nothing waiting.
 *
 * The last visit stays in the browser. Nothing here is sent to the server. THE COUNT IS NEVER CARRIED ACROSS PEOPLE:
 * the look this device remembers names whose it was, and somebody else's look is read as no look at all.
 */
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { storedText, writeStored } from "@/lib/safeStorage";

export const LAST_GLANCE_KEY = "admin.lastGlance";

export interface GlanceSnap {
  at: string;
  /** The one count at that look. */
  decisions: number;
  needs: number;
  /** Whose look it was. A look by anybody else is never compared against. */
  who: string;
}

export interface ConnCard {
  module?: string | null;
  key?: string | null;
  title?: string;
  health?: { verdict?: string }[];
}

export interface ConnInput {
  emailConfigured?: boolean;
  stripeConfigured?: boolean;
  cards?: ConnCard[];
  secrets?: { key?: string; configured?: boolean; present?: boolean }[];
}

export type ConnState = "working" | "needs" | "broken";

export interface ConnectionRow {
  id: string;
  name: string;
  state: ConnState;
  word: string;
  detail: string;
}

const WORD: Record<ConnState, MessageDescriptor> = {
  working: msg({ message: "Working", context: "admin home, a connection's state, it works" }),
  needs: msg({ message: "Needs you", context: "admin home, a connection's state, it waits on a person" }),
  broken: msg({ message: "Broken right now", context: "admin home, a connection's state, it fails" }),
};

function secretOn(input: ConnInput, key: string): boolean {
  const row = (input.secrets ?? []).find((s) => s.key === key);
  if (!row) return false;
  return row.configured === true || row.present === true;
}

function cardFor(input: ConnInput, moduleId: string): ConnCard | undefined {
  return (input.cards ?? []).find((c) => c.module === moduleId);
}

/** A saved key is not a check. Only these verdicts mean the last call was fine. */
const CONFIRMED = new Set(["working", "quiet"]);

function verdictsOf(card: ConnCard | undefined): string[] {
  return (card?.health ?? []).map((h) => h.verdict).filter((v): v is string => typeof v === "string" && v.length > 0);
}

/**
 * Failing wins. A mix, a stale reading, or a card with no reading is needs.
 * Listing the card is not the same as a check.
 */
function stateFrom(verdicts: string[]): ConnState {
  if (verdicts.includes("failing")) return "broken";
  if (verdicts.length > 0 && verdicts.every((v) => CONFIRMED.has(v))) return "working";
  return "needs";
}

export function connectionRows(input: ConnInput): ConnectionRow[] {
  const emailKey = input.emailConfigured === true || secretOn(input, "resend_api_key");
  const payKey = input.stripeConfigured === true || secretOn(input, "stripe_secret_key");
  const calendar = cardFor(input, "events");
  const sera = cardFor(input, "saberra");
  const seraKey = secretOn(input, "sera_api_secret");
  const rows: { id: string; name: string; state: ConnState; key: boolean }[] = [
    { id: "email", name: i18n._(msg({ message: "Email", context: "admin home, the name of the email connection" })), state: stateFrom(verdictsOf(cardFor(input, "email"))), key: emailKey },
    { id: "payments", name: i18n._(msg({ message: "Payments", context: "admin home, the name of the payments connection" })), state: stateFrom(verdictsOf(cardFor(input, "payments"))), key: payKey },
    { id: "calendar", name: i18n._(msg({ message: "Calendar", context: "admin home, the name of the calendar connection" })), state: stateFrom(verdictsOf(calendar)), key: false },
    { id: "sera", name: "Sera", state: stateFrom(verdictsOf(sera)), key: seraKey },
  ];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    state: row.state,
    word: i18n._(WORD[row.state]),
    detail: row.state === "broken"
      ? i18n._(msg({ message: "The last call failed.", context: "admin home, a broken connection's detail" }))
      : row.state === "working"
        ? i18n._(msg({ message: "The last check went through.", context: "admin home, a working connection's detail" }))
        : row.key
          ? i18n._(msg({ message: "A key is saved. It has not been confirmed.", context: "admin home, a connection with a saved key that nobody has checked" }))
          : i18n._(msg({ message: "It is not connected yet.", context: "admin home, a connection with no key saved" })),
  }));
}

/**
 * `decisions` is the one count, or null when it did not load: then the sentence says so and never "nothing".
 * `alsoListed` is what the list holds beside the count (blocked rows, applications): with any, "nothing is waiting"
 * is not said either.
 * `unknown` is how many queues did not load. The count is then a floor, and the sentence says so with the words
 * the one count uses everywhere else (reviewInbox/DecisionsLine.tsx): "At least 3 decisions", and, when no queue that
 * loaded holds one, that how many wait is unknown. It never prints a number it does not have.
 */
export function glanceSentence(decisions: number | null, rows: ConnectionRow[], alsoListed = 0, unknown = 0): string {
  const floor = decisions !== null && unknown > 0;
  // With a queue unknown there is no firm zero: "nothing is waiting" is never said.
  const requests = decisions === null || floor ? -1 : decisions === 0 && alsoListed > 0 ? -1 : decisions;
  // "How many decisions wait on you is unknown" is a whole sentence, so what follows it is a new one, not a clause.
  const noNumber = floor && decisions === 0;
  const req =
    decisions === null
      ? i18n._(msg({ message: "The count of decisions did not load", context: "admin home, one sentence for today, the decisions count failed to load" }))
      : noNumber
        ? i18n._(msg({ message: "How many decisions wait on you is unknown", context: "admin home, one sentence for today, some queues did not load" }))
        : floor
          ? i18n._(msg({ message: plural(decisions, { one: "At least # decision", other: "At least # decisions" }), context: "admin home, one sentence for today, a floor of decisions waiting" }))
          : i18n._(msg({ message: plural(decisions, { one: "# decision", other: "# decisions" }), context: "admin home, one sentence for today, decisions waiting" }));
  const broken = rows.filter((r) => r.state === "broken").length;
  const needs = rows.filter((r) => r.state === "needs").length;
  if (broken > 0) {
    const c = i18n._(msg({ message: plural(broken, { one: "# connection is broken right now", other: "# connections are broken right now" }), context: "admin home, one sentence for today, how many connections are broken" }));
    return noNumber
      ? i18n._(msg({ message: `${req}. ${c}.`, context: "admin home, one sentence for today, decisions unknown then connections broken" }))
      : i18n._(msg({ message: `${req}, ${c}.`, context: "admin home, one sentence for today, decisions then connections broken" }));
  }
  if (needs > 0) {
    const c = i18n._(msg({ message: plural(needs, { one: "# connection needs you", other: "# connections need you" }), context: "admin home, one sentence for today, how many connections need a person" }));
    const all = needs === rows.length;
    if (requests === 0) return all ? i18n._(msg({ message: "Every connection needs you.", context: "admin home, one sentence for today, nothing waiting and every connection needs a person" })) : i18n._(msg({ message: `${c}. Everything else is fine.`, context: "admin home, one sentence for today, nothing waiting, some connections need a person" }));
    if (noNumber) return all ? i18n._(msg({ message: `${req}. Every connection needs you.`, context: "admin home, one sentence for today, decisions unknown and every connection needs a person" })) : i18n._(msg({ message: `${req}. ${c}. Everything else is fine.`, context: "admin home, one sentence for today, decisions unknown, some connections need a person" }));
    return all ? i18n._(msg({ message: `${req}, and ${c}.`, context: "admin home, one sentence for today, decisions and every connection needs a person" })) : i18n._(msg({ message: `${req}, ${c}, everything else is fine.`, context: "admin home, one sentence for today, decisions and some connections need a person" }));
  }
  if (requests === 0) return i18n._(msg({ message: "Nothing is waiting, and every connection is fine.", context: "admin home, one sentence for today, all quiet" }));
  return noNumber
    ? i18n._(msg({ message: `${req}. Everything else is fine.`, context: "admin home, one sentence for today, decisions unknown, connections fine" }))
    : i18n._(msg({ message: `${req}, everything else is fine.`, context: "admin home, one sentence for today, decisions waiting, connections fine" }));
}

/** The last look `who` took on this device. A look by somebody else, or one kept before the one count, is no look. */
export function readLastGlance(who: string): GlanceSnap | null {
  const raw = storedText("local", LAST_GLANCE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GlanceSnap;
    if (!parsed || typeof parsed.at !== "string" || typeof parsed.decisions !== "number" || parsed.who !== who) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sinceLastVisit(prev: GlanceSnap | null, decisions: number): string {
  if (!prev) return i18n._(msg({ message: "First look on this device.", context: "admin home, since your last look, no earlier look on this device" }));
  const when = new Date(prev.at);
  const label = Number.isNaN(when.getTime()) ? i18n._(msg({ message: "your last look", context: "admin home, since your last look, the time was not saved" })) : when.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const more = decisions - prev.decisions;
  if (more > 0) return i18n._(msg({ message: plural(more, { one: `# more decision since ${label}.`, other: `# more decisions since ${label}.` }), context: "admin home, since your last look, more decisions are waiting" }));
  if (more < 0) {
    const n = -more;
    return i18n._(msg({ message: plural(n, { one: `# fewer decision since ${label}.`, other: `# fewer decisions since ${label}.` }), context: "admin home, since your last look, fewer decisions are waiting" }));
  }
  return i18n._(msg({ message: `Nothing new since ${label}.`, context: "admin home, since your last look, nothing changed" }));
}

export function rememberGlance(decisions: number, needs: number, who: string, now = new Date()): void {
  const snap: GlanceSnap = { at: now.toISOString(), decisions, needs, who };
  writeStored("local", LAST_GLANCE_KEY, JSON.stringify(snap));
}
