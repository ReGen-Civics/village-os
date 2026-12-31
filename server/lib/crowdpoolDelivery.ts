/**
 * DELIVERIES AND THE TOKENS THEY EARN (tasks.md ENGINE-10, lane FLOW; spec.md section 9; rulings R18, R24, R31, R33;
 * the coordinator's K1, K5).
 *
 * A co-founder's offer is delivered over years, one scheduled delivery at a time (`crowdpool_deliveries`, ENGINE's
 * table). Tokens come ON DELIVERY, NEVER ON PLEDGE (R0), and only once a steward confirms the delivery. This file is
 * the one place a crowdpool delivery turns into tokens, and it is money code: an adversary lane attacks it before it
 * lands, so the laws it keeps are written here, each with the test that holds it (crowdpoolDelivery.test.ts).
 *
 * THE LAWS.
 *   L1  Exactly once. Work posts Earned Equity under ONE key, `deliveryKey(offer, part, delivery)` (the contract,
 *       shared/crowdpool/tokens.ts). The ledger refuses a second row under a key it holds, so a double press, a
 *       retried request, a crashed process and the "issue what is owed" press all land on one row. K5: each
 *       confirmed role period posts once here, and a crowdpooling-tagged seat's End of Moon line pays nothing for
 *       the same work (ROLES).
 *   L2  Never the `equity` mirror. The only token this file posts is Earned Equity (`EARNED_EQUITY_TOKEN`, asserted
 *       equal to economy.ts's `EARNED_EQUITY`), from its own faucet, and `assertPostable` refuses anything else before
 *       the ledger is asked. Never Gratitude, never Voice.
 *   L3  Cash and goods are `money_in`'s to issue, never this file's. Cash and goods (equipment, land, materials) are
 *       a co-founder's contribution (R31), recorded through `money_in` (the economics lane), which issues the one
 *       Amora token (R18: `earned-equity`, sources `crowdpool_cash` and `crowdpool_goods`). While `money_in` is not
 *       wired here (K1) they are recorded as OWED under `money-in-unbuilt` and nothing posts to any stand-in token.
 *       `deps.moneyIn` is the one seam; `moneyInSeamFrom` adapts the economics lane's functions to it, so switching
 *       is the one line where the server builds the deps.
 *   L4  This file holds nothing itself (R33, then R35): the legal switch for cash (`crowdpool.cash_tokens_on`, off by
 *       default, on for Amora) is `money_in`'s. Cash is recorded, confirmed by the person (E1) and signed off (E2)
 *       whatever the switch says, and `money_in` keeps its units `held` while it is off and issues them, dated to the
 *       day the cash arrived, when it goes on. A campaign takes no offers until a steward records its approvals
 *       (ENGINE's gate).
 *   L5  Cash counts from the day it arrives (R24): a cash delivery cannot be confirmed without that day, never a day
 *       after the village's today, and the day goes to `money_in` as `receivedOn`, which dates the tokens.
 *   L6  Two keys for anything through `money_in`, and ONE sign-off, not two (the coordinator, mapping FLOW's second
 *       key onto the economics lane's E2): the first key here records the delivery into `money_in`; the person then
 *       confirms that record (E1, their own yes); the second key is `money_in`'s sign-off, by a holder who is never
 *       the person and never the recorder while another holder exists. `signOffDelivery` is that press: it calls
 *       the sign-off and mirrors who gave it. A role and other work need one key.
 *   L7  Nobody gives a key on their own offer (the check-in rule, server/lib/economy.ts `checkIn`; the coordinator's K6):
 *       not the part's holder, not the offer's maker, not anybody else the offer names. K6's fallback: when EVERY live
 *       holder of the power is named on the offer (a small village whose one steward is a co-founder), the answer is
 *       `NOTICE_REQUIRED`, never a refusal for ever: the act goes through the 7-day member notice a vote can stop.
 *       That notice is not built on main (the investor path's R2 notice is only a state `signoffRoute` returns), so
 *       the route says so and the act waits for it.
 *   L13 Tokens only for an offer that was confirmed (R0, spec section 9): a delivery on an offer that never reached
 *       confirmation (declined, lapsed, withdrawn before confirming) is refused, whatever its schedule says.
 *   L8  A blank rate issues nothing (R13): the delivery is recorded and its value waits as owed, `rate-unset`.
 *   L9  A village that has not launched issues nothing (VIII.13): the ledger's own refusal (`not_launched`) leaves
 *       the delivery confirmed and owed, and the posting rolls back to a savepoint so the confirmation is kept.
 *   L10 Someone with no account yet cannot be posted to or recorded for: owed, `no-account`, until they have one.
 *   L11 A pause changes nothing but the chase: a paused delivery is never behind (`deliveryState`), cannot be
 *       confirmed until resumed, and a confirmed delivery cannot be paused.
 *   L12 A delivery's value is what the schedule says (`value_minor`), the scheduled share of the promise. This file
 *       never reads or writes a balance of its own: what a person HOLDS lives only in the ledger.
 *   L14 Only the person a delivery pays says they delivered it (E2E's finding at `40c11c8a`), and saying it moves
 *       nothing: it is no key and confirms nothing, it only tells the stewards the delivery waits on them and keeps
 *       the chase from calling it behind. Anybody else meets the same `NOT_YOURS` the yes gives.
 *
 * JOBS NEVER RELEASE VALUE (server/lib/scheduler.ts). Every function here that can issue runs on a steward's press,
 * through a route; no job calls `pressDeliveryKey`, `issueConfirmedDelivery` or `signOffDelivery`.
 *
 * THE STORE IS INJECTED. ENGINE owns the table and its repo; this file names what it needs as `DeliveryStore`. One
 * transaction per press: the store's writes and the Earned Equity posting share the caller's connection
 * (`postOwedOn`), so a delivery is never marked issued without its posting, and a posting never lands for a press
 * that rolled back. `money_in` opens its own transactions; a record it already holds under the delivery's receipt
 * comes back as a duplicate, so a retried press never records twice.
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { EARNED_EQUITY, faucetFor, postOwedOn, type OwedPosting } from "./economy";
import { tokenDef } from "./ledger";
import { issuanceRefusal } from "./gameStart";
import { TEST_CAMPAIGN, TEST_REFUSAL } from "./crowdpoolTestMark";
import {
  CROWDPOOL_ROLE_SOURCE,
  DELIVERY_SOURCE,
  EARNED_EQUITY_TOKEN,
  EMPTY_CARRY,
  GOODS_KINDS,
  NEVER_POSTED,
  PAST_SAFE_INTEGER,
  carryRateKey,
  deliveryKey,
  engineMayPost,
  personKeyOf,
  routeFor,
  tokenUnitsFor,
  tokensWithCarry,
  type CarryState,
  type PartKind,
  type TokenRate,
} from "../../shared/crowdpool";
import { minorDigits } from "../../shared/crowdpool/digits";
import { lostConcurrencyRace } from "../db/concurrency";
import { CampaignBusyError, capLockWait, keepLockWait, putBackLockWait } from "../repos/crowdpool";

/**
 * K5: a confirmed role period is WORK, posted under the contract's `CROWDPOOL_ROLE_SOURCE` (`crowdpool_role`, which
 * the economics lane adds to `WORK_VOICE_SOURCES`). Knowledge, connections and other help keep `DELIVERY_SOURCE`,
 * which earns no Voice until the founder names it (S3). The route names the source; this file never picks one.
 */
export const ROLE_PERIOD_SOURCE = CROWDPOOL_ROLE_SOURCE;

/** The two sources this file ever posts under. */
export const CROWDPOOL_POSTING_SOURCES: readonly string[] = [CROWDPOOL_ROLE_SOURCE, DELIVERY_SOURCE];

// ── Which kinds go through money_in (L3, L6) ────────────────────────────────

/** Cash and the goods a campaign needs: recorded through `money_in`, signed off there (L3, L6). */
export const MONEY_IN_KINDS: readonly PartKind[] = ["cash", ...GOODS_KINDS];

export function throughMoneyIn(kind: PartKind): boolean {
  return MONEY_IN_KINDS.includes(kind);
}

/**
 * K58 point 5 (F23): how cash may arrive. money_in records cash only on the channel it arrived by ("cash is recorded on
 * the channel it arrived by"), never "other", and the delivery keeps no channel: so a first key on cash names one of these,
 * or nothing is confirmed, and nothing here ever asks money_in for cash without one.
 */
export const CASH_CHANNELS: readonly string[] = ["bank", "card", "zeffy", "cash"];
const namesCashChannel = (channel: string | null | undefined): boolean => CASH_CHANNELS.includes(String(channel ?? ""));

/**
 * K58 (D1): a delivery its first key confirmed, which goes through money_in, whose row holds no record id, has issued
 * nothing and is not set aside. money_in may hold its record already (a row not granted for 5 s once money_in answered,
 * or money_in out of reach at that moment): the daily heal and the first key pressed again ask money_in with the same
 * receipt key and write what it answers. Nothing else finishes such a delivery.
 */
export function unrecorded(f: Pick<DeliveryFacts, "kind" | "confirmedAt" | "moneyInId" | "issuedAt"> & { endedRecord?: EndedRecord | null }): boolean {
  return f.confirmedAt !== null && throughMoneyIn(f.kind) && f.moneyInId === null && f.issuedAt === null && (f.endedRecord ?? null) === null;
}

/**
 * K60 G1: confirmed work (a role period, knowledge, connections, other) that issued nothing: the village had no rate, the
 * tokens were not launched, or the person had no account yet. The first key pressed again settles it, as the issue press
 * does; its posting has one key a delivery, so it is paid once. A steward's press, never a job: no job releases value.
 */
export function unpaidWork(f: Pick<DeliveryFacts, "kind" | "confirmedAt" | "issuedAt">): boolean {
  return f.confirmedAt !== null && !throughMoneyIn(f.kind) && f.issuedAt === null;
}

/** What a campaign says of its deliveries' value: its currency, its rate and whether it is a TEST. */
type CampaignTerms = Awaited<ReturnType<DeliveryDeps["context"]>>;

/** What a press on a waiting delivery would meet now, and the units it would earn at today's rate (K60). */
export interface PressWait {
  waits: OweReason[];
  units: number | null;
}

/**
 * K60 G1, G2: what a confirmed delivery that waits for a steward's press still waits for, read now: [] when its first key
 * pressed again pays it (work) or records it (cash, with how it arrived), else what keeps it owed (the village's rate, the
 * person's account, the launch). Null for any other delivery, and for a TEST campaign's, which settles nothing. The same
 * plan the press makes (`issuePlan`). One whose last press was refused says `refused` (H2): it may be pressed again once
 * that is put right, and nobody is told that nothing is missing. The units are at today's rate, the one a press pays at
 * (R13, H4), without the carry, so with cents in it the posting can differ by one. PURE.
 */
export function waitsNow(f: DeliveryFacts, c: CampaignTerms, moneyInBuilt: boolean, launched: boolean): PressWait | null {
  if (f.confirmedAt === null || f.issuedAt !== null || f.moneyInId !== null || f.endedRecord != null || c.test === true) return null;
  if (f.kind !== "cash" && throughMoneyIn(f.kind)) return null;
  const decimals = tokenDef(EARNED_EQUITY_TOKEN)?.decimals;
  if (decimals === undefined || !Number.isInteger(decimals) || decimals < 0) return { waits: ["refused"], units: null };
  const plan = issuePlan(f, { currency: c.currency, tokensPerUnit: c.tokensPerUnit, campaignId: f.campaignId, moneyInBuilt }, decimals);
  if (plan.kind === "owe" && plan.reasons.length > 0) return { waits: plan.reasons, units: plan.units };
  const units = plan.kind === "post" ? plan.posting.units : plan.kind === "nothing" ? 0 : plan.units;
  if (f.refusedBefore === true) return { waits: ["refused"], units };
  // Cash goes to money_in for its record, which a village that has not launched still takes; work posts, which waits.
  return { waits: f.kind !== "cash" && !launched ? ["not-launched"] : [], units };
}

