/**
 * A CONFIRMED CO-FOUNDER LEAVES (K63, built from Rye's R56, and K65; the door is
 * `POST /api/admin/crowdpool/offers/:id/leaving`, server/routes/crowdpoolAdmin.ts). Money code: it posts village equity, by
 * crowdpoolDelivery.ts and nothing else.
 *
 * WHAT A LEAVING DOES, in one transaction that holds the campaign's row, then the offer's, then its deliveries:
 *   1. the role period still running on the last day is CUT to the part worked (`partWorked`, shared/crowdpool/leaving.ts)
 *      and to the last day, when the part is kept. The row keeps its id, so its one posting key is the same (L1);
 *   2. it is confirmed and settled as any role period is (`confirmWorkOn`): a blank rate, no account or no launch leaves it
 *      owed, and its first key pressed again pays it later (K60 G1, H1). A TEST campaign's issues nothing (K46 c);
 *   3. what it came to is kept with the campaign, the event is written and the offer moves to `withdrawn`.
 * Nothing already confirmed is touched. What was not confirmed ends with the offer, and what was due, that its person says
 * they delivered (K65), or whose record money_in ended (K66), is answered first: confirmed by its own key, or named here as
 * not done or with no arrival recorded.
 *
 * ONE PLAN. `leavingPlan` is what the dry run shows and what the press does: `leaveOn` works it out again under the lock and
 * refuses when it is no longer the one the page showed (`shownMark`), so nothing is ever done that was not shown.
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  isCalendarDay,
  partCounts,
  partWorked,
  partWorkedRule,
  personKeyOf,
  unverifiedHolders,
  type LeavingItem,
  type LeavingPlan,
  type LeftOffer,
  type RunningPeriod,
} from "../../shared/crowdpool";
import type { CrowdpoolAdminCode } from "../../shared/crowdpoolRoutes";
import { civilDateKey } from "../../shared/lunar";
import { recordLeft, type CampaignRecord } from "../repos/crowdpool";
import { appendOfferEvent, moveOffer, offerEvents, PressRefused, type OfferRecord } from "../repos/crowdpoolOffers";
import { liveSeatingOfApplication, taggedApplicationsOfOffer } from "../repos/crowdpoolRoles";
import { campaignRate, cutDelivery, deliveryFactsOfOffer, deliveryStore } from "../repos/flowStore";
import { confirmWorkOn, mayRecordAgain, setAsideIfEnded, throughMoneyIn, waitsNow, type DeliveryDeps, type DeliveryFacts, type MoneyInSeam } from "./crowdpoolDelivery";
import { issuanceRefusal } from "./gameStart";

export interface LeavingClock {
  /** The village's calendar day, YYYY-MM-DD. */
  today: string;
  /** The village's IANA zone, which its schedule was counted in. */
  timeZone: string;
  /** A season's first day on the village's calendar, or null for one it does not hold. Absent: none is read. */
  seasonStart?(seasonId: string): string | null;
}

/** What a plan is worked out from, beside the campaign and the offer: read together, on one connection. */
export interface LeavingFacts {
  rows: readonly DeliveryFacts[];
  /** The day each role part's work began, by part id, where that can be later than the confirmation. */
  began: ReadonlyMap<string, string>;
  /** The role parts whose seat is held now. */
  seats: readonly string[];
  /** The campaign's currency, its rate and whether it is a TEST. */
  terms: Awaited<ReturnType<typeof campaignRate>>;
  /** Whether the village has launched, so units can issue. */
  launched: boolean;
}

/**
 * K66 point 1: before a leaving is read, every record of this offer's that money_in already ended is set aside, as the
 * morning's heal would (`setAsideIfEnded`), so the plan asks about it and never says it goes on. Holds no connection while it
 * asks money_in (K30 c), so it runs before the plan's own reads and before the press's lock.
 */
