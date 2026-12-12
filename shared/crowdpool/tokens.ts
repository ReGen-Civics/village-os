/**
 * TOKENS ON DELIVERY, NEVER ON PLEDGE (R0), BY THE ROUTE EACH KIND TAKES.
 *
 * ONE TOKEN (R18; the economics lane ECON's decision, Village OS PR #2493 at f9aaf6d5). Every route issues the
 * village's own equity token, `earned-equity` (drizzle 0266; `EARNED_EQUITY`, server/lib/economy.ts), which a
 * village renames in Admin then Tokens, from `sys:equity-mint`. Members see one balance.
 * How each unit was got lives on the ledger row's `source`, and nothing else; there is no second equity token
 * (the investor path's `INVESTED_EQUITY_TOKEN` names one that will never exist).
 *   a role, per delivered period      source `crowdpool_role` (K5), each delivered period FLOW posts
 *   knowledge, connections, other     source `crowdpool_delivery`, on a delivery a steward confirms
 *   a co-founder's cash               source `crowdpool_cash`, through `money_in` as a contribution
 *   a co-founder's goods              source `crowdpool_goods`, through `money_in` as a contribution
 *   a no-role supporter's goods       source `investment`, through `money_in` as an investment (clarify Q15);
 *                                     their cash is refused (K7: cash comes with a role)
 * The three money_in sources are ECON's own constants (`CROWDPOOL_CASH_SOURCE`, `CROWDPOOL_GOODS_SOURCE`,
 * `INVESTMENT_EQUITY_SOURCE` in shared/moneyIn.ts and shared/voiceFromMoney.ts); this file spells the first two
 * until #2493 lands, and ENGINE asserts they are equal once it does.
 * NEVER the `equity` Hypha mirror: `validateLeg` refuses to move it and a boot invariant requires it to hold no
 * ledger rows. Never Gratitude (II.4) and never Voice directly; money in mints no Voice until II.18's signing gate
 * exists (ECON).
 *
 * A CO-FOUNDER CONTRIBUTES, AN INVESTOR INVESTS (R31: "Investors are "passive" and follow the "on the work of
 * others" while everyone else is providing their own work as well"). In an offer that carries a role, cash and
 * goods are a contribution (`money_in` kind `contribution`), never an investment and never called investing on any
 * screen. An offer with no role brings no cash at all (K7): its goods route as `investment`, its cash is refused. They reuse `money_in`'s plumbing: one receipt, the person's confirmation, a sign-off holder who is
 * neither the person nor the recorder (investor path R2; research REC-38's two keys).
 *
 * CASH FROM THE DAY IT ARRIVES, BEHIND THE VILLAGE'S LEGAL SWITCH (R24, R33, R35). A cash part earns from its
 * receipt and never from the pledge. R35 ("Build the legal switch and ship it off for other villages and on for
 * Amora") restores a hold as a per-village dial, `crowdpool.cash_tokens_on` (ENGINE registers it, default off; ECON
 * reads it): while it is off, cash is still recorded, confirmed and signed off, and its units and its Voice wait `legal-ruling`;
 * switching it on issues every held record once, dated to the day the cash arrived. R33's approvals record before a
 * campaign opens stays as well. The hold reads the campaign earmark, so a partner's cash for a campaign waits too.
 *
 * CASH EARNS VOICE, GOODS DO NOT (R36). Cash earns Voice at `cashVoicePct` of the village's work-Voice scale (default
 * 10, II.18's 1/10), under a money Voice source, issued with its units and held with them. Goods and other help earn
 * none (S3). Only a member who signed the membership agreement earns Voice (II.18); ECON builds that gate.
 *
 * WHAT HOLDS A ROUTE. Every `money_in` route waits while `money_in` does not exist on the deployment: it is not on
 * origin/main 67f644c3 and arrives with PR #2493. The value is recorded as owed meanwhile and issues dated to its
 * delivery once it lands.
 *
 * HOW MANY. `tokensPerUnit` tokens per one whole unit of the campaign's currency (R13). Blank issues nothing, as
 * Earned Equity's own rule is seeded blank (server/lib/earnedEquityRules.ts). Earned Equity is whole units, and the
 * scale is always passed in from the registry, never assumed; `tokensWithCarry` floors what a member receives and
 * carries the remainder to their next posting.
 *
 * Pure: no clock, no database, no ledger. The engine posts `crowdpool_delivery` units through `postOwed` /
 * `postOwedOn` (server/lib/economy.ts), under the key `deliveryKey` builds.
 */
import type { PartKind } from "./model";
import { voiceForUnits } from "../voiceFromMoney";

/** The one village equity token every route issues (R18). The engine asserts it equals `EARNED_EQUITY` in server/lib/economy.ts. */
export const EARNED_EQUITY_TOKEN = "earned-equity" as const;

/** Tokens the crowdpool never posts, whatever a caller passes. `invested-equity` is listed because it never exists. */
export const NEVER_POSTED: readonly string[] = ["equity", "invested-equity", "gratitude", "village-voice", "voice"];

