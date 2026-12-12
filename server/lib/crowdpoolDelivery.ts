/**
 * DELIVERIES AND THE TOKENS THEY EARN (tasks.md ENGINE-10, lane FLOW; spec.md section 9).
 *
 * A co-founder's offer is delivered over years, one scheduled delivery at a time (`crowdpool_deliveries`, plan.md
 * section 3). Tokens come ON DELIVERY, NEVER ON PLEDGE (R0), and only once a steward confirms the delivery. This
 * file is the one place a crowdpool delivery turns into tokens, and it is money code: an adversary lane attacks it
 * before it lands, so the laws it keeps are written here, each with the test that holds it
 * (server/lib/crowdpoolDelivery.test.ts).
 *
 * THE LAWS.
 *   L1  Exactly once. A delivery posts Earned Equity under ONE key, `deliveryKey(offer, part, delivery)` (the
 *       contract, shared/crowdpool/tokens.ts). The ledger refuses a second row under a key it holds, so a double
 *       press, a retried request, a crashed process and the "issue what is owed" press all land on one row.
 *   L2  Never the `equity` mirror. The only token this file posts is Earned Equity (`EARNED_EQUITY_TOKEN`, asserted
 *       equal to economy.ts's `EARNED_EQUITY`), from its own faucet, and `assertPostable` refuses anything else
 *       before the ledger is asked. Never Gratitude, never Voice.
 *   L3  Invested equity is `money_in`'s to issue, never this file's. Cash and goods (equipment, land, materials)
 *       route through `money_in` (investor path R2, R4). While `money_in` does not exist (K1) they are recorded as
 *       OWED under the `money-in-unbuilt` hold, and nothing posts to any stand-in token. When the economics lane's
 *       `money_in` lands, `deps.moneyIn` is its one function and the only line that changes is where the server
 *       builds the deps.
 *   L4  Cash is held until the legal switch (R5): its route carries `legal-ruling` until `crowdpool.cash_tokens_on`
 *       is turned on by the highest vote, whatever else has been built.
 *   L5  Cash counts from the day it arrives (R24): a cash delivery cannot be confirmed without the day the money
 *       arrived, never a day after today, and that day travels with what is owed (`countsFrom`), so the tokens are
 *       dated to the arrival when they issue, never to the pledge and never to the day a steward got round to it.
 *   L6  Two keys for anything through `money_in` (research REC-38, investor path R2): cash, land, equipment and
 *       materials need a second steward's key after the first, and the recorder can never give it. A role and other
 *       work need one key.
 *   L7  Nobody confirms their own delivery, with either key (the check-in rule, server/lib/economy.ts `checkIn`).
 *   L8  A blank rate issues nothing (R13): the delivery is recorded and its value waits as owed, `rate-unset`.
 *   L9  A village that has not launched issues nothing (VIII.13): the ledger's own refusal (`not_launched`) leaves
 *       the delivery confirmed and owed, and the posting rolls back to a savepoint so the confirmation is kept.
 *   L10 Someone with no account yet cannot be posted to: owed, `no-account`, until they have one.
 *   L11 A pause changes nothing but the chase: a paused delivery is never behind (`deliveryState`), earns nothing
 *       by being paused, and a confirmed delivery cannot be paused.
 *   L12 A delivery's value is what the schedule says (`value_minor`), the scheduled share of the promise. This file
 *       never reads or writes a balance of its own: what a person HOLDS lives only in the ledger (and in `money_in`).
 *
 * JOBS NEVER RELEASE VALUE (server/lib/scheduler.ts). Every function here that can issue runs on a steward's press,
 * through a route; no job calls `pressDeliveryKey` or `issueConfirmedDelivery`.
 *
 * THE STORE IS INJECTED. ENGINE owns the tables and repos (`crowdpool_deliveries`); this file names what it needs as
 * `DeliveryStore`, and the server wires ENGINE's repo to it. One transaction per press: the store's writes and the
 * ledger posting share the caller's connection (`postOwedOn`), so a delivery is never marked issued without its
 * posting, and a posting never lands for a key press that rolled back.
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { EARNED_EQUITY, faucetFor, postOwedOn, type OwedPosting } from "./economy";
import { tokenDef } from "./ledger";
import {
  DELIVERY_SOURCE,
  EARNED_EQUITY_TOKEN,
  GOODS_INVESTMENT_KINDS,
  INVESTED_EQUITY_TOKEN,
  NEVER_POSTED,
  deliveryKey,
  engineMayPost,
  routeFor,
  tokenUnitsFor,
  type Hold,
  type PartKind,
} from "../../shared/crowdpool";
import { minorDigits } from "../../shared/seatSettings";

// ── The keys (L6, L7) ───────────────────────────────────────────────────────

/** Every kind that routes through `money_in` needs a second key (L6). */
export const SECOND_KEY_KINDS: readonly PartKind[] = ["cash", ...GOODS_INVESTMENT_KINDS];