/**
 * K60 G1, G2: `waitsNow` for each delivery that waits for a press, of one campaign or of all (null). Everything is read on
 * one connection, each campaign's rate once (H3); then money_in is asked, with none held and once a currency, whether it
 * takes that cash at all: a currency it refuses is a press it refuses (H2).
 */
export async function pressWaits(deps: Pick<DeliveryDeps, "pool" | "store" | "context" | "moneyIn">, campaignId: string | null): Promise<Map<string, PressWait>> {
  const out = new Map<string, PressWait>();
  if (!deps.store.pressCandidates) return out;
  const cash = new Map<string, PressWait[]>();
  const conn = await deps.pool.getConnection();
  try {
    const facts = await deps.store.pressCandidates(conn, campaignId);
    if (facts.length === 0) return out;
    const launched = (await issuanceRefusal(conn)) === null;
    const rates = new Map<string, CampaignTerms>();
    for (const f of facts) {
      const c = rates.get(f.campaignId) ?? (await deps.context(conn, f.campaignId));
      rates.set(f.campaignId, c);
      const w = waitsNow(f, c, deps.moneyIn !== null, launched);
      if (w === null) continue;
      out.set(f.id, w);
      if (f.kind === "cash" && w.waits.length === 0) cash.set(c.currency, [...(cash.get(c.currency) ?? []), w]);
    }
  } finally {
    conn.release();
  }
  if (deps.moneyIn?.cashRefusal) {
    for (const [currency, waiting] of Array.from(cash.entries())) {
      // A question that fails says nothing of these rows, and never takes the whole list down (J3).
      const refusal = await deps.moneyIn.cashRefusal(currency).catch((err) => (console.warn("[crowdpool] money_in could not say whether it takes this cash", err), null));
      if (refusal !== null) waiting.forEach((w) => w.waits.push("refused"));
    }
  }
  return out;
}

/** K60 G2: how many confirmed deliveries, in every campaign, wait for nothing but a steward's press. */
export async function pressWaitingCount(deps: Pick<DeliveryDeps, "pool" | "store" | "context" | "moneyIn">): Promise<number> {
  let n = 0;
  (await pressWaits(deps, null)).forEach((w) => {
    if (w.waits.length === 0) n += 1;
  });
  return n;
}

/** One scheduled delivery, as the store reads it under lock. */
export interface DeliveryFacts {
  id: string;
  partId: string;
  offerId: string;
  campaignId: string;
  kind: PartKind;
  /** YYYY-MM-DD in the village's zone. */
  dueOn: string;
  /** The scheduled share of the promise, campaign minor units (L12). */
  valueMinor: number;
  /** Who earns: the part's holder, or the offer's maker. Null for someone with no account yet (L10). */
  recipientUserId: string | null;
  /** Everyone with an account the offer names: its maker and every holder (L7, K6). */
  offerPeople: string[];
  /**
   * The addresses the offer names, as email keys (K10: K6 matches by account AND by verified email): the address the
   * offer was made with, and each household holder's address once that holder verified it (ENGINE's K16). An address
   * a holder has not verified is nobody's yet, so it names nobody.
   */
  offerEmailKeys: string[];
  /** Whether the offer was ever confirmed by its person (L13). */
  offerConfirmed: boolean;
  /** Whether the offer carries a counted role (R5, R31): with one, cash and goods are a co-founder's contribution. */
  offerHasRole: boolean;
  confirmedBy: string | null;
  confirmedAt: Date | null;
  /** Who gave `money_in`'s sign-off, mirrored here once it accepted (L6). */
  secondKeyBy: string | null;
  /** The day the money (or the thing) arrived, YYYY-MM-DD in the village's zone (L5). */
  receivedOn: string | null;
  /** When the person said they delivered it (L14); null while they have not. */
  saidAt: Date | null;
  pausedAt: Date | null;
  /** When it issued; null while anything is owed or `money_in` has not issued it. */
  issuedAt: Date | null;
  moneyInId: string | null;
  /**
   * K41 (c): how its money_in record ended without issuing, once the delivery was set aside for it (the stored hold
   * `declined` or `disowned`). Such a delivery goes back to waiting for money: the first key records it again. Absent or
   * null: it was not.
   */
  endedRecord?: EndedRecord | null;
  /** K60 G4: the money_in records this delivery already lists as earlier ones, ended and answered with a new record. */
  earlierMoneyIn?: readonly string[];
  /** The offer still stands (confirmed, delivering or complete). False: it was withdrawn after its person confirmed it. */
  offerStands?: boolean;
  /** Its last press was refused (the `refused` hold it keeps). */
  refusedBefore?: boolean;
}

/**
 * The endings K41 (c) and K44 (c) reopen a delivery after: its record never issued (declined, disowned), or its units
 * were taken back (reversed, before or after it issued), so the money can be recorded again.
 */
export type EndedRecord = "declined" | "disowned" | "reversed";
const ENDED_RECORDS: readonly string[] = ["declined", "disowned", "reversed"];

/**
 * K41 (c), K44 (c): a confirmed delivery whose money_in record ended takes a new first key. Declined and disowned never
 * issued; a reversed one may have, and its units were taken back, so its issue stamp goes with the reopening.
 */
export function mayRecordAgain(f: Pick<DeliveryFacts, "confirmedAt" | "issuedAt" | "moneyInId"> & { endedRecord?: EndedRecord | null }): boolean {
  if (f.confirmedAt === null || f.moneyInId === null || typeof f.endedRecord !== "string" || !ENDED_RECORDS.includes(f.endedRecord)) return false;
  return f.issuedAt === null || f.endedRecord === "reversed";
}

export type KeyRefusal = "BUSY" | "NOT_DUE" | "CHANNEL_INVALID" | "CURRENCY_NOT_TAKEN" | "ALREADY_CONFIRMED" | "OWN_DELIVERY" | "NOTICE_REQUIRED" | "OFFER_NOT_CONFIRMED" | "RECEIVED_ON_REQUIRED" | "RECEIVED_ON_INVALID" | "PAUSED" | "NO_ACTOR";

/**
 * K6: what a press by somebody named on the offer gets. With another live holder who is not on the offer, that holder
 * acts (`OWN_DELIVERY`). With none, the act takes the member notice (`NOTICE_REQUIRED`). Without the holders list, the
 * press is refused: the safe answer when the caller did not say who else could act.
 */
export function ownOfferAnswer(f: Pick<DeliveryFacts, "recipientUserId" | "offerPeople">, by: string, holders: readonly string[] | undefined): "OWN_DELIVERY" | "NOTICE_REQUIRED" {
  if (!holders) return "OWN_DELIVERY";
  const others = holders.filter((h) => h !== by && !ownOffer(f, h));
  return others.length === 0 ? "NOTICE_REQUIRED" : "OWN_DELIVERY";
}

/**
 * Whether `by` is anybody the offer names (L7, K6, K10): by account, or by ANY address the presser holds (the one their
 * device proved at the entrance and their account's own, both, never one in place of the other). Addresses compare as
 * the person they name (K26, `personKeyOf`): a +tag, a full-width + or @, a trailing dot on the domain or its punycode
 * spelling, on either side, is the same person.
 */
export function ownOffer(f: Pick<DeliveryFacts, "recipientUserId" | "offerPeople"> & Partial<Pick<DeliveryFacts, "offerEmailKeys">>, by: string, byEmailKeys?: readonly (string | null | undefined)[]): boolean {
  if ((f.recipientUserId !== null && by === f.recipientUserId) || f.offerPeople.includes(by)) return true;
  const named = new Set((f.offerEmailKeys ?? []).map((k) => personKeyOf(k)).filter((k): k is string => k !== null));
  return (byEmailKeys ?? []).some((k) => {
    const key = personKeyOf(k);
    return key !== null && named.has(key);
  });
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s: unknown): s is string =>
  typeof s === "string" && DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Whether a steward may give the first key now. Pure. `today` is the village's calendar day. */
export function confirmStep(
  f: Pick<DeliveryFacts, "kind" | "dueOn" | "recipientUserId" | "offerPeople" | "offerConfirmed" | "confirmedAt" | "pausedAt"> & Partial<Pick<DeliveryFacts, "offerEmailKeys" | "issuedAt" | "moneyInId" | "endedRecord" | "offerStands">>,
  by: string,
  input: { receivedOn?: string | null; channel?: string | null; today: string; holders?: readonly string[]; byEmailKeys?: readonly (string | null | undefined)[] },
): { ok: true } | { ok: false; code: KeyRefusal } {
  if (!by) return { ok: false, code: "NO_ACTOR" };
  if (ownOffer(f, by, input.byEmailKeys)) return { ok: false, code: ownOfferAnswer(f, by, input.holders) };
  if (!f.offerConfirmed) return { ok: false, code: "OFFER_NOT_CONFIRMED" };
  if (f.confirmedAt && !mayRecordAgain({ confirmedAt: f.confirmedAt, issuedAt: f.issuedAt ?? null, moneyInId: f.moneyInId ?? null, endedRecord: f.endedRecord ?? null })) return { ok: false, code: "ALREADY_CONFIRMED" };
  // K60 H1 (R30): somebody who left keeps what was confirmed before they left (above), and nothing new is confirmed for
  // them: neither a delivery still open nor money that was declined and would be recorded afresh (J2).
  if (f.offerStands === false) return { ok: false, code: "OFFER_NOT_CONFIRMED" };
  if (f.pausedAt) return { ok: false, code: "PAUSED" };
  // K61: a role period falls due at its end, and earns once the work is done: never confirmed before that day.
  if (f.kind === "role" && f.dueOn > input.today) return { ok: false, code: "NOT_DUE" };
  const day = input.receivedOn ?? null;
  if (f.kind === "cash" && day === null) return { ok: false, code: "RECEIVED_ON_REQUIRED" };
  if (day !== null && (!isDay(day) || day > input.today)) return { ok: false, code: "RECEIVED_ON_INVALID" };
  // K58 point 5 (F23): cash says how it arrived, before anything is confirmed.
  if (f.kind === "cash" && !namesCashChannel(input.channel)) return { ok: false, code: "CHANNEL_INVALID" };
  return { ok: true };
}

// ── What a confirmed delivery earns (L2, L3, L4, L5, L8, L10) ──────────────

export interface IssueContext {
  campaignId: string;
  /** The campaign's ISO 4217 currency. */
  currency: string;
  /** Tokens per one whole unit of the currency (R13): a decimal or an exact fraction (v1.2.4). Null: blank, nothing issues (L8). */
  tokensPerUnit: TokenRate | null;
  /** Whether `money_in` is wired here. Derived from `deps.moneyIn`, never typed (L3). */
  moneyInBuilt: boolean;
}

/**
 * Why a confirmed delivery's value waits. `past-safe-integer` (contract v1.2.5): the conversion would pass 2^53, so nothing
 * issues and the carry stays as it was; never confused with a blank rate (`rate-unset`).
 */
export type OweReason = "money-in-unbuilt" | "rate-unset" | "no-account" | "not-launched" | "refused" | "past-safe-integer";

/**
 * THE CARRY (ADV's ECON finding 1, contract v1.2.2 `tokensWithCarry`). Earned Equity is whole units, so the carry is
 * two running totals per person, campaign and rate (`carryRateKey`): the value paid in and the units issued for it.
 * Each posting issues what the whole paid total is worth less what was already issued, so no fraction of a token is
 * ever floored away and none is issued twice, at any rate. A new rate starts a new carry; past postings are never
 * re-priced. FLOW's carry covers what FLOW posts (role periods and other help); `money_in` keeps its own for cash and goods.
 */
export type IssuePlan =
  | { kind: "post"; posting: OwedPosting; carryOut: CarryState }
  | { kind: "nothing"; carryOut: CarryState }
  | { kind: "owe"; units: number | null; reasons: OweReason[]; countsFrom: string | null; refusal?: string }
  | { kind: "money-in"; recordKind: "contribution" | "investment"; form: "cash" | "goods"; earmark: string; units: number; countsFrom: string };

/**
 * The delivery's one ledger key (L1). Spelled here as a template so the economics doc's key table can read its shape
 * (scripts/generate-economics-doc.mjs), and checked equal to the contract's `deliveryKey`, which also refuses an id
 * holding a colon or a key longer than the ledger allows. The two cannot drift: a difference throws before any post.
 */
