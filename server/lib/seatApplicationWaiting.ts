/**
 * WHAT WAITS ON A HOLDER: the task board's "Waiting on you" group, and the
 * one reminder (shared/waitingOnYou.ts holds the contract and the words).
 *
 * ── WHO AN APPLICATION WAITS ON ────────────────────────────────────────────
 *
 * `waitsOn` is `adoptRefusal` asked of every live holder, the very rule the
 * adopt route and the application page's button ask. So the board lists an
 * application exactly when its page would offer that holder "Align for the
 * village", and never to its own candidate.
 *
 * ── A FIXED NUMBER OF READS ────────────────────────────────────────────────
 *
 * The board reads the waiting applications once, their seats and circles
 * once, and the members once, however many rows come back. The drafts half
 * reads the open drafts with their changes (two statements) and their batches
 * (one). Nothing is read per row.
 *
 * ── ONE REMINDER, NEVER MORE ───────────────────────────────────────────────
 *
 * Forty eight hours after an application was written, a holder it still waits
 * on hears once more, in the bell only: the type has no email cadence in
 * server/lib/notify.ts. The dedupe key is per application and holder, so the
 * hourly job can run as often as it likes and the spine writes one row. A
 * holder who acted moved the application out of `awaiting-holder`, and the
 * job reads nothing else, so nobody is reminded of a decision already made.
 * For somebody who holds the role now that one reminder may say to wait, and
 * names the day (shared/renewalPay.ts). It is still the one.
 */
import type { Pool } from "mysql2/promise";
import type { HandOpenerRule } from "../../shared/powerHands";
import { whoMayPutHandToVillage } from "../../shared/powerHands";
import { isVillageHeld, type Capability } from "../../shared/capabilities";
import { ADOPTING_POWER, adoptRefusal, applicationHref } from "../../shared/seatApplications";
import { civilDateKey } from "../../shared/lunar";
import {
  draftAdds,
  REMINDER_AFTER_MS,
  REVIEW_QUEUE_HREF,
  structureReviewHref,
  WAITING_COPY,
  type WaitingApplication,
  type WaitingDraft,
} from "../../shared/waitingOnYou";
import { awaitingHolderApplications, seatsWithCircles, type StoredApplication } from "../repos/seatApplications";
import { batchIdsOf } from "../repos/externalProposals";
import { villageHeldCapabilities } from "./capabilityHolding";
import { listDrafts } from "./orgDrafts";
import type { NotifyInput } from "./notify";
import type { KeyHolders } from "./moonReview";
import { renewalRisks } from "./renewalPay";
import { firstDayOf } from "./seatApplicationCloser";
import type { SeatCalendar } from "../../shared/seatTerms";

/**
 * SOMEBODY WHO HOLDS THE ROLE NOW IS NEVER URGED ON (23 Dec 2026): accepting them before their invoice is in and approved could leave days off it
 * (shared/renewalPay.ts), so the row and the reminder name the days when it is safe. One read for the whole list.
 */
const renewalsAmong = (pool: Pool, apps: readonly StoredApplication[], calendar: () => SeatCalendar, keyHolders: KeyHolders) =>
  renewalRisks(pool, apps.map((a) => ({ ...a, begins: firstDayOf(a, calendar()) })), { now: new Date(), timeZone: calendar().timezone || "UTC", keyHolders });

/** The live holders who may adopt this application: every holder `adoptRefusal` lets through. */
export function waitsOn(rule: HandOpenerRule, a: Pick<StoredApplication, "candidateUserId">): string[] {
  if (rule.who !== "live-holders") return [];
  return rule.holders.filter((h) => adoptRefusal(rule, h, a.candidateUserId) === null);
}

export interface WaitingReadDeps {
  pool: Pool;
  /** Every member, read once: the first name on each row. */
  allMembers(): Promise<Array<{ id: string; name?: string | null }>>;
  firstName(name: string): string;
  timezone: string;
  /** The village's seasons, for the day each application begins. */
  calendar: () => SeatCalendar;
  /** Who may approve an invoice somebody's renewal waits for. */
  liveHoldersOf(capability: string): Promise<string[]>;
}

