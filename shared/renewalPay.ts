/**
 * A RENEWAL AND THE PAY OF THE MOON IT FALLS IN (23 Dec 2026).
 *
 * Somebody who holds a role and is accepted for it again begins a new agreement, and the present one ends that day
 * (`seatInTransaction`, server/lib/seatApplicationCloser.ts). An invoice counts the agreements in force on the day it is SENT
 * (`loadFrame`, server/lib/moonRecap.ts), so every day before the change falls off an invoice that is not in yet. No day of the
 * calendar is safe by itself: on the next moon's first day, a last invoice still missing drops to nothing. It is safe between two
 * edges: once that invoice is in and approved, and no later than the next moon's first day, so that the new agreement covers a whole
 * moon.
 *
 * SENT IS NOT APPROVED (24 Dec 2026): until the village approves an invoice it can be sent back, and it is counted afresh on the day it
 * is sent again. So one still waiting is asked about too, in words of its own: its days are lost only if it is sent back.
 *
 * So whoever accepts is asked once, and decides knowing. The server holds the question (server/lib/renewalPay.ts): a door answers 409
 * with these facts until it is sent `confirmRenewal: true`. Nothing is refused for good.
 */
import { addDays, daysInclusive } from "./moonRecap";

export interface RenewalRisk {
  /** The holder, by first name. */
  name: string;
  /** The roles of this application they hold now. `only`: it names no other, so "this role" says it. */
  roles: string[];
  only: boolean;
  /** The civil day the present agreement ends, and whether that is today. */
  endsOn: string;
  today: boolean;
  /** Asked before a vote is opened: `endsOn` is the earliest day it can take effect. */
  vote: boolean;
  /** The moon whose invoice is missing, the earlier one when two are. With none missing, the one still waiting. `running`: the moon open today. */
  moon: { firstDay: string; lastDay: string; running: boolean };
  /** Its invoice is sent and not approved yet: its days are lost only if it is sent back. */
  sent?: boolean;
  /** How many of its days would fall off. */
  days: number;
  /** The day that invoice is due, or its approval once it is sent. */
  dueOn: string;
  /** The last day it can be accepted with no day lost once that invoice is in and approved. Null when a later one is at stake too. */
  acceptBy: string | null;
  /** Another moon's invoice, sent and not approved yet, and how many of that moon's days would fall off if it is sent back. */
  also?: { firstDay: string; lastDay: string; days: number };
}

export interface RenewalMoon {
  firstDay: string;
  lastDay: string;
  /** The day its invoice is due, or its approval once it is `sent`. */
  dueOn: string;
  running: boolean;
  /** Its invoice is approved or paid, or nobody waits for one: nothing can fall off it. */
  invoiceIn: boolean;
  /** Its invoice is with the village and not approved, so it can still be sent back. */
  sent?: boolean;
}

export interface RenewalFacts {
  name: string;
  roles: readonly string[];
  only: boolean;
  /** Today in the village's calendar. */
  today: string;
  /** The day the new agreement would take over. Null, or a day gone by: today. */
  begins: string | null;
  vote?: boolean;
  /** The present agreement's first day. Null when it is not known, which counts every day. */
  heldFrom: string | null;
  /** The moon before the change, then the moon it falls in. */
  moons: readonly [RenewalMoon, RenewalMoon];
}