/** The one token the crowdpool, its engine and `money_in` issue. */
export function engineMayPost(slug: string): boolean {
  return slug === EARNED_EQUITY_TOKEN && !NEVER_POSTED.includes(slug);
}

/** The kinds that are goods a campaign needs: a contribution with a role, an investment without one. */
export const GOODS_KINDS: readonly PartKind[] = ["equipment", "land", "materials"];

/** `legal-ruling`: the village's legal switch for cash is off (R35; ECON's own name for the hold). */
export type Hold = "money-in-unbuilt" | "legal-ruling";

/** How a unit of village equity was got, recorded behind the scenes (R18, R31). */
export const EQUITY_SOURCES = ["invested", "earned-work", "earned-delivery", "cofounder-contribution"] as const;
export type EquitySource = (typeof EQUITY_SOURCES)[number];

/** The ledger `source` strings, so the distinction lives on the row (R18). */
/** A crowdpool role's delivered period (K5, ratified). ECON adds it to `WORK_VOICE_SOURCES`, so it earns work Voice. */
export const CROWDPOOL_ROLE_SOURCE = "crowdpool_role" as const;
export const CROWDPOOL_CASH_SOURCE = "crowdpool_cash" as const;
export const CROWDPOOL_GOODS_SOURCE = "crowdpool_goods" as const;
/** `INVESTMENT_EQUITY_SOURCE` in shared/voiceFromMoney.ts. */
export const INVESTMENT_SOURCE = "investment" as const;

/** The ledger tokens that make the one village equity balance members see: one (ECON, #2493). */
export const EQUITY_LEDGER_TOKENS: readonly string[] = [EARNED_EQUITY_TOKEN];

/**
 * Every route names the one token members see (`token: "village-equity"`), the ledger token (always `earned-equity`), the
 * source, and the ledger `source` string the posting carries. A `money_in` route also names the record's kind and
 * form, and the campaign's earmark.
 */
export type Route =
  | { kind: "role"; token: "village-equity"; ledgerToken: typeof EARNED_EQUITY_TOKEN; source: "earned-work"; ledgerSource: typeof CROWDPOOL_ROLE_SOURCE; via: "role-pay"; holds: Hold[] }
  | { kind: "work"; token: "village-equity"; ledgerToken: typeof EARNED_EQUITY_TOKEN; source: "earned-delivery"; ledgerSource: typeof DELIVERY_SOURCE; via: "crowdpool-delivery"; holds: Hold[] }
  | {
      kind: "contribution";
      part: "cash" | "goods";
      token: "village-equity";
      ledgerToken: typeof EARNED_EQUITY_TOKEN;
      source: "cofounder-contribution";
      ledgerSource: typeof CROWDPOOL_CASH_SOURCE | typeof CROWDPOOL_GOODS_SOURCE;
      via: "money_in";
      moneyIn: { kind: "contribution"; form: "cash" | "goods" };
      earmark: string;
      /** Percent of the work-Voice scale this part earns: the village's cash percent for cash, 0 for goods (R36). */
      voicePct: number;
      holds: Hold[];
    }
  | {
      kind: "investment";
      part: "cash" | "goods";
      token: "village-equity";
      ledgerToken: typeof EARNED_EQUITY_TOKEN;
      source: "invested";
      ledgerSource: typeof INVESTMENT_SOURCE;
      via: "money_in";
      moneyIn: { kind: "investment"; form: "cash" | "goods" };
      earmark: string;
      voicePct: number;
      holds: Hold[];
    };

export interface RouteContext {
  campaignId: string;
  /** Whether the offer carries a role (R5, R31): with one, cash and goods are a co-founder's contribution. */
  offerHasRole: boolean;
  /** Whether `money_in` exists on this deployment (it arrives with PR #2493). */
  moneyInBuilt: boolean;
  /** The village's legal switch for cash tokens, `crowdpool.cash_tokens_on` (R35): off on the platform until a village turns it on. */
  cashTokensOn: boolean;
  /** The village's cash Voice percent (R36), `ValueTable.cashVoicePct`. */
  cashVoicePct: number;
}

/** `CASH_NEEDS_ROLE`: cash with no role is an investment, and crowdpooling takes none (K7; `checkOffer` refuses it first). */
export type RouteRefusal = { ok: false; code: "NO_CAMPAIGN" | "CASH_NEEDS_ROLE" };

