/**
 * WHAT NEEDS A PERSON IN THE TOWER (design/TOWER.md 2.7), and nothing else. The Tower's lantern is the number of these
 * rows, so the number on the grounds and the list in the place can never disagree.
 *
 * From the two existing reads (Mail settings, and the Overview's when comms is on), with no new route. A bounce alone
 * is not here: the address is stopped by itself and nothing needs a person (Q7). Pure.
 */
import type { OverviewPayload, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import { mailGoes, testFailed } from "./towerState";

const WEEK_S = 7 * 86_400;

export type NeedRow =
  | { kind: "not-connected"; left: number; sends: boolean }
  | { kind: "test-failed" }
  | { kind: "failed"; count: number }
  | { kind: "spam"; at: number }
  | { kind: "reports-off" };

/**
 * The rows, in the design's order. `settings` null means its read failed or is loading: nothing is claimed from it.
 * `overview` null means comms is off or its read failed. `nowS` is epoch seconds.
 */
export function towerNeeds(settings: SettingsPayload | null, overview: OverviewPayload | null, nowS: number): NeedRow[] {
  const rows: NeedRow[] = [];
  const commsOn = !!settings && settings.lifecycle !== "off";
  const failedTest = !!settings && testFailed(settings);
  const items = settings?.checklist ?? [];
  const open = items.filter((i) => i.required && !i.done && !(failedTest && i.key === "test-email"));
  if (commsOn && open.length > 0) rows.push({ kind: "not-connected", left: open.length, sends: !!settings && mailGoes(settings) });
  if (failedTest) rows.push({ kind: "test-failed" });
  const recent = (overview?.failures ?? []).filter((f) => Number.isFinite(f.at) && nowS - f.at <= WEEK_S);
  const failed = recent.filter((f) => f.status === "failed").length;
  if (failed > 0) rows.push({ kind: "failed", count: failed });
  const spam = recent.filter((f) => f.status === "complained").sort((a, b) => b.at - a.at)[0];
  if (spam) rows.push({ kind: "spam", at: spam.at });
  const reports = items.find((i) => i.key === "delivery-reports");
  if (commsOn && reports && !reports.done) rows.push({ kind: "reports-off" });
  return rows;
}

/** The lantern's number: the rows, counted. */
export const lanternOf = (rows: readonly NeedRow[]): number => rows.length;