function postingKeyFor(f: Pick<DeliveryFacts, "offerId" | "partId" | "id">): string {
  const contract = deliveryKey(f.offerId, f.partId, f.id);
  const key = `crowdpool:delivery:${f.offerId}:${f.partId}:${f.id}`;
  if (key !== contract) throw new Error("the crowdpool's posting key no longer matches the contract's deliveryKey");
  return key;
}

/** The day the value counts from: the arrival (R24, L5), else the confirmation. */
export function countsFromOf(f: Pick<DeliveryFacts, "receivedOn" | "confirmedAt">): string | null {
  if (f.receivedOn) return f.receivedOn;
  return f.confirmedAt ? f.confirmedAt.toISOString().slice(0, 10) : null;
}

/**
 * What a confirmed delivery earns, and what keeps it owed. Pure: the same facts always plan the same.
 * `tokenDecimals` is Earned Equity's scale as the registry holds it (0 on a fresh village, drizzle 0266), handed in.
 */
export function issuePlan(f: DeliveryFacts, ctx: IssueContext, tokenDecimals: number, carryIn: CarryState = EMPTY_CARRY): IssuePlan {
  // L4: the legal switch is money_in's to read, never this file's, so the route is read with it on and FLOW holds
  // nothing; Voice for cash is money_in's too (R36), so its percent is not this file's to pass.
  const route = routeFor(f.kind, { campaignId: ctx.campaignId, offerHasRole: f.offerHasRole, moneyInBuilt: ctx.moneyInBuilt, cashTokensOn: true, cashVoicePct: 0 });
  const countsFrom = countsFromOf(f);
  // A route the contract refuses (cash on an offer with no role, K7) earns nothing here and says why.
  if ("ok" in route) return { kind: "owe", units: null, reasons: ["refused"], countsFrom, refusal: route.code };
  const digits = minorDigits(ctx.currency || undefined);
  if (route.kind === "contribution" || route.kind === "investment") {
    const converted = tokenUnitsFor(f.valueMinor, digits, ctx.tokensPerUnit, tokenDecimals);
    const units = typeof converted === "number" ? converted : null;
    const reasons: OweReason[] = [];
    if (!ctx.moneyInBuilt) reasons.push("money-in-unbuilt");
    if (converted === null) reasons.push("rate-unset");
    if (converted === PAST_SAFE_INTEGER) reasons.push("past-safe-integer");
    if (f.recipientUserId === null) reasons.push("no-account");
    if (reasons.length || units === null || countsFrom === null) return { kind: "owe", units, reasons, countsFrom };
    return { kind: "money-in", recordKind: route.moneyIn.kind, form: route.moneyIn.form, earmark: route.earmark, units, countsFrom };
  }
  // A role or other work: Earned Equity, posted by this file under the delivery's one key (L1), floored with the carry.
  const carried = tokensWithCarry(f.valueMinor, carryIn, digits, ctx.tokensPerUnit, tokenDecimals);
  const reasons: OweReason[] = [];
  if (carried === null) reasons.push("rate-unset");
  // Past a safe integer (v1.2.5): nothing issues and the carry is not saved, so no value is used up; the delivery waits.
  if (carried !== null && carried.refused === PAST_SAFE_INTEGER) reasons.push("past-safe-integer");
  if (f.recipientUserId === null) reasons.push("no-account");
  if (reasons.length || carried === null) return { kind: "owe", units: carried && !carried.refused ? carried.units : null, reasons, countsFrom };
  if (carried.units === 0) return { kind: "nothing", carryOut: carried.carry };
  return {
    kind: "post",
    carryOut: carried.carry,
    posting: {
      toUserId: f.recipientUserId as string,
      tokenSlug: EARNED_EQUITY_TOKEN,
      units: carried.units,
      decimals: tokenDecimals,
      from: faucetFor(EARNED_EQUITY) as string,
      source: route.ledgerSource,
      sourceRef: f.id,
      description: route.kind === "role" ? `Crowdpool role delivered, due ${f.dueOn}` : `Crowdpool delivery confirmed, due ${f.dueOn}`,
      idempotencyKey: postingKeyFor(f),
    },
  };
}

/** L2, asked of every posting before the ledger sees it. Throws: a plan that fails this is a defect, never a state. */
export function assertPostable(p: OwedPosting): void {
  if (EARNED_EQUITY !== EARNED_EQUITY_TOKEN) throw new Error("the crowdpool's Earned Equity slug no longer matches the economy's");
  if (p.tokenSlug !== EARNED_EQUITY_TOKEN || !engineMayPost(p.tokenSlug) || NEVER_POSTED.includes(p.tokenSlug)) {
    throw new Error(`the crowdpool never posts "${p.tokenSlug}"`);
  }
  if (p.from !== faucetFor(EARNED_EQUITY)) throw new Error("a crowdpool delivery issues only from Earned Equity's own faucet");
  if (!CROWDPOOL_POSTING_SOURCES.includes(p.source) || !p.idempotencyKey.startsWith("crowdpool:delivery:")) throw new Error("a crowdpool posting carries the delivery's own source and key");
  if (!Number.isSafeInteger(p.units) || p.units <= 0) throw new Error("a crowdpool posting is a whole, positive number of minor units");
}

// ── The store and the money_in seam (injected) ──────────────────────────────

/** What a settled delivery records. `tokenUnits` is what is OWED or was issued, never a balance (L12). */
export interface DeliveryOutcome {
  /** Always the one Amora token (R18): Earned Equity. */
  tokenSlug: string;
  tokenUnits: number | null;
  /** What keeps it from issuing now: owe reasons, or `awaiting-money-in` while E1 and E2 are pending. */
  holds: string[];
  postingKey: string | null;
  moneyInId: string | null;
  issuedAt: Date | null;
  countsFrom: string | null;
  /** The ledger's or `money_in`'s own words when it refused, for the room to show. */
  refusal: string | null;
  /**
   * K35 (d): the facts `money_in`'s record differs in from what this delivery asked it (`rate`, `amountMinor`,
   * `receivedOn` and the like), when it answered with the delivery's first record. That record's figures stand for the
   * delivery (`tokenUnits` is its units); this says what differed, for the stewards. Absent or empty: nothing differed.
   */
  moneyInDiffers?: string[];
}

/** ENGINE's `crowdpool_deliveries` repo, as this file needs it. Every call is on the caller's transaction. */
export interface DeliveryStore {
  /** The delivery and what it needs, `SELECT ... FOR UPDATE`. Null when there is none. */
  lockForUpdate(conn: PoolConnection, deliveryId: string): Promise<DeliveryFacts | null>;
  /**
   * K60 G1, G2: every confirmed delivery with no record id, nothing issued, not goods and not set aside (of one campaign,
   * or of all when null), read without a lock. Absent: nothing is read as waiting for a press.
   */
  pressCandidates?(conn: PoolConnection, campaignId: string | null): Promise<DeliveryFacts[]>;
  /**
   * K50 finding 3: the delivery's offer, read on the POOL before a press's transaction opens (a delivery's offer never
   * changes), so the transaction can lock the offer first (`lockOffer`) and no read view precedes a lock. Optional: a
   * store without it locks in the order `lockForUpdate` takes.
   */
  offerOfDelivery?(pool: Pool, of: { deliveryId: string } | { moneyInId: string }): Promise<string | null>;
  lockOffer?(conn: PoolConnection, offerId: string): Promise<void>;
  recordConfirm(conn: PoolConnection, deliveryId: string, change: { confirmedBy: string; confirmedAt: Date; receivedOn: string | null }): Promise<void>;
  recordSignOff(conn: PoolConnection, deliveryId: string, change: { secondKeyBy: string; issuedAt: Date | null }): Promise<void>;
  recordOutcome(conn: PoolConnection, deliveryId: string, outcome: DeliveryOutcome): Promise<void>;
  setPaused(conn: PoolConnection, deliveryId: string, pausedAt: Date | null): Promise<void>;
  /** The delivery a money_in record was made for, or null. */
  deliveryOfMoneyIn(conn: PoolConnection, moneyInId: string): Promise<string | null>;
  /** Stamps `issued_at` once, on a delivery not yet stamped. True when this call stamped it. */
  recordIssued(conn: PoolConnection, deliveryId: string, issuedAt: Date): Promise<boolean>;
  /**
   * K36 (c), K38, K39 (e): money_in reversed or declined the record of a delivery. Its holds become `mark` (what
   * money_in's record differed in stays): it leaves the issued heal's candidates and every delivered figure (ENGINE's
   * `deliveryCounts`, FLOW's share document). An issued delivery keeps its `issued_at` (its units issued, then were
   * taken back). True when this call set it aside.
   */
  recordSetAside(conn: PoolConnection, deliveryId: string, mark: SetAsideMark): Promise<boolean>;
  /**
   * K41 (c), K44 (c): a delivery whose record ended goes back to waiting for money. Its first and second keys and its
   * arrival day are cleared (the caller records the new first key at once), and its issue stamp when its record was
   * reversed after it issued; a delivery that issued is reopened only then. The earlier record and how it ended go into
   * the offer's history. True when this call reopened it.
   */
  reopenDelivery(conn: PoolConnection, deliveryId: string, history: { offerId: string; partId: string; previousMoneyInId: string; ending: EndedRecord; at: Date }): Promise<boolean>;
  /** The day the cash or the thing arrived, written once on a delivery whose row holds none (L5, K8). */
  recordReceivedOn(conn: PoolConnection, deliveryId: string, receivedOn: string): Promise<void>;
  /** The person said they delivered it (L14): stamps `said_at` once, and never on a delivery a steward confirmed. */
  recordSaid(conn: PoolConnection, deliveryId: string, saidAt: Date): Promise<void>;
  /**
   * The carry: the person's two running totals in this campaign at this rate (`carryRateKey`), read LOCKED for this
   * transaction and written back in it. A store with nowhere to keep it answers `EMPTY_CARRY` and keeps nothing (each
   * posting is then floored alone, as before the carry); it says so in its own header.
   */
  lockCarry(conn: PoolConnection, campaignId: string, userId: string, rateKey: string): Promise<CarryState>;
  saveCarry(conn: PoolConnection, campaignId: string, userId: string, rateKey: string, carry: CarryState): Promise<void>;
}

/** What `money_in` is told about one delivery (L3, L5). */
export interface MoneyInRecordInput {
  /**
   * REQUIRED, never defaulted (R31): a co-founder's cash or goods are a `contribution`, and `money_in` names the ledger
   * source from it (`crowdpool_cash`, `crowdpool_goods`). Contract v1.2's route decides it per offer (K7); until FLOW
   * moves to v1.2 with ENGINE, every crowdpool delivery is a contribution.
   */
  kind: "contribution" | "investment";
  deliveryId: string;
  offerId: string;
  campaignId: string;
  earmark: string;
  form: "cash" | "goods";
  /** The delivery's value, campaign minor units: the cash received, or the agreed value of the goods. */
  amountMinor: number;
  currency: string;
  /** How it arrived (`bank`, `cash`, `card`, `zeffy`, `other`); goods are `other`. */
  channel: string;
  receivedOn: string;
  /** The campaign's rate (contract v1.2.4): a decimal, or an exact fraction such as 5 tokens per 7 units. */
  tokensPerUnit: TokenRate;
  userId: string;
  recordedBy: string;
}

/**
 * What `money_in` answered a record with. `units` is the record's own (what it shows and the person confirms). `differs`
 * names the facts a repeat ask carried that the delivery's first record does not (K35 d): the first record answers, and
 * its figures are the delivery's truth.
 */
export type MoneyInRecordAnswer = { ok: true; moneyInId: string; units?: number | null; differs?: string[] } | { ok: false; error: string };

/** A record's state after `money_in` was asked to issue it: who signed it off, and when it issued. */
export type MoneyInIssueAnswer = { ok: true; issued: boolean; issuedAt: string | null; signedBy: string | null } | { ok: false; code: string; error: string };

