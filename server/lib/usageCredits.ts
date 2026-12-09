/**
 * USAGE CREDITS EXPIRE AT A MONTH'S END, FOR THEIR FIRST HOLDER ONLY (credits lane, PROTOTYPE).
 *
 * The lead said yes to the design on 8 Dec 2026. Calendar month versus the moon (question 1) and a grace for
 * credits given late in the month (question 2) are still open, and each is one function in shared/usageCredits.ts.
 * The job runs only with `ledger.usage_expiry_on`, which ships off (question 4: whether expiry runs by itself).
 *
 * `decayVoice` (server/lib/economy.ts) with 100% in place of a percentage, and the same disciplines:
 *
 *   - one `postTransfer` per member per month per token, keyed `keys.usageExpiry`, so a rerun or a crash halfway
 *     through posts nothing twice;
 *   - into `sys:usage-expired`, a sink that is not a faucet and only ever receives (boot check B3);
 *   - never in ALLOW_NEGATIVE_SOURCES, and the amount is re-read inside the posting's own balance check, so expiry
 *     can only take what is there.
 *
 * WHY ONLY MEMBER ACCOUNTS: shared/usageCredits.ts. A usage credit is issued to a member and leaves a member only
 * to a provider, so whatever a member account holds is held by its first holder, and a venture's balance is never
 * read here, which is the lead's "once a provider receives them, they stop expiring".
 *
 * A member with a departure open is SKIPPED, the way `decayVoice` skips them: what happens to their balance is
 * being settled in the exit, and the exit sweep's handling of usage credits is a step of its own in the plan.
 */
import type { Pool } from "mysql2/promise";
import { allTokens, balanceOf, memberAccount, postTransfer } from "./ledger";
import { keyTooLong, keys, villageId } from "./economy";
import { memberHolderRows } from "../repos/tokenBalances";
import { boolVar } from "./variables";
import { openExitFor } from "./exit";
import { heldBeforeRows } from "../repos/tokenLedger";
import { USAGE_EXPIRED, USAGE_EXPIRY_SOURCE, monthKeyOf, monthStartEpochSeconds, previousMonthKey } from "../../shared/usageCredits";

export interface UsageExpirySummary {
  /** The month that ended and was expired, as YYYY-MM. */
  monthKey: string;
  /** Members whose balance expired in this run (a rerun counts 0 for the ones already done). */
  holders: number;
  /** Minor units expired in this run, per token slug. */
  expired: Record<string, number>;
  skippedExiting: number;
  problems: string[];
}

/**
 * Expire every member's balance in every expiring token, for the month that ended before `at` in `timeZone`.
 *
 * Safe to run hourly: the key makes each member's expiry happen once per month. Only what a member held when the
 * month ended is taken. Credits given late in the month still expire with it, which is why open question 2 (a
 * grace for credits given late in the month) needs an answer before this is switched on.
 */
export async function expireUsageCredits(pool: Pool, at: Date, timeZone: string): Promise<UsageExpirySummary> {
  const thisMonth = monthKeyOf(at, timeZone);
  const monthKey = previousMonthKey(thisMonth);
  const endedAt = monthStartEpochSeconds(thisMonth, timeZone);
  const out: UsageExpirySummary = { monthKey, holders: 0, expired: {}, skippedExiting: 0, problems: [] };

  const expiring = allTokens().filter((t) => t.expiryPolicy === "month_end_first_holder" && t.governance === "platform");
  for (const token of expiring) {
    for (const row of await memberHolderRows(pool, token.slug)) {
      const userId = String(row.user_id);
      if (await openExitFor(pool, userId)) {
        out.skippedExiting += 1;
        continue;
      }
      const account = memberAccount(userId);
      // What they held when the month ended, capped by what they hold now (they may have spent since). Credits
      // issued after midnight belong to the new month and are not taken. Re-read here, not off the holder row:
      // a long run reaches the last member much later.
      const [atEnd] = await heldBeforeRows(pool, account, token.slug, endedAt);
      const units = Math.min(Number(atEnd?.held ?? 0), await balanceOf(pool, account, token.slug));
      if (!(units > 0)) continue;

      const key = keys.usageExpiry(villageId(), monthKey, userId, token.slug);
      const tooLong = keyTooLong(key);
      if (tooLong) {
        out.problems.push(`${token.name} could not expire for a member: ${tooLong}`);
        continue;
      }
      const res = await postTransfer(pool, {
        from: account,
        to: USAGE_EXPIRED,
        tokenType: token.slug,
        amount: units,
        source: USAGE_EXPIRY_SOURCE,
        sourceRef: monthKey,
        description: `${token.name} that expired at the end of ${monthKey}`,
        idempotencyKey: key,
      });
      if (res.ok && !res.duplicate) {
        out.holders += 1;
        out.expired[token.slug] = (out.expired[token.slug] ?? 0) + units;
      } else if (!res.ok) {
        out.problems.push(`${token.name} could not expire for a member: ${res.error ?? "the ledger refused the posting"}`);
      }
    }
  }
  for (const p of out.problems) console.error(`[usage-credits] expiry ${monthKey}: ${p}`);
  return out;
}

/**
 * The hourly job, registered from server/index.ts beside the others. Hourly and keyed, like `stay-nightly`: a
 * missed hour or a restart catches up, and a rerun posts nothing twice. It reads the dial at each run, so turning
 * it off stops the next run, and it touches only tokens an admin marked to expire.
 */
export function registerUsageCreditExpiry(
  registerJob: (name: string, everyMs: number, fn: () => Promise<string | void>) => void,
  deps: { getPool: () => Pool; timezone: () => string },
): void {
  registerJob("usage-credit-expiry", 60 * 60 * 1000, async () => {
    if (!boolVar("ledger.usage_expiry_on")) return;
    const out = await expireUsageCredits(deps.getPool(), new Date(), deps.timezone() || "UTC");
    if (out.holders === 0 && out.problems.length === 0) return;
    return `expired ${out.monthKey} for ${out.holders} member(s)${out.problems.length ? `, ${out.problems.length} problem(s)` : ""}`;
  });
}
