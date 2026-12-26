/**
 * WHAT ACCEPTING A RENEWAL WOULD LEAVE OFF SOMEBODY'S INVOICE (23 Dec 2026; shared/renewalPay.ts has the rule and why).
 *
 * Every door that accepts somebody into a role asks this before it writes anything: the member door and its vote
 * (server/routes/seatApplications.ts) and an open proposal's (server/routes/openProposalDecide.ts). Each answers 409 with
 * `renewalRefusal` until it is sent `confirmRenewal: true`, so an agent acting for somebody meets the question too. The list of what
 * waits on a holder and its reminder read it as well (server/lib/seatApplicationWaiting.ts).
 *
 * WHO IT IS NEVER ABOUT: somebody new to the role; an agreement with no pay, already ended, or that goes on with another role; a role
 * paid through the crowdpool, which End of Moon writes no pay line for; somebody whose pay route never carries an invoice; an invoice
 * that waits where nobody is left who may approve it, or in a village that answers none, since that wait would never end; a village
 * with End of Moon off.
 *
 * A FIXED NUMBER OF READS, however many applications are asked about: the seatings first, and nothing more when nobody renews.
 */
import type { Pool } from "mysql2/promise";
import type { CycleBounds } from "../../shared/cycleClock";
import { civilDateKey } from "../../shared/lunar";
import {
  daysInclusive, eligibleApprovers, ESCALATE_DAYS, INVOICING_ROUTES, invoiceDueOn, MOON_REVIEW_MODULE, moonDayInstant, termsCarryMoney, workDueOn,
  type ApproverPool, type InvoiceStatus, type PayRouteRecord, type TermsInForce,
} from "../../shared/moonRecap";
import { renewalQuestion, renewalRisk, type RenewalMoon, type RenewalRisk } from "../../shared/renewalPay";
import { crowdpoolTaggedAmong } from "../repos/crowdpoolRoles";
import { roleNamesById } from "../repos/applicationReview";
import { invoicesAreAnswered, invoicesForCycle, payRoutesOf, recapsForCycle, type RecapRow } from "../repos/moonRecaps";
import { firstNames } from "../repos/roleTaskHandoffs";
import { liveSeatingsOf, readApplications } from "../repos/seatApplications";
import { activeClock } from "./gratitude-cycles";
import { heldTermsFor } from "./heldTerms";
import { effectiveLifecycle } from "./modules";
import { moonOf, rhythmDoc, type Moon } from "./moonRecap";
import { approverPool, type KeyHolders } from "./moonReview";

export interface RenewalAsk {
  /** The application, or the open proposal, being decided. */
  id: string;
  candidateUserId: string;
  seatIds: readonly string[];
  /** When the new agreement would take over. Null, or a moment gone by: at once. */
  begins: Date | null;
}

export interface RenewalContext {
  now: Date;
  timeZone: string;
  vote?: boolean;
  /** Who holds a key here (`liveHoldersOf`, server/index.ts): an invoice sent is waited for only where somebody may approve it. */
  keyHolders: KeyHolders;
}

/** An invoice that can no longer be sent back: its lines stay as they were sent. A returned one is worked out again. */
const IN: readonly InvoiceStatus[] = ["approved", "paid"];

/**
 * Whether anybody is left who may approve an invoice that waits (`approvalDecision`): two people, or one who may give both approvals.
 * A pay route nobody has confirmed holds it back as well, and nobody confirms their own.
 */
function mayStillBeApproved(memberUserId: string, holders: ApproverPool, recap: RecapRow | undefined, route: PayRouteRecord | undefined): boolean {
  if (!route?.confirmedAt && holders.pay.every((u) => u === memberUserId)) return false;
  const left = (workApprovedBy: string | null) => eligibleApprovers({ memberUserId, pool: holders, workApprovedBy });
  return recap?.workApprovedAt ? left(recap.workApprovedBy).invoice.length > 0 : left(null).work.some((u) => left(u).invoice.length > 0);
}

