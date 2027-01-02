/**
 * THE MOON AND THE SEASON FOR ONE MEMBER, in one read: GET /api/me/cycle, which the moon popover draws (B+, the
 * lead's pick, 8 Dec 2026, decisions 29c and 29d).
 *
 * Every date here comes from a rule that already runs somewhere, except two the lead decided on 8 Dec 2026 and the
 * village can tune, each a dial in shared/gameVariables.ts (changed values only in the database):
 *
 *   invoice due        "invoices are due with the new moon review, on the same day each moon": the review's send-by
 *                      day, plus `moon.invoice_due_days_after_review` days (0 by default, the same day)
 *   season review      "a member's season review is due in the last week of the season": it opens
 *                      `season.review_window_days` days before the season's last day (7 by default) and is due on
 *                      that last day, so 13 to 20 March for a season ending 20 March
 *
 * The functions are pure, so the route, the popover and the tests all read the same answer.
 */
/**
 * YYYY-MM-DD plus n days. Its own copy of shared/moonRecap.ts `addDays`, on purpose: the moon popover imports this file
 * on every page the corner moon stands on, and importing moonRecap would carry that whole module into the chunk
 * (+100 KB on #2379's first run). myCycle.test.ts holds the two to the same answer.
 */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const MY_CYCLE_ROUTE = "/api/me/cycle";

/** The two dials, by key (shared/gameVariables.ts holds their words, defaults and bounds). */
export const INVOICE_DUE_DIAL = "moon.invoice_due_days_after_review";
export const SEASON_REVIEW_DIAL = "season.review_window_days";
export const INVOICE_DUE_DEFAULT = 0;
export const SEASON_REVIEW_DEFAULT = 7;

/** A whole number of days inside the dial's bounds; anything else falls back to the default. */
function days(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export const invoiceDueDays = (raw: unknown) => days(raw, INVOICE_DUE_DEFAULT, 0, 14);
export const seasonReviewDays = (raw: unknown) => days(raw, SEASON_REVIEW_DEFAULT, 1, 30);

/** The day a member's invoice for a moon is due: that moon's review send-by day, plus the dial's days. */
export function invoiceDueOn(reviewSendBy: string, daysAfter: number): string {
  return addDays(reviewSendBy, invoiceDueDays(daysAfter));
}

/** The season review's window: it opens `windowDays` before the season's last day and is due on that day. */
export function seasonReviewWindow(endsOn: string, windowDays: number): { opensOn: string; dueOn: string } {
  return { opensOn: addDays(endsOn, -seasonReviewDays(windowDays)), dueOn: endsOn };
}

/** The address that opens My moon on one moon: the profile's Roles tab lands on #my-moon, and MyMoon reads `moon`. */
export function moonDeepLink(cycleId: string): string {
  return `/profile?moon=${encodeURIComponent(cycleId)}#my-moon`;
}

/** The moon a page was opened on (`?moon=`), or null. Only a cycle id's own characters pass. */
export function moonFromSearch(search: string): string | null {
  const v = new URLSearchParams(search).get("moon");
  return v && /^[A-Za-z0-9_-]{1,32}$/.test(v) ? v : null;
}

export interface CycleMoon {
  cycleId: string;
  firstDay: string;
  lastDay: string;
  periodWords: string;
  /** The prepare-by day (the walkthrough Friday). */
  endOfMoonFriday: string;
  /** The new moon review's send-by day. */
  sendBy: string;
  halfwayDay: string | null;
  href: string;
}

export interface MyCycleResponse {
  /** The member's village day, YYYY-MM-DD. */
  today: string;
  /** Null while the moon review module is off. */
  moon: (CycleMoon & {
    /** False for somebody so new that the next moon is the first to ask them, as My moon says (`firstRecapOn`). Absent from an older server. */
    asks?: boolean;
    /** The member's review of this moon: none yet, or its status. */
    review: { status: string | null; statusWords: string };
    /** Shown only when the member's terms carry money. */
    invoice: { dueOn: string; status: string | null; statusLine: string | null } | null;
    next: CycleMoon;
  }) | null;
  /** Earlier moons with a review, newest first, each with its deep link. */
  past: Array<{ cycleId: string; periodWords: string; status: string | null; statusWords: string; href: string }>;
  /** Null when the village runs no dated season. */
  season: {
    name: string;
    startsOn: string;
    endsOn: string | null;
    review: { opensOn: string; dueOn: string } | null;
    upcoming: { name: string; startsOn: string; endsOn: string | null } | null;
  } | null;
}
