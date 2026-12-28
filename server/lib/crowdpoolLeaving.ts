/**
 * A CONFIRMED CO-FOUNDER LEAVES (K63, built from Rye's R56; the door is `POST /api/admin/crowdpool/offers/:id/leaving`,
 * server/routes/crowdpoolAdmin.ts). Money code: it posts village equity, by crowdpoolDelivery.ts and nothing else.
 *
 * WHAT A LEAVING DOES, in one transaction that holds the campaign's row, then the offer's, then its deliveries:
 *   1. the role period still running on the last day is CUT to the part worked (`partWorked`, shared/crowdpool/leaving.ts)
 *      and to the last day, when the part is kept. The row keeps its id, so its one posting key is the same (L1);
 *   2. it is confirmed and settled as any role period is (`confirmWorkOn`): a blank rate, no account or no launch leaves it
 *      owed, and its first key pressed again pays it later (K60 G1, H1). A TEST campaign's issues nothing (K46 c);
 *   3. what it came to is kept with the campaign, the event is written and the offer moves to `withdrawn`.
 * Nothing already confirmed is touched. What was not confirmed ends with the offer.
 *
 * ONE PLAN. `leavingPlan` is what the dry run shows and what the press does: `leaveOn` works it out again under the lock and
 * refuses when it is no longer the one the page showed (`shownMark`), so nothing is ever done that was not shown.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { partWorked, partWorkedRule, type LeavingPlan, type LeftOffer, type RunningPeriod } from "../../shared/crowdpool";
import type { CrowdpoolAdminCode } from "../../shared/crowdpoolRoutes";
import { civilDateKey } from "../../shared/lunar";
import { recordLeft, type CampaignRecord } from "../repos/crowdpool";
import { appendOfferEvent, moveOffer, PressRefused, type OfferRecord } from "../repos/crowdpoolOffers";
import { campaignRate, cutDelivery, deliveryFactsOfOffer, deliveryStore } from "../repos/flowStore";
import { confirmWorkOn, throughMoneyIn, type DeliveryDeps, type DeliveryFacts } from "./crowdpoolDelivery";

export interface LeavingClock {
  /** The village's calendar day, YYYY-MM-DD. */
  today: string;
  /** The village's IANA zone, which its schedule was counted in. */
  timeZone: string;
}

/**
 * What recording a leaving on `lastDay` does to this offer, or the days that may be given when that one may not: not before
 * the person confirmed, not before a role period already confirmed ends, not after today. PURE.
 */
export function leavingPlan(
  campaign: Pick<CampaignRecord, "settings">,
  rec: Pick<OfferRecord, "offer" | "confirmedAt">,
  rows: readonly DeliveryFacts[],
  lastDay: string,
  clock: LeavingClock,
): { ok: true; plan: LeavingPlan } | { ok: false; earliest: string; latest: string } {
  const confirmedOn = rec.confirmedAt ? civilDateKey(new Date(rec.confirmedAt), clock.timeZone) : clock.today;
  const roles = rows.filter((r) => r.kind === "role");
  const earliest = roles.filter((r) => r.confirmedAt !== null).reduce((day, r) => (r.dueOn > day ? r.dueOn : day), confirmedOn);
  if (lastDay < earliest || lastDay > clock.today) return { ok: false, earliest, latest: clock.today };
  const place = rec.offer.place;
  const rule = partWorkedRule(place, campaign.settings);
  const running: RunningPeriod[] = [];
  // A household may hold several roles: each part has its own period running.
  for (const partId of Array.from(new Set(roles.map((r) => r.partId)))) {
    const periods = roles.filter((r) => r.partId === partId).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    const at = periods.findIndex((r) => r.dueOn > lastDay && r.confirmedAt === null);
    if (at < 0) continue;
    const row = periods[at];
    const startOn = at === 0 ? confirmedOn : periods[at - 1].dueOn;
    const part = partWorked({ valueMinor: row.valueMinor, startOn, dueOn: row.dueOn, lastDay });
    const paused = row.pausedAt !== null;
    const partMinor = paused ? 0 : part.valueMinor;
    running.push({
      deliveryId: row.id, partId, startOn, dueOn: row.dueOn, periodMinor: row.valueMinor,
      daysWorked: paused ? 0 : part.daysWorked, daysInPeriod: part.daysInPeriod, partMinor, countedMinor: rule === "kept" ? partMinor : 0, paused,
    });
  }
  const lotId = place.kind === "lot" ? place.assignedLotId : null;
  return {
    ok: true,
    plan: {
      lastDay, earliest, latest: clock.today, rule,
      open: roles.filter((r) => r.dueOn <= lastDay && r.confirmedAt === null).map((r) => ({ deliveryId: r.id, partId: r.partId, dueOn: r.dueOn, valueMinor: r.valueMinor, saidDelivered: r.saidAt !== null, paused: r.pausedAt !== null })),
      running,
      lot: lotId ? { id: lotId, label: campaign.settings.lots.find((l) => l.id === lotId)?.label ?? lotId } : null,
      payments: rows
        .filter((r) => throughMoneyIn(r.kind) && r.confirmedAt !== null && r.issuedAt === null && (r.endedRecord ?? null) === null)
        .map((r) => ({ deliveryId: r.id, partId: r.partId, kind: r.kind, valueMinor: r.valueMinor })),
    },
  };
}