/** What accepting would leave off the person's invoices, or null when no day would be lost. */
export function renewalRisk(f: RenewalFacts): RenewalRisk | null {
  const endsOn = f.begins && f.begins > f.today ? f.begins : f.today;
  const lost = (m: RenewalMoon): number => {
    if (m.invoiceIn) return 0;
    const from = f.heldFrom && f.heldFrom > m.firstDay ? f.heldFrom : m.firstDay;
    const to = m.lastDay < endsOn ? m.lastDay : addDays(endsOn, -1);
    return to < from ? 0 : daysInclusive(from, to);
  };
  // Accepted ahead of its first day: an invoice, or an approval, due before that day is expected to be there by then.
  const expected = (m: RenewalMoon): boolean => endsOn > f.today && m.dueOn >= f.today && m.dueOn < endsOn;
  const atStake = f.moons.filter((m) => lost(m) > 0 && !expected(m));
  if (!atStake.length) return null;
  const last = atStake[atStake.length - 1];
  // An invoice not sent loses its days for certain, so it is the one asked about. With both sent it is the later, which outlasts the other.
  const first = atStake.find((m) => !m.sent) ?? last;
  const also = atStake.find((m) => m !== first && m.sent);
  const now = f.moons[1];
  // A change on a moon's own first day costs that moon nothing; any later one does, until the next moon opens.
  const opensOne = endsOn === now.firstDay && !now.invoiceIn;
  return {
    name: f.name,
    roles: [...f.roles],
    only: f.only,
    endsOn,
    today: endsOn === f.today && !f.vote,
    vote: !!f.vote,
    moon: { firstDay: first.firstDay, lastDay: first.lastDay, running: first.running },
    ...(first.sent ? { sent: true } : {}),
    days: lost(first),
    dueOn: first.dueOn,
    acceptBy: first !== last ? null : opensOne ? endsOn : addDays(now.lastDay, 1),
    ...(also ? { also: { firstDay: also.firstDay, lastDay: also.lastDay, days: lost(also) } } : {}),
  };
}

// ── The words, in English: the server's `message`, for an agent and for any reader that is not a page. The pages say the same in
//    their reader's language from client/src/lib/renewalWords.ts; renewalWords.test.tsx holds the two equal. ──

/** "4 January": the year is never in doubt, a moon or two away. */
export function renewalDay(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
}

const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Who holds the role, and what accepting them now would cost. */
const holds = (r: RenewalRisk): string => (r.only ? `${r.name} holds this role now.` : `${r.name} holds ${listed(r.roles)} now.`);
/** When it is safe. Before a vote, and with a later invoice at stake too, only the first edge can be named. */
const wait = (r: RenewalRisk): string => {
  const by = r.acceptBy && !r.vote ? renewalDay(r.acceptBy) : "";
  return r.sent
    ? `Wait until it is approved${by ? `, then accept by ${by}, and no day is lost.` : "."}`
    : `Wait until that invoice is in and approved (due by ${renewalDay(r.dueOn)})${by ? `, then accept by ${by}, when the next moon begins, and no day is lost.` : "."}`;
};
const span = (m: { firstDay: string; lastDay: string }): string => `the moon from ${renewalDay(m.firstDay)} to ${renewalDay(m.lastDay)}`;
const waiting = (r: RenewalRisk, moon: string): string => `${r.name}'s invoice for ${moon} is sent and not approved yet.`;
/** The other invoice at stake, said before the one asked about. */
const beside = (r: RenewalRisk): string =>
  r.also ? ` ${waiting(r, span(r.also))} If it is sent back once the present agreement has ended, ${r.also.days === 1 ? "one day" : `${r.also.days} days`} could not be on it again.` : "";

/** The question, whole: who holds the role, what would be lost, and when it is safe. */
export function renewalQuestion(r: RenewalRisk): string {
  const moon = r.today && r.moon.running ? "this moon" : span(r.moon);
  const before = r.days === 1 ? "the day" : `the ${r.days} days`;
  const day = renewalDay(r.endsOn);
  const ends = r.today ? "Accepting ends the present agreement today" : r.vote ? `If the village says yes, the present agreement ends on ${day} at the earliest` : `Accepting ends the present agreement on ${day}`;
  const invoice = `${ends}, and ${r.name}'s invoice for ${moon} has not been sent`;
  const loses = r.sent
    ? r.today
      ? `${waiting(r, moon)} ${ends}, and if that invoice is sent back, ${r.moon.running ? `${before} before today could not be on it again` : "none of those days could be on it again"}.`
      : `${waiting(r, moon)} ${ends}. If that invoice is not approved before then and is sent back, ${before} before ${day} could not be on it again.`
    : r.today
      ? `${invoice}, so ${r.moon.running ? `${before} before today would not be on it` : "none of those days would be on it"}.`
      : `${invoice}. If it is not in before then, ${before} before ${day} would not be on it.`;
  return `${holds(r)}${beside(r)} ${loses} ${wait(r)}`;
}
