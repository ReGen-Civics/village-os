/**
 * LEAVING AFTER CONFIRMING (K63, from Rye's R56 of 28 Dec 2026: "Yes pay that part. Each project can decide if the
 * shares are vested or lost if a partial role."). A confirmed co-founder leaves partway through a role period. The part
 * of that period they worked is counted in shares, by days, and this file is the one place it is worked out: the
 * steward's dry run, the press that records the leaving and the pages all read it here.
 *
 *   THE PART WORKED   floor(value x days worked / days in the period), in whole minor units. The days run from the
 *                     period before's due day (or the day the offer was confirmed) to the last day.
 *   KEPT OR LOST      on a place that is a lot (a home) the part is always kept. On any other place the campaign says,
 *                     settled when it opens; unset reads kept (`partWorkedRule`, value.ts).
 *
 * What was delivered before is never touched by any of this. Pure: no clock, no database.
 */
import type { PartWorkedRule } from "./model";
import { daysBetween } from "./states";

export const PART_WORKED_RULES: readonly PartWorkedRule[] = ["kept", "lost"];

export interface PartWorked {
  daysWorked: number;
  daysInPeriod: number;
  /** Whole minor units of the campaign's currency, rounded down. */
  valueMinor: number;
}

/**
 * The part of one role period worked by `lastDay`. `startOn` is the day the period runs from and `dueOn` the day it
 * ends, both YYYY-MM-DD in the village's zone. Never more than the whole period, never less than nothing, and nothing
 * at all for a day that does not exist or a value that is no whole amount. The product can pass 2^53 (a year-long period
 * at a high value), so it is worked out in BigInt.
 */
export function partWorked(p: { valueMinor: number; startOn: string; dueOn: string; lastDay: string }): PartWorked {
  const daysInPeriod = daysBetween(p.startOn, p.dueOn);
  const toLast = daysBetween(p.startOn, p.lastDay);
  if (!Number.isFinite(daysInPeriod) || !Number.isFinite(toLast) || daysInPeriod <= 0) return { daysWorked: 0, daysInPeriod: 0, valueMinor: 0 };
  const daysWorked = Math.min(Math.max(toLast, 0), daysInPeriod);
  if (!Number.isSafeInteger(p.valueMinor) || p.valueMinor <= 0) return { daysWorked, daysInPeriod, valueMinor: 0 };
  return { daysWorked, daysInPeriod, valueMinor: Number((BigInt(p.valueMinor) * BigInt(daysWorked)) / BigInt(daysInPeriod)) };
}

/** One role part's period still running on the last day, and what the leaving counts of it. */
export interface RunningPeriod {
  deliveryId: string;
  partId: string;
  startOn: string;
  /** The day it would have ended. */
  dueOn: string;
  /** The whole period's value. */
  periodMinor: number;
  daysWorked: number;
  daysInPeriod: number;
  /** The worth of the part worked. */
  partMinor: number;
  /** What the leaving counts of it: the part worked when it is kept, 0 when the campaign counts none. */
  countedMinor: number;
  /** A paused period counts as not worked. */
  paused: boolean;
}

/** An ended role period no steward has confirmed: confirmed first by its own key, or named as not done. */
export interface OpenPeriod {
  deliveryId: string;
  partId: string;
  dueOn: string;
  valueMinor: number;
  saidDelivered: boolean;
  paused: boolean;
}

/** What recording a leaving on `lastDay` does: what the dry run shows, and what the press does. */
export interface LeavingPlan {
  lastDay: string;
  /** The first and the last day the steward may give as the last day. */
  earliest: string;
  latest: string;
  rule: PartWorkedRule;
  open: OpenPeriod[];
  running: RunningPeriod[];
  /** The lot that comes free. */
  lot: { id: string; label: string } | null;
  /** Cash and goods recorded before and not issued yet: they go on by their own road. */
  payments: Array<{ deliveryId: string; partId: string; kind: string; valueMinor: number }>;
}

/** What a recorded leaving came to, kept with its campaign and read by the person's page, the room and the letter. */
export interface LeftOffer {
  lastDay: string;
  rule: PartWorkedRule;
  running: RunningPeriod[];
  /** The ended periods the steward named as not done, by delivery id. */
  notDone: string[];
}