/** The economics lane's `money_in`, once wired (L3, L6). Each one function of money_in's, so switching is one line. */
export interface MoneyInSeam {
  record(input: MoneyInRecordInput): Promise<MoneyInRecordAnswer>;
  /**
   * K58 point 4: every record money_in holds for one delivery, standing or ended, newest first: the person's own records
   * (ECON's `moneyInFor`) whose receipt is the delivery's. Absent: the record heal asks money_in for nothing.
   */
  recordsOf?(input: { deliveryId: string; userId: string }): Promise<Array<{ id: string; status: string; units: number | null }>>;
  /**
   * K60 G3: money_in's refusal, in its own words, of cash in `currency` that names no value in the village's currency (a
   * delivery names none), or null when it takes it. Absent: nothing is asked before the first key.
   */
  cashRefusal?(currency: string): Promise<string | null>;
  /** The person's own yes to that record, by the fingerprint they were shown (E1). */
  personYes(input: { moneyInId: string; userId: string; fingerprint: string }): Promise<{ ok: true } | { ok: false; code: string; error: string }>;
  /** The sign-off (E2). `status` is the record's afterwards (`signed_off`, `held`, `in_notice`, `issued`). */
  signOff(input: { moneyInId: string; signerId: string; signoffHolders: readonly string[] }): Promise<{ ok: true; issued: boolean; status?: string; issuedAt?: string | null } | { ok: false; code: string; error: string }>;
  /**
   * Issue a record that is already signed off (ADV round 3, F3): a sign-off that stood while its issue failed (a
   * deadlock) is issued on the next press, never left for the hourly job. A record already issued answers issued.
   */
  issue(input: { moneyInId: string }): Promise<MoneyInIssueAnswer>;
  /**
   * K41 (c): money_in's own status for a record (`declined`, `disowned`, `issued`, ...), or null when it knows none. Asked
   * with no connection held, when a first key meets a delivery its record ended before the heal set it aside. Absent:
   * such a delivery takes a new first key once the morning's heal has set it aside.
   */
  status?(input: { moneyInId: string }): Promise<string | null>;
}

/** The facts `money_in` names in `differs`: plain words only, each once, so nothing else reaches the row or the room. */
function differsOf(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.filter((d): d is string => typeof d === "string" && /^[A-Za-z][A-Za-z0-9+_-]{0,39}$/.test(d))));
}

/** A record's `units` as `money_in` answered them: a whole, safe number, else nothing. */
const wholeUnits = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);

/**
 * Adapt the economics lane's `recordMoneyIn`, `confirmMoneyIn`, `signOffMoneyIn` and `issueMoneyIn`
 * (server/lib/moneyIn.ts on wt/crowdpool-econ, PR #2493) to the seam. Typed by shape, so this file imports nothing of a
 * lane that is not on main yet. The receipt is the delivery itself, so a retried record is `money_in`'s duplicate. A
 * co-founder's money is a CONTRIBUTION, never an investment (R31).
 */
/** The receipt a delivery's money_in record carries: the delivery itself (ADV round 2, finding 3). */
const deliveryReceipt = (deliveryId: string): string => `crowdpool:delivery:${deliveryId}`;

export function moneyInSeamFrom(
  pool: Pool,
  econ: {
    recordMoneyIn(pool: Pool, input: any): Promise<{ ok: true; record: { id: string; units?: number | null }; differs?: string[] } | { ok: false; code: string; error: string }>;
    confirmMoneyIn(pool: Pool, input: { id: string; userId: string; fingerprint: string }): Promise<{ ok: true } | { ok: false; code: string; error: string }>;
    signOffMoneyIn(pool: Pool, input: { id: string; signerId: string; signoffHolders: readonly string[] }): Promise<{ ok: true; issued: boolean; record?: { status?: string; issuedAt?: string | null } } | { ok: false; code: string; error: string }>;
    issueMoneyIn(pool: Pool, id: string): Promise<{ ok: true; record: { status?: string; issuedAt?: string | null; signedBy?: string | null } } | { ok: false; code: string; error: string }>;
    /** ECON's `moneyInRecord(pool, id)`: K41 (c) reads a record's status through it. Optional, so an older line still builds. */
    moneyInRecord?(pool: Pool, id: string): Promise<{ status?: string } | null>;
    /** ECON's `moneyInFor(pool, userId)`: one person's records, newest first. K58 point 4 reads a delivery's through it. */
    moneyInFor?(pool: Pool, userId: string): Promise<Array<{ id: string; receiptRef: string; status: string; units?: number | null }>>;
    /** ECON's `cashCurrencyRefusal(pool, currency)`: K60 G3 asks it before a first key on cash. */
    cashCurrencyRefusal?(pool: Pool, currency: string): Promise<string | null>;
  },
): MoneyInSeam {
  const status = econ.moneyInRecord;
  const recordsFor = econ.moneyInFor;
  const cashRefusal = econ.cashCurrencyRefusal;
  return {
    ...(cashRefusal ? { cashRefusal: (currency: string) => cashRefusal(pool, currency) } : {}),
    ...(recordsFor
      ? {
          async recordsOf(i: { deliveryId: string; userId: string }) {
            const receipt = deliveryReceipt(i.deliveryId);
            return (await recordsFor(pool, i.userId)).filter((r) => r.receiptRef === receipt).map((r) => ({ id: r.id, status: r.status, units: r.units ?? null }));
          },
        }
      : {}),
    ...(status
      ? {
          async status(i: { moneyInId: string }) {
            const r = await status(pool, i.moneyInId);
            return r && typeof r.status === "string" ? r.status : null;
          },
        }
      : {}),
    async record(i) {
      // The campaign's rate as it is, a decimal or an exact fraction: money_in reads a TokenRate (ECON's K22), so a rate only a
      // fraction can hold (5 tokens per 7 units) reaches it exactly, never rounded into a decimal on the way.
      const r = await econ.recordMoneyIn(pool, {
        kind: i.kind,
        form: i.form,
        userId: i.userId,
        amountMinor: i.amountMinor,
        currency: i.currency,
        channel: i.channel,
        receiptRef: deliveryReceipt(i.deliveryId),
        // ADV round 2, finding 3 (ECON's field): the delivery itself, so money_in holds ONE record per delivery whatever
        // the channel or receipt (a press raced against the first key, or a crash between money_in's commit and the
        // delivery's write). A second ask for it always answers the FIRST record as a duplicate, naming in `differs` any
        // fact it asked with that the record does not carry (a rate changed after a crash, ADV round 3 finding 4). The
        // first record's figures are then the delivery's truth (K35 d). K41 (c), ECON: every ending (a decline, a disown,
        // the vote's stop, a reversal) frees the delivery's key at money_in, so asking again for a delivery whose record
        // ended gives a NEW record, and the ended one stays as it ended. Two presses after one ending are still one.
        deliveryRef: i.deliveryId,
        earmark: i.earmark,
        receivedOn: i.receivedOn,
        tokensPerUnit: i.tokensPerUnit,
        recordedBy: i.recordedBy,
      });
      if (!r.ok) return { ok: false, error: r.error };
      const differs = differsOf(r.differs);
      const units = wholeUnits(r.record.units);
      return { ok: true, moneyInId: r.record.id, ...(units !== null ? { units } : {}), ...(differs.length > 0 ? { differs } : {}) };
    },
    async personYes(i) {
      const r = await econ.confirmMoneyIn(pool, { id: i.moneyInId, userId: i.userId, fingerprint: i.fingerprint });
      return r.ok ? { ok: true } : { ok: false, code: r.code, error: r.error };
    },
    async signOff(i) {
      const r = await econ.signOffMoneyIn(pool, { id: i.moneyInId, signerId: i.signerId, signoffHolders: i.signoffHolders });
      if (!r.ok) return { ok: false, code: r.code, error: r.error };
      const status = typeof r.record?.status === "string" ? r.record.status : null;
      const issuedAt = typeof r.record?.issuedAt === "string" ? r.record.issuedAt : null;
      return { ok: true, issued: r.issued, ...(status !== null ? { status } : {}), ...(issuedAt !== null ? { issuedAt } : {}) };
    },
    async issue(i) {
      const r = await econ.issueMoneyIn(pool, i.moneyInId);
      if (!r.ok) return { ok: false, code: r.code, error: r.error };
      return {
        ok: true,
        issued: r.record.status === "issued",
        issuedAt: typeof r.record.issuedAt === "string" ? r.record.issuedAt : null,
        signedBy: typeof r.record.signedBy === "string" && r.record.signedBy ? r.record.signedBy : null,
      };
    },
  };
}

export interface DeliveryDeps {
  pool: Pool;
  store: DeliveryStore;
  /**
   * The campaign's currency and rate, read on the same transaction, and (K46) whether it is marked TEST: a TEST
   * campaign's press settles nothing and its second key is refused. Absent `test` is an ordinary campaign.
   */
  context(conn: PoolConnection, campaignId: string): Promise<{ currency: string; tokensPerUnit: TokenRate | null; test?: boolean }>;
  /** Null while `money_in` is not wired (K1). */
  moneyIn: MoneyInSeam | null;
  now(): Date;
  /** The village's calendar day, YYYY-MM-DD. */
  today(): string;
  /**
   * After units issue for an offer (R19: its lot's lease, once the person holds the lot's units). Run once the press's
   * transaction has COMMITTED, never inside it; whatever it does or throws never reaches the press, whose units stand.
   */
  afterIssue?(e: IssuedFor): Promise<unknown>;
}

/** Whose units just issued, and for which offer: what the step after an issue needs. */
export interface IssuedFor {
  offerId: string;
  userId: string;
}

/** The offer and person a settled delivery issued for, or null when nothing issued or nobody has an account. */
function issuedFor(f: Pick<DeliveryFacts, "offerId" | "recipientUserId">, outcome: DeliveryOutcome | null): IssuedFor | null {
  return outcome !== null && outcome.issuedAt !== null && f.recipientUserId !== null ? { offerId: f.offerId, userId: f.recipientUserId } : null;
}

/** The step after an issue, after the commit. A failure is logged and left for the steward's retry, never thrown. */
async function afterCommit(deps: DeliveryDeps, issued: IssuedFor | null): Promise<void> {
  if (issued === null || !deps.afterIssue) return;
  try {
    await deps.afterIssue(issued);
  } catch (err) {
    console.warn("[crowdpool] the step after an issue failed; the steward can retry the lease", err);
  }
}

const owed = (f: DeliveryFacts, units: number | null, holds: string[], refusal: string | null = null): DeliveryOutcome => ({
  tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: units, holds, postingKey: null, moneyInId: null, issuedAt: null, countsFrom: countsFromOf(f), refusal,
});

/** Settle a confirmed delivery on the caller's transaction. Idempotent: an issued or recorded delivery is left alone. */
/**
 * What money_in is still to be told about a settled delivery. K30 (c): it is asked AFTER the press's transaction
 * commits (`recordAfterCommit`), never while this connection holds the delivery's row: money_in reaches the pool, and
 * eight presses holding eight connections would wait for a ninth for ever. money_in keys the record on the delivery
 * (the receipt), so asking again after a crash, or from two presses at once, is its duplicate.
 */
interface PendingRecord {
  deliveryId: string;
  units: number | null;
  input: MoneyInRecordInput;
}

interface Settled {
  outcome: DeliveryOutcome | null;
  record: PendingRecord | null;
}

