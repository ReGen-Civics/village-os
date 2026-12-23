/**
 * A CONFIRMED OFFER'S DELIVERY SCHEDULE (crowdpool lane FLOW; ADV at the integration head, finding 1; REC-34).
 *
 * Nothing else writes a delivery row, so without this a confirmed offer never delivers and never earns a unit. When an
 * offer is confirmed (ENGINE's `offer-confirmed`), or an add-on is accepted after it, each part counted for the village
 * gets its rows: what falls due when, and the scheduled share of the promise (`value_minor`). The rows move nothing and
 * hold nothing; a unit issues only on a steward's key (server/lib/crowdpoolDelivery.ts).
 *
 * THE SCHEDULE, part by part, counted from the day the offer was confirmed in the village's zone ("years ... counted
 * from confirmation", PartBase.years):
 * - A ROLE, one row per period of its band (a month, a moon or a year) across its years, each due at the period's end.
 *   At the contract's value every full period is worth `rolePeriodValueMinor`, the figure the engine values a delivered
 *   period with, and a part-period at the end takes what is left of `roleValueMinor`. A role at a steward's agreed
 *   value splits that value evenly across the same periods (a month each when its card lists no pay), the remainder on
 *   the last. A role still at the person's own figure (R55) is not scheduled until a steward agrees it.
 * - CASH, one row per date the person proposed (Q21), with that amount; two proposals on one day are one row. With no
 *   dates, one row for the whole, due by the end of its years.
 * - EVERY OTHER PART (a thing given or lent, land, knowledge, connections), one row at its agreed value, due by the end
 *   of its years. A part still awaiting a steward's valuation is not scheduled (K19: only an agreed value counts); the
 *   daily sweep schedules it once agreed.
 * - An add-on still pending or declined, an unpriced part, or a part with no years, is not scheduled, and says why.
 *
 * ONCE PER PART. A part that has any row is never scheduled again, and the rows' unique key (offer, part, due day)
 * makes a second writer a no-op, so the listener, the sweep and a retry may all run.
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import { PERIODS_PER_YEAR, partValue, rolePeriodValueMinor, roleValueMinor, type CampaignSettings, type OfferPart, type ValueTable } from "../../shared/crowdpool";
import { civilDateKey } from "../../shared/lunar";
import { campaignById } from "../repos/crowdpool";
import { offerById } from "../repos/crowdpoolOffers";
import { insertScheduleRows, scheduledPartsOf } from "../repos/flowStore";

export interface ScheduledDelivery {
  id: string;
  partId: string;
  /** YYYY-MM-DD. */
  dueOn: string;
  valueMinor: number;
}

export type UnscheduledReason = "ADD_ON_NOT_ACCEPTED" | "UNPRICED" | "AWAITING_VALUATION" | "NO_YEARS";

/** The days in one moon (`MOONS_PER_YEAR` in the contract is a year over this). */
const DAYS_PER_YEAR = 365.25;

const pad = (n: number) => String(n).padStart(2, "0");