export function needsSecondKey(kind: PartKind): boolean {
  return SECOND_KEY_KINDS.includes(kind);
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
  confirmedBy: string | null;
  confirmedAt: Date | null;
  secondKeyBy: string | null;
  /** The day the money (or the land) arrived, YYYY-MM-DD in the village's zone (L5). */
  receivedOn: string | null;
  pausedAt: Date | null;
  /** When it issued or was handed to `money_in`; null while anything is owed. */
  issuedAt: Date | null;
  moneyInId: string | null;
}

export type KeyAction = "confirm" | "second-key";

export type KeyRefusal =
  | "ALREADY_CONFIRMED"
  | "NOT_CONFIRMED_YET"
  | "SECOND_KEY_NOT_NEEDED"
  | "SECOND_KEY_GIVEN"
  | "RECORDER_CANNOT_SECOND"
  | "OWN_DELIVERY"
  | "RECEIVED_ON_REQUIRED"
  | "RECEIVED_ON_INVALID"
  | "PAUSED"
  | "NO_ACTOR";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s: unknown): s is string => typeof s === "string" && DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * Whether this press may happen, and whether it completes the delivery. Pure.
 * `today` is the village's calendar day, so "not after today" means the village's today.
 */
export function keyStep(
  f: Pick<DeliveryFacts, "kind" | "recipientUserId" | "confirmedBy" | "confirmedAt" | "secondKeyBy" | "pausedAt">,
  action: KeyAction,
  by: string,
  input: { receivedOn?: string | null; today: string },
): { ok: true; complete: boolean } | { ok: false; code: KeyRefusal } {
  if (!by) return { ok: false, code: "NO_ACTOR" };
  if (f.recipientUserId !== null && by === f.recipientUserId) return { ok: false, code: "OWN_DELIVERY" };
  if (action === "confirm") {
    if (f.confirmedAt) return { ok: false, code: "ALREADY_CONFIRMED" };
    if (f.pausedAt) return { ok: false, code: "PAUSED" };
    const day = input.receivedOn ?? null;
    if (f.kind === "cash" && day === null) return { ok: false, code: "RECEIVED_ON_REQUIRED" };
    if (day !== null && (!isDay(day) || day > input.today)) return { ok: false, code: "RECEIVED_ON_INVALID" };
    return { ok: true, complete: !needsSecondKey(f.kind) };
  }
  if (!f.confirmedAt) return { ok: false, code: "NOT_CONFIRMED_YET" };
  if (!needsSecondKey(f.kind)) return { ok: false, code: "SECOND_KEY_NOT_NEEDED" };
  if (f.secondKeyBy) return { ok: false, code: "SECOND_KEY_GIVEN" };
  if (by === f.confirmedBy) return { ok: false, code: "RECORDER_CANNOT_SECOND" };
  return { ok: true, complete: true };
}

/** Whether both keys the kind needs are in. */
export function keysComplete(f: Pick<DeliveryFacts, "kind" | "confirmedAt" | "secondKeyBy">): boolean {
  return f.confirmedAt !== null && (!needsSecondKey(f.kind) || f.secondKeyBy !== null);
}

// ── What a complete delivery earns (L2, L3, L4, L5, L8, L10) ───────────────

export interface IssueContext {
  campaignId: string;
  /** The campaign's ISO 4217 currency. */
  currency: string;
  /** Tokens per one whole unit of the currency (R13). Null: blank, nothing issues (L8). */
  tokensPerUnit: number | null;
  /** `crowdpool.cash_tokens_on`, off until counsel rules and the highest vote turns it on (R5, L4). */
  cashTokensOn: boolean;
  /** Whether `money_in` exists on this deployment. Derived from `deps.moneyIn`, never typed (L3). */
  moneyInBuilt: boolean;
}

export type OweReason = "rate-unset" | "no-account" | "not-launched" | "refused";

