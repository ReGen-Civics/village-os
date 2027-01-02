/**
 * THE VILLAGE'S LEGAL SWITCH FOR CASH TOKENS (crowdpool ruling R35, Rye: "Build
 * the legal switch and ship it off for other villages and on for Amora").
 *
 * The dial `crowdpool.cash_tokens_on` is registered by the crowdpool engine lane
 * in `shared/gameVariables.ts` (default off); money in only reads it. Two
 * readers, one answer: `server/lib/moneyIn.ts` decides a record's hold with it,
 * and the ledger's money-in law refuses an issuing posting for held cash with it
 * (adversary finding 4: the hold is read at issue, never only when a status
 * changes). It lives in its own module so the ledger can read it without
 * importing money in, which imports the ledger.
 *
 * Read fail-closed: a deployment that does not know the dial yet holds every
 * campaign's cash.
 */
import { boolVar } from "./variables";

export const CASH_TOKENS_DIAL = "crowdpool.cash_tokens_on";

export function cashTokensOn(): boolean {
  try {
    return boolVar(CASH_TOKENS_DIAL);
  } catch {
    return false;
  }
}