/** The applications waiting on `viewerId`, oldest first, in a fixed number of reads. */
export async function applicationsWaitingOn(deps: WaitingReadDeps, rule: HandOpenerRule, viewerId: string): Promise<WaitingApplication[]> {
  // Not a holder: nothing waits on them, and nothing is read.
  if (rule.who !== "live-holders" || !rule.holders.includes(viewerId)) return [];
  const mine = (await awaitingHolderApplications(deps.pool)).filter((a) => waitsOn(rule, a).includes(viewerId));
  if (mine.length === 0) return [];
  const seats = await seatsWithCircles(deps.pool, Array.from(new Set(mine.flatMap((a) => a.seatIds))));
  const byId = new Map(seats.map((s) => [s.id, s]));
  const people = new Map((await deps.allMembers()).map((m) => [String(m.id), String(m.name ?? "")]));
  const renewals = await renewalsAmong(deps.pool, mine, deps.calendar, deps.liveHoldersOf);
  return mine.map((a) => {
    const renewal = renewals.get(a.id);
    const here = a.seatIds.map((id) => byId.get(id));
    const circles: string[] = [];
    for (const s of here) if (s?.circle && !circles.includes(s.circle)) circles.push(s.circle);
    return {
      id: a.id,
      href: applicationHref(a.id),
      seats: a.seatIds.map((id, i) => here[i]?.name ?? id),
      circles,
      applicant: deps.firstName(people.get(a.candidateUserId) ?? ""),
      appliedOn: civilDateKey(a.createdAt, deps.timezone || "UTC"),
      ...(renewal ? { renewal } : {}),
    };
  });
}

/**
 * The open drafts a submitted proposal made, for a reader who may publish
 * them. A draft somebody typed by hand is their own work in progress and
 * waits on nobody, so only drafts with a source proposal are listed.
 */
export async function draftsWaiting(pool: Pool): Promise<WaitingDraft[]> {
  const open = (await listDrafts(pool, { status: "open" })).filter((d) => !!d.sourceProposalId);
  if (open.length === 0) return [];
  const batches = await batchIdsOf(pool, open.map((d) => d.sourceProposalId as string));
  return open.map((d) => {
    const batch = batches.get(d.sourceProposalId as string);
    return { id: d.id, title: String(d.title ?? ""), ...draftAdds(d.changes), href: batch ? structureReviewHref(batch) : REVIEW_QUEUE_HREF };
  });
}

export interface ReminderDeps {
  pool: Pool;
  notify(input: NotifyInput): Promise<unknown>;
  liveHoldersOf(capability: string): Promise<string[]>;
  calendar: () => SeatCalendar;
}

/** Remind each holder an aged application still waits on, once. Answers how many reminders the spine was asked for. */
export async function remindWaitingHolders(deps: ReminderDeps): Promise<number> {
  const aged = await awaitingHolderApplications(deps.pool, REMINDER_AFTER_MS / 1000);
  if (aged.length === 0) return 0;
  const rule = whoMayPutHandToVillage(
    isVillageHeld(ADOPTING_POWER as Capability, await villageHeldCapabilities(deps.pool)),
    await deps.liveHoldersOf(ADOPTING_POWER),
  );
  const seats = await seatsWithCircles(deps.pool, Array.from(new Set(aged.flatMap((a) => a.seatIds))));
  const nameOf = new Map(seats.map((s) => [s.id, s.name]));
  const renewals = await renewalsAmong(deps.pool, aged, deps.calendar, deps.liveHoldersOf);
  let asked = 0;
  for (const a of aged) {
    const renewal = renewals.get(a.id);
    for (const holder of waitsOn(rule, a)) {
      asked += 1;
      // The same key as below: a holder hears once, whichever of the three it is.
      if (renewal?.sent) {
        await deps.notify({
          userId: holder,
          type: "seat_application_reminder",
          title: `Wait for the invoice from ${renewal.name} to be approved before you accept`,
          body: "They hold the role now, and that invoice is sent and not approved yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.",
          link: applicationHref(a.id),
          actorUserId: null,
          dedupeKey: `sa:${a.id}:remind:${holder}`,
          words: { key: "waiting.renewalSent", params: { name: renewal.name } },
        });
        continue;
      }
      if (renewal) {
        await deps.notify({
          userId: holder,
          type: "seat_application_reminder",
          title: `Wait for the invoice from ${renewal.name} to be approved before you accept`,
          body: `They hold the role now, and that invoice, due by ${renewal.dueOn}, is not in yet. Accepting before it is approved could leave days of pay off it. Tasks on your profile says when to accept.`,
          link: applicationHref(a.id),
          actorUserId: null,
          dedupeKey: `sa:${a.id}:remind:${holder}`,
          words: { key: "waiting.renewal", params: { name: renewal.name, dueOn: renewal.dueOn } },
        });
        continue;
      }
      await deps.notify({
        userId: holder,
        type: "seat_application_reminder",
        title: WAITING_COPY.reminderTitle(a.seatIds.map((id) => nameOf.get(id) ?? id)),
        body: WAITING_COPY.reminderBody,
        link: applicationHref(a.id),
        actorUserId: null,
        dedupeKey: `sa:${a.id}:remind:${holder}`,
        words: a.seatIds.length
          ? { key: "waiting.applicationReminder", params: { roles: a.seatIds.map((id) => nameOf.get(id) ?? id) } }
          : { key: "waiting.applicationReminderNoRole", params: {} },
      });
    }
  }
  return asked;
}
