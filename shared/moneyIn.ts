/**
 * MONEY IN: THE PURE RULES OF ONE CONTRIBUTION OF CASH OR GOODS.
 *
 * A person brings cash or goods. It is recorded ONCE (one receipt, one record),
 * the person confirms THAT exact record (voice-from-money E1), a sign-off
 * holder who is neither the person nor the recorder signs it off (E2, investor
 * path R2), and only then do equity units issue, under one idempotency key.
 *
 * ONE TOKEN (crowdpool ruling R18, 2026-12-12, Rye: "Invested equity and earned
 * equity both give the same Amora tokens in Amora, right? They should just have
 * this behind the scenes distinction for how they got it."). Every record issues
 * the village's own equity token, `earned-equity` (drizzle 0266), which a
 * village renames in Admin then Tokens. How the units were got is the ledger
 * row's `source`, and nothing else: there is no second equity token.
 *
 *   investor path cash or goods        source `investment`
 *   a co-founder's crowdpool cash      source `crowdpool_cash`
 *   a co-founder's crowdpool goods     source `crowdpool_goods`
 *
 * The crowdpool's two are NOT `investment` on purpose: crowdpooling is for
 * people co-founding the village, and anyone investing takes the investor route
 * (R5, R16, R28). The record says which door the value came through.
 *
 * THE HOLD (R5, R24). Cash given toward a crowdpool campaign issues nothing
 * while the village's legal switch for cash tokens is off. It is recorded on
 * receipt, with the day it arrived, confirmed and signed off like anything
 * else, and then waits `held`. When the switch goes on it issues the units it
 * was recorded with. The hold reads the EARMARK as well as the kind, so cash
 * for a campaign recorded under the investor path's kind is held all the same.
 *
 * Pure: no pool, no clock, no ledger. The server is `server/lib/moneyIn.ts`.
 */
import { canonicalJson } from "./canonicalJson";
import type { TokenRate } from "./crowdpool/model";
import { rateFraction } from "./crowdpool/tokens";
import { CROWDPOOL_CASH_VOICE_SOURCE, INVESTMENT_EQUITY_SOURCE, INVESTMENT_VOICE_SOURCE, voiceForUnits } from "./voiceFromMoney";
import { personKeyOf } from "./crowdpool/checks";

/** The one token a record issues (R18). The server asserts it equals `EARNED_EQUITY` in server/lib/economy.ts. */
export const MONEY_IN_TOKEN = "earned-equity" as const;

export const MONEY_IN_KINDS = ["investment", "contribution"] as const;
export type MoneyInKind = (typeof MONEY_IN_KINDS)[number];

export const MONEY_IN_FORMS = ["cash", "goods"] as const;
export type MoneyInForm = (typeof MONEY_IN_FORMS)[number];

export const MONEY_IN_CHANNELS = ["zeffy", "bank", "cash", "card", "other"] as const;
export type MoneyInChannel = (typeof MONEY_IN_CHANNELS)[number];

/** Ledger source of units a co-founder's crowdpool cash earned. */
export const CROWDPOOL_CASH_SOURCE = "crowdpool_cash" as const;
/** Ledger source of units a co-founder's crowdpool goods earned. */
export const CROWDPOOL_GOODS_SOURCE = "crowdpool_goods" as const;

/**
 * Every source a money-in record issues under. The ledger binds these to the
 * `money-in:` key namespace both ways (server/lib/ledger.ts), so a posting
 * carrying one of them must name a signed-off record, and a posting in the
 * namespace must carry one of them.
 */
export const MONEY_IN_SOURCES: readonly string[] = Object.freeze([
  INVESTMENT_EQUITY_SOURCE,
  CROWDPOOL_CASH_SOURCE,
  CROWDPOOL_GOODS_SOURCE,
]);

/**
 * Ledger source of units a reversed record takes back from the person's FREE
 * units, now or later (coordinator ruling K17). When reversing a record would
 * cut into a lock that record does not back, the reversal takes what is free,
 * the rest stands as the record's `debt_units`, and units that later land above
 * the account's locks pay it down, all under this source. The ledger binds it to
 * the `money-in-repay:` key namespace and to the record's own debt.
 */
export const MONEY_IN_REPAY_SOURCE = "money_in_repay" as const;

/** The ledger source for a record: the door the value came through, then what it was. */
export function moneyInSource(kind: MoneyInKind, form: MoneyInForm): string {
  if (kind === "investment") return INVESTMENT_EQUITY_SOURCE;
  return form === "cash" ? CROWDPOOL_CASH_SOURCE : CROWDPOOL_GOODS_SOURCE;
}