/** The mark of a plan as a page showed it. The latest day moves at midnight and changes nothing that is done, so it is left out. */
export function shownMark(plan: LeavingPlan): string {
  const { latest: _latest, ...shown } = plan;
  return crypto.createHash("sha256").update(JSON.stringify(shown)).digest("hex").slice(0, 32);
}

/** Why a leaving is refused, as the route answers it. */
export interface LeavingRefusal {
  status: number;
  code: CrowdpoolAdminCode;
  extra: Record<string, unknown>;
}

export const outOfRange = (r: { earliest: string; latest: string }): LeavingRefusal => ({ status: 409, code: "LEAVING_DAY_OUT_OF_RANGE", extra: { earliest: r.earliest, latest: r.latest } });

export interface LeavingPress {
  lastDay: string;
  /** What the person reads. */
  reason: string;
  /** The ended role periods the steward names as not done, by delivery id. */
  notDone: readonly string[];
  /** The mark of the plan the page showed. */
  shown: string;
  by: string;
  byEmailKeys: readonly (string | null | undefined)[];
}

/**
 * Records the leaving, on a connection that holds the campaign's row and the offer's (`stewardPress`), with both read there.
 * A refusal has written nothing. Anything that cannot be finished throws, and the whole transaction rolls back.
 */
export async function leaveOn(
  conn: PoolConnection,
  deps: LeavingClock & { pool: Pool; now: Date },
  view: { campaign: CampaignRecord; rec: OfferRecord },
  press: LeavingPress,
): Promise<{ ok: true; left: LeftOffer } | { ok: false; refusal: LeavingRefusal }> {
  const { campaign, rec } = view;
  const offerId = rec.offer.id;
  const rows = await deliveryFactsOfOffer(conn, offerId, true);
  const made = leavingPlan(campaign, rec, rows, press.lastDay, deps);
  if (!made.ok) return { ok: false, refusal: outOfRange(made) };
  const { plan } = made;
  // K63 point 7: only what the page showed is done.
  if (shownMark(plan) !== press.shown) return { ok: false, refusal: { status: 409, code: "OFFER_CHANGED", extra: { field: "shown" } } };
  // K63 point 6 (J1): every ended role period is confirmed first by its own key, or named here as not done.
  const unnamed = plan.open.filter((p) => !press.notDone.includes(p.deliveryId));
  if (unnamed.length > 0) return { ok: false, refusal: { status: 409, code: "LEAVING_PERIODS_OPEN", extra: { periods: unnamed } } };

  const delivery: DeliveryDeps = { pool: deps.pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => deps.now, today: () => deps.today };
  for (const p of plan.running) {
    if (p.countedMinor <= 0) continue;
    const row = rows.find((r) => r.id === p.deliveryId)!;
    const cut = { dueOn: plan.lastDay, valueMinor: p.countedMinor };
    if (!(await cutDelivery(conn, row.id, cut))) throw new Error(`the running period ${row.id} was confirmed under the leaving's own lock`);
    const r = await confirmWorkOn(conn, delivery, { ...row, ...cut }, { by: press.by, byEmailKeys: press.byEmailKeys });
    // K6, K10: a steward never gives a key on their own offer, by any address they hold.
    if (!r.ok && r.code === "OWN_DELIVERY") throw new PressRefused({ status: 403, code: "OWN_OFFER", extra: { offers: [offerId] } });
    if (!r.ok) throw new Error(`the part worked of ${row.id} could not be confirmed: ${r.code}`);
  }
  const left: LeftOffer = { lastDay: plan.lastDay, rule: plan.rule, running: plan.running, notDone: plan.open.map((p) => p.deliveryId) };
  await recordLeft(conn, campaign.id, offerId, left, press.by, deps.now);
  await appendOfferEvent(conn, { offerId, kind: "left", fromState: rec.offer.state, toState: "withdrawn", actorRole: "steward", note: press.reason }, deps.now);
  if (!(await moveOffer(conn, offerId, rec.offer.state, "withdrawn", { reason: press.reason }, deps.now))) throw new Error(`the offer ${offerId} moved under the leaving's own lock`);
  return { ok: true, left };
}