/** How a delivered part earns, and what holds it. A `money_in` route needs the campaign's id for its earmark. */
export function routeFor(kind: PartKind, ctx: RouteContext): Route | RouteRefusal {
  if (kind === "role") return { kind: "role", token: "village-equity", ledgerToken: EARNED_EQUITY_TOKEN, source: "earned-work", ledgerSource: CROWDPOOL_ROLE_SOURCE, via: "role-pay", holds: [] };
  const goods = GOODS_KINDS.includes(kind);
  if (kind === "cash" || goods) {
    const campaignId = ctx.campaignId.trim();
    if (campaignId === "") return { ok: false, code: "NO_CAMPAIGN" };
    const form: "cash" | "goods" = kind === "cash" ? "cash" : "goods";
    if (form === "cash" && !ctx.offerHasRole) return { ok: false, code: "CASH_NEEDS_ROLE" };
    const holds: Hold[] = [...(ctx.moneyInBuilt ? [] : (["money-in-unbuilt"] as Hold[])), ...(form === "cash" && !ctx.cashTokensOn ? (["legal-ruling"] as Hold[]) : [])];
    const earmark = `campaign:${campaignId}`;
    const voicePct = form === "cash" && Number.isFinite(ctx.cashVoicePct) && ctx.cashVoicePct > 0 ? ctx.cashVoicePct : 0;
    if (ctx.offerHasRole) {
      return {
        kind: "contribution", part: form, token: "village-equity", ledgerToken: EARNED_EQUITY_TOKEN, source: "cofounder-contribution",
        ledgerSource: form === "cash" ? CROWDPOOL_CASH_SOURCE : CROWDPOOL_GOODS_SOURCE, via: "money_in", moneyIn: { kind: "contribution", form }, earmark, voicePct, holds,
      };
    }
    return {
      kind: "investment", part: form, token: "village-equity", ledgerToken: EARNED_EQUITY_TOKEN, source: "invested",
      ledgerSource: INVESTMENT_SOURCE, via: "money_in", moneyIn: { kind: "investment", form }, earmark, voicePct, holds,
    };
  }
  return { kind: "work", token: "village-equity", ledgerToken: EARNED_EQUITY_TOKEN, source: "earned-delivery", ledgerSource: DELIVERY_SOURCE, via: "crowdpool-delivery", holds: [] };
}

/**
 * Voice one cash part earns (R36): its whole currency units at `voicePct` of the village's work-Voice scale, with
 * `voicePerUnit` given per unit of the CAMPAIGN's currency (the caller converts when the village's model runs in
 * another), floored to Voice's own decimals by `voiceForUnits`. 0 for a non-positive amount, scale or percent.
 */
export function cashVoiceFor(cashMinor: number, currencyDigits: number, voicePerUnit: number, voicePct: number): number {
  if (!Number.isSafeInteger(cashMinor) || cashMinor <= 0 || !Number.isInteger(currencyDigits) || currencyDigits < 0) return 0;
  return voiceForUnits(cashMinor / 10 ** currencyDigits, voicePerUnit, voicePct);
}

/** The ledger's lock reference for a lot's lease (R19): `lockUnits` / `releaseUnits` key on it (ECON, #2493). */
export function leaseLockRef(leaseId: string): string {
  if (!leaseId || leaseId.includes(":")) throw new Error("a lease lock needs a lease id without colons");
  return `lease:${leaseId}`;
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
 * The one village equity balance a member sees (R18): their units in every equity ledger token, added, at `decimals` (the
 * registry's scale for the village equity token, passed in, never assumed). Null when any equity ledger token is at another scale, so
 * two scales are never added (the Store's rule: two units are never summed).
 */
export function displayedEquityUnits(balances: ReadonlyArray<{ slug: string; units: number; decimals: number }>, decimals: number): { units: number; decimals: number } | null {
  const own = balances.filter((b) => EQUITY_LEDGER_TOKENS.includes(b.slug));
  if (own.some((b) => b.decimals !== decimals || !Number.isSafeInteger(b.units))) return null;
  return { units: own.reduce((a, b) => a + b.units, 0), decimals };
}

// ── A lease locks its units (R19) ───────────────────────────────────────────

/** What a lease's lock refuses while the lease holds. Voice and every other right the units carry stay. */
export const LEASE_LOCKED_ACTIONS = ["claim-to-hypha", "redeem", "send", "exit-sweep"] as const;
export type LeaseLockedAction = (typeof LEASE_LOCKED_ACTIONS)[number];

export interface LeaseHolding {
  lotId: string;
  /** Whole equity units the lease needs (`leaseUnitsForLot`). */
  units: number;
  /** Whether the lease holds now. An ended lease locks nothing. */
  holds: boolean;
}

/** Equity minor units locked by a person's leases that hold now. */
export function lockedUnits(leases: readonly LeaseHolding[], tokenDecimals: number): number {
  let locked = 0;
  for (const l of leases) if (l.holds && Number.isSafeInteger(l.units) && l.units > 0) locked += l.units * 10 ** tokenDecimals;
  return locked;
}

/** What a person may move: their equity balance less what their leases lock, never below 0. */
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
 * village equity a person may count toward a new offer's minimum (R25): what they hold, less what their leases lock, less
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
 * `crowdpool_cash` and `crowdpool_goods`, so none is in a Voice allow-list (shared/voiceFromMoney.ts): none earns Voice
 * until a ruling names it (S3, accepted by R30; ECON: money in mints no Voice until II.18's signing gate exists).
 */
export const DELIVERY_SOURCE = "crowdpool_delivery" as const;