async function settleOn(conn: PoolConnection, deps: DeliveryDeps, f: DeliveryFacts, channel: string): Promise<Settled> {
  if (f.issuedAt || f.moneyInId) return { outcome: null, record: null };
  let record: PendingRecord | null = null;
  const c = await deps.context(conn, f.campaignId);
  // K46 (c): a TEST campaign's delivery issues nothing, posts nothing and carries nothing, whatever its kind, the
  // valuation model or the rate. Cash and goods still go to money_in for its record and the person's yes, which issue
  // nothing; their second key is refused before money_in is asked to sign or issue (`signOffDelivery`).
  if (c.test === true && !throughMoneyIn(f.kind)) {
    const tested = owed(f, null, ["refused"], TEST_REFUSAL);
    await deps.store.recordOutcome(conn, f.id, tested);
    return { outcome: tested, record: null };
  }
  const ctx: IssueContext = { currency: c.currency, tokensPerUnit: c.tokensPerUnit, campaignId: f.campaignId, moneyInBuilt: deps.moneyIn !== null };
  const now = deps.now();
  // The token's scale from the registry, never a guess: an unregistered Earned Equity issues nothing and says why.
  const decimals = tokenDef(EARNED_EQUITY_TOKEN)?.decimals;
  let outcome: DeliveryOutcome;
  if (decimals === undefined || !Number.isInteger(decimals) || decimals < 0) {
    outcome = owed(f, null, ["refused"], "Earned Equity is not registered on this village");
  } else {
    // The carry is read only for work this file can post now (a person, a rate), under that rate's key, and locked
    // for this transaction.
    const rateKey = carryRateKey(c.tokensPerUnit);
    const mayPost = f.recipientUserId !== null && rateKey !== null && !throughMoneyIn(f.kind);
    const carryIn = mayPost ? await deps.store.lockCarry(conn, f.campaignId, f.recipientUserId as string, rateKey as string) : EMPTY_CARRY;
    const plan = issuePlan(f, ctx, decimals, carryIn);
    switch (plan.kind) {
      case "nothing":
        await deps.store.saveCarry(conn, f.campaignId, f.recipientUserId as string, rateKey as string, plan.carryOut);
        outcome = { ...owed(f, 0, []), issuedAt: now };
        break;
      case "owe":
        outcome = owed(f, plan.units, plan.reasons, plan.refusal ?? null);
        break;
      case "money-in": {
        // Awaiting money_in until it has the record; it is asked once this transaction commits (K30 c).
        record = {
          deliveryId: f.id,
          units: plan.units,
          input: {
            kind: plan.recordKind,
            deliveryId: f.id, offerId: f.offerId, campaignId: f.campaignId, earmark: plan.earmark, form: plan.form, amountMinor: f.valueMinor,
            currency: c.currency, channel: plan.form === "goods" ? "other" : channel, receivedOn: plan.countsFrom, tokensPerUnit: c.tokensPerUnit as TokenRate,
            userId: f.recipientUserId as string, recordedBy: f.confirmedBy as string,
          },
        };
        outcome = owed(f, plan.units, ["awaiting-money-in"]);
        break;
      }
      case "post": {
        assertPostable(plan.posting);
        // L9: a refusal rolls back to here, so the confirmation stays and the value waits as owed.
        await conn.query("SAVEPOINT crowdpool_issue"); // module-review-ok: transaction control on the caller's connection, no table read or written
        const r = await postOwedOn(conn, plan.posting);
        if (r.outcome === "posted" || r.outcome === "duplicate") {
          // The carry moves only with a fresh posting: a duplicate is a posting an earlier transaction made, whose
          // carry that transaction already wrote.
          if (r.outcome === "posted") await deps.store.saveCarry(conn, f.campaignId, f.recipientUserId as string, rateKey as string, plan.carryOut);
          outcome = { ...owed(f, plan.posting.units, []), postingKey: plan.posting.idempotencyKey, issuedAt: now };
        } else {
          await conn.query("ROLLBACK TO SAVEPOINT crowdpool_issue"); // module-review-ok: transaction control on the caller's connection, no table read or written
          outcome = owed(f, plan.posting.units, [r.reason === "not_launched" ? "not-launched" : "refused"], r.message);
        }
        break;
      }
    }
  }
  await deps.store.recordOutcome(conn, f.id, outcome);
  return { outcome, record };
}

/**
 * money_in's record for a settled cash or goods delivery, asked with no connection held (K30 c), then written onto the
 * delivery under its row lock. A delivery another press recorded meanwhile keeps that record (money_in's receipt key
 * made it the same one). If money_in cannot be reached, the delivery stays awaiting it, and the daily heal or the first
 * key pressed again asks again (K58).
 */
async function recordAfterCommit(deps: DeliveryDeps, p: PendingRecord, settled: DeliveryOutcome | null): Promise<DeliveryOutcome | null> {
  let r: Awaited<ReturnType<MoneyInSeam["record"]>>;
  try {
    r = await (deps.moneyIn as MoneyInSeam).record(p.input);
  } catch (err) {
    console.warn("[crowdpool] money_in could not be asked for a delivery's record; the daily heal or the first key pressed again asks again", err);
    return settled;
  }
  // K57 C7: money_in has answered. A row not granted now never says the press did not get through: it answers what stands,
  // and the daily heal or the first key pressed again asks money_in again (its receipt key gives the same record) and
  // writes it on the delivery (K58).
  const standing = (): DeliveryOutcome | null => (settled && r.ok ? { ...settled, holds: ["awaiting-money-in"], moneyInId: r.moneyInId, refusal: null } : settled);
  return whenGranted(standing, "a first key's record", () => deliveryTransaction<DeliveryOutcome | null>(deps, { deliveryId: p.deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, p.deliveryId);
    if (!f) return settled;
    // The outcome the press settled, never one rebuilt from the row read back: an arrival day a later press was handed
    // (L5) dates the settlement and money_in's record, and the stored row may not hold it (K8's "counts from").
    const base = settled ?? owed(f, p.units, ["awaiting-money-in"]);
    // K35 (d): money_in's record answers for the delivery. Its units stand (a record made before a rate changed keeps
    // the units it was made with, ADV round 3 finding 4), and what this ask differed in is kept for the stewards.
    const fromRecord = (moneyInId: string): DeliveryOutcome => {
      const answered = r.ok && r.moneyInId === moneyInId ? r : null;
      const differs = answered ? differsOf(answered.differs) : [];
      const units = answered ? wholeUnits(answered.units) : null;
      return { ...base, tokenUnits: units ?? base.tokenUnits, holds: ["awaiting-money-in"], moneyInId, refusal: null, ...(differs.length > 0 ? { moneyInDiffers: differs } : {}) };
    };
    if (f.moneyInId) return fromRecord(f.moneyInId);
    if (f.issuedAt) return settled;
    const outcome: DeliveryOutcome = r.ok ? fromRecord(r.moneyInId) : { ...base, holds: ["refused"], moneyInId: null, refusal: r.error };
    await deps.store.recordOutcome(conn, f.id, outcome);
    return outcome;
  }));
}

/**
 * K57 C7: a delivery's own write after money_in has answered. Its row is waited for 5 s like any press's; one not granted
 * leaves money_in's answer standing, so the press answers that (`standing`) and the delivery catches up: the second key's
 * next press or the issued heal for a sign-off, the first key pressed again or the daily heal for a record (K58). Nothing
 * is asked of money_in twice here.
 */
async function whenGranted<T>(standing: () => T, what: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (!(err instanceof CampaignBusyError)) throw err;
    console.warn(`[crowdpool] ${what}: money_in answered, and the delivery's row was not granted within 5 s; it catches up on the next press`);
    return standing();
  }
}

/**
 * K50 finding 3: a delivery's press takes its rows in the order every door takes them (campaign, offer, parts, holders,
 * deliveries, events): its OFFER first, then the delivery, its part and its holders (`lockForUpdate`). The role link
 * locks the offer and then the part, so a press that locked the part first waited on it in a ring.
 */
async function deliveryTransaction<T>(deps: Pick<DeliveryDeps, "pool" | "store">, of: { deliveryId: string } | { moneyInId: string }, fn: (conn: PoolConnection) => Promise<T | { rollback: T }>): Promise<T> {
  const offerId = deps.store.offerOfDelivery && deps.store.lockOffer ? await deps.store.offerOfDelivery(deps.pool, of) : null;
  return inTransaction<T>(deps.pool, async (conn) => {
    if (offerId !== null) await deps.store.lockOffer!(conn, offerId);
    return fn(conn);
  });
}

/**
 * K56 point 5 (A5): a delivery's transaction waits at most `PRESS_LOCK_WAIT_SECONDS` for a lock, as a campaign's does
 * (`capLockWait`), and puts the connection's own wait back before it returns to the pool (one it cannot put back is
 * destroyed). A wait that ran out is `CampaignBusyError`: the press answers busy once, never "already confirmed".
 */
async function inTransaction<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T | { rollback: T }>): Promise<T> {
  const conn = await pool.getConnection();
  let capped = false;
  let clean = true;
  try {
    await keepLockWait(conn);
    capped = true;
    await capLockWait(conn);
    await conn.beginTransaction();
    const r = await fn(conn);
    if (r && typeof r === "object" && "rollback" in (r as object)) {
      await conn.rollback();
      return (r as { rollback: T }).rollback;
    }
    await conn.commit();
    return r as T;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* the connection is already gone */
    }
    if ((err as { code?: unknown } | null)?.code === "ER_LOCK_WAIT_TIMEOUT" && !(err instanceof CampaignBusyError)) throw new CampaignBusyError();
    throw err;
  } finally {
    if (capped) {
      try {
        await putBackLockWait(conn);
      } catch {
        clean = false;
      }
    }
    if (clean) conn.release();
    else conn.destroy();
  }
}

export type PressResult = { ok: true; outcome: DeliveryOutcome | null } | { ok: false; code: KeyRefusal | "NOT_FOUND"; reason?: string };

/**
 * A steward gives the first key on one delivery (with the arrival day for cash), and it settles in the same
 * transaction: work posts Earned Equity once under its key; cash and goods are recorded into `money_in` (or owed
 * while it is not wired); anything a blank rate, a missing account or an unlaunched village holds is owed.
 */
export async function pressDeliveryKey(deps: DeliveryDeps, input: { deliveryId: string; by: string; byEmailKeys?: readonly (string | null | undefined)[]; receivedOn?: string | null; channel?: string | null; holders?: readonly string[] }): Promise<PressResult> {
  const after: { issued: IssuedFor | null; record: PendingRecord | null; refusedRecord: string | null } = { issued: null, record: null, refusedRecord: null };
  // K60 G3: cash in a currency money_in does not take is refused BEFORE anything is confirmed, in money_in's own words. The
  // campaign's currency is read first, then money_in is asked with no connection held (K30 c).
  let cashRefused: string | null = null;
  if (deps.moneyIn?.cashRefusal) {
    let currency: string | null;
    try {
      currency = await askAgainOnARace(() =>
        deliveryTransaction<string | null>(deps, { deliveryId: input.deliveryId }, async (conn) => {
          const f = await deps.store.lockForUpdate(conn, input.deliveryId);
          return { rollback: f && f.kind === "cash" ? (await deps.context(conn, f.campaignId)).currency : null };
        }),
      );
    } catch (err) {
      // Nothing was confirmed: busy, and pressing again is safe (K56 point 5).
      if (err instanceof CampaignBusyError || lostConcurrencyRace(err)) return { ok: false, code: "BUSY" };
      throw err;
    }
    if (currency !== null) cashRefused = await deps.moneyIn.cashRefusal(currency);
  }
  const pressOnce = () =>
    deliveryTransaction<PressResult>(deps, { deliveryId: input.deliveryId }, async (conn) => {
      after.issued = null;
      after.record = null;
      after.refusedRecord = null;
      const f = await deps.store.lockForUpdate(conn, input.deliveryId);
      if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
      const step = confirmStep(f, input.by, { receivedOn: input.receivedOn ?? null, channel: input.channel ?? null, today: deps.today(), holders: input.holders, byEmailKeys: input.byEmailKeys });
      // K60 G3: a first key on cash money_in would refuse confirms and settles nothing, in money_in's own words.
      if (f.kind === "cash" && cashRefused !== null && (step.ok || (step.code === "ALREADY_CONFIRMED" && unrecorded(f)))) return { rollback: { ok: false, code: "CURRENCY_NOT_TAKEN", reason: cashRefused } };
      // K58 point 2 (D1): confirmed, and its row holds no record id: the first key again settles what it still owes, as
      // the daily heal does, so money_in is asked with the same receipt key once this commits. Never "already confirmed".
      // K60 G1: so does confirmed work that issued nothing, paid once by its posting's one key.
      if (!step.ok && step.code === "ALREADY_CONFIRMED" && (unrecorded(f) || unpaidWork(f))) {
        const s = await settleConfirmed(conn, deps, f, { receivedOn: input.receivedOn ?? null, channel: input.channel ?? null });
        if (!s.ok) return { rollback: { ok: false, code: s.code } };
        after.issued = issuedFor(f, s.outcome);
        after.record = s.record;
        return { ok: true, outcome: s.outcome };
      }
      if (!step.ok) {
        after.refusedRecord = step.code === "ALREADY_CONFIRMED" ? f.moneyInId : null;
        return { rollback: { ok: false, code: step.code } };
      }
      const now = deps.now();
      const receivedOn = input.receivedOn ?? null;
      // K41 (c): recorded again after its record was declined or disowned: back to waiting for money, the earlier record
      // in the offer's history, then the new first key as for any delivery.
      const again = f.confirmedAt !== null && f.moneyInId !== null ? f.moneyInId : null;
      if (again !== null) await deps.store.reopenDelivery(conn, f.id, { offerId: f.offerId, partId: f.partId, previousMoneyInId: again, ending: f.endedRecord as EndedRecord, at: now });
      await deps.store.recordConfirm(conn, f.id, { confirmedBy: input.by, confirmedAt: now, receivedOn });
      const fresh: DeliveryFacts = { ...f, confirmedBy: input.by, confirmedAt: now, receivedOn, ...(again !== null ? { moneyInId: null, secondKeyBy: null, endedRecord: null, issuedAt: null } : {}) };
      const { outcome, record } = await settleOn(conn, deps, fresh, input.channel || "other");
      after.issued = issuedFor(f, outcome);
      after.record = record;
      return { ok: true, outcome };
    });
  // K44 (d): a press that loses a race (MariaDB's ER_CHECKREAD, a deadlock) is asked again; one that loses every time
  // gets the plain answer, never a raw database error: another press is recording this delivery.
  const press = async (): Promise<PressResult> => {
    try {
      return await askAgainOnARace(pressOnce);
    } catch (err) {
      // K56 point 5 (A5): a lock not granted within 5 s is busy; nothing was confirmed, and pressing again is safe.
      if (err instanceof CampaignBusyError) return { ok: false, code: "BUSY" };
      if (lostConcurrencyRace(err)) return { ok: false, code: "ALREADY_CONFIRMED" };
      throw err;
    }
  };
  let result = await press();
  // K41 (c), K44 (c): money_in ended the record before the morning's heal set the delivery aside. Once set aside, the
  // press runs once more and records it again.
  const ended = after.refusedRecord;
  if (!result.ok && result.code === "ALREADY_CONFIRMED" && ended !== null && (await setAsideIfEnded(deps, { deliveryId: input.deliveryId, moneyInId: ended }))) result = await press();
  if (!result.ok) return result;
  const outcome = after.record ? await recordAfterCommit(deps, after.record, result.outcome) : result.outcome;
  await afterCommit(deps, after.issued);
  return { ok: true, outcome };
}

