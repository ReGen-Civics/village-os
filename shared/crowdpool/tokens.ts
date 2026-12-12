/**
 * TOKENS ON DELIVERY, NEVER ON PLEDGE (R0), BY THE ROUTE EACH KIND TAKES (the coordinator's reading C8 as
 * corrected 2026-12-12 against the investor path).
 *
 * TWO TOKENS, BOTH THE VILLAGE'S EQUITY (investor path R3: "invested equity plus Earned Equity").
 *   Earned Equity  slug `earned-equity` (drizzle 0266; `EARNED_EQUITY`, server/lib/economy.ts). For work:
 *                  a role, through the role system's own pay path per delivered period; knowledge,
 *                  connections and other help, on a delivery a steward confirms (spec clarify, default).
 *   invested equity  slug `invested-equity` (`INVESTED_EQUITY_TOKEN`, shared/investorPath.ts). For cash and for
 *                  goods a campaign needs, through the economics lane's `money_in` record, signed off by a
 *                  finance lead or Treasurer (investor path R2, R4). Goods reuse `inKindRoute` with the campaign;
 *                  this file never builds a second in-kind route.
 * NEVER the `equity` Hypha mirror: `validateLeg` refuses to move it and a boot invariant requires it to hold no
 * ledger rows. Never Gratitude (II.4) and never Voice directly.
 *
 * WHAT HOLDS A ROUTE. Cash tokens are owed and held until the legal ruling switches them on (R5). Every
 * `money_in` route is also held while `money_in` does not exist: measured at origin/main 67f644c3 on 2026-12-12,
 * no migration creates it and no ledger row seeds `invested-equity` (economics lane tasks E1, E2, E10). The value
 * is recorded as owed meanwhile and issues dated to its delivery once both holds lift.
 *
 * HOW MANY. `tokensPerUnit` tokens per one whole unit of the campaign's currency (R13). Blank issues nothing, as
 * Earned Equity's own rule is seeded blank (server/lib/earnedEquityRules.ts). Floored to the token's decimals,
 * the payments rule "floor what the member receives".
 *
 * Pure: no clock, no database, no ledger. The engine posts Earned Equity through `postOwed` / `postOwedOn`
 * (server/lib/economy.ts) from `sys:equity-mint`, under the key `deliveryKey` builds.
 */
import { INVESTED_EQUITY_TOKEN, inKindRoute, type InKindRoute, type Refusal as InvestorRefusal } from "../investorPath";
import type { PartKind } from "./model";

/** The token the crowdpool engine itself posts. The engine asserts it equals `EARNED_EQUITY` in server/lib/economy.ts. */
export const EARNED_EQUITY_TOKEN = "earned-equity" as const;
export { INVESTED_EQUITY_TOKEN };

/** Tokens the crowdpool never posts, whatever a caller passes. */
export const NEVER_POSTED: readonly string[] = ["equity", "gratitude", "village-voice", "voice"];

/** The crowdpool engine posts Earned Equity and nothing else; invested equity is `money_in`'s to issue. */
export function engineMayPost(slug: string): boolean {
  return slug === EARNED_EQUITY_TOKEN && !NEVER_POSTED.includes(slug);
}

/** The kinds that are goods a campaign needs, routed as in-kind investment (investor path R4). */
export const GOODS_INVESTMENT_KINDS: readonly PartKind[] = ["equipment", "land", "materials"];

export type Hold = "legal-ruling" | "money-in-unbuilt";

export type Route =
  | { kind: "role"; token: typeof EARNED_EQUITY_TOKEN; via: "role-pay"; holds: Hold[] }
  | { kind: "work"; token: typeof EARNED_EQUITY_TOKEN; via: "crowdpool-delivery"; holds: Hold[] }
  | { kind: "cash"; token: typeof INVESTED_EQUITY_TOKEN; via: "money_in"; earmark: string; holds: Hold[] }
  | { kind: "goods"; route: Extract<InKindRoute, { via: "money_in" }>; holds: Hold[] };

export interface RouteContext {
  campaignId: string;
  /** The legal switch for cash tokens (R5). Off until counsel rules. */
  cashTokensOn: boolean;
  /** Whether the economics lane's `money_in` record exists on this deployment. */
  moneyInBuilt: boolean;
}