export async function setEndedAside(deps: { pool: Pool; moneyIn: Pick<MoneyInSeam, "status"> | null }, offerId: string): Promise<void> {
  if (!deps.moneyIn?.status) return;
  for (const r of await deliveryFactsOfOffer(deps.pool, offerId, false))
    if (r.confirmedAt !== null && r.moneyInId !== null && (r.endedRecord ?? null) === null) await setAsideIfEnded({ ...deps, store: deliveryStore }, { deliveryId: r.id, moneyInId: r.moneyInId });
}

/**
 * Everything a plan needs, on the caller's connection and no other: the deliveries (locked for the press), the day each role
 * began, the seats held, the rate and the launch.
 *
 * K65 point 5: a role's work begins on the latest of the confirmation, the day a steward accepted it as an add-on (the offer's
 * own log: the part keeps no such day, only when its value was first agreed) and the first day of the season it starts in. A
 * season no longer on the calendar has no day to read, and the confirmation stands.
 */
export async function leavingFacts(conn: PoolConnection, rec: Pick<OfferRecord, "offer">, clock: LeavingClock, lock: boolean): Promise<LeavingFacts> {
  const rows = await deliveryFactsOfOffer(conn, rec.offer.id, lock);
  const accepted = new Map<string, string>();
  for (const e of await offerEvents(conn, rec.offer.id)) if (e.kind === "add-on-accepted" && e.partId !== null && e.at) accepted.set(e.partId, civilDateKey(new Date(e.at), clock.timeZone));
  const began = new Map<string, string>();
  for (const p of rec.offer.parts) {
    if (p.kind !== "role") continue;
    const season = p.startSeasonId ? clock.seasonStart?.(p.startSeasonId) ?? null : null;
    const days = [p.addOn === "accepted" ? accepted.get(p.id) : null, season].filter(isCalendarDay).sort();
    if (days.length > 0) began.set(p.id, days[days.length - 1]);
  }
  const seats = new Set<string>();
  for (const a of await taggedApplicationsOfOffer(conn, rec.offer.id)) if (a.terms && !seats.has(a.terms.partId) && (await liveSeatingOfApplication(conn, a.id))) seats.add(a.terms.partId);
  return { rows, began, seats: Array.from(seats).sort(), terms: await campaignRate(conn, rec.offer.campaignId), launched: (await issuanceRefusal(conn)) === null };
}

/** Who a leaving is told to: the maker, who reads the whole offer, or somebody named on it, who reads their own parts alone. */
export interface LeavingReader {
  ref: string;
  userId: string | null;
  emailKey: string | null;
  /** The parts this reader may read; null for the maker, who reads them all. */
  partIds: string[] | null;
}

/**
 * K65 point 7 and K66 point 7: everybody who gets a letter, the maker first (when there is an account or an address to write
 * to), then each person named on the offer who confirmed they are on it, and who held a role that counted or has anything of
 * theirs in the leaving (`about`: its lines, by part). One person under two refs, or the maker named again, is written to
 * once. PURE.
 */
export function leavingReaders(rec: Pick<OfferRecord, "offer" | "userId" | "emailKey" | "holders">, about: readonly { partId: string }[]): LeavingReader[] {
  const inIt = new Set(about.map((x) => x.partId));
  const out: LeavingReader[] = [];
  if (rec.userId || rec.emailKey) out.push({ ref: "self", userId: rec.userId, emailKey: rec.emailKey, partIds: null });
  const waiting = new Set(unverifiedHolders(rec.offer));
  const same = (a: LeavingReader, h: { userId: string | null; emailKey?: string | null }) => {
    const key = personKeyOf(h.emailKey ?? null);
    return (h.userId !== null && h.userId === a.userId) || (key !== null && key === personKeyOf(a.emailKey));
  };
  for (const h of rec.holders) {
    if (h.ref === "self" || waiting.has(h.ref) || (!h.userId && !h.emailKey)) continue;
    const partIds = rec.offer.parts.filter((p) => p.holderRef === h.ref && partCounts(p)).map((p) => p.id);
    if (!rec.offer.parts.some((p) => partIds.includes(p.id) && (p.kind === "role" || inIt.has(p.id)))) continue;
    const known = out.find((r) => same(r, h));
    if (!known) out.push({ ref: h.ref, userId: h.userId, emailKey: h.emailKey ?? null, partIds });
    else if (known.partIds !== null) known.partIds.push(...partIds);
  }
  return out;
}