// ── K43 (a): what a cash key holder reads before the second key ─────────────

/** money_in's own name for a record its person said yes to, waiting for its sign-off (E2): the second key's turn. */
export const MONEY_IN_AWAITING_SIGNOFF = "awaiting_signoff";

/** One delivery whose money_in record may wait for its second key, as the store reads it. */
export interface SecondKeyCandidate {
  deliveryId: string;
  moneyInId: string;
  campaignId: string;
  campaignTitle: string;
  /** The campaign's currency, for a record whose own is not read. */
  currency: string;
  kind: string;
  /** The person's own word for a thing ("tractor"), or null. */
  unit: string | null;
  valueMinor: number;
  receivedOn: string | null;
  /** Who gave the first key. */
  confirmedBy: string | null;
  /** Who the record pays: the part's holder, else the offer's maker. */
  recipientUserId: string | null;
  /** Everyone with an account the offer names, and the addresses it names (K6, K10), as the second key reads them. */
  offerPeople: string[];
  offerEmailKeys: string[];
}

/** What money_in's own record says, for the read: its state and the figures being signed. */
export interface SecondKeyRecord {
  status: string;
  userId?: string | null;
  recordedBy?: string | null;
  amountMinor?: number | null;
  currency?: string | null;
  receivedOn?: string | null;
}

/** One record waiting for the caller's second key: only what the signer needs (K43 a, the shape agreed with ROOM). */
export interface SecondKeyWait {
  deliveryId: string;
  moneyInId: string;
  campaignId: string;
  campaignTitle: string;
  person: string | null;
  kind: string;
  unit: string | null;
  amountMinor: number;
  currency: string;
  receivedOn: string | null;
  recordedByName: string | null;
}

/**
 * K43 (a): the records waiting for a second key that THIS caller may give. Only records money_in holds waiting for
 * their sign-off (the person has said yes); never one the caller recorded, one that pays the caller, or one on an offer
 * that names the caller by account or by an address they hold (the second key refuses all of these, K6, K10). The
 * figures are money_in's own for the record, the ones being signed; the person's fingerprint is never in it (E1: theirs
 * alone, and no press takes it). Oldest arrival first. Pure.
 */
export function secondKeyWaits(
  candidates: readonly SecondKeyCandidate[],
  records: ReadonlyMap<string, SecondKeyRecord>,
  caller: { id: string; emailKeys?: readonly (string | null | undefined)[] },
  nameOf: (userId: string) => string | null,
): SecondKeyWait[] {
  const out: SecondKeyWait[] = [];
  for (const c of candidates) {
    const rec = records.get(c.moneyInId);
    if (!rec || rec.status !== MONEY_IN_AWAITING_SIGNOFF) continue;
    const recordedBy = typeof rec.recordedBy === "string" && rec.recordedBy !== "" ? rec.recordedBy : c.confirmedBy;
    const payee = typeof rec.userId === "string" && rec.userId !== "" ? rec.userId : c.recipientUserId;
    if (recordedBy === caller.id || payee === caller.id) continue;
    if (ownOffer({ recipientUserId: c.recipientUserId, offerPeople: c.offerPeople, offerEmailKeys: c.offerEmailKeys }, caller.id, caller.emailKeys)) continue;
    out.push({
      deliveryId: c.deliveryId,
      moneyInId: c.moneyInId,
      campaignId: c.campaignId,
      campaignTitle: c.campaignTitle,
      person: payee ? nameOf(payee) : null,
      kind: c.kind,
      unit: c.unit,
      amountMinor: typeof rec.amountMinor === "number" && Number.isSafeInteger(rec.amountMinor) ? rec.amountMinor : c.valueMinor,
      currency: typeof rec.currency === "string" && rec.currency !== "" ? rec.currency : c.currency,
      receivedOn: typeof rec.receivedOn === "string" && rec.receivedOn !== "" ? rec.receivedOn : c.receivedOn,
      recordedByName: recordedBy ? nameOf(recordedBy) : null,
    });
  }
  return out.sort((a, b) => (a.receivedOn ?? "9999-12-31").localeCompare(b.receivedOn ?? "9999-12-31") || a.deliveryId.localeCompare(b.deliveryId));
}

export type SignOffResult =
  | { ok: true; issued: boolean }
  | { ok: false; code: "NOT_FOUND" | "NOT_THROUGH_MONEY_IN" | "NOT_RECORDED_IN_MONEY_IN" | "ALREADY_SIGNED_OFF" | "OWN_DELIVERY" | "NOTICE_REQUIRED" | typeof TEST_CAMPAIGN; error?: string }
  | { ok: false; code: "MONEY_IN_REFUSED"; moneyInCode: string; error: string };

/**
 * The second key on cash or goods (L6): `money_in`'s own sign-off (E2), which decides who may sign (never the person,
 * not the recorder while another holder exists) and issues once the person has said yes (E1). This mirrors who
 * signed onto the delivery once `money_in` accepted it. `signoffHolders` comes from the server's own gate, never a
 * request body.
 *
 * PRESSED AGAIN (ADV round 3, F3): a sign-off can stand in `money_in` while its issue fails (a deadlock under a burst),
 * so the press errs and the delivery never hears. Every later press on a record that is signed off and not issued asks
 * `money_in` to issue it (`MoneyInSeam.issue`), and answers `issued: true` once it has, whoever signed: the delivery
 * mirrors the signer `money_in` names. A record `money_in` lawfully holds (the cash switch, a member notice) still waits.
 */
export async function signOffDelivery(deps: DeliveryDeps, input: { deliveryId: string; by: string; byEmailKeys?: readonly (string | null | undefined)[]; signoffHolders: readonly string[] }): Promise<SignOffResult> {
  // K30 (c): the checks under the row lock, committed; money_in is asked with no connection held; then the delivery
  // says so. money_in decides who may sign and answers a second signer itself, so two presses at once never sign twice.
  type Checked = { ok: true; moneyInId: string; offerId: string; recipientUserId: string | null; secondKeyBy: string | null; seam: MoneyInSeam };
  const checked = await deliveryTransaction<Checked | SignOffResult>(deps, { deliveryId: input.deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    // K46 (c): a TEST campaign's second key is refused here, before money_in is asked to sign or to issue anything.
    if ((await deps.context(conn, f.campaignId)).test === true) return { rollback: { ok: false, code: TEST_CAMPAIGN } };
    if (!throughMoneyIn(f.kind)) return { rollback: { ok: false, code: "NOT_THROUGH_MONEY_IN" } };
    if (ownOffer(f, input.by, input.byEmailKeys)) return { rollback: { ok: false, code: ownOfferAnswer(f, input.by, input.signoffHolders) } };
    // Signed off and issued: nothing is left for a press to do.
    if (f.secondKeyBy && f.issuedAt) return { rollback: { ok: false, code: "ALREADY_SIGNED_OFF" } };
    if (!f.moneyInId || !deps.moneyIn) return { rollback: { ok: false, code: f.secondKeyBy ? "ALREADY_SIGNED_OFF" : "NOT_RECORDED_IN_MONEY_IN" } };
    return { ok: true, moneyInId: f.moneyInId, offerId: f.offerId, recipientUserId: f.recipientUserId, secondKeyBy: f.secondKeyBy, seam: deps.moneyIn };
  });
  if (!checked.ok || !("seam" in checked)) return checked as SignOffResult;
  const { seam, moneyInId } = checked;
  const forLease = checked.recipientUserId !== null ? { offerId: checked.offerId, userId: checked.recipientUserId } : null;

  /**
   * ADV round 3, F3: a sign-off that stood while its issue failed (a deadlock under a burst) leaves money_in's record
   * signed off with nothing issued. Every later press asks money_in to issue it, so the units never wait for the hourly
   * job. Answers the issue when money_in issued it (now, or before: a lost listener call), else null.
   */
  const askIssue = () => askAgainOnARace(() => seam.issue({ moneyInId }));
  const issueWhatWasSigned = async (): Promise<{ issuedAt: string | null; signedBy: string | null } | null> => {
    const i = await askIssue();
    return i.ok && i.issued ? { issuedAt: i.issuedAt, signedBy: i.signedBy } : null;
  };
  const issuedMoment = (at: string | null | undefined): Date => {
    const d = at ? new Date(at) : null;
    return d && !Number.isNaN(d.getTime()) ? d : deps.now();
  };

  // FLOW's second key already stands, and nothing issued: this press asks money_in to issue what was signed.
  if (checked.secondKeyBy !== null) {
    const i = await askIssue();
    // money_in's own bound on lost races (ECON's `busy`): the sign-off stands, and the next press asks again.
    if (!i.ok && i.code === MONEY_IN_BUSY) return { ok: false, code: "MONEY_IN_REFUSED", moneyInCode: i.code, error: i.error };
    // A record money_in still holds (the cash switch, a member notice), or cannot issue: nothing is left for a press.
    if (!i.ok || !i.issued) return { ok: false, code: "ALREADY_SIGNED_OFF" };
    const stamped = await whenGranted(() => false, "a second key's issue", () => inTransaction<boolean>(deps.pool, (conn) => deps.store.recordIssued(conn, input.deliveryId, issuedMoment(i.issuedAt))));
    if (stamped) await afterCommit(deps, forLease);
    return { ok: true, issued: true };
  }

  let r: Awaited<ReturnType<MoneyInSeam["signOff"]>>;
  try {
    // money_in's sign-off is compare-and-set, and the same signer asking again is its duplicate: a lost race is asked again.
    r = await askAgainOnARace(() => seam.signOff({ moneyInId, signerId: input.by, signoffHolders: input.signoffHolders }));
  } catch (err) {
    // The sign-off may have committed in money_in before its issue failed (F3). If money_in can issue the record now,
    // it was signed off by somebody: the delivery mirrors who, and the press answers the issue. Otherwise the error stands.
    const done = await issueWhatWasSigned().catch(() => null);
    if (!done || !done.signedBy) throw err;
    return mirror(done.signedBy, { ok: true, issued: true, issuedAt: done.issuedAt });
  }
  if (!r.ok) {
    // money_in refuses a second signer once a record is signed off (`wrong_state`). When the sign-off that stood was
    // another steward's whose press died before the delivery heard (F3), the record is issued now and that steward mirrored.
    if (r.code === "wrong_state") {
      const done = await issueWhatWasSigned().catch(() => null);
      if (done && done.signedBy) return mirror(done.signedBy, { ok: true, issued: true, issuedAt: done.issuedAt });
    }
    return { ok: false, code: "MONEY_IN_REFUSED", moneyInCode: r.code, error: r.error };
  }
  // Signed off, and nothing issued while money_in holds no hold on it (`signed_off`): its issue failed, so ask it again (F3).
  if (!r.issued && r.status === "signed_off") {
    const done = await issueWhatWasSigned().catch(() => null);
    if (done) r = { ok: true, issued: true, status: "issued", issuedAt: done.issuedAt };
  }
  return mirror(input.by, r);

  /**
   * The delivery says who signed and, when money_in issued, when; then the step after an issue follows, once: only the
   * write that stamped the delivery runs it (money_in's issued listener may have stamped it first, and ran it then).
   */
  async function mirror(signedBy: string, s: { ok: true; issued: boolean; issuedAt?: string | null }): Promise<SignOffResult> {
    // K57 C7: money_in has signed (and issued). A row not granted now answers what money_in made stand.
    const stamped = await whenGranted(() => false, "a second key", () =>
      inTransaction<boolean>(deps.pool, async (conn) => {
        await deps.store.recordSignOff(conn, input.deliveryId, { secondKeyBy: signedBy, issuedAt: null });
        return s.issued ? deps.store.recordIssued(conn, input.deliveryId, issuedMoment(s.issuedAt)) : false;
      }),
    );
    if (stamped) await afterCommit(deps, forLease);
    return { ok: true, issued: s.issued };
  }
}

