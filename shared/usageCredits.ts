/**
 * USAGE CREDITS (credits lane, PROTOTYPE, held for the lead's yes on the design of 8 Dec 2026).
 *
 * A usage credit is an ordinary credit-kind token with one extra property: it EXPIRES for the person first
 * given it. Two rules make that cheap to carry on a fungible ledger:
 *
 *   - a member is only ever ISSUED usage credits, never sent them by another member, and
 *   - a member may only spend them to a provider (a venture's account).
 *
 * So every usage credit in a member's account is with its first holder, by construction, and "expire for the
 * first holder" is simply "expire what member accounts hold". A provider's balance is never read by the expiry,
 * which is the lead's "once a provider receives them, they stop expiring".
 *
 * Pure: no database, no registry. The server side is server/lib/usageCredits.ts.
 */

/** The expiry policies a token may carry. NULL (absent) is "never expires", which is every token before this. */
export const EXPIRY_POLICIES = ["month_end_first_holder"] as const;
export type ExpiryPolicy = (typeof EXPIRY_POLICIES)[number];

/** A stored value read back as a policy, or null. An unknown string is NOT "never expires": it is refused loudly. */
export function parseExpiryPolicy(raw: unknown): ExpiryPolicy | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (s === "") return null;
  if ((EXPIRY_POLICIES as readonly string[]).includes(s)) return s as ExpiryPolicy;
  throw new Error(`unknown token expiry policy "${s}"`);
}

/** The non-faucet sink expired usage credits land in. It only ever receives. */
export const USAGE_EXPIRED = "sys:usage-expired";
/** The ledger source of an expiry posting. Never in ALLOW_NEGATIVE_SOURCES: expiry takes only what is there. */
export const USAGE_EXPIRY_SOURCE = "usage_expiry";

/**
 * The month a moment belongs to, as YYYY-MM, in a named time zone.
 *
 * Calendar month or the village's moon is open question 1 for the lead; this is the calendar answer, kept to one
 * function so the other answer is a one-function change. The zone is a parameter rather than a constant because
 * platform code carries no village's place.
 */
export function monthKeyOf(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(at);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  if (!y || !m) throw new Error(`could not read a month from ${at.toISOString()} in ${timeZone}`);
  return `${y}-${m}`;
}

/** The month before a YYYY-MM key. The job expires the month that has ENDED, never the one running. */
export function previousMonthKey(key: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) throw new Error(`"${key}" is not a YYYY-MM month`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * The instant a YYYY-MM month starts (local midnight on the 1st) in a named time zone, as epoch seconds.
 *
 * The expiry reads what a member held BEFORE this instant for the month after the one that ended, so credits
 * issued after midnight and before the job reaches that member are not taken with the old month's.
 */
export function monthStartEpochSeconds(key: string, timeZone: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) throw new Error(`"${key}" is not a YYYY-MM month`);
  const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, 1);
  // The zone's offset at an instant, read back from what its wall clock says then. Twice, so an offset that
  // changes between the first guess and the answer (a daylight-saving edge) settles on the second pass.
  const offsetAt = (ms: number): number => {
    const p = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ms));
    const n = (t: string) => Number(p.find((x) => x.type === t)?.value);
    return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - ms;
  };
  let ms = wall - offsetAt(wall);
  ms = wall - offsetAt(ms);
  return Math.floor(ms / 1000);
}

/** The faucet usage credits are issued from (0465). Its negative balance is what was issued to date. */
export const USAGE_MINT = "sys:usage-mint";