/** A calendar day `k` months on, kept inside the month it lands in (31 January and one month is 28 or 29 February). */
export function addMonths(day: string, k: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const total = y * 12 + (m - 1) + k;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(d, last))}`;
}

/** A calendar day `k` days on. */
export function addDays(day: string, k: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + k * 86_400_000;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The end of the `k`th period of a band counted from `start`. */
function periodEnd(start: string, per: keyof typeof PERIODS_PER_YEAR, k: number): string {
  if (per === "month") return addMonths(start, k);
  if (per === "year") return addMonths(start, 12 * k);
  return addDays(start, Math.round((k * DAYS_PER_YEAR) / PERIODS_PER_YEAR[per]));
}

/** The day a part with no dates of its own is due by: the end of its years. */
function endOfYears(start: string, years: number): string {
  return addMonths(start, Math.max(0, Math.round(years * 12)));
}

/** One row id per offer, part and day: the same on every run, inside the column's 40 characters. */
export function deliveryIdFor(offerId: string, partId: string, dueOn: string): string {
  return `dl-${crypto.createHash("sha256").update(`${offerId}\u0000${partId}\u0000${dueOn}`).digest("hex").slice(0, 32)}`;
}

/** Splits `total` over `count` rows: equal shares, the remainder on the last. */
function split(total: number, count: number): number[] {
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? total - base * (count - 1) : base));
}

/**
 * Pure: the rows each part falls due in, from the day the offer was confirmed. Rows of one part that land on one day
 * become one row (the unique key is per day); a row worth nothing is never written.
 */
export function deliverySchedule(
  offerId: string,
  parts: readonly OfferPart[],
  settings: CampaignSettings,
  table: ValueTable,
  confirmedOn: string,
): { rows: ScheduledDelivery[]; unscheduled: Array<{ partId: string; reason: UnscheduledReason }> } {
  const rows: ScheduledDelivery[] = [];
  const unscheduled: Array<{ partId: string; reason: UnscheduledReason }> = [];
  for (const part of parts) {
    if (part.addOn === "pending" || part.addOn === "declined") {
      unscheduled.push({ partId: part.id, reason: "ADD_ON_NOT_ACCEPTED" });
      continue;
    }
    const value = partValue(part, settings, table);
    if (value.valueMinor === null || value.valueMinor <= 0) {
      unscheduled.push({ partId: part.id, reason: "UNPRICED" });
      continue;
    }
    // K19: a thing, land, knowledge, a connection, and a role at the person's own figure (R55) count only at a value a
    // steward agreed. Cash counts at face and a role its card prices at that price, so the contract marks both agreed.
    if (!value.agreed) {
      unscheduled.push({ partId: part.id, reason: "AWAITING_VALUATION" });
      continue;
    }
    const due: Array<{ dueOn: string; valueMinor: number }> = [];
    if (part.kind === "cash" && part.instalments && part.instalments.length > 0) {
      for (const i of part.instalments) due.push({ dueOn: i.dueOn, valueMinor: i.amountMinor });
    } else if (!(typeof part.years === "number" && Number.isFinite(part.years) && part.years > 0)) {
      unscheduled.push({ partId: part.id, reason: "NO_YEARS" });
      continue;
    } else if (part.kind === "role") {
      const per = part.band?.per ?? "month";
      const periods = PERIODS_PER_YEAR[per] * part.years;
      const full = Math.floor(periods + 1e-9);
      const period = rolePeriodValueMinor(part, settings.currency);
      // The contract marks its own band value `agreed` too, so the figure itself says whether a steward's applies.
      if (period !== null && value.valueMinor === roleValueMinor(part, settings.currency)) {
        // The contract's value: each full period at the engine's figure, what is left of the whole at the end.
        for (let k = 1; k <= full; k++) due.push({ dueOn: periodEnd(confirmedOn, per, k), valueMinor: period });
        const rest = value.valueMinor - full * period;
        if (rest > 0) due.push({ dueOn: endOfYears(confirmedOn, part.years), valueMinor: rest });
      } else {
        const count = Math.max(1, Math.ceil(periods - 1e-9));
        const shares = split(value.valueMinor, count);
        for (let k = 1; k <= count; k++) due.push({ dueOn: k <= full ? periodEnd(confirmedOn, per, k) : endOfYears(confirmedOn, part.years), valueMinor: shares[k - 1] });
      }
    } else if (part.kind === "cash") {
      due.push({ dueOn: endOfYears(confirmedOn, part.years), valueMinor: value.valueMinor });
    } else {
      due.push({ dueOn: endOfYears(confirmedOn, part.years), valueMinor: value.valueMinor });
    }
    const byDay = new Map<string, number>();
    for (const d of due) byDay.set(d.dueOn, (byDay.get(d.dueOn) ?? 0) + d.valueMinor);
    for (const [dueOn, valueMinor] of Array.from(byDay.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (valueMinor > 0) rows.push({ id: deliveryIdFor(offerId, part.id, dueOn), partId: part.id, dueOn, valueMinor });
    }
  }
  return { rows, unscheduled };
}

export type ScheduleOutcome =
  | { ok: true; written: number; unscheduled: Array<{ partId: string; reason: UnscheduledReason }> }
  | { ok: false; code: "OFFER_NOT_FOUND" | "NOT_CONFIRMED" | "CAMPAIGN_NOT_FOUND" | "CAMPAIGN_GONE" | "OFFER_GONE" };

/** States whose parts are scheduled: confirmed, and delivering. A completed offer has delivered what it will. */
const SCHEDULED_STATES = new Set(["confirmed", "delivering"]);

/**
 * Write a confirmed offer's schedule for every part that has none yet, in one transaction. Safe to run any number of
 * times, from the listener, the daily sweep or a retry: a part with a row is left alone.
 */
export async function scheduleOffer(pool: Pool, offerId: string, deps: { timeZone(): string; now(): Date }): Promise<ScheduleOutcome> {
  const rec = await offerById(pool, offerId);
  if (!rec) return { ok: false, code: "OFFER_NOT_FOUND" };
  if (!SCHEDULED_STATES.has(rec.offer.state)) return { ok: false, code: "NOT_CONFIRMED" };
  const c = await campaignById(pool, rec.offer.campaignId);
  if (!c) return { ok: false, code: "CAMPAIGN_NOT_FOUND" };
  const confirmedOn = civilDateKey(rec.confirmedAt ? new Date(rec.confirmedAt) : deps.now(), deps.timeZone());
  const done = await scheduledPartsOf(pool, offerId);
  const plan = deliverySchedule(offerId, rec.offer.parts.filter((p) => !done.has(p.id)), c.settings, c.table, confirmedOn);
  if (plan.rows.length === 0) return { ok: true, written: 0, unscheduled: plan.unscheduled };
  // K47: the write waits behind a removal held open and writes nothing once it has gone; never a throw, so the act whose
  // listener this is, and the daily backfill, carry on.
  const write = await insertScheduleRows(pool, { campaignId: c.id, offerId }, plan.rows);
  if (!write.ok) return { ok: false, code: write.code };
  return { ok: true, written: write.added, unscheduled: plan.unscheduled };
}

/**
 * ENGINE's acts that make deliveries due: an offer confirmed, or an add-on accepted after it. The schedule is written
 * before the act's answer goes back (it is the store's own work, no mail), so the person's status page shows it at once.
 * One line at composition: `onCrowdpoolEvent(crowdpoolScheduleListener(deps))`.
 */
export function crowdpoolScheduleListener(deps: { pool: Pool; timeZone(): string; now(): Date }): (e: { kind: string; offerId?: unknown; answer?: unknown; [k: string]: unknown }) => Promise<void> {
  return async (e) => {
    if (typeof e.offerId !== "string") return;
    if (e.kind === "offer-confirmed" || (e.kind === "add-on-answered" && e.answer === "accepted")) await scheduleOffer(deps.pool, e.offerId, deps);
  };
}