/** money_in's answer when its issue lost every race it allows itself (ECON, fix wave 4): press again, the sign-off stands. */
export const MONEY_IN_BUSY = "busy";

/** How many times a press asks money_in again when it loses a race (a deadlock, MariaDB's ER_CHECKREAD), before it says so. */
export const MONEY_IN_RACE_TRIES = 3;

/** Ask money_in again, a few times, when the ask lost a race; anything else, or the last loss, is thrown as it came. */
async function askAgainOnARace<T>(ask: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (err) {
      // K56 point 5: a lock wait that ran out already waited its 5 s; it is never asked again.
      if (err instanceof CampaignBusyError || !lostConcurrencyRace(err) || attempt >= MONEY_IN_RACE_TRIES) throw err;
      await new Promise((r) => setTimeout(r, 10 * attempt + Math.floor(Math.random() * 10)));
    }
  }
}

export type PersonYesResult = { ok: true } | { ok: false; code: "NOT_FOUND" | "NOT_YOURS" | "NOT_RECORDED_IN_MONEY_IN"; error?: string } | { ok: false; code: "MONEY_IN_REFUSED"; moneyInCode: string; error: string };

/**
 * The person's own yes to the money_in record their cash or goods made (E1), by the fingerprint their status page
 * showed them. Only the person the delivery pays may give it. ENGINE's route for it (named in FLOW's report):
 * `POST /api/crowdpool/deliveries/:id/yes` with `{ fingerprint }`, the maker signed in.
 */
export async function personSaysYes(deps: DeliveryDeps, input: { deliveryId: string; userId: string; fingerprint: string }): Promise<PersonYesResult> {
  // K30 (c): the delivery is read and checked, its connection given back, and only then is money_in asked.
  const checked = await deliveryTransaction<{ ok: true; moneyInId: string; seam: MoneyInSeam } | PersonYesResult>(deps, { deliveryId: input.deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    if (f.recipientUserId === null || f.recipientUserId !== input.userId) return { rollback: { ok: false, code: "NOT_YOURS" } };
    if (!f.moneyInId || !deps.moneyIn) return { rollback: { ok: false, code: "NOT_RECORDED_IN_MONEY_IN" } };
    return { ok: true, moneyInId: f.moneyInId, seam: deps.moneyIn };
  });
  if (!checked.ok || !("seam" in checked)) return checked as PersonYesResult;
  const r = await checked.seam.personYes({ moneyInId: checked.moneyInId, userId: input.userId, fingerprint: input.fingerprint });
  if (!r.ok) return { ok: false, code: "MONEY_IN_REFUSED", moneyInCode: r.code, error: r.error };
  return { ok: true };
}

export type SaidResult = { ok: true; fresh: boolean } | { ok: false; code: "NO_ACTOR" | "NOT_FOUND" | "NOT_YOURS" | "OFFER_NOT_CONFIRMED" };

/**
 * The person's own "I've delivered this" (L14; E2E's finding, MEMBER's button). Only the person the delivery pays may
 * say it, on an offer they confirmed (L13). Saying it again, or after a steward confirmed the delivery, changes
 * nothing and answers `fresh: false`. It posts nothing and records nothing in `money_in`.
 */
export async function saySaidDelivered(deps: DeliveryDeps, input: { deliveryId: string; userId: string }): Promise<SaidResult> {
  if (!input.userId) return { ok: false, code: "NO_ACTOR" };
  return deliveryTransaction<SaidResult>(deps, { deliveryId: input.deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    if (f.recipientUserId === null || f.recipientUserId !== input.userId) return { rollback: { ok: false, code: "NOT_YOURS" } };
    if (!f.offerConfirmed) return { rollback: { ok: false, code: "OFFER_NOT_CONFIRMED" } };
    if (f.confirmedAt !== null || f.saidAt !== null) return { ok: true, fresh: false };
    await deps.store.recordSaid(conn, f.id, deps.now());
    return { ok: true, fresh: true };
  });
}

export type IssueResult = { ok: true; outcome: DeliveryOutcome | null } | { ok: false; code: "NOT_FOUND" | "NOT_CONFIRMED" | "OWN_DELIVERY" | "RECEIVED_ON_REQUIRED" | "RECEIVED_ON_INVALID" | "CHANNEL_INVALID" };

/**
 * Settle what a confirmed delivery still owes, on a steward's press: after the village writes its rate, after launch,
 * once the person has an account, or once `money_in` is wired. Safe to press any number of times (L1).
 *
 * L5 on a later press: a cash delivery whose arrival day the store does not hold (ENGINE's table has no `received_on`
 * column yet, asked for) must be handed the day again. It is never dated by its confirmation instead.
 */
export async function issueConfirmedDelivery(deps: DeliveryDeps, deliveryId: string, opts: { channel?: string | null; receivedOn?: string | null; by?: string | null; byEmailKeys?: readonly (string | null | undefined)[] } = {}): Promise<IssueResult> {
  const after: { issued: IssuedFor | null; record: PendingRecord | null } = { issued: null, record: null };
  const result = await deliveryTransaction<IssueResult>(deps, { deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    // A press by a person (the route's) names who pressed: nobody the offer names settles it, since a cash arrival day is theirs to give (K6).
    if (opts.by && ownOffer(f, opts.by, opts.byEmailKeys)) return { rollback: { ok: false, code: "OWN_DELIVERY" } };
    if (!f.confirmedAt) return { rollback: { ok: false, code: "NOT_CONFIRMED" } };
    const s = await settleConfirmed(conn, deps, f, opts);
    if (!s.ok) return { rollback: { ok: false, code: s.code } };
    after.issued = issuedFor(f, s.outcome);
    after.record = s.record;
    return { ok: true, outcome: s.outcome };
  });
  if (!result.ok) return result;
  const outcome = after.record ? await recordAfterCommit(deps, after.record, result.outcome) : result.outcome;
  await afterCommit(deps, after.issued);
  return { ok: true, outcome };
}

/**
 * What a confirmed delivery still owes, settled on the caller's transaction: the issue press, the first key pressed again
 * (K58 point 2) and the daily heal (K58 point 1). A cash arrival day is the row's, or the one the press was handed (L5).
 */
async function settleConfirmed(
  conn: PoolConnection,
  deps: DeliveryDeps,
  f: DeliveryFacts,
  opts: { receivedOn?: string | null; channel?: string | null },
): Promise<({ ok: true } & Settled) | { ok: false; code: "RECEIVED_ON_REQUIRED" | "RECEIVED_ON_INVALID" | "CHANNEL_INVALID" }> {
  const receivedOn = f.receivedOn ?? opts.receivedOn ?? null;
  if (receivedOn !== null && (!isDay(receivedOn) || receivedOn > deps.today())) return { ok: false, code: "RECEIVED_ON_INVALID" };
  if (f.kind === "cash" && receivedOn === null && !f.issuedAt && !f.moneyInId) return { ok: false, code: "RECEIVED_ON_REQUIRED" };
  // K58 point 5 (F23): cash money_in has no record of is asked for one only on the channel it arrived by.
  if (f.kind === "cash" && !f.issuedAt && !f.moneyInId && !namesCashChannel(opts.channel)) return { ok: false, code: "CHANNEL_INVALID" };
  const { outcome, record } = await settleOn(conn, deps, { ...f, receivedOn }, opts.channel || "other");
  // L5: the arrival day this press was handed dated what it settled, so the row says it too (K8's "Arrived").
  if (outcome !== null && f.receivedOn === null && receivedOn !== null) await deps.store.recordReceivedOn(conn, f.id, receivedOn);
  return { ok: true, outcome, record };
}

/**
 * K58 points 1 and 4 (D1): the daily heal's step for one delivery that is `unrecorded`. An ended record frees its key at
 * money_in, so asking again after a decline, a reversal or a "not mine" would make a NEW record. The heal therefore reads
 * the person's records for the delivery's receipt first, with no connection held (K30 c), and then:
 *
 *   - one stands: it writes THAT record's id and asks money_in for nothing, so a record that ends between the read and
 *     the write is still that record, and the issued heal sets it aside;
 *   - none stands and one or more ended: it writes the newest one's id and sets the delivery aside by that ending, as
 *     the issued heal does;
 *   - there never was one: it settles as the issue press does and asks money_in, the only road on which it makes a record.
 *     Never for cash (K58 point 5): the delivery keeps no channel, so cash money_in never recorded waits for the room's
 *     "Record it again", whose first key names how it arrived.
 *
 * Every write is under the delivery's row lock, and only while the row still holds no id. The record is the payee's (the
 * part's holder, or the maker): it cannot change once the first key confirmed the delivery, since holders are rewritten
 * only while an offer is a draft or submitted. An erasure clears the payee, and then nobody's records are read and
 * nothing is asked. Answers whether the row got a record id, and the mark it was set aside by.
 */
