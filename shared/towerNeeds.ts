/**
 * WHAT NEEDS A PERSON IN THE TOWER (design/TOWER.md 2.7), and nothing else: the Tower's "Needs you", and the number its
 * lantern should show. Shared so the Tower's rail (client) and the inbox route's count (server) call the one function
 * on the same facts, and the plaque and the rail cannot disagree.
 *
 * PURE: no I/O, no clock of its own (the caller hands `nowS`), no client or server import. Its inputs are the plain
 * facts below, which the Mail settings read and the Overview read already carry:
 *
 *   settings  `lifecycle` of the comms module; the setup `checklist` (`key`, `required`, `done` for each item);
 *             `testEmail` (`status`, `delivered`) or null when no test was sent; whether a sending `key` is
 *             `configured`; the `sender` `line` (empty when none). Null when it could not be read: then nothing is
 *             claimed from it.
 *   overview  the `failures` of the Overview read (`status`, `at` in epoch seconds). Null when comms is off or the
 *             read failed: then nothing is claimed from it.
 *   nowS      now, in epoch seconds.
 *
 * A bounce alone is never a row: the address is stopped by itself and nothing needs a person (Q7). Nothing older than
 * 7 days counts.
 */

const WEEK_S = 7 * 86_400;

/** A test that went out and did not arrive. */
const TEST_FAILED = ["bounced", "complained", "failed"];

export interface TowerNeedsSettings {
  lifecycle: string;
  checklist?: ReadonlyArray<{ key: string; required: boolean; done: boolean }> | null;
  testEmail?: { status: string; delivered: boolean } | null;
  key?: { configured: boolean } | null;
  sender?: { line: string } | null;
}

export interface TowerNeedsOverview {
  failures?: ReadonlyArray<{ status: string; at: number }> | null;
}

export type NeedRow =
  | { kind: "not-connected"; left: number; sends: boolean }
  | { kind: "test-failed" }
  | { kind: "failed"; count: number }
  | { kind: "spam"; at: number }
  | { kind: "reports-off" };

/** The last test went out and did not arrive. */
export function testFailed(s: Pick<TowerNeedsSettings, "testEmail">): boolean {
  const t = s.testEmail;
  return !!t && !t.delivered && TEST_FAILED.includes(t.status);
}

/** A key and a sender are set: the post office can hand mail over, whatever setup steps are still open. */
export function mailGoes(s: Pick<TowerNeedsSettings, "key" | "sender">): boolean {
  return !!s.key?.configured && !!s.sender?.line;
}

/**
 * The rows, in the design's order. A row's `sends` says mail goes out meanwhile; it changes the row's words, never
 * whether it is a row.
 */
export function towerNeeds(settings: TowerNeedsSettings | null, overview: TowerNeedsOverview | null, nowS: number): NeedRow[] {
  const rows: NeedRow[] = [];
  const commsOn = !!settings && settings.lifecycle !== "off";
  const failedTest = !!settings && testFailed(settings);
  const items = settings?.checklist ?? [];
  const open = items.filter((i) => i.required && !i.done && !(failedTest && i.key === "test-email"));
  if (commsOn && open.length > 0) rows.push({ kind: "not-connected", left: open.length, sends: mailGoes(settings!) });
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