const itemOf = (r: DeliveryFacts): LeavingItem => ({ deliveryId: r.id, partId: r.partId, kind: r.kind, dueOn: r.dueOn, valueMinor: r.valueMinor });

/**
 * What recording a leaving on `lastDay` does to this offer, or the days that may be given when that one may not: not before
 * the person confirmed, not before a role period already confirmed ends, not after today. PURE.
 */
export function leavingPlan(
  campaign: Pick<CampaignRecord, "settings">,
  rec: Pick<OfferRecord, "offer" | "confirmedAt" | "userId" | "emailKey" | "holders">,
  facts: LeavingFacts,
  lastDay: string,
  clock: Pick<LeavingClock, "today" | "timeZone">,
): { ok: true; plan: LeavingPlan } | { ok: false; earliest: string; latest: string } {
  const { rows, terms } = facts;
  const confirmedOn = rec.confirmedAt ? civilDateKey(new Date(rec.confirmedAt), clock.timeZone) : clock.today;
  const roles = rows.filter((r) => r.kind === "role");
  const earliest = roles.filter((r) => r.confirmedAt !== null).reduce((day, r) => (r.dueOn > day ? r.dueOn : day), confirmedOn);
  if (lastDay < earliest || lastDay > clock.today) return { ok: false, earliest, latest: clock.today };
  const place = rec.offer.place;
  const rule = partWorkedRule(place, campaign.settings);
  const running: RunningPeriod[] = [];
  const workBegan = new Map<string, string>();
  // A household may hold several roles: each part has its own period running.
  for (const partId of Array.from(new Set(roles.map((r) => r.partId)))) {
    const periods = roles.filter((r) => r.partId === partId).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    const startOf = (i: number) => (i === 0 ? confirmedOn : periods[i - 1].dueOn);
    // K66 point 2: work already confirmed settles when work began: no later than the first confirmed period did, whatever a
    // season or an acceptance says, so neither shortens a period after it.
    const given = facts.began.get(partId) ?? confirmedOn;
    const firstDone = periods.findIndex((r) => r.confirmedAt !== null);
    const began = firstDone >= 0 && startOf(firstDone) < given ? startOf(firstDone) : given;
    workBegan.set(partId, began);
    const at = periods.findIndex((r) => r.dueOn > lastDay && r.confirmedAt === null);
    if (at < 0) continue;
    const row = periods[at];
    const startOn = startOf(at);
    const workedFrom = began > startOn ? began : startOn;
    const part = partWorked({ valueMinor: row.valueMinor, startOn, dueOn: row.dueOn, lastDay, workedFrom });
    const paused = row.pausedAt !== null;
    const partMinor = paused ? 0 : part.valueMinor;
    const countedMinor = rule === "kept" ? partMinor : 0;
    // K65 point 6: what the press would meet on it as cut and confirmed, by the same read the room makes of a waiting one.
    const settled = countedMinor > 0 ? waitsNow({ ...row, dueOn: lastDay, valueMinor: countedMinor, confirmedAt: new Date(0) }, terms, false, facts.launched) : null;
    running.push({
      deliveryId: row.id, partId, startOn, dueOn: row.dueOn, workedFrom, periodMinor: row.valueMinor,
      daysWorked: paused ? 0 : part.daysWorked, daysInPeriod: part.daysInPeriod, partMinor, countedMinor, paused, waits: settled?.waits ?? [],
    });
  }
  const lotId = place.kind === "lot" ? place.assignedLotId : null;
  // J1: a role period that ended, unless it ended by the day the work began (K66 point 6: there was no work to do). K65 point 2:
  // any payment or thing that was due or is said to be delivered. K66 point 1: one whose record ended, so it may be recorded again.
  const unanswered = (r: DeliveryFacts): boolean =>
    r.kind === "role"
      ? r.confirmedAt === null && r.dueOn <= lastDay && r.dueOn > (workBegan.get(r.partId) ?? confirmedOn)
      : mayRecordAgain({ ...r, endedRecord: r.endedRecord ?? null }) || (r.confirmedAt === null && (r.dueOn <= lastDay || r.saidAt !== null));
  const open = rows.filter(unanswered).map((r) => ({ ...itemOf(r), saidDelivered: r.saidAt !== null, paused: r.pausedAt !== null, ended: r.confirmedAt === null ? null : r.endedRecord ?? null }));
  const payments = rows.filter((r) => throughMoneyIn(r.kind) && r.confirmedAt !== null && r.issuedAt === null && (r.endedRecord ?? null) === null).map(itemOf);
  return {
    ok: true,
    plan: {
      lastDay, earliest, latest: clock.today, rule,
      open,
      running,
      lot: lotId ? { id: lotId, label: campaign.settings.lots.find((l) => l.id === lotId)?.label ?? lotId } : null,
      payments,
      seats: [...facts.seats],
      told: leavingReaders(rec, [...open, ...running, ...payments]).map((r) => r.ref),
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
  /** What the steward names as not done or with no arrival recorded, by delivery id. */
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
  const facts = await leavingFacts(conn, rec, deps, true);
  const made = leavingPlan(campaign, rec, facts, press.lastDay, deps);
  if (!made.ok) return { ok: false, refusal: outOfRange(made) };
  const { plan } = made;
  // K63 point 7: only what the page showed is done.
  if (shownMark(plan) !== press.shown) return { ok: false, refusal: { status: 409, code: "OFFER_CHANGED", extra: { field: "shown" } } };
  // K63 point 6 (J1), K65 point 2, K66 point 1: each is confirmed first by its own key, or named here as not done or with no arrival recorded.
  const unnamed = plan.open.filter((p) => !press.notDone.includes(p.deliveryId));
  if (unnamed.length > 0) return { ok: false, refusal: { status: 409, code: "LEAVING_PERIODS_OPEN", extra: { periods: unnamed } } };

  const delivery: DeliveryDeps = { pool: deps.pool, store: deliveryStore, context: campaignRate, moneyIn: null, now: () => deps.now, today: () => deps.today };
  for (const p of plan.running) {
    if (p.countedMinor <= 0) continue;
    const row = facts.rows.find((r) => r.id === p.deliveryId)!;
    const cut = { dueOn: plan.lastDay, valueMinor: p.countedMinor };
    if (!(await cutDelivery(conn, row.id, cut))) throw new Error(`the running period ${row.id} was confirmed under the leaving's own lock`);
    const r = await confirmWorkOn(conn, delivery, { ...row, ...cut }, { by: press.by, byEmailKeys: press.byEmailKeys });
    // K6, K10: a steward never gives a key on their own offer, by any address they hold.
    if (!r.ok && r.code === "OWN_DELIVERY") throw new PressRefused({ status: 403, code: "OWN_OFFER", extra: { offers: [offerId] } });
    if (!r.ok) throw new Error(`the part worked of ${row.id} could not be confirmed: ${r.code}`);
  }
  const notDone = plan.open.map(({ saidDelivered: _said, paused: _paused, ended: _ended, ...item }) => item);
  const left: LeftOffer = { lastDay: plan.lastDay, rule: plan.rule, running: plan.running, notDone, payments: plan.payments };
  await recordLeft(conn, campaign.id, offerId, left, press.by, deps.now);
  await appendOfferEvent(conn, { offerId, kind: "left", fromState: rec.offer.state, toState: "withdrawn", actorRole: "steward", note: press.reason }, deps.now);
  if (!(await moveOffer(conn, offerId, rec.offer.state, "withdrawn", { reason: press.reason }, deps.now))) throw new Error(`the offer ${offerId} moved under the leaving's own lock`);
  return { ok: true, left };
}
