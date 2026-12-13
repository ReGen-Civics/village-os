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
import { INVESTMENT_EQUITY_SOURCE } from "./voiceFromMoney";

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

/** A record's exact units are kept in millionths of a unit, so a remainder can carry (adversary finding 1). */
export const MICRO = 1_000_000;

/** A positive finite number as an exact decimal ratio (`0.002` is 2/1000), or null. */
function ratio(n: number): { num: bigint; den: bigint } | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  let text = String(n);
  if (/e/i.test(text)) text = n.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
  const m = /^(\d*)(?:\.(\d+))?$/.exec(text);
  if (!m) return null;
  const frac = m[2] ?? "";
  return { num: BigInt((m[1] || "0") + frac), den: BigInt("1" + "0".repeat(frac.length)) };
}

/**
 * A record's EXACT units, in millionths of a token unit: `tokensPerUnit` tokens
 * per one whole unit of the currency, at the token's own scale. Integer
 * arithmetic throughout (BigInt), so a large receipt loses nothing to floating
 * point. Null when the rate is blank or not positive (R13). The only rounding is
 * below a millionth of a unit.
 */
export function moneyInUnitsMicro(valueMinor: number, currencyDigits: number, tokensPerUnit: number | null, tokenDecimals: number): number | null {
  if (tokensPerUnit === null) return null;
  const r = ratio(tokensPerUnit);
  if (!r) return null;
  if (!Number.isInteger(currencyDigits) || currencyDigits < 0 || !Number.isInteger(tokenDecimals) || tokenDecimals < 0) return null;
  if (!Number.isSafeInteger(valueMinor) || valueMinor <= 0) return 0;
  const ten = (k: number) => BigInt("1" + "0".repeat(k));
  const micro = (BigInt(valueMinor) * r.num * ten(tokenDecimals) * BigInt(MICRO)) / (r.den * ten(currencyDigits));
  return micro > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(micro);
}

/** Whole units for a value, floored: what one record alone would issue with nothing carried. */
export function moneyInUnits(valueMinor: number, currencyDigits: number, tokensPerUnit: number | null, tokenDecimals: number): number | null {
  const micro = moneyInUnitsMicro(valueMinor, currencyDigits, tokensPerUnit, tokenDecimals);
  return micro === null ? null : Math.floor(micro / MICRO);
}

/**
 * THE CARRY STEP (adversary finding 1): a record's exact units plus what the same
 * person carries in that token, floored to whole units, and the remainder
 * carried on. Nothing is lost and nothing issues twice: over any run of records,
 * units issued plus the carry equals the exact units of the records standing.
 * A carry may be negative after a reversal (a fraction the person was given and
 * then lost); it is paid down from the next record before anything issues.
 */
export function issueWithCarry(unitsMicro: number, carryInMicro: number): { issued: number; carryOutMicro: number } {
  const total = unitsMicro + carryInMicro;
  const issued = total > 0 ? Math.floor(total / MICRO) : 0;
  return { issued, carryOutMicro: total - issued * MICRO };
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
  units: number;
  /** The exact units in millionths (`MICRO`): what the carry works from. */
  unitsMicro: number;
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
    unitsMicro: f.unitsMicro,
    userId: f.userId,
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