/**
 * The life of a record.
 *
 *   awaiting_holder_yes  recorded; the person has not confirmed it (E1)
 *   awaiting_signoff     the person confirmed it; no sign-off yet (E2)
 *   in_notice            a seven-day member notice runs and a village vote can stop it (investor path R2,
 *                        coordinator ruling K6): the recorder signed it off as the only holder, or nobody
 *                        signed it within seven days
 *   held                 signed off; a hold stands (cash for a campaign while the legal switch is off)
 *   signed_off           signed off and free to issue; the ledger posts only from here
 *   issued               the units posted, once
 *   reversed             the units were taken back through the ledger's `reversal` source
 *   disowned             the person said "not mine"; nothing issued
 *   declined             a sign-off holder refused it; nothing issued
 */
export const MONEY_IN_STATUSES = [
  "awaiting_holder_yes",
  "awaiting_signoff",
  "in_notice",
  "held",
  "signed_off",
  "issued",
  "reversed",
  "disowned",
  "declined",
] as const;
export type MoneyInStatus = (typeof MONEY_IN_STATUSES)[number];

const MOVES: Readonly<Record<MoneyInStatus, readonly MoneyInStatus[]>> = {
  awaiting_holder_yes: ["awaiting_signoff", "disowned"],
  awaiting_signoff: ["in_notice", "held", "signed_off", "declined"],
  // A record that has not issued can always END (adversary finding 5): a bounced transfer is declined or
  // reversed before it ever mints, whatever it was waiting on.
  in_notice: ["held", "signed_off", "declined", "reversed"],
  held: ["signed_off", "disowned", "declined", "reversed"],
  signed_off: ["issued", "held", "declined", "reversed"],
  issued: ["reversed"],
  reversed: [],
  disowned: [],
  declined: [],
};

/** Whether a record may move from one status to another. Every other move is refused. */
export function canMove(from: MoneyInStatus, to: MoneyInStatus): boolean {
  return MOVES[from]?.includes(to) ?? false;
}

/** The statuses a record may END from without ever having issued: nothing to take back from the ledger. */
export const UNISSUED_ENDABLE: readonly MoneyInStatus[] = ["in_notice", "held", "signed_off"];

/** How long the member notice runs before a record in it may go on (investor path R2: seven days). */
export const NOTICE_DAYS = 7;

/** Statuses after which the record no longer backs anything, so its receipt is free again. */
export const ENDED_STATUSES: readonly MoneyInStatus[] = ["reversed", "disowned", "declined"];

export type MoneyInHold = "legal-ruling";