/**
 * How a delivered part earns, and what holds it. A refusal comes back only for goods with no campaign id, the
 * investor path's own `INKIND_NO_CAMPAIGN`.
 */
export function routeFor(kind: PartKind, ctx: RouteContext): Route | InvestorRefusal {
  const moneyInHold: Hold[] = ctx.moneyInBuilt ? [] : ["money-in-unbuilt"];
  if (kind === "role") return { kind: "role", token: EARNED_EQUITY_TOKEN, via: "role-pay", holds: [] };
  if (kind === "cash") {
    const holds: Hold[] = [...(ctx.cashTokensOn ? [] : (["legal-ruling"] as Hold[])), ...moneyInHold];
    return { kind: "cash", token: INVESTED_EQUITY_TOKEN, via: "money_in", earmark: `campaign:${ctx.campaignId.trim()}`, holds };
  }
  if (GOODS_INVESTMENT_KINDS.includes(kind)) {
    const r = inKindRoute({ destination: "campaign", campaignId: ctx.campaignId });
    if ("ok" in r) return r;
    if (r.via !== "money_in") throw new Error("a campaign's goods route through money_in");
    return { kind: "goods", route: r, holds: moneyInHold };
  }
  return { kind: "work", token: EARNED_EQUITY_TOKEN, via: "crowdpool-delivery", holds: [] };
}

/**
 * Token minor units for a delivered value. Null when the village has not written a rate: nothing issues and the
 * value waits as owed. Zero when the floor takes it to nothing.
 */
export function tokenUnitsFor(valueMinor: number, currencyDigits: number, tokensPerUnit: number | null, tokenDecimals: number): number | null {
  if (tokensPerUnit === null || !Number.isFinite(tokensPerUnit) || tokensPerUnit <= 0) return null;
  if (!Number.isSafeInteger(valueMinor) || valueMinor <= 0) return 0;
  if (!Number.isInteger(currencyDigits) || currencyDigits < 0 || !Number.isInteger(tokenDecimals) || tokenDecimals < 0) return null;
  const units = (valueMinor * tokensPerUnit * 10 ** tokenDecimals) / 10 ** currencyDigits;
  return Math.floor(units + 1e-7);
}

/**
 * The whole equity units a lot's lease needs (clarify Q16): the lot's minimum at the village's rate, rounded up so
 * a lease is never granted short. It is the N `homeLeaseCheck` (shared/investorPath.ts) reads, per lot instead of
 * one village figure. Null when the rate is blank: the lease check then fails closed, as its own blank does.
 */
export function leaseUnitsForLot(lotMinimumMinor: number, currencyDigits: number, tokensPerUnit: number | null): number | null {
  if (tokensPerUnit === null || !Number.isFinite(tokensPerUnit) || tokensPerUnit <= 0) return null;
  if (!Number.isSafeInteger(lotMinimumMinor) || lotMinimumMinor <= 0) return null;
  return Math.ceil((lotMinimumMinor * tokensPerUnit) / 10 ** currencyDigits - 1e-7);
}

/** The ledger's key limit (`MAX_KEY` in server/lib/economy.ts). */
export const MAX_KEY = 191;

/**
 * The one idempotency key a delivery posts under: a retry is a duplicate, never a second issue. Ids are the
 * server's own (offer, part, delivery record); none may hold a colon.
 */
export function deliveryKey(offerId: string, partId: string, deliveryId: string): string {
  for (const id of [offerId, partId, deliveryId]) {
    if (!id || id.includes(":")) throw new Error("a crowdpool delivery key needs three ids without colons");
  }
  const key = `crowdpool:delivery:${offerId}:${partId}:${deliveryId}`;
  if (key.length > MAX_KEY) throw new Error("a crowdpool delivery key is longer than the ledger allows");
  return key;
}

/** The ledger `source` a crowdpool delivery posts with. New, so it is in no Voice allow-list (shared/voiceFromMoney.ts). */
export const DELIVERY_SOURCE = "crowdpool_delivery" as const;
