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
 * ONE TOKEN AS MEMBERS SEE IT (R18). Members see one Amora balance; how each unit was got is recorded behind the
 * scenes as its `source`: invested, earned by work, or earned by a crowdpool delivery. Until the economics work
 * (lane ECON) reports whether the code allows one ledger token with a source on each row, every route names its
 * ledger token too, and `displayedAmoraUnits` adds the ledger tokens into the one balance members see. If ECON lands
 * one token, every route's `ledgerToken` becomes that one and nothing else here changes.
 *
 * CASH FROM THE DAY IT ARRIVES (R24, R33). A cash part earns from its receipt and never from the pledge, like
 * every other part. R33 ("issue them!") supersedes R5's hold: a village runs its approvals before a campaign opens
 * (`CampaignSettings.approvals`, `offersOpen`), so nothing holds cash once it is in.
 *
 * A CO-FOUNDER CONTRIBUTES, AN INVESTOR INVESTS (R31: "Investors are "passive" and follow the "on the work of
 * others" while everyone else is providing their own work as well"). In an offer that carries a role, cash and
 * goods are a co-founder contribution: source `cofounder-contribution`, posted as Earned Equity by the crowdpool's
 * own confirmed delivery, never recorded as an investment and never called investing on any screen. Only an offer
 * with no role (a partner, clarify Q15) routes its cash and goods as an investment, through the investor path's
 * `money_in` and `inKindRoute`. Every route mints the same one Amora (R18).
 *
 * WHAT HOLDS A ROUTE. Only an investment route (a no-role partner's cash or goods) is held, while `money_in` does
 * not exist: measured at origin/main 67f644c3 on 2026-12-12, no migration
 * creates it and no ledger row seeds `invested-equity` (economics lane tasks E1, E2, E10). The value is recorded
 * as owed meanwhile and issues dated to its delivery once its holds lift.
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

export type Hold = "money-in-unbuilt";

/** How a unit of Amora was got, recorded behind the scenes (R18, R31). */
export const AMORA_SOURCES = ["invested", "earned-work", "earned-delivery", "cofounder-contribution"] as const;
export type AmoraSource = (typeof AMORA_SOURCES)[number];

/** The ledger `source` each crowdpool posting carries, so the distinction lives on the row (R18). */
export const CONTRIBUTION_SOURCE = "crowdpool_contribution" as const;

/** The ledger tokens that together make the one Amora balance members see (R18), until ECON says otherwise. */
export const AMORA_LEDGER_TOKENS: readonly string[] = [EARNED_EQUITY_TOKEN, INVESTED_EQUITY_TOKEN];

/**
 * Every route names the one token members see (`token: "amora"`), the ledger token the unit is posted in today,
 * the source, and the ledger `source` string the posting carries. `signOff`: a second key confirms the delivery
 * (cash and land: research REC-38; the investor path's R2 sign-off for anything through `money_in`).
 */
export type Route =
  | { kind: "role"; token: "amora"; ledgerToken: typeof EARNED_EQUITY_TOKEN; source: "earned-work"; via: "role-pay"; holds: Hold[] }
  | { kind: "work"; token: "amora"; ledgerToken: typeof EARNED_EQUITY_TOKEN; source: "earned-delivery"; ledgerSource: typeof DELIVERY_SOURCE; via: "crowdpool-delivery"; holds: Hold[] }
  | { kind: "contribution"; part: "cash" | "goods"; token: "amora"; ledgerToken: typeof EARNED_EQUITY_TOKEN; source: "cofounder-contribution"; ledgerSource: typeof CONTRIBUTION_SOURCE; via: "crowdpool-delivery"; signOff: boolean; holds: Hold[] }
  | { kind: "investment-cash"; token: "amora"; ledgerToken: typeof INVESTED_EQUITY_TOKEN; source: "invested"; via: "money_in"; earmark: string; holds: Hold[] }
  | { kind: "investment-goods"; token: "amora"; ledgerToken: typeof INVESTED_EQUITY_TOKEN; source: "invested"; route: Extract<InKindRoute, { via: "money_in" }>; holds: Hold[] };

export interface RouteContext {
  campaignId: string;
  /** Whether the offer carries a role (R5, R31): with one, cash and goods are a co-founder's contribution. */
  offerHasRole: boolean;
  /** Whether the economics lane's `money_in` record exists on this deployment. */
  moneyInBuilt: boolean;
}

/**
 * How a delivered part earns, and what holds it. A refusal comes back only for a no-role partner's goods with no
 * campaign id, the investor path's own `INKIND_NO_CAMPAIGN`.
 */
export function routeFor(kind: PartKind, ctx: RouteContext): Route | InvestorRefusal {
  const moneyInHold: Hold[] = ctx.moneyInBuilt ? [] : ["money-in-unbuilt"];
  if (kind === "role") return { kind: "role", token: "amora", ledgerToken: EARNED_EQUITY_TOKEN, source: "earned-work", via: "role-pay", holds: [] };
  const goods = GOODS_INVESTMENT_KINDS.includes(kind);
  if ((kind === "cash" || goods) && ctx.offerHasRole) {
    return {
      kind: "contribution",
      part: kind === "cash" ? "cash" : "goods",
      token: "amora",
      ledgerToken: EARNED_EQUITY_TOKEN,
      source: "cofounder-contribution",
      ledgerSource: CONTRIBUTION_SOURCE,
      via: "crowdpool-delivery",
      signOff: kind === "cash" || kind === "land",
      holds: [],
    };
  }
  if (kind === "cash") {
    return { kind: "investment-cash", token: "amora", ledgerToken: INVESTED_EQUITY_TOKEN, source: "invested", via: "money_in", earmark: `campaign:${ctx.campaignId.trim()}`, holds: moneyInHold };
  }
  if (goods) {
    const r = inKindRoute({ destination: "campaign", campaignId: ctx.campaignId });
    if ("ok" in r) return r;
    if (r.via !== "money_in") throw new Error("a campaign's goods route through money_in");
    return { kind: "investment-goods", token: "amora", ledgerToken: INVESTED_EQUITY_TOKEN, source: "invested", route: r, holds: moneyInHold };
  }
  return { kind: "work", token: "amora", ledgerToken: EARNED_EQUITY_TOKEN, source: "earned-delivery", ledgerSource: DELIVERY_SOURCE, via: "crowdpool-delivery", holds: [] };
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
 * WHOLE UNITS, NOTHING LOST, NOTHING TWICE. Earned Equity is whole units (decimals 0), so at one token per $1 a
 * role period or a cash receipt in cents leaves a fraction. The rule: floor what the member receives, and carry the
 * value not yet turned into tokens to the SAME person's next posting in the same campaign, where it counts again.
 *
 * The carry is kept in the campaign's currency minor units (an integer), so it never drifts. At a rate that is a
 * whole number of tokens per unit, or a whole number of units per token (every rate a village has written), it is
 * exact. At any other rate the carry is rounded down, so a cent may stay with the village; a token is never
 * issued twice.
 */
export interface CarryResult {
  /** Token minor units to post now, at `tokenDecimals`. */
  units: number;
  /** Value not yet turned into tokens, campaign minor units, to carry to this person's next posting. */
  carryOutMinor: number;
}

export function tokensWithCarry(valueMinor: number, carryInMinor: number, currencyDigits: number, tokensPerUnit: number | null, tokenDecimals: number): CarryResult | null {
  if (tokensPerUnit === null || !Number.isFinite(tokensPerUnit) || tokensPerUnit <= 0) return null;
  if (!Number.isInteger(currencyDigits) || currencyDigits < 0 || !Number.isInteger(tokenDecimals) || tokenDecimals < 0) return null;
  const value = Number.isSafeInteger(valueMinor) && valueMinor > 0 ? valueMinor : 0;
  const carry = Number.isSafeInteger(carryInMinor) && carryInMinor > 0 ? carryInMinor : 0;
  const total = value + carry;
  const units = tokenUnitsFor(total, currencyDigits, tokensPerUnit, tokenDecimals) ?? 0;
  // The value those units stand for, rounded UP, so what carries is never more than what was not issued.
  const consumed = Math.min(total, Math.ceil((units * 10 ** currencyDigits) / (tokensPerUnit * 10 ** tokenDecimals) - 1e-7));
  return { units, carryOutMinor: total - consumed };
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

/**
 * The one Amora balance a member sees (R18): their units in every Amora ledger token, added, at `decimals` (the
 * registry's scale for Amora, passed in, never assumed). Null when any Amora ledger token is at another scale, so
 * two scales are never added (the Store's rule: two units are never summed).
 */
export function displayedAmoraUnits(balances: ReadonlyArray<{ slug: string; units: number; decimals: number }>, decimals: number): { units: number; decimals: number } | null {
  const amora = balances.filter((b) => AMORA_LEDGER_TOKENS.includes(b.slug));
  if (amora.some((b) => b.decimals !== decimals || !Number.isSafeInteger(b.units))) return null;
  return { units: amora.reduce((a, b) => a + b.units, 0), decimals };
}

// ── A lease locks its units (R19) ───────────────────────────────────────────

/** What a lease's lock refuses while the lease holds. Voice and every other right the units carry stay. */
export const LEASE_LOCKED_ACTIONS = ["claim-to-hypha", "redeem", "send", "exit-sweep"] as const;
export type LeaseLockedAction = (typeof LEASE_LOCKED_ACTIONS)[number];

export interface LeaseHolding {
  lotId: string;
  /** Whole Amora units the lease needs (`leaseUnitsForLot`). */
  units: number;
  /** Whether the lease holds now. An ended lease locks nothing. */
  holds: boolean;
}

/** Amora minor units locked by a person's leases that hold now. */
export function lockedUnits(leases: readonly LeaseHolding[], tokenDecimals: number): number {
  let locked = 0;
  for (const l of leases) if (l.holds && Number.isSafeInteger(l.units) && l.units > 0) locked += l.units * 10 ** tokenDecimals;
  return locked;
}

/** What a person may move: their Amora balance less what their leases lock, never below 0. */
export function freeUnits(balanceMinor: number, leases: readonly LeaseHolding[], tokenDecimals: number): number {
  return Math.max(0, balanceMinor - lockedUnits(leases, tokenDecimals));
}

export type LockVerdict = { ok: true } | { ok: false; code: "UNITS_LOCKED_BY_LEASE"; freeMinor: number; votePath: { tier: "village"; subject: string; where: string } };

/**
 * Whether claiming to Hypha, redeeming, sending or an exit sweep may take `amountMinor` (R19). Refused for the part
 * a holding lease locks; the vote path is ending or moving the lease, never the lock itself.
 */
export function lockAllows(action: LeaseLockedAction, amountMinor: number, balanceMinor: number, leases: readonly LeaseHolding[], tokenDecimals: number): LockVerdict {
  const free = freeUnits(balanceMinor, leases, tokenDecimals);
  if (!(LEASE_LOCKED_ACTIONS as readonly string[]).includes(action) || amountMinor <= free) return { ok: true };
  return { ok: false, code: "UNITS_LOCKED_BY_LEASE", freeMinor: free, votePath: { tier: "village", subject: "the lease on the lot", where: "Admin, Store, Crowdpool room, Lots" } };
}

/**
 * Amora a person may count toward a new offer's minimum (R25): what they hold, less what their leases lock, less
 * what already counts toward another live offer, never below 0. The server snapshots it into `Offer.heldUnits` when
 * the offer is sent.
 */
export function availableHeldUnits(balanceMinor: number, leases: readonly LeaseHolding[], countedElsewhereMinor: number, tokenDecimals: number): number {
  return Math.max(0, freeUnits(balanceMinor, leases, tokenDecimals) - Math.max(0, countedElsewhereMinor));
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

/**
 * The ledger `source` a crowdpool delivery of knowledge, connections or other help posts with. New, like
 * `CONTRIBUTION_SOURCE`, so neither is in a Voice allow-list (shared/voiceFromMoney.ts): neither earns Voice until a
 * ruling names it (S3, accepted by R30).
 */
export const DELIVERY_SOURCE = "crowdpool_delivery" as const;