export type IssuePlan =
  | { kind: "post"; posting: OwedPosting }
  | { kind: "nothing" }
  | { kind: "owe"; token: string; units: number | null; holds: Hold[]; reasons: OweReason[]; countsFrom: string | null }
  | { kind: "money-in"; token: string; units: number | null; holds: Hold[]; earmark: string; countsFrom: string | null };

/** The day the value counts from: the arrival for cash (R24, L5), the confirmation otherwise. */
export function countsFromOf(f: Pick<DeliveryFacts, "kind" | "receivedOn" | "confirmedAt">): string | null {
  if (f.receivedOn) return f.receivedOn;
  return f.confirmedAt ? f.confirmedAt.toISOString().slice(0, 10) : null;
}

/**
 * What a delivery with both keys earns, and whether anything holds it. Pure: the same facts always plan the same.
 * `tokenDecimals` is Earned Equity's scale (2, drizzle 0266), handed in so this never reads a registry.
 */
export function issuePlan(f: DeliveryFacts, ctx: IssueContext, tokenDecimals: number): IssuePlan {
  const route = routeFor(f.kind, { campaignId: ctx.campaignId, cashTokensOn: ctx.cashTokensOn, moneyInBuilt: ctx.moneyInBuilt });
  if ("ok" in route) throw new Error(`a crowdpool delivery has no route: ${route.code}`);
  const units = tokenUnitsFor(f.valueMinor, minorDigits(ctx.currency || undefined), ctx.tokensPerUnit, tokenDecimals);
  const countsFrom = countsFromOf(f);
  if (route.kind === "cash" || route.kind === "goods") {
    const earmark = route.kind === "cash" ? route.earmark : route.route.earmark;
    // L3: while money_in is unbuilt the route carries `money-in-unbuilt`, and the value is owed, never posted.
    if (route.holds.includes("money-in-unbuilt") || !ctx.moneyInBuilt) {
      return { kind: "owe", token: INVESTED_EQUITY_TOKEN, units, holds: route.holds, reasons: units === null ? ["rate-unset"] : [], countsFrom };
    }
    // money_in records only with a rate (its own rule: a blank rate records nothing) and a person with an account.
    const missing: OweReason[] = [...(units === null ? (["rate-unset"] as OweReason[]) : []), ...(f.recipientUserId === null ? (["no-account"] as OweReason[]) : [])];
    if (missing.length) return { kind: "owe", token: INVESTED_EQUITY_TOKEN, units, holds: route.holds, reasons: missing, countsFrom };
    return { kind: "money-in", token: INVESTED_EQUITY_TOKEN, units, holds: route.holds, earmark, countsFrom };
  }
  // A role or other work: Earned Equity, posted by this file under the delivery's one key (L1).
  const reasons: OweReason[] = [];
  if (units === null) reasons.push("rate-unset");
  if (f.recipientUserId === null) reasons.push("no-account");
  if (reasons.length) return { kind: "owe", token: EARNED_EQUITY_TOKEN, units, holds: route.holds, reasons, countsFrom };
  if (units === 0) return { kind: "nothing" };
  return {
    kind: "post",
    posting: {
      toUserId: f.recipientUserId as string,
      tokenSlug: EARNED_EQUITY_TOKEN,
      units: units as number,
      decimals: tokenDecimals,
      from: faucetFor(EARNED_EQUITY) as string,
      source: DELIVERY_SOURCE,
      sourceRef: f.id,
      description: route.kind === "role" ? `Crowdpool role delivered, due ${f.dueOn}` : `Crowdpool delivery confirmed, due ${f.dueOn}`,
      idempotencyKey: deliveryKey(f.offerId, f.partId, f.id),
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
  if (p.source !== DELIVERY_SOURCE || !p.idempotencyKey.startsWith("crowdpool:delivery:")) throw new Error("a crowdpool posting carries the delivery's own source and key");
  if (!Number.isSafeInteger(p.units) || p.units <= 0) throw new Error("a crowdpool posting is a whole, positive number of minor units");
}

// ── The store and the money_in seam (injected) ──────────────────────────────

/** What a settled delivery records. `tokenUnits` is what is OWED or was issued, never a balance (L12). */
export interface DeliveryOutcome {
  tokenSlug: string;
  tokenUnits: number | null;
  holds: Array<Hold | OweReason>;
  postingKey: string | null;
  moneyInId: string | null;
  issuedAt: Date | null;
  countsFrom: string | null;
  /** The ledger's own words when it refused, for the room to show. */
  refusal: string | null;
}

/** ENGINE's `crowdpool_deliveries` repo, as this file needs it. Every call is on the caller's transaction. */
export interface DeliveryStore {
  /** The delivery and what it needs, `SELECT ... FOR UPDATE`. Null when there is none. */
  lockForUpdate(conn: PoolConnection, deliveryId: string): Promise<DeliveryFacts | null>;
  recordKey(conn: PoolConnection, deliveryId: string, change: { confirmedBy: string; confirmedAt: Date; receivedOn: string | null } | { secondKeyBy: string }): Promise<void>;
  recordOutcome(conn: PoolConnection, deliveryId: string, outcome: DeliveryOutcome): Promise<void>;
  setPaused(conn: PoolConnection, deliveryId: string, pausedAt: Date | null): Promise<void>;
}

/** The economics lane's `money_in`, once it exists (L3). One function, so switching is one line. */
export interface MoneyInSeam {
  record(
    conn: PoolConnection,
    input: { deliveryId: string; offerId: string; campaignId: string; earmark: string; kind: PartKind; valueMinor: number; units: number | null; holds: Hold[]; countsFrom: string | null; recipientUserId: string | null; signedOffBy: string | null },
  ): Promise<{ moneyInId: string }>;
}

export interface DeliveryDeps {
  pool: Pool;
  store: DeliveryStore;
  /** The campaign's currency and rate, and the legal switch, read on the same transaction. */
  context(conn: PoolConnection, campaignId: string): Promise<Omit<IssueContext, "moneyInBuilt" | "campaignId">>;
  /** Null while `money_in` is unbuilt (K1). */
  moneyIn: MoneyInSeam | null;
  now(): Date;
  /** The village's calendar day, YYYY-MM-DD. */
  today(): string;
}

/** Settle a delivery whose keys are complete, on the caller's transaction. Idempotent: an issued delivery is left as it is. */
async function settleOn(conn: PoolConnection, deps: DeliveryDeps, f: DeliveryFacts): Promise<DeliveryOutcome | null> {
  if (f.issuedAt || f.moneyInId) return null;
  const c = await deps.context(conn, f.campaignId);
  const ctx: IssueContext = { ...c, campaignId: f.campaignId, moneyInBuilt: deps.moneyIn !== null };
  const now = deps.now();
  // The token's scale from the registry, never a guess: an unregistered Earned Equity issues nothing and says why.
  const decimals = tokenDef(EARNED_EQUITY_TOKEN)?.decimals;
  if (decimals === undefined || !Number.isInteger(decimals) || decimals < 0) {
    const owed: DeliveryOutcome = { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: null, holds: ["refused"], postingKey: null, moneyInId: null, issuedAt: null, countsFrom: countsFromOf(f), refusal: "Earned Equity is not registered on this village" };
    await deps.store.recordOutcome(conn, f.id, owed);
    return owed;
  }
  const plan = issuePlan(f, ctx, decimals);
  let outcome: DeliveryOutcome;
  switch (plan.kind) {
    case "nothing":
      outcome = { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: 0, holds: [], postingKey: null, moneyInId: null, issuedAt: now, countsFrom: countsFromOf(f), refusal: null };
      break;
    case "owe":
      outcome = { tokenSlug: plan.token, tokenUnits: plan.units, holds: [...plan.holds, ...plan.reasons], postingKey: null, moneyInId: null, issuedAt: null, countsFrom: plan.countsFrom, refusal: null };
      break;
    case "money-in": {
      const seam = deps.moneyIn as MoneyInSeam;
      const r = await seam.record(conn, {
        deliveryId: f.id, offerId: f.offerId, campaignId: f.campaignId, earmark: plan.earmark, kind: f.kind, valueMinor: f.valueMinor,
        units: plan.units, holds: plan.holds, countsFrom: plan.countsFrom, recipientUserId: f.recipientUserId, signedOffBy: f.secondKeyBy,
      });
      outcome = { tokenSlug: plan.token, tokenUnits: plan.units, holds: plan.holds, postingKey: null, moneyInId: r.moneyInId, issuedAt: plan.holds.length ? null : now, countsFrom: plan.countsFrom, refusal: null };
      break;
    }
    case "post": {
      assertPostable(plan.posting);
      // L9: a refusal rolls back to here, so the confirmation stays and the value waits as owed.
      await conn.query("SAVEPOINT crowdpool_issue"); // module-review-ok: transaction control on the caller's connection, no table read or written
      const r = await postOwedOn(conn, plan.posting);
      if (r.outcome === "posted" || r.outcome === "duplicate") {
        outcome = { tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: plan.posting.units, holds: [], postingKey: plan.posting.idempotencyKey, moneyInId: null, issuedAt: now, countsFrom: countsFromOf(f), refusal: null };
      } else {
        await conn.query("ROLLBACK TO SAVEPOINT crowdpool_issue"); // module-review-ok: transaction control on the caller's connection, no table read or written
        outcome = {
          tokenSlug: EARNED_EQUITY_TOKEN, tokenUnits: plan.posting.units, holds: [r.reason === "not_launched" ? "not-launched" : "refused"], postingKey: null, moneyInId: null,
          issuedAt: null, countsFrom: countsFromOf(f), refusal: r.message,
        };
      }
      break;
    }
  }
  await deps.store.recordOutcome(conn, f.id, outcome);
  return outcome;
}

export type PressResult =
  | { ok: true; complete: boolean; outcome: DeliveryOutcome | null }
  | { ok: false; code: KeyRefusal | "NOT_FOUND" };

async function inTransaction<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T | { rollback: T }>): Promise<T> {
  const conn = await pool.getConnection();
  try {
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
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * A steward presses a key on one delivery: the first key (`confirm`, with the arrival day for cash) or the second.
 * When the press completes the keys the kind needs, the delivery settles in the same transaction: Earned Equity
 * posts once under its key, or the value is recorded as owed with what holds it, or it is handed to `money_in`.
 */
export async function pressDeliveryKey(deps: DeliveryDeps, input: { deliveryId: string; action: KeyAction; by: string; receivedOn?: string | null }): Promise<PressResult> {
  return inTransaction<PressResult>(deps.pool, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    const step = keyStep(f, input.action, input.by, { receivedOn: input.receivedOn ?? null, today: deps.today() });
    if (!step.ok) return { rollback: { ok: false, code: step.code } };
    const now = deps.now();
    let next: DeliveryFacts;
    if (input.action === "confirm") {
      const receivedOn = input.receivedOn ?? null;
      await deps.store.recordKey(conn, f.id, { confirmedBy: input.by, confirmedAt: now, receivedOn });
      next = { ...f, confirmedBy: input.by, confirmedAt: now, receivedOn };
    } else {
      await deps.store.recordKey(conn, f.id, { secondKeyBy: input.by });
      next = { ...f, secondKeyBy: input.by };
    }
    const outcome = step.complete ? await settleOn(conn, deps, next) : null;
    return { ok: true, complete: step.complete, outcome };
  });
}

export type IssueResult = { ok: true; outcome: DeliveryOutcome | null } | { ok: false; code: "NOT_FOUND" | "KEYS_INCOMPLETE" };

/**
 * Issue what a confirmed delivery still owes, on a steward's press: after the village writes its rate, after launch,
 * once the person has an account, or once `money_in` exists. Safe to press any number of times (L1).
 */
export async function issueConfirmedDelivery(deps: DeliveryDeps, deliveryId: string): Promise<IssueResult> {
  return inTransaction<IssueResult>(deps.pool, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    if (!keysComplete(f)) return { rollback: { ok: false, code: "KEYS_INCOMPLETE" } };
    return { ok: true, outcome: await settleOn(conn, deps, f) };
  });
}

/** Pause or resume a delivery's chase (L11). A confirmed delivery has nothing left to chase. */
export type PauseResult = { ok: true } | { ok: false; code: "NOT_FOUND" | "ALREADY_CONFIRMED" };

export async function setDeliveryPaused(deps: DeliveryDeps, input: { deliveryId: string; paused: boolean }): Promise<PauseResult> {
  return inTransaction<PauseResult>(deps.pool, async (conn) => {
    const f = await deps.store.lockForUpdate(conn, input.deliveryId);
    if (!f) return { rollback: { ok: false, code: "NOT_FOUND" } };
    if (f.confirmedAt) return { rollback: { ok: false, code: "ALREADY_CONFIRMED" } };
    await deps.store.setPaused(conn, f.id, input.paused ? deps.now() : null);
    return { ok: true };
  });
}