export async function healDeliveryRecord(deps: DeliveryDeps, deliveryId: string): Promise<{ recorded: boolean; setAside?: SetAsideMark }> {
  const seen = await deliveryTransaction<DeliveryFacts | null>(deps, { deliveryId }, async (conn) => ({ rollback: await deps.store.lockForUpdate(conn, deliveryId) }));
  if (!seen || !unrecorded(seen) || seen.recipientUserId === null || !deps.moneyIn?.recordsOf) return { recorded: false };
  // K60 G4: a record the delivery already lists as an earlier one (a steward answered its ending with a new record) is
  // never written back: it is not "the newest ended one".
  const earlier = new Set(seen.earlierMoneyIn ?? []);
  const records = (await deps.moneyIn.recordsOf({ deliveryId, userId: seen.recipientUserId })).filter((r) => !earlier.has(r.id));
  const ended = (st: string): st is SetAsideMark => st === MONEY_IN_REVERSED || st === MONEY_IN_DECLINED || st === MONEY_IN_DISOWNED;
  const standing = records.find((r) => !ended(r.status));
  const newestEnded = records.find((r) => ended(r.status));
  const known = standing ?? newestEnded;
  if (known) {
    const mark = standing ? null : (known.status as SetAsideMark);
    const wrote = await deliveryTransaction<boolean>(deps, { deliveryId }, async (conn) => {
      const f = await deps.store.lockForUpdate(conn, deliveryId);
      if (!f || !unrecorded(f)) return { rollback: false };
      // K35 (d): money_in's record answers for the delivery, its units included.
      await deps.store.recordOutcome(conn, f.id, { ...owed(f, known.units, ["awaiting-money-in"]), moneyInId: known.id });
      if (mark) await deps.store.recordSetAside(conn, f.id, mark);
      return true;
    });
    return wrote ? { recorded: true, ...(mark ? { setAside: mark } : {}) } : { recorded: false };
  }
  // K58 point 5 (F23): cash money_in never recorded is left alone. The delivery keeps no channel and the heal never
  // guesses one; the room shows "Record it again", whose slip asks the day and how it arrived.
  if (seen.kind === "cash") return { recorded: false };
  const after: { issued: IssuedFor | null; record: PendingRecord | null } = { issued: null, record: null };
  const settled = await deliveryTransaction<{ ok: boolean; outcome: DeliveryOutcome | null }>(deps, { deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, deliveryId);
    if (!f || !unrecorded(f)) return { rollback: { ok: false, outcome: null } };
    const s = await settleConfirmed(conn, deps, f, {});
    if (!s.ok) return { rollback: { ok: false, outcome: null } };
    after.issued = issuedFor(f, s.outcome);
    after.record = s.record;
    return { ok: true, outcome: s.outcome };
  });
  if (!settled.ok) return { recorded: false };
  const outcome = after.record ? await recordAfterCommit(deps, after.record, settled.outcome) : settled.outcome;
  await afterCommit(deps, after.issued);
  return { recorded: typeof outcome?.moneyInId === "string" };
}

/**
 * money_in issued a record's units outside any press here: its hourly job, after a notice window or once the legal
 * switch is on (ADV at the integration head, finding 4). ECON's issued listener calls this after its commit, so it holds
 * nothing of ECON's. The delivery says it issued (`issued_at`, K8's second date), once, and the step after an issue
 * runs (the lot's lease). A record no delivery made, or one already stamped, changes nothing here and runs no step.
 */
export async function moneyInIssued(
  deps: Pick<DeliveryDeps, "pool" | "store" | "now" | "afterIssue">,
  input: { moneyInId: string; issuedAt?: Date | string | null },
): Promise<{ stamped: boolean }> {
  const at = input.issuedAt ? new Date(input.issuedAt) : deps.now();
  const none = { stamped: false, issued: null };
  const r = await deliveryTransaction<{ stamped: boolean; issued: IssuedFor | null }>(deps, { moneyInId: input.moneyInId }, async (conn) => {
    const id = await deps.store.deliveryOfMoneyIn(conn, input.moneyInId);
    if (id === null) return none;
    const f = await deps.store.lockForUpdate(conn, id);
    if (!f || f.issuedAt) return none;
    if (!(await deps.store.recordIssued(conn, id, Number.isNaN(at.getTime()) ? deps.now() : at))) return none;
    return { stamped: true, issued: f.recipientUserId !== null ? { offerId: f.offerId, userId: f.recipientUserId } : null };
  });
  if (r.stamped) await afterCommit(deps as DeliveryDeps, r.issued);
  return { stamped: r.stamped };
}

/**
 * The daily heal for a lost call of ECON's issued listener (ADV round 2, L3): money_in says the record issued, the
 * delivery still says it has not. Reads money_in's own record (`moneyInOf`, the views' reader) and, only when it has
 * issued, does what the listener would have: stamps `issued_at` with money_in's own issue time, once, and runs the step
 * after an issue. A record money_in reversed (K36 c, K38), declined or disowned (K39 e) sets its delivery aside, so the heal never
 * asks about it again. A record not yet issued, or one money_in does not know, changes nothing.
 */
export async function healMoneyInIssued(
  deps: Pick<DeliveryDeps, "pool" | "store" | "now" | "afterIssue"> & { moneyInOf(ids: string[]): Promise<Map<string, { status: string; issuedAt?: string | null }>> },
  moneyInId: string,
): Promise<{ stamped: boolean; reversed?: boolean; declined?: boolean; disowned?: boolean }> {
  const seen = (await deps.moneyInOf([moneyInId])).get(moneyInId);
  if (seen && seen.status === MONEY_IN_REVERSED) return (await moneyInReversed(deps, { moneyInId })).reversed ? { stamped: false, reversed: true } : { stamped: false };
  if (seen && seen.status === MONEY_IN_DECLINED) return (await moneyInDeclined(deps, { moneyInId })).declined ? { stamped: false, declined: true } : { stamped: false };
  if (seen && seen.status === MONEY_IN_DISOWNED) return (await moneyInDisowned(deps, { moneyInId })).disowned ? { stamped: false, disowned: true } : { stamped: false };
  if (!seen || seen.status !== "issued") return { stamped: false };
  return moneyInIssued(deps, { moneyInId, issuedAt: seen.issuedAt ?? null });
}

/** money_in's own name for a record whose units were taken back, or that ended before it issued (`reverseMoneyIn`). */
export const MONEY_IN_REVERSED = "reversed";

/** money_in's own name for a record a sign-off holder refused (`declineMoneyIn`): it never issues (K39 e). */
export const MONEY_IN_DECLINED = "declined";

/** money_in's own name for a record its person disowned ("it never left my bank", `disownMoneyIn`): it never issues (K39 e). */
export const MONEY_IN_DISOWNED = "disowned";

/** What sets a delivery aside, by money_in's own status for its record: the hold it reads from then on. */
export type SetAsideMark = typeof MONEY_IN_REVERSED | typeof MONEY_IN_DECLINED | typeof MONEY_IN_DISOWNED;

/**
 * K36 (c), ADV round 4 (H2), and K38: money_in reversed a delivery's record. Nothing issues and no lease is asked; the
 * delivery stops saying it waits for money in, reads `reversed`, is never again one of the issued heal's candidates, and
 * counts toward no delivered figure (K38: ENGINE's tally reads the stored hold). A delivery that issued before its record
 * was reversed is set aside the same way and keeps its `issued_at`: its units issued, then were taken back (ECON's
 * reversal took them back and released any lease lock). Asked only once money_in's record says reversed.
 */
export async function moneyInReversed(deps: Pick<DeliveryDeps, "pool" | "store">, input: { moneyInId: string }): Promise<{ reversed: boolean }> {
  return { reversed: (await moneyInSetAside(deps, { ...input, mark: MONEY_IN_REVERSED })).setAside };
}

/**
 * K39 (e), ADV round 6: money_in declined a delivery's record, so it never issues. K38's twin: the delivery reads
 * `declined`, leaves the issued heal's candidates and every delivered figure. Asked only once money_in's record says so.
 */
export async function moneyInDeclined(deps: Pick<DeliveryDeps, "pool" | "store">, input: { moneyInId: string }): Promise<{ declined: boolean }> {
  return { declined: (await moneyInSetAside(deps, { ...input, mark: MONEY_IN_DECLINED })).setAside };
}

/**
 * K39 (e), widened by the coordinator: the person disowned a delivery's record ("it never left my bank"), so it never
 * issues. The same as a declined one: reads `disowned`, leaves the heal and every delivered figure.
 */
export async function moneyInDisowned(deps: Pick<DeliveryDeps, "pool" | "store">, input: { moneyInId: string }): Promise<{ disowned: boolean }> {
  return { disowned: (await moneyInSetAside(deps, { ...input, mark: MONEY_IN_DISOWNED })).setAside };
}

/**
 * K44 (d): the same, for a press that knows the delivery: its row is locked by its own id FIRST, with no plain read before
 * it, and set aside only while it still names that record (another press may have recorded it again meanwhile).
 */
export async function moneyInSetAsideAt(deps: Pick<DeliveryDeps, "pool" | "store">, input: { deliveryId: string; moneyInId: string; mark: SetAsideMark }): Promise<{ setAside: boolean }> {
  return deliveryTransaction<{ setAside: boolean }>(deps, { deliveryId: input.deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f || f.moneyInId !== input.moneyInId) return { setAside: false };
    return { setAside: await deps.store.recordSetAside(conn, input.deliveryId, input.mark) };
  });
}

/**
 * Asks money_in whether a delivery's record ended before the morning's heal set the delivery aside, and sets it aside when
 * it did. Answers whether it ended. Called with no connection held (K30 c), by a first key and, since K66, before a leaving
 * is read. K44 (d): the set-aside locks the delivery by its own id first, with no plain read before it (a plain read then a
 * lock is MariaDB's ER_CHECKREAD when another press records it between the two), and a lost race is asked again.
 */
export async function setAsideIfEnded(deps: Pick<DeliveryDeps, "pool" | "store"> & { moneyIn: Pick<MoneyInSeam, "status"> | null }, input: { deliveryId: string; moneyInId: string }): Promise<boolean> {
  if (!deps.moneyIn?.status) return false;
  const status = await deps.moneyIn.status({ moneyInId: input.moneyInId });
  if (status !== MONEY_IN_DECLINED && status !== MONEY_IN_DISOWNED && status !== MONEY_IN_REVERSED) return false;
  try {
    await askAgainOnARace(() => moneyInSetAsideAt(deps, { ...input, mark: status }));
  } catch (err) {
    if (!lostConcurrencyRace(err)) throw err;
  }
  return true;
}

/** Sets a delivery aside under its lock, issued or not (its stamp kept), by the mark money_in's record gave it. */
export async function moneyInSetAside(deps: Pick<DeliveryDeps, "pool" | "store">, input: { moneyInId: string; mark: SetAsideMark }): Promise<{ setAside: boolean }> {
  return deliveryTransaction<{ setAside: boolean }>(deps, { moneyInId: input.moneyInId }, async (conn) => {
    const id = await deps.store.deliveryOfMoneyIn(conn, input.moneyInId);
    if (id === null) return { setAside: false };
    const f = await deps.store.lockForUpdate(conn, id);
    if (!f) return { setAside: false };
    return { setAside: await deps.store.recordSetAside(conn, id, input.mark) };
  });
}

/**
 * K63 point 8: a role period confirmed and settled on the CALLER's transaction, by the same step, the same settlement and
 * the same one posting key as any first key (L1, L7 to L10, K46 c): the part of its period somebody worked before they left
 * (`leaveOn`, crowdpoolLeaving.ts), already cut on the row. The caller holds the campaign's row, the offer's and this one. A
 * role only: cash and goods are asked of money_in after a commit, which nothing here does.
 */
export async function confirmWorkOn(
  conn: PoolConnection,
  deps: DeliveryDeps,
  f: DeliveryFacts,
  input: { by: string; byEmailKeys?: readonly (string | null | undefined)[]; holders?: readonly string[] },
): Promise<{ ok: true; outcome: DeliveryOutcome | null } | { ok: false; code: KeyRefusal }> {
  if (f.kind !== "role") throw new Error("only a role period is confirmed on a leaving's transaction");
  const step = confirmStep(f, input.by, { today: deps.today(), holders: input.holders, byEmailKeys: input.byEmailKeys });
  if (!step.ok) return step;
  const now = deps.now();
  await deps.store.recordConfirm(conn, f.id, { confirmedBy: input.by, confirmedAt: now, receivedOn: null });
  const { outcome } = await settleOn(conn, deps, { ...f, confirmedBy: input.by, confirmedAt: now, receivedOn: null }, "other");
  return { ok: true, outcome };
}

export type PauseResult = { ok: true } | { ok: false; code: "NOT_FOUND" | "ALREADY_CONFIRMED" };

/** Pause or resume a delivery's chase (L11). A confirmed delivery has nothing left to chase. */
export async function setDeliveryPaused(deps: DeliveryDeps, input: { deliveryId: string; paused: boolean }): Promise<PauseResult> {
  return deliveryTransaction<PauseResult>(deps, { deliveryId: input.deliveryId }, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    if (f.confirmedAt) return { rollback: { ok: false, code: "ALREADY_CONFIRMED" } };
    await deps.store.setPaused(conn, f.id, input.paused ? deps.now() : null);
    return { ok: true };
  });
}