/** Unicode compatibility form, trimmed, inner whitespace collapsed: one spelling for what reads the same. */
function normalText(raw: string): string {
  return String(raw ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
}

/**
 * THE ONE STORED FORM OF AN EARMARK (adversary finding 6). The hold reads the
 * earmark, so every spelling of a campaign must store as one: `Campaign:x`,
 * `CAMPAIGN:x`, `campaign: x`, `campaign :x` and a full-width c all become
 * `campaign:x` (NFKC, then the prefix case-folded and the spaces around the
 * colon dropped). Anything that starts like a campaign but does not parse as
 * `campaign:<id>` is refused, so no near-miss is ever stored as "not a campaign".
 * The id keeps its own case: it is the campaign's id, matched by other lanes.
 */
export function normalizeEarmark(raw: string): { ok: true; earmark: string } | { ok: false } {
  const text = normalText(raw);
  if (!/^campaign/i.test(text)) return { ok: true, earmark: text };
  const m = /^campaign\s*:\s*([A-Za-z0-9][A-Za-z0-9._-]*)$/i.exec(text);
  return m ? { ok: true, earmark: `campaign:${m[1]}` } : { ok: false };
}

/** A campaign earmark, in its stored form (`normalizeEarmark`). Read case-insensitively all the same. */
export function isCampaignEarmark(earmark: string): boolean {
  const n = normalizeEarmark(earmark);
  return n.ok && /^campaign:\S/.test(n.earmark);
}

/**
 * What holds a signed-off record from issuing. Cash for a crowdpool campaign
 * waits on the legal switch (R35), whichever kind it was recorded under: the
 * earmark is read as well, so the hold cannot be stepped around by recording
 * a co-founder's cash as an investment. Goods are never held by it.
 */
export function holdsFor(record: { kind: MoneyInKind; form: MoneyInForm; earmark: string }, ctx: { cashTokensOn: boolean }): MoneyInHold[] {
  const campaignCash = record.form === "cash" && (record.kind === "contribution" || isCampaignEarmark(record.earmark));
  return campaignCash && !ctx.cashTokensOn ? ["legal-ruling"] : [];
}

/** The ledger's `amount` column is a signed INT. One posting can move at most this many units. */
export const MAX_POSTABLE_UNITS = 2147483647;

/**
 * THE RATE A RECORD ISSUES AT, read back from its frozen `rate_snapshot` (the
 * canonical JSON `recordMoneyIn` wrote: tokensPerUnit, currencyDigits,
 * tokenDecimals). The rate is the contract's `TokenRate`: a decimal number read
 * as typed, or an exact `{ numerator, denominator }`, so a village that set 2/3
 * keeps 2/3 and never its sixteen-digit decimal. Its issue, its reversal and the ledger's check all read the
 * rate from here, so all three use the very figure the person confirmed. The
 * units and the carry are the crowdpool contract's (`tokenUnitsFor`,
 * `tokensWithCarry`, `carryRateKey`; coordinator ruling K22): money in keeps no
 * arithmetic of its own. Null for a snapshot that does not parse or names no
 * positive rate.
 */
export interface MoneyInRate {
  tokensPerUnit: TokenRate;
  currencyDigits: number;
  tokenDecimals: number;
}

/** A rate as the contract takes it, cleaned to exactly its own fields, or null when the contract would refuse it. */
export function asTokenRate(written: unknown): TokenRate | null {
  let rate: TokenRate | null = null;
  if (typeof written === "number") rate = written;
  else if (written && typeof written === "object") {
    const { numerator, denominator } = written as Record<string, unknown>;
    if (typeof numerator === "number" && typeof denominator === "number") rate = { numerator, denominator };
  }
  return rate !== null && rateFraction(rate) !== null ? rate : null;
}

export function moneyInRate(rateSnapshot: string): MoneyInRate | null {
  let raw: unknown;
  try {
    raw = JSON.parse(rateSnapshot);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const { tokensPerUnit: written, currencyDigits, tokenDecimals } = raw as Record<string, unknown>;
  const tokensPerUnit = asTokenRate(written);
  if (tokensPerUnit === null) return null;
  if (typeof currencyDigits !== "number" || !Number.isInteger(currencyDigits) || currencyDigits < 0) return null;
  if (typeof tokenDecimals !== "number" || !Number.isInteger(tokenDecimals) || tokenDecimals < 0) return null;
  return { tokensPerUnit, currencyDigits, tokenDecimals };
}

/**
 * The dedupe key: one receipt, on one channel, backs one record (E3, E5). The
 * receipt is folded to one spelling first (adversary lead 2): NFKC, trimmed,
 * inner whitespace collapsed, case-folded. The record keeps the receipt as written.
 */
export function moneyInDedupeKey(channel: MoneyInChannel, receiptRef: string): string {
  return `${channel}:${normalText(receiptRef).toLowerCase()}`;
}

/**
 * The dedupe key of a record that names a crowdpool delivery: ONE DELIVERY, ONE RECORD, on any channel (ADV round 2,
 * A1 and A2). The channel is left out on purpose: a delivery confirmed by bank and pressed again by cash is the same
 * money, and its second record answers the first. Folded like a receipt.
 */
export function moneyInDeliveryKey(deliveryRef: string): string {
  return `delivery:${normalText(deliveryRef).toLowerCase()}`;
}

/** A delivery reference as a record keeps it: NFKC, trimmed, inner whitespace collapsed (its case kept). */
export function normalDeliveryRef(raw: string): string {
  return normalText(raw);
}

/** The facts a second ask for one delivery is compared on: as the record keeps them, and as the ask normalizes them. */
export type DeliveryFacts = {
  kind: string;
  form: string;
  userId: string;
  amountMinor: number;
  currency: string;
  earmark: string;
  receivedOn: string;
  rateSnapshot: string;
};

/**
 * What a second ask for a delivery says differently from its first record, in a fixed order. "rate" names the rate
 * itself: its snapshot, tokens per unit with both digit counts. The units are never compared: they follow from the
 * amount and the rate, so a different amount is named once, as `amountMinor`, and never also as "rate".
 */
export function deliveryDiffers(first: DeliveryFacts, ask: DeliveryFacts): string[] {
  const same: ReadonlyArray<readonly [string, boolean]> = [
    ["kind", first.kind === ask.kind],
    ["form", first.form === ask.form],
    ["userId", first.userId === ask.userId],
    ["amountMinor", first.amountMinor === ask.amountMinor],
    ["currency", first.currency === ask.currency],
    ["earmark", first.earmark === ask.earmark],
    ["receivedOn", first.receivedOn === ask.receivedOn],
    ["rate", first.rateSnapshot === ask.rateSnapshot],
  ];
  return same.filter(([, isSame]) => !isSame).map(([name]) => name);
}

/**
 * The one stored form of a lock reference (`lease:<id>`): NFKC, trimmed,
 * case-folded. Lock and release both store and match this, so a different
 * spelling of the same lease can never strand its lock.
 */
export function canonicalLockRef(raw: string): string {
  return normalText(raw).toLowerCase();
}

export const MAX_DEDUPE_KEY = 160;

/** What a record issues and on what grounds: the fields the person confirms and the fingerprint covers. */
export interface MoneyInIssuingFields {
  id: string;
  kind: MoneyInKind;
  form: MoneyInForm;
  userId: string;
  amountMinor: number;
  currency: string;
  channel: MoneyInChannel;
  receiptRef: string;
  agreementRef: string | null;
  earmark: string;
  commitmentId: string | null;
  /** YYYY-MM-DD, the day the cash or goods arrived (R24). */
  receivedOn: string;
  tokenSlug: string;
  /** The record's own units, floored (the contract's `tokenUnitsFor` at `rateSnapshot`). */
  units: number;
  /**
   * Cash only: the value in the currency the village's Voice is scaled in, when
   * the cash arrived in another one (question X6: the amount the bank actually
   * credited, or the steward's rate that day; never a live rate). Null otherwise.
   */
  voiceBasisMinor: number | null;
  /** Cash only: the currency the basis is in, frozen at recording (K25). Null otherwise. */
  voiceCurrency: string | null;
  rateSnapshot: string;
}

/**
 * The exact text the fingerprint hashes. Canonical JSON, keys sorted, so the
 * server that records and the server that confirms compute the same string.
 * The person's confirm carries the fingerprint they were shown, and a record
 * whose fingerprint differs is not the record they confirmed.
 */
export function fingerprintInput(f: MoneyInIssuingFields): string {
  return canonicalJson({
    agreementRef: f.agreementRef,
    amountMinor: f.amountMinor,
    channel: f.channel,
    commitmentId: f.commitmentId,
    currency: f.currency,
    earmark: f.earmark,
    form: f.form,
    id: f.id,
    kind: f.kind,
    rateSnapshot: f.rateSnapshot,
    receiptRef: f.receiptRef,
    receivedOn: f.receivedOn,
    tokenSlug: f.tokenSlug,
    units: f.units,
    userId: f.userId,
    voiceBasisMinor: f.voiceBasisMinor,
    voiceCurrency: f.voiceCurrency,
  });
}

export function isKind(v: unknown): v is MoneyInKind {
  return typeof v === "string" && (MONEY_IN_KINDS as readonly string[]).includes(v);
}
export function isForm(v: unknown): v is MoneyInForm {
  return typeof v === "string" && (MONEY_IN_FORMS as readonly string[]).includes(v);
}
export function isChannel(v: unknown): v is MoneyInChannel {
  return typeof v === "string" && (MONEY_IN_CHANNELS as readonly string[]).includes(v);
}
export function isStatus(v: unknown): v is MoneyInStatus {
  return typeof v === "string" && (MONEY_IN_STATUSES as readonly string[]).includes(v);
}

// ── Voice for cash (crowdpool ruling R36) ────────────────────────────────────

/**
 * The Voice sources a money-in record mints under: the investor path's
 * `investment_voice` and a co-founder's `crowdpool_cash_voice`. Both are on
 * `MONEY_VOICE_SOURCES`, so the per-source cash cap reads them as cash. The
 * ledger binds them to the `money-in-voice:` key namespace both ways, as it binds
 * the unit sources to `money-in:`.
 */
export const MONEY_IN_VOICE_SOURCES: readonly string[] = Object.freeze([INVESTMENT_VOICE_SOURCE, CROWDPOOL_CASH_VOICE_SOURCE]);

export function moneyInVoiceSource(kind: MoneyInKind): string {
  return kind === "investment" ? INVESTMENT_VOICE_SOURCE : CROWDPOOL_CASH_VOICE_SOURCE;
}

/**
 * Where a record's Voice stands. Only cash earns Voice (R36; goods and other
 * help earn none, S3), and only once its units have issued.
 *
 *   none      not decided yet (goods stay here: they earn none)
 *   zero      decided, and it rounds to nothing (or the village set the dial to 0)
 *   held      worked out and waiting: the person has not signed the membership
 *             agreement (II.18). It issues, at this amount, once they sign
 *   issued    posted, once, under the record's own Voice key
 *   reversed  taken back with the record, or cancelled before it issued
 */
export const MONEY_IN_VOICE_STATUSES = ["none", "zero", "held", "issued", "reversed"] as const;
export type MoneyInVoiceStatus = (typeof MONEY_IN_VOICE_STATUSES)[number];

/**
 * The Voice one cash record earns, in Voice's minor units: its value in whole
 * units of the Voice scale's currency, times the model's `voicePerUnit`, at
 * `cashPct` percent of it, floored at Voice's own decimals (`voiceForUnits`,
 * the same arithmetic work Voice uses). 0 for anything that earns nothing.
 */
/**
 * X6'S BOUND (coordinator, 2026-12-12, from ADV's #2500 finding: EUR 0.01 named
 * as $9,999,999,999 issued 999,999,999.90 Voice). Cash in a currency other than
 * the village's Voice currency names its value in that currency, and the rate
 * that value implies must sit within X6_BAND_PCT of the reference rate: the
 * latest one dated ON OR BEFORE the day the cash arrived and no more than
 * X6_WINDOW_DAYS before it. A rate after that day, or older, is never used, and
 * with none the record is refused. So the Voice is always proportional to the
 * cash's own amount at a checked rate; no basis can multiply it.
 */
export const X6_BAND_PCT = 10;
export const X6_WINDOW_DAYS = 7;

/** Whether a named value sits within the band of the reference rate, and how far it is. */
export function x6Verdict(input: {
  amountMinor: number;
  cashDigits: number;
  basisMinor: number;
  voiceDigits: number;
  /** Voice-currency units per one cash-currency unit. */
  referenceRate: number;
}): { ok: boolean; impliedRate: number; deviationPct: number } {
  const amount = input.amountMinor / 10 ** input.cashDigits;
  const basis = input.basisMinor / 10 ** input.voiceDigits;
  const impliedRate = amount > 0 ? basis / amount : Number.POSITIVE_INFINITY;
  const deviationPct = input.referenceRate > 0 ? (impliedRate / input.referenceRate - 1) * 100 : Number.POSITIVE_INFINITY;
  const ok =
    Number.isSafeInteger(input.basisMinor) && input.basisMinor > 0 && Number.isFinite(deviationPct) && Math.abs(deviationPct) <= X6_BAND_PCT;
  return { ok, impliedRate, deviationPct };
}

/**
 * THE PRICE A CASH RECORD'S VOICE IS FROZEN AT (K25, option c): the saved
 * model's voicePerUnit and the cash percent at the moment it was recorded, read
 * back from the record. Null when no model was saved then (its Voice waits for
 * the first model in its own currency) or the stored text does not parse.
 */
export interface FrozenVoicePrice {
  voicePerUnit: number;
  cashPct: number;
  modelVersion: number;
}

export function frozenVoicePrice(stored: string | null): FrozenVoicePrice | null {
  if (!stored) return null;
  try {
    const p = JSON.parse(stored) as Record<string, unknown>;
    const { voicePerUnit, cashPct, modelVersion } = p;
    if (typeof voicePerUnit !== "number" || !Number.isFinite(voicePerUnit) || voicePerUnit < 0) return null;
    if (typeof cashPct !== "number" || !Number.isFinite(cashPct) || cashPct < 0) return null;
    if (typeof modelVersion !== "number" || !Number.isInteger(modelVersion) || modelVersion < 1) return null;
    return { voicePerUnit, cashPct, modelVersion };
  } catch {
    return null;
  }
}

export function cashVoiceMinor(basisMinor: number, currencyDigits: number, voicePerUnit: number, cashPct: number, voiceDecimals: number): number {
  if (!Number.isSafeInteger(basisMinor) || basisMinor <= 0) return 0;
  const voice = voiceForUnits(basisMinor / 10 ** currencyDigits, voicePerUnit, cashPct);
  return Math.round(voice * 10 ** voiceDecimals);
}

/**
 * ONE PERSON, BY K26'S KEY. The keys of a person's addresses (the contract's
 * `personKeyOf`: NFKC, case-folded, a +tag off the local part, the domain in its
 * ASCII form), for "is this record the steward's own" and "is the second key
 * another person". Two presses are the same person when they come from the same
 * account OR any of their addresses names the same person.
 */
export function personKeysOf(addresses: readonly (string | null | undefined)[]): string[] {
  return Array.from(new Set(addresses.map((a) => personKeyOf(a)).filter((k): k is string => k !== null)));
}

export function samePerson(a: { id: string; keys: readonly string[] }, b: { id: string; keys: readonly string[] }): boolean {
  if (a.id !== "" && a.id === b.id) return true;
  const theirs = new Set(a.keys);
  return b.keys.some((k) => theirs.has(k));
}