/** The question for each application that has one, by its id. */
export async function renewalRisks(pool: Pool, asks: readonly RenewalAsk[], ctx: RenewalContext): Promise<Map<string, RenewalRisk>> {
  const out = new Map<string, RenewalRisk>();
  if (!asks.length || effectiveLifecycle(MOON_REVIEW_MODULE) === "off") return out;
  const tz = ctx.timeZone || "UTC";
  const live = await liveSeatingsOf(pool, Array.from(new Set(asks.flatMap((a) => a.seatIds))));
  const renewing = asks
    .map((ask) => ({ ask, old: live.filter((s) => s.userId === ask.candidateUserId && !!s.applicationId && s.applicationId !== ask.id && ask.seatIds.includes(s.orgRoleId)) }))
    .filter((r) => r.old.length > 0);
  if (!renewing.length) return out;

  // The invoice's own rule for what is in force (`loadFrame`): an agreement aligned and not ended. One from before alignments goes on
  // counting when its place ends, so renewing it loses nothing.
  const today = civilDateKey(ctx.now, tz);
  const heldIds = Array.from(new Set(renewing.flatMap((r) => r.old.map((s) => s.applicationId as string))));
  const terms = await heldTermsFor(pool, heldIds.map((applicationId) => ({ applicationId })), { timezone: tz, nameOf: () => "", today });
  const crowdpool = await crowdpoolTaggedAmong(pool, heldIds);
  const paid = (await readApplications(pool, heldIds)).filter(
    (a) => terms.get(a.id)?.alignment?.state === "in-force" && !crowdpool.has(a.id) && termsCarryMoney([{ settings: a.settings } as TermsInForce]),
  );
  // An agreement over several roles stays in force while one of them is still held, so renewing the others costs it no day.
  const everywhere = await liveSeatingsOf(pool, Array.from(new Set(paid.flatMap((a) => a.seatIds))));
  const ends = (applicationId: string | null, seatIds: readonly string[]): boolean =>
    paid.some((a) => a.id === applicationId) && everywhere.every((s) => s.applicationId !== applicationId || seatIds.includes(s.orgRoleId));
  const people = Array.from(new Set(renewing.map((r) => r.ask.candidateUserId)));
  const routes = new Map((await payRoutesOf(pool, people)).map((r) => [r.userId, r]));
  const invoices = (userId: string) => {
    const route = routes.get(userId)?.route ?? "pending";
    return route === "pending" || INVOICING_ROUTES.includes(route);
  };
  const due = renewing.map((r) => ({ ...r, old: r.old.filter((s) => ends(s.applicationId, r.ask.seatIds)) })).filter((r) => r.old.length > 0 && invoices(r.ask.candidateUserId));
  if (!due.length) return out;

  const clock = activeClock();
  const rhythm = await rhythmDoc(pool);
  const openToday = clock.boundsFor(moonDayInstant(ctx.now, clock.mode, tz)).id;
  // Who may approve an invoice, read once and only where one waits. Null in a village that answers none.
  let approvers: ApproverPool | null | undefined;
  const approversHere = async () => {
    if (approvers === undefined) approvers = (await invoicesAreAnswered(pool, new Date(ctx.now.getTime() - ESCALATE_DAYS * 86_400_000))) ? await approverPool(ctx.keyHolders) : null;
    return approvers;
  };
  // Each moon's invoices, read once. `waits`: whose is sent and not approved, with the day its approval is due, or null for a wait with no end.
  const sent = new Map<string, { in: Set<string>; waits: Map<string, string | null>; any: boolean }>();
  const moonFor = async (bounds: CycleBounds): Promise<{ moon: Moon; of: (userId: string) => RenewalMoon }> => {
    const moon = moonOf(bounds, tz, rhythm);
    if (!sent.has(bounds.id)) {
      const rows = await invoicesForCycle(pool, bounds.id);
      const waiting = rows.filter((i) => i.status === "waiting" && due.some((d) => d.ask.candidateUserId === i.userId));
      const waits = new Map<string, string | null>();
      if (waiting.length) {
        const holders = await approversHere();
        const recaps = new Map((await recapsForCycle(pool, bounds.id)).map((r) => [r.userId, r]));
        const day = (at: string | null) => civilDateKey(at ? new Date(at) : ctx.now, tz);
        for (const i of waiting) {
          const recap = recaps.get(i.userId);
          // The work first, then the invoice, each with its own days.
          const workBy = recap?.workApprovedAt ? day(recap.workApprovedAt) : workDueOn(day(i.sentAt));
          waits.set(i.userId, holders && mayStillBeApproved(i.userId, holders, recap, routes.get(i.userId)) ? invoiceDueOn(workBy) : null);
        }
      }
      sent.set(bounds.id, { in: new Set(rows.filter((i) => IN.includes(i.status)).map((i) => i.userId)), waits, any: rows.length > 0 });
    }
    const read = sent.get(bounds.id)!;
    // A moon long past that nobody in the village sent an invoice for here was paid another way, and nobody waits for one.
    const elsewhere = !read.any && moon.ref.sendBy < today && daysInclusive(moon.ref.sendBy, today) - 1 > ESCALATE_DAYS;
    return {
      moon,
      of: (userId) => {
        const approvalDue = read.waits.get(userId);
        return {
          firstDay: moon.days.firstDay,
          lastDay: moon.days.lastDay,
          dueOn: approvalDue ?? moon.ref.sendBy,
          running: bounds.id === openToday,
          invoiceIn: elsewhere || read.in.has(userId) || approvalDue === null,
          sent: !!approvalDue,
        };
      },
    };
  };
  const names = await firstNames(pool, people);
  const roleNames = await roleNamesById(pool, Array.from(new Set(due.flatMap((r) => r.old.map((s) => s.orgRoleId)))));

  for (const { ask, old } of due) {
    const at = ask.begins && ask.begins.getTime() > ctx.now.getTime() ? ask.begins : ctx.now;
    const falls = await moonFor(clock.boundsFor(moonDayInstant(at, clock.mode, tz)));
    const before = await moonFor(clock.boundsFor(new Date(falls.moon.bounds.startsAt.getTime() - 1000)));
    const held = old.map((s) => (s.startedAt ? civilDateKey(s.startedAt, tz) : "")).sort()[0];
    const heldNow = ask.seatIds.filter((id) => old.some((s) => s.orgRoleId === id));
    const risk = renewalRisk({
      name: names.get(ask.candidateUserId) || "This member",
      roles: heldNow.map((id) => roleNames.get(id) ?? id),
      only: ask.seatIds.length === 1,
      today,
      begins: civilDateKey(at, tz),
      vote: ctx.vote,
      heldFrom: held || null,
      moons: [before.of(ask.candidateUserId), falls.of(ask.candidateUserId)],
    });
    if (risk) out.set(ask.id, risk);
  }
  return out;
}

/** The question for one application, or null. */
export async function renewalRiskOf(pool: Pool, ask: RenewalAsk, ctx: RenewalContext): Promise<RenewalRisk | null> {
  return (await renewalRisks(pool, [ask], ctx)).get(ask.id) ?? null;
}

/**
 * What a door answers, 409, until the person says to go on: the question in English, and its facts for a page to ask it with. A page
 * opened before it could ask draws the message alone, so the message ends with the way on.
 */
export const renewalRefusal = (renewal: RenewalRisk) => ({
  error: "renewal_leaves_days_off",
  message: `${renewalQuestion(renewal)} Reload this page to ${renewal.vote ? "put it to the village" : "accept"} anyway.`,
  renewal,
});
