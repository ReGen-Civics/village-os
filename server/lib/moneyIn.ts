/**
 * MONEY IN: CASH AND GOODS, RECORDED ONCE, CONFIRMED, SIGNED OFF, THEN ISSUED.
 *
 * The seam the crowdpool's delivery code (lane FLOW) and the investor path
 * call. The pure rules are `shared/moneyIn.ts`; the ledger's own law about an
 * issuing posting is `moneyInRefusal` in server/lib/ledger.ts, which checks
 * everything below a second time, under the locks, so this file is the
 * convenient door and never the only one standing.
 *
 *   recordMoneyIn       a recorder writes what arrived: once per receipt.
 *                       Waits `awaiting_holder_yes`.
 *   confirmMoneyIn      the person confirms THAT record, by its fingerprint (E1).
 *   disownMoneyIn       the person says "not mine": it ends, nothing issued.
 *   signOffMoneyIn      a sign-off holder who is neither the person nor (while
 *                       another holder exists) the recorder signs it off (E2).
 *                       Then it is `held` (crowdpool cash while the legal switch
 *                       is off, R5) or `signed_off`, and issues at once.
 *   declineMoneyIn      a sign-off holder refuses it: it ends, nothing issued.
 *   issueMoneyIn        posts the record's units, once, under its own key.
 *   issuePendingMoneyIn releases what no hold holds any more and issues it, in
 *                       the order things arrived. Call it when the cash switch
 *                       turns on, or from a job.
 *   reverseMoneyIn      takes back exactly what an issued record issued,
 *                       through the ledger's `reversal` source.
 *   equityProvenance    how each member's units were got, by source (R18's
 *                       "behind the scenes distinction").
 *
 * ONE TOKEN (R18). Every record issues `earned-equity`, the village's own
 * equity token, out of its faucet `sys:equity-mint`, never the `equity` Hypha
 * mirror (which `validateLeg` refuses to move). The door the value came through
 * is the ledger row's source: `investment`, `crowdpool_cash`, `crowdpool_goods`.
 *
 * VOICE IS NOT ISSUED HERE, and that is a stop, not an oversight. Constitution
 * II.18 as amended 2026-11-09: only a member who has signed the membership
 * agreement earns Voice, and the signing gate that every Voice mint must ask
 * first (`hasSignedMembership`, voice-from-money US10, injected through `setMembershipSignedCheck`) is not built. Minting
 * investment Voice without it would break the article, so the units issue and
 * the Voice waits for that slice.
 *
 * WHO SIGNS OFF. The investor path's sign-off roles (`investor.signoff_roles`,
 * its R2) are not built either. The caller passes the live holders of the
 * power the village gives its finance role, the way `cashKeyHolders` is wired
 * in server/index.ts (`() => liveHoldersOf("cash.pay")`); the rule about who
 * among them may sign is `signoffVerdict` (shared/investorPath.ts).
 */
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import { canonicalJson } from "../../shared/canonicalJson";
import { signoffRoute, signoffVerdict } from "../../shared/investorPath";
import {
  ENDED_STATUSES,
  MAX_DEDUPE_KEY,
  MAX_POSTABLE_UNITS,
  MONEY_IN_TOKEN,
  NOTICE_DAYS,
  UNISSUED_ENDABLE,
  cashVoiceMinor,
  fingerprintInput,
  holdsFor,
  isCampaignEarmark,
  isChannel,
  isForm,
  isKind,
  isStatus,
  moneyInDedupeKey,
  X6_BAND_PCT,
  X6_WINDOW_DAYS,
  moneyInDeliveryKey,
  deliveryDiffers,
  normalDeliveryRef,
  asTokenRate,
  frozenVoicePrice,
  x6Verdict,
  moneyInRate,
  moneyInSource,
  moneyInVoiceSource,
  normalizeEarmark,
  type MoneyInVoiceStatus,
  samePerson,
  type MoneyInChannel,
  type MoneyInForm,
  type MoneyInHold,
  type MoneyInKind,
  type MoneyInRate,
  type MoneyInStatus,
} from "../../shared/moneyIn";
import { carryRateKey, tokenUnitsFor, tokensWithCarry, type CarryState } from "../../shared/crowdpool/tokens";
import type { TokenRate } from "../../shared/crowdpool/model";
// The contract's own copy (v1.2.11, K31): money code never reaches the seat settings model, even through one function.
import { minorDigits } from "../../shared/crowdpool/digits";
import { lostConcurrencyRace } from "../db/concurrency";
import {
  declinedMoneyInRowsAmong,
  disownedMoneyInRowsAmong,
  heldMoneyInByEarmark,
  insertMoneyIn,
  issuedMoneyInRowsAmong,
  lockedCarry,
  issuedIdsWithVoiceStatus,
  moveMoneyInVoice,
  lockedMoneyInRowById,
  moneyInIdsInStatus,
  moneyInRowByDedupeKey,
  moneyInRowById,
  moneyInRowsForUser,
  moneyInIdsWithDebt,
  moveMoneyIn,
  referenceRateOn,
  restateVoiceBasisRow,
  reversedMoneyInRowsAmong,
  setWriteOffFirstKey,
  setRestateFirstKey,
  writeOffMoneyInDebtRow,
  setCarry,
  setMoneyInDebt,
  type CarryKey,
  type MoneyInRow,
  carryRowsAt,
  deleteEmptyCarry,
  deleteNeverIssuedMoneyIn,
  lockedMoneyInRowsByIds,
  moneyInIdsByEarmark,
} from "../repos/moneyIn";
import {
  backingRecordsOfLocks,
  deleteLockBackingOfRecords,
  deleteReleasedUnitLocks,
  lockBackingOfRecords,
  lockedUnitsBackedBy,
  lockedUnitsNow,
  locksReleasedBy,
  releaseActiveLocksOfAccount,
  releaseLocksByIds,
} from "../repos/unitLocks";
import { ledgerKeysAmong } from "../repos/tokenLedger";
import { clawbacksToFaucet, mintedBySource, sourcesOfKeys } from "../repos/voiceLedger";
import { cashTokensOn } from "./cashSwitch";
import { EARNED_EQUITY, EQUITY_MINT, VILLAGE_VOICE, VOICE_MINT, decimalsFor, faucetFor, keyTooLong, keys, reverse, villageId } from "./economy";
import { currentModel } from "./valuationStore";
import { readConfigDocument } from "../repos/appConfigDocs";
import { FX_BASE } from "../../shared/money";
import type { ValuationModel } from "../../shared/valuation";
import { numberVar } from "./variables";
import { CASH_VOICE_PCT_DEFAULT } from "../../shared/voiceFromMoney";
import { balanceOf, ensureMemberAccount, lockLedgerAccounts, memberAccount, originalKeyOf, postTransferOn, tokenDef } from "./ledger";
import { MONEY_IN_REPAY_SOURCE } from "../../shared/moneyIn";

export { CASH_TOKENS_DIAL, cashTokensOn } from "./cashSwitch";

/**
 * WHAT A LEASE'S OWNER IS TOLD WHEN A REVERSAL TAKES ITS LOCKED UNITS (coordinator
 * ruling K6; adversary finding 7). The ledger releases the locks a backing
 * record's reversal cut into, in the reversal's own transaction; money in then
 * calls this, once per released lock, so the lease is marked short and its
 * stewards hear of it, never silently. The crowdpool's lot code registers its
 * `markLeaseShort` here at boot; a call twice for one reversal must be a no-op on
 * its side (`reversalRef` is the dedupe). With nothing registered, the released
 * lock is still on record (`locksReleasedBy`).
 */
export type LeaseShortListener = (pool: Pool, event: { lockRef: string; reversalRef: string; reason: string }) => Promise<unknown>;
let leaseShortListener: LeaseShortListener | null = null;

export function setLeaseShortListener(listener: LeaseShortListener | null): void {
  leaseShortListener = listener;
}

/**
 * HAS THIS PERSON SIGNED THE MEMBERSHIP AGREEMENT (constitution II.18: only they earn Voice)? Asked before any cash
 * Voice issues. INJECTED (K31): money code imports no governance module, and the real answer
 * (`hasSignedMembership`, server/lib/membershipSigned.ts) reaches the alignment and seat modules, which no
 * value-moving module may reach (shared/seatSettings.boundary.test.ts). server/index.ts wires it at boot. With nothing
 * wired, nobody counts as signed: the Voice waits `held` and issues once the gate is wired and says yes, never before.
 */
export type MembershipSignedCheck = (pool: Pool, userId: string, now: Date) => Promise<boolean>;
const NOBODY_SIGNED: MembershipSignedCheck = async () => false;
let membershipSigned: MembershipSignedCheck = NOBODY_SIGNED;

export function setMembershipSignedCheck(check: MembershipSignedCheck | null): void {
  membershipSigned = check ?? NOBODY_SIGNED;
}

/**
 * WHAT THE CROWDPOOL HEARS WHEN A RECORD ISSUES (K30; ADV, integration head 294136d9). Called after ANY issue
 * commits: the issue press, the second key (`signOffMoneyIn`) and the hourly `issuePendingMoneyIn`, which all
 * issue through `issueMoneyIn`. FLOW registers one at boot to stamp its delivery's `issued_at` and run the lease
 * step. It runs with the issue's connection already released, so it may use the pool freely. It is also called
 * when `issueMoneyIn` finds the record already issued (`duplicate: true`), so the listener must be idempotent.
 * That second call is no healing path: no route issues a record twice to reach it. A delivery an earlier call
 * missed (a throw, a crash between the commit and the listener) is healed by FLOW's daily sweep, which reads
 * money_in. Whatever the listener throws is logged and never undoes the issue, and never turns its answer into a
 * refusal.
 */
export type MoneyInIssuedListener = (
  pool: Pool,
  event: { recordId: string; userId: string; issuedUnits: number | null; issuedAt: string | null; duplicate: boolean; record: MoneyInRecord },
) => Promise<unknown>;
let issuedListener: MoneyInIssuedListener | null = null;

export function setMoneyInIssuedListener(listener: MoneyInIssuedListener | null): void {
  issuedListener = listener;
}

/**
 * K46 c (the coordinator, 14 Dec 2026, under Rye's R53): a campaign marked TEST never issues units, equity or Voice and
 * never posts to any ledger, whatever the valuation model or the cash switch say. FLOW refuses its second key; money_in
 * refuses its own doors too, because its hourly job, a member notice that ran out and the cash switch can each move a
 * record to issue with nobody's press. Whether a campaign is TEST is ENGINE's mark, read fresh on the pool or
 * connection it is handed (`readTestMark`, server/repos/crowdpool.ts; the contract's `isTestCampaign` reads the same mark
 * off a campaign's settings), so it is handed in at composition:
 * `setTestCampaignCheck((db, campaignId) => readTestMark(db, campaignId))`. Until it is, no campaign reads as TEST.
 */
export type TestCampaignCheck = (db: Pool | PoolConnection, campaignId: string) => Promise<boolean>;
let testCampaignCheck: TestCampaignCheck | null = null;

export function setTestCampaignCheck(check: TestCampaignCheck | null): void {
  testCampaignCheck = check;
}

/** Whether a record's campaign is marked TEST (K46 c). A record with no campaign earmark never is. */
async function inTestCampaign(db: Pool | PoolConnection, earmark: string): Promise<boolean> {
  if (!testCampaignCheck || !isCampaignEarmark(earmark)) return false;
  return testCampaignCheck(db, earmark.slice("campaign:".length));
}

/** Tell the registered listener a record issued. Never throws: the issue stands whatever the listener does. */
async function tellIssued(pool: Pool, record: MoneyInRecord, duplicate: boolean): Promise<void> {
  if (!issuedListener || record.status !== "issued") return;
  try {
    await issuedListener(pool, { recordId: record.id, userId: record.userId, issuedUnits: record.issuedUnits, issuedAt: record.issuedAt, duplicate, record });
  } catch (err) {
    console.error(`[money-in] the issued listener failed for ${record.id}; the issue stands:`, err);
  }
}

export type MoneyInRefusalCode =
  | "invalid"
  | "rate_unset"
  | "too_large"
  | "duplicate_receipt"
  | "not_found"
  | "not_yours"
  | "not_the_record"
  | "wrong_state"
  | "signoff_self"
  | "signoff_not_role"
  | "signoff_recorder"
  | "held"
  | "ledger_refused"
  | "writeoff_needs_two"
  | "currency_unset"
  | "needs_two_stewards"
  /** The issue lost more database races than it retries (ADV round 3, F3). Nothing issued; press again. */
  | "busy"
  /** The record's campaign is marked TEST (K46 c): it never signs off or issues. */
  | "test_campaign";

export type MoneyInRefusal = { ok: false; code: MoneyInRefusalCode; error: string };

/** What a reader sees of a record. Amounts in minor units; `units` in the token's minor units. */
export interface MoneyInRecord {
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
  receivedOn: string;
  tokenSlug: string;
  /** The record's own units, floored (the contract's `tokenUnitsFor`): what it shows and the person confirms. */
  units: number;
  /** What actually posted when it issued: the contract's carry at this record's rate (K22). Null before issue. */
  issuedUnits: number | null;
  /**
   * What a reversed record still owes back (K17): its reversal could take only the
   * person's free units, so the rest stands here and later units above the
   * account's locks pay it down. 0 for every other record. The person reads it on
   * their own records; a steward reads every one through `moneyInDebts`.
   */
  debtUnits: number;
  /** A debt two stewards wrote off with a note (K24): how many units, who (both), why, and when. */
  writtenOffUnits: number;
  writtenOffBy: string[];
  writtenOffNote: string | null;
  writtenOffAt: string | null;
  /** Cash only: its value in the village's Voice currency, frozen at recording (X6, K25). */
  voiceBasisMinor: number | null;
  /** Cash only: the village's Voice currency when it was recorded (K25). */
  voiceCurrency: string | null;
  /** Whether its Voice price (the model's voicePerUnit and the cash percent) was frozen at recording (K25). */
  voicePriceFrozen: boolean;
  /** A basis two stewards restated in the model's currency (K25), when its first model counted in another. */
  voiceRestatedBasisMinor: number | null;
  voiceRestatedCurrency: string | null;
  voiceRestatedBy: string[];
  voiceRestatedAt: string | null;
  /** A restatement waiting for its second steward (K25): who pressed first, at what value, and when. */
  restateFirstBy: string | null;
  restateFirstBasisMinor: number | null;
  restateFirstAt: string | null;
  /** Where its Voice stands (R36): none, zero, held (unsigned, II.18), issued or reversed. */
  voiceStatus: MoneyInVoiceStatus;
  /** The Voice it earned, in Voice's minor units, once worked out. */
  voiceMinor: number | null;
  voicePostingKey: string;
  /** A write-off waiting for its second steward (K24): who pressed first, and when. */
  writeOffFirstBy: string | null;
  writeOffFirstAt: string | null;
  /** The ledger source the units issue under: the door the value came through. */
  source: string;
  status: MoneyInStatus;
  /** What the person confirms (E1). */
  fingerprint: string;
  recordedBy: string;
  recordedAt: string;
  confirmedAt: string | null;
  signedBy: string | null;
  signedAt: string | null;
  postingKey: string;
  /** When a record in its member notice may go on; null when no notice runs. */
  noticeEndsAt: string | null;
  issuedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
}

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

function toRecord(r: MoneyInRow): MoneyInRecord {
  const kind = r.kind as MoneyInKind;
  const form = r.form as MoneyInForm;
  return {
    id: r.id,
    kind,
    form,
    userId: r.userId,
    amountMinor: r.amountMinor,
    currency: r.currency,
    channel: r.channel as MoneyInChannel,
    receiptRef: r.receiptRef,
    agreementRef: r.agreementRef,
    earmark: r.earmark,
    commitmentId: r.commitmentId,
    receivedOn: r.receivedOn,
    tokenSlug: r.tokenSlug,
    units: r.units,
    issuedUnits: r.issuedUnits,
    debtUnits: r.debtUnits,
    writtenOffUnits: r.writtenOffUnits,
    writtenOffBy: r.writtenOffBy ? r.writtenOffBy.split(",") : [],
    writtenOffNote: r.writtenOffNote,
    writtenOffAt: iso(r.writtenOffAt),
    voiceBasisMinor: r.voiceBasisMinor,
    voiceCurrency: r.voiceCurrency,
    voicePriceFrozen: frozenVoicePrice(r.voicePrice) !== null,
    voiceRestatedBasisMinor: r.voiceRestatedBasisMinor,
    voiceRestatedCurrency: r.voiceRestatedCurrency,
    voiceRestatedBy: r.voiceRestatedBy ? r.voiceRestatedBy.split(",") : [],
    voiceRestatedAt: iso(r.voiceRestatedAt),
    restateFirstBy: r.restateFirstBy,
    restateFirstBasisMinor: r.restateFirstBasisMinor,
    restateFirstAt: iso(r.restateFirstAt),
    voiceStatus: r.voiceStatus as MoneyInVoiceStatus,
    voiceMinor: r.voiceMinor,
    voicePostingKey: r.voicePostingKey,
    writeOffFirstBy: r.writeOffFirstBy,
    writeOffFirstAt: iso(r.writeOffFirstAt),
    source: isKind(kind) && isForm(form) ? moneyInSource(kind, form) : "",
    status: (isStatus(r.status) ? r.status : "awaiting_holder_yes") as MoneyInStatus,
    fingerprint: r.fingerprint,
    recordedBy: r.recordedBy,
    recordedAt: r.recordedAt.toISOString(),
    confirmedAt: iso(r.confirmedAt),
    signedBy: r.signedBy,
    signedAt: iso(r.signedAt),
    postingKey: r.postingKey,
    noticeEndsAt: iso(r.noticeEndsAt),
    issuedAt: iso(r.issuedAt),
    endedAt: iso(r.endedAt),
    endReason: r.endReason,
  };
}

const refuse = (code: MoneyInRefusalCode, error: string): MoneyInRefusal => ({ ok: false, code, error });

/** The longest carry key `money_in_carry.rate_key` holds. */
const MAX_RATE_KEY = 80;

/**
 * Which carry a record moves (coordinator rulings K22, K23): its person, token,
 * currency, exact rate (read back from its frozen rate snapshot) and campaign
 * (the id in its stored `campaign:<id>` earmark, "" outside a campaign), so a
 * campaign's carry here is FLOW's carry for that campaign, one to one. Null when
 * the snapshot names no usable rate, which `recordMoneyIn` never writes.
 */
function carryOf(r: MoneyInRow): { key: CarryKey; rate: MoneyInRate } | null {
  const rate = moneyInRate(r.rateSnapshot);
  const rateKey = rate ? carryRateKey(rate.tokensPerUnit) : null;
  if (!rate || rateKey === null) return null;
  const campaignId = isCampaignEarmark(r.earmark) ? r.earmark.slice("campaign:".length) : "";
  return { rate, key: { userId: r.userId, tokenSlug: r.tokenSlug, currency: r.currency, rateKey, campaignId } };
}

/** A reversed record no longer counts at its rate: its value and its units come back off the carry. */
const carryWithout = (c: CarryState, paidMinor: number, issuedUnits: number): CarryState => ({
  paidMinor: Math.max(0, c.paidMinor - paidMinor),
  issuedUnits: Math.max(0, c.issuedUnits - issuedUnits),
});

const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/** The fingerprint a row's own fields give. A stored fingerprint that differs means the row moved under it. */
function fingerprintOf(r: MoneyInRow): string {
  return sha256(
    fingerprintInput({
      id: r.id,
      kind: r.kind as MoneyInKind,
      form: r.form as MoneyInForm,
      userId: r.userId,
      amountMinor: r.amountMinor,
      currency: r.currency,
      channel: r.channel as MoneyInChannel,
      receiptRef: r.receiptRef,
      agreementRef: r.agreementRef,
      earmark: r.earmark,
      commitmentId: r.commitmentId,
      receivedOn: r.receivedOn,
      tokenSlug: r.tokenSlug,
      units: r.units,
      voiceBasisMinor: r.voiceBasisMinor,
      voiceCurrency: r.voiceCurrency,
      rateSnapshot: r.rateSnapshot,
    }),
  );
}

function intact(r: MoneyInRow): MoneyInRefusal | null {
  return fingerprintOf(r) === r.fingerprint
    ? null
    : refuse("not_the_record", `money-in record ${r.id} no longer matches the fingerprint it was recorded with, so nobody can confirm or sign what it now says`);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validDay(day: string, now: Date): boolean {
  if (!DAY.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) return false;
  // A day in the future cannot be the day something arrived. One day of slack for the village's own timezone.
  return d.getTime() <= now.getTime() + 86_400_000;
}

// ── Record ──────────────────────────────────────────────────────────────────

export interface RecordMoneyInInput {
  /** `investment` (the investor path) or `contribution` (a crowdpool campaign: needs a `campaign:<id>` earmark). */
  kind: MoneyInKind;
  form: MoneyInForm;
  /** The person who brought it. They confirm the record; the units are theirs. */
  userId: string;
  /** The value, in the currency's minor units: cash received, or the agreed value of goods. */
  amountMinor: number;
  currency: string;
  /** Goods are channel `other` with the valuation or handover receipt as `receiptRef` (E3). */
  channel: MoneyInChannel;
  /** The receipt: one receipt on one channel backs one record. */
  receiptRef: string;
  agreementRef?: string | null;
  earmark?: string;
  commitmentId?: string | null;
  /**
   * The crowdpool delivery this record stands behind (FLOW passes the delivery's id). When given, ONE DELIVERY BACKS ONE
   * RECORD on any channel (ADV round 2, A1 and A2): a second ask for it, on any channel or receipt, ALWAYS answers the
   * first record as a duplicate, never a refusal, naming in `differs` any fact it asked with that the record does not
   * carry. A refusal would strand a delivery whose first ask committed here and crashed before it kept the record's id.
   * Held by the table's own UNIQUE dedupe key (`delivery:<id>`), so no schema change. Up to 100 characters.
   */
  deliveryRef?: string | null;
  /** YYYY-MM-DD: the day it arrived. Cash is counted from it (R24). */
  receivedOn: string;
  /**
   * Tokens per one whole unit of the currency: the campaign's rate (R13), or 1
   * for the investor path's face value. The contract's `TokenRate`: a decimal
   * number read as typed, or an exact `{ numerator, denominator }` (pass the
   * fraction for a repeating rate: $3.00 at 2/3 is 1 unit as the number and 2 as
   * the fraction). Blank refuses: nothing is recorded until the village writes a rate.
   */
  tokensPerUnit: TokenRate | null;
  /**
   * Cash in a currency other than the one the village's Voice is scaled in: the
   * value in that currency's minor units, the amount the bank actually credited or
   * the steward's rate on the day it arrived (question X6; never a live rate).
   * Required for such cash, ignored otherwise.
   */
  voiceBasisMinor?: number | null;
  recordedBy: string;
  now?: Date;
}

export type RecordOutcome =
  | {
      ok: true;
      duplicate: boolean;
      record: MoneyInRecord;
      /** A delivery asked again with other facts: which ones. The record answered is the first, unchanged. */
      differs?: string[];
    }
  | MoneyInRefusal;

/**
 * Record one contribution. Idempotent on its receipt: recording the same
 * receipt again with the same facts returns the first record as a duplicate,
 * and with different facts is refused.
 */
export async function recordMoneyIn(pool: Pool, input: RecordMoneyInInput): Promise<RecordOutcome> {
  const now = input.now ?? new Date();
  const userId = String(input.userId ?? "").trim();
  const recordedBy = String(input.recordedBy ?? "").trim();
  const receiptRef = String(input.receiptRef ?? "").trim();
  const earmarked = normalizeEarmark(String(input.earmark ?? ""));
  if (!earmarked.ok) return refuse("invalid", "an earmark that starts like a campaign is written campaign:<id>");
  const earmark = earmarked.earmark;
  const currency = String(input.currency ?? "").trim().toUpperCase();
  const amountMinor = Number(input.amountMinor);

  if (!isKind(input.kind)) return refuse("invalid", "a money-in record is an investment or a contribution");
  if (!isForm(input.form)) return refuse("invalid", "a money-in record is cash or goods");
  if (!isChannel(input.channel)) return refuse("invalid", "the channel is zeffy, bank, cash, card or other");
  if (input.form === "goods" && input.channel !== "other") {
    return refuse("invalid", "goods are recorded on channel other, with their valuation or handover receipt");
  }
  if (input.form === "cash" && input.channel === "other") {
    return refuse("invalid", "cash is recorded on the channel it arrived by");
  }
  if (input.kind === "contribution" && !isCampaignEarmark(earmark)) {
    return refuse("invalid", "a crowdpool contribution names its campaign as campaign:<id>");
  }
  if (userId === "" || userId.length > 64) return refuse("invalid", "a money-in record names the person who brought it");
  if (recordedBy === "" || recordedBy.length > 64) return refuse("invalid", "a money-in record names who recorded it");
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return refuse("invalid", "the amount is a positive whole number of minor units");
  if (!/^[A-Z]{3}$/.test(currency)) return refuse("invalid", "the currency is a three-letter code");
  if (receiptRef === "" || receiptRef.length > 120) return refuse("invalid", "a money-in record carries its receipt (up to 120 characters)");
  if (earmark.length > 128) return refuse("invalid", "the earmark is up to 128 characters");
  const deliveryRef = input.deliveryRef == null ? null : normalDeliveryRef(String(input.deliveryRef));
  if (deliveryRef !== null && (deliveryRef === "" || deliveryRef.length > 100)) return refuse("invalid", "a delivery reference is 1 to 100 characters");
  if (!validDay(String(input.receivedOn ?? ""), now)) return refuse("invalid", "the day it arrived is a real date, YYYY-MM-DD, and not in the future");

  const def = tokenDef(MONEY_IN_TOKEN);
  if (MONEY_IN_TOKEN !== EARNED_EQUITY || !def || def.governance !== "platform" || def.kind !== "equity") {
    return refuse("invalid", "the village's equity token is not registered here, so nothing can be recorded against it");
  }
  const currencyDigits = minorDigits(currency);
  const tokenDecimals = decimalsFor(MONEY_IN_TOKEN);
  // Frozen clean: exactly the rate's own fields, so the snapshot and the carry key never carry anything else.
  const rate = asTokenRate(input.tokensPerUnit);
  if (rate === null) {
    return refuse("rate_unset", "the village has not written how many tokens a unit of value earns, so nothing is recorded yet");
  }
  const rateKey = carryRateKey(rate);
  if (rateKey === null || rateKey.length > MAX_RATE_KEY) {
    return refuse("invalid", "the rate has more digits than one record can carry exactly; write it with fewer decimal places");
  }
  // Less than a whole unit is fine: its value waits in the carry for the person's next record at this rate (K22).
  const units = tokenUnitsFor(amountMinor, currencyDigits, rate, tokenDecimals);
  if (typeof units !== "number" || !Number.isSafeInteger(units)) return refuse("too_large", "this amount is too large to keep exactly in one record; record it as more than one receipt");
  // A carry can add at most one unit at issue, and one posting moves at most MAX_POSTABLE_UNITS.
  if (units >= MAX_POSTABLE_UNITS - 1) return refuse("too_large", "one record can issue at most 2,147,483,645 units; record it as more than one receipt");

  // A record that names a delivery is keyed by the delivery alone: one delivery, one record, on any channel.
  const dedupeKey = deliveryRef !== null ? moneyInDeliveryKey(deliveryRef) : moneyInDedupeKey(input.channel, receiptRef);
  if (dedupeKey.length > MAX_DEDUPE_KEY) return refuse("invalid", "the receipt is too long for this channel");

  // K25 and X6: cash freezes the village's Voice currency, its value in it (checked against the day's reference rate
  // when it came in another), and, when a model is saved, the price its Voice will be worked out at.
  let voiceBasisMinor: number | null = null;
  let voiceCurrency: string | null = null;
  let voicePrice: string | null = null;
  let voiceRef: string | null = null;
  if (input.form === "cash") {
    const scale = await villageVoiceScale(pool);
    if (!scale) {
      return refuse("currency_unset", CASH_CURRENCY_UNSET);
    }
    voiceCurrency = scale.currency;
    if (scale.currency === currency) {
      voiceBasisMinor = amountMinor;
    } else {
      const named = Number(input.voiceBasisMinor);
      if (input.voiceBasisMinor === null || input.voiceBasisMinor === undefined || !Number.isSafeInteger(named) || named <= 0) {
        return refuse("invalid", cashNamesItsValue(currency, scale.currency));
      }
      const checked = await x6Reference(pool, { amountMinor, cashCurrency: currency, basisMinor: named, basisCurrency: scale.currency, receivedOn: input.receivedOn });
      if (!checked.ok) return refuse("invalid", checked.error);
      voiceBasisMinor = named;
      voiceRef = checked.ref;
    }
    if (scale.model) voicePrice = canonicalJson({ cashPct: cashVoicePct(), modelVersion: scale.model.version, voicePerUnit: scale.model.voicePerUnit });
  }

  const id = randomUUID();
  const postingKey = keys.moneyIn(villageId(), id);
  const voicePostingKey = keys.moneyInVoice(villageId(), id);
  const tooLong = keyTooLong(postingKey) ?? keyTooLong(voicePostingKey);
  if (tooLong) return refuse("invalid", tooLong);

  const rateSnapshot = canonicalJson({ currencyDigits, tokenDecimals, tokensPerUnit: rate });
  const fields = {
    id,
    kind: input.kind,
    form: input.form,
    userId,
    amountMinor,
    currency,
    channel: input.channel,
    receiptRef,
    agreementRef: input.agreementRef ? String(input.agreementRef).slice(0, 200) : null,
    earmark,
    commitmentId: input.commitmentId ? String(input.commitmentId).slice(0, 64) : null,
    receivedOn: input.receivedOn,
    tokenSlug: MONEY_IN_TOKEN,
    units,
    voiceBasisMinor,
    voiceCurrency,
    rateSnapshot,
  };
  const fingerprint = sha256(fingerprintInput(fields));

  // Twice at most: a delivery's record that ended between the clash and the read has freed its key for this one.
  for (let attempt = 1; ; attempt++) {
    try {
      await insertMoneyIn(pool, { ...fields, dedupeKey, fingerprint, status: "awaiting_holder_yes", recordedBy, recordedAt: now, postingKey, voicePostingKey, voicePrice, voiceRef });
      break;
    } catch (e: any) {
      if (e?.code !== "ER_DUP_ENTRY") throw e;
      const existing = await moneyInRowByDedupeKey(pool, dedupeKey);
      if (deliveryRef !== null) {
        if (!existing) {
          if (attempt < 2) continue;
          return refuse("duplicate_receipt", `delivery ${JSON.stringify(deliveryRef)} is being recorded under another record right now; ask again`);
        }
        // One delivery, one record: the first, always, whatever this ask says (ADV: a refusal strands the delivery).
        // "rate" names only the rate: units follow from the amount, which is named as amountMinor (integration round 3).
        const differs = deliveryDiffers(existing, {
          kind: input.kind,
          form: input.form,
          userId,
          amountMinor,
          currency,
          earmark,
          receivedOn: input.receivedOn,
          rateSnapshot,
        });
        return { ok: true, duplicate: true, record: toRecord(existing), ...(differs.length > 0 ? { differs } : {}) };
      }
      if (
        existing &&
        existing.dedupeKey === dedupeKey &&
        existing.kind === input.kind &&
        existing.form === input.form &&
        existing.userId === userId &&
        existing.amountMinor === amountMinor &&
        existing.currency === currency &&
        existing.earmark === earmark &&
        existing.receivedOn === input.receivedOn &&
        existing.rateSnapshot === rateSnapshot &&
        existing.units === units
      ) {
        return { ok: true, duplicate: true, record: toRecord(existing) };
      }
      return refuse("duplicate_receipt", `receipt ${JSON.stringify(receiptRef)} on ${input.channel} already backs another record: one receipt, one record`);
    }
  }
  const row = await moneyInRowById(pool, id);
  return { ok: true, duplicate: false, record: toRecord(row as MoneyInRow) };
}

// ── The person's yes (E1) ───────────────────────────────────────────────────

export type MoveOutcome = { ok: true; duplicate: boolean; record: MoneyInRecord } | MoneyInRefusal;

/**
 * The person confirms the record they were shown. `fingerprint` is the one the
 * record carried when they read it: a different one is a different record, or
 * this one changed under them, and either way it is not what they said yes to.
 */
export async function confirmMoneyIn(pool: Pool, input: { id: string; userId: string; fingerprint: string; now?: Date }): Promise<MoveOutcome> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  if (row.userId !== String(input.userId ?? "")) return refuse("not_yours", "only the person who brought it confirms a money-in record");
  const broken = intact(row);
  if (broken) return broken;
  if (String(input.fingerprint ?? "") !== row.fingerprint) {
    return refuse("not_the_record", "this is not the record you were shown: read it again before confirming");
  }
  const moved = await moveMoneyIn(pool, row.id, "awaiting_holder_yes", "awaiting_signoff", { confirmedAt: input.now ?? new Date() });
  const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
  if (moved) return { ok: true, duplicate: false, record: toRecord(after) };
  // A yes again on a standing record answers the yes it already had. A record that ended (declined, disowned or
  // reversed) takes no yes, though it once had one: its delivery records again, and the new record is the one to say
  // yes to (K41 c; FLOW asked, 14 Dec 2026, so a yes pressed on the ended record before the steward records again
  // answers wrong_state at every caller).
  if (after.confirmedAt && !ENDED_STATUSES.includes(after.status as MoneyInStatus)) return { ok: true, duplicate: true, record: toRecord(after) };
  return refuse("wrong_state", `money-in record ${row.id} is ${after.status} and cannot be confirmed`);
}

/** The person says it is not theirs. It ends; its receipt is free for a corrected record. */
export async function disownMoneyIn(pool: Pool, input: { id: string; userId: string; reason?: string; now?: Date }): Promise<MoveOutcome> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  if (row.userId !== String(input.userId ?? "")) return refuse("not_yours", "only the person it names can say a money-in record is not theirs");
  if (row.status === "disowned") return { ok: true, duplicate: true, record: toRecord(row) };
  const ending = {
    endedAt: input.now ?? new Date(),
    endedBy: row.userId,
    endReason: String(input.reason ?? "not mine").slice(0, 2000),
    dedupeKey: `ended:${row.id}`,
  };
  // Before the person's yes, or while a hold keeps it from issuing (the cash never arrived): never once it issued.
  const moved = (await moveMoneyIn(pool, row.id, "awaiting_holder_yes", "disowned", ending)) || (await moveMoneyIn(pool, row.id, "held", "disowned", ending));
  const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
  if (moved) return { ok: true, duplicate: false, record: toRecord(after) };
  return refuse("wrong_state", `money-in record ${row.id} is ${after.status}: once confirmed, only a sign-off holder can decline it`);
}

// ── The sign-off (E2) ───────────────────────────────────────────────────────

export interface SignOffInput {
  id: string;
  signerId: string;
  /**
   * The live holders of the sign-off power, from the server's own gate (wired
   * like `cashKeyHolders`). Never from a request body.
   */
  signoffHolders: readonly string[];
  now?: Date;
}

export type SignOffOutcome =
  | { ok: true; duplicate: boolean; record: MoneyInRecord; holds: MoneyInHold[]; issued: boolean; notice?: true; issueError?: string }
  | MoneyInRefusal;

function signerRefusal(row: MoneyInRow, signerId: string, holders: readonly string[]): MoneyInRefusal | null {
  const verdict = signoffVerdict({ investorId: row.userId, recorderId: row.recordedBy, signerId, signoffHolders: holders });
  if (verdict.ok) return null;
  if (verdict.code === "SIGNOFF_SELF") return refuse("signoff_self", "the person a record pays never signs it off");
  if (verdict.code === "SIGNOFF_RECORDER") return refuse("signoff_recorder", "whoever recorded it does not sign it off while another sign-off holder can");
  return refuse("signoff_not_role", "only a holder of the sign-off power signs a money-in record off");
}

/**
 * Sign a confirmed record off. It then waits `held` while a hold stands, or
 * issues at once. A ledger refusal at issue (the village's Game has not
 * started, say) leaves it `signed_off` for `issuePendingMoneyIn` to issue later.
 *
 * THE RECORDER AS THE ONLY HOLDER opens a seven-day member notice instead
 * (investor path R2 as written; coordinator ruling K6, from the adversary
 * lane's Q-ADV-1). `signerRefusal` lets the recorder sign only when no other
 * holder can, and then the record waits `in_notice`: a village vote can stop it
 * (`stopMoneyInByVote`), and `issuePendingMoneyIn` lets it go on once the notice
 * ends. One person never records and releases value alone.
 */
export async function signOffMoneyIn(pool: Pool, input: SignOffInput): Promise<SignOffOutcome> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  const signerId = String(input.signerId ?? "");
  const who = signerRefusal(row, signerId, input.signoffHolders);
  if (who) return who;
  const broken = intact(row);
  if (broken) return broken;
  if (await inTestCampaign(pool, row.earmark)) {
    return refuse("test_campaign", `money-in record ${row.id} belongs to a campaign marked TEST, which never signs off or issues (K46 c)`);
  }
  if (row.status !== "awaiting_signoff") {
    // PRESSING AGAIN ISSUES what a sign-off left unissued (ADV round 3, F3): its issue lost every race it retried, or
    // the ledger refused it then. The issue is keyed and idempotent, the sign-off stays the first signer's, and any
    // holder the checks above let sign may press it, as the hourly issue needs nobody's press at all.
    if (row.status === "signed_off") {
      const issue = await issueMoneyIn(pool, row.id, input.now);
      const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
      return { ok: true, duplicate: true, record: toRecord(after), holds: [], issued: issue.ok, ...(issue.ok ? {} : { issueError: issue.error }) };
    }
    if (row.signedBy === signerId && ["in_notice", "held", "issued"].includes(row.status)) {
      return { ok: true, duplicate: true, record: toRecord(row), holds: [], issued: row.status === "issued", ...(row.status === "in_notice" ? { notice: true as const } : {}) };
    }
    return refuse("wrong_state", `money-in record ${row.id} is ${row.status}: a sign-off follows the person's own yes`);
  }
  const signedAt = input.now ?? new Date();
  if (signerId === row.recordedBy) {
    const opened = await moveMoneyIn(pool, row.id, "awaiting_signoff", "in_notice", {
      signedBy: signerId,
      signedAt,
      // The SERVER's clock sets the notice, never a caller's `now` (adversary, ECON report at 0ab8a2a7).
      noticeEndsAt: noticeEndsFromNow(),
    });
    const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
    if (!opened) return refuse("wrong_state", `money-in record ${row.id} moved to ${after.status} while it was being signed off`);
    return { ok: true, duplicate: false, record: toRecord(after), holds: [], issued: false, notice: true };
  }
  const holds = holdsFor({ kind: row.kind as MoneyInKind, form: row.form as MoneyInForm, earmark: row.earmark }, { cashTokensOn: cashTokensOn() });
  const to: MoneyInStatus = holds.length > 0 ? "held" : "signed_off";
  const moved = await moveMoneyIn(pool, row.id, "awaiting_signoff", to, { signedBy: signerId, signedAt });
  if (!moved) {
    const current = (await moneyInRowById(pool, row.id)) as MoneyInRow;
    return refuse("wrong_state", `money-in record ${row.id} moved to ${current.status} while it was being signed off`);
  }
  if (to === "held") {
    return { ok: true, duplicate: false, record: toRecord((await moneyInRowById(pool, row.id)) as MoneyInRow), holds, issued: false };
  }
  const issue = await issueMoneyIn(pool, row.id, input.now);
  const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
  return {
    ok: true,
    duplicate: false,
    record: toRecord(after),
    holds: [],
    issued: issue.ok,
    issueError: issue.ok ? undefined : issue.error,
  };
}

/** A sign-off holder refuses a confirmed record. It ends; nothing issues; its receipt is free again. */
export async function declineMoneyIn(pool: Pool, input: SignOffInput & { reason: string }): Promise<MoveOutcome> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  const signerId = String(input.signerId ?? "");
  const who = signerRefusal(row, signerId, input.signoffHolders);
  if (who) return who;
  if (row.status === "declined") return { ok: true, duplicate: true, record: toRecord(row) };
  const reason = String(input.reason ?? "").trim();
  if (reason === "") return refuse("invalid", "a decline says why, for the person and the record");
  const ending = { endedAt: input.now ?? new Date(), endedBy: signerId, endReason: reason.slice(0, 2000), dedupeKey: `ended:${row.id}` };
  // A holder may decline it at any point before it issues: waiting for a sign-off, in its member notice, held, or
  // signed off and not yet posted (adversary finding 5: bounced cash never mints).
  let moved = false;
  for (const from of ["awaiting_signoff", "in_notice", "held", "signed_off"] as const) {
    if (await moveMoneyIn(pool, row.id, from, "declined", ending)) {
      moved = true;
      break;
    }
  }
  const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
  if (moved) return { ok: true, duplicate: false, record: toRecord(after) };
  return refuse("wrong_state", `money-in record ${row.id} is ${after.status} and cannot be declined`);
}

/**
 * Where the sign-off stands: who may sign now, or `notice` once nobody
 * eligible exists or seven days have passed, when a member notice opens and a
 * village vote can stop the record (Article 0.4, investor path R2).
 */
export async function signoffStateFor(
  pool: Pool,
  input: { id: string; signoffHolders: readonly string[]; now?: Date },
): Promise<{ state: "awaiting_signoff" | "notice"; eligible: string[] } | MoneyInRefusal> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  if (row.status !== "awaiting_signoff") return refuse("wrong_state", `money-in record ${row.id} is ${row.status}`);
  const route = signoffRoute({ investorId: row.userId, signoffHolders: input.signoffHolders, recordedAt: row.confirmedAt ?? row.recordedAt, now: input.now ?? new Date() });
  return route;
}

/** When a member notice opened now ends: seven days on the server's own clock. */
function noticeEndsFromNow(): Date {
  return new Date(Date.now() + NOTICE_DAYS * 86_400_000);
}

/**
 * Open the member notice on every confirmed record nobody has signed off in
 * seven days, or that no eligible holder can sign at all (investor path R2:
 * no sign-off in seven days opens a seven-day notice a village vote can stop).
 * Safe to run from a job any number of times. Returns the ids it opened.
 */
export async function openDueSignoffNotices(
  pool: Pool,
  input: { signoffHolders: readonly string[] },
): Promise<string[]> {
  // The server's clock decides when seven days have passed: a caller cannot pass a later `now` to open a notice early.
  const now = new Date();
  const opened: string[] = [];
  for (const id of await moneyInIdsInStatus(pool, ["awaiting_signoff"])) {
    const row = await moneyInRowById(pool, id);
    if (!row) continue;
    // A TEST campaign's record waits where FLOW left it: no member notice, so the notice never runs out into an issue.
    if (await inTestCampaign(pool, row.earmark)) continue;
    const route = signoffRoute({ investorId: row.userId, signoffHolders: input.signoffHolders, recordedAt: row.confirmedAt ?? row.recordedAt, now });
    if (route.state !== "notice") continue;
    if (await moveMoneyIn(pool, id, "awaiting_signoff", "in_notice", { noticeEndsAt: noticeEndsFromNow() })) opened.push(id);
  }
  return opened;
}

/**
 * The vote path out of a member notice (Article 0.4): a village vote that
 * passed stops the record. It ends declined, nothing issues, and its receipt is
 * free again. The caller is the ballot's own closer, which has already checked
 * the vote passed; this records which ballot did it.
 */
export async function stopMoneyInByVote(pool: Pool, input: { id: string; ballotId: string; now?: Date }): Promise<MoveOutcome> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  const ballotId = String(input.ballotId ?? "").trim();
  if (ballotId === "") return refuse("invalid", "a stop names the ballot that carried it");
  if (row.status === "declined" && row.endedBy === `ballot:${ballotId}`) return { ok: true, duplicate: true, record: toRecord(row) };
  const moved = await moveMoneyIn(pool, row.id, "in_notice", "declined", {
    endedAt: input.now ?? new Date(),
    endedBy: `ballot:${ballotId}`.slice(0, 64),
    endReason: `stopped by village vote ${ballotId}`.slice(0, 2000),
    dedupeKey: `ended:${row.id}`,
  });
  const after = (await moneyInRowById(pool, row.id)) as MoneyInRow;
  if (moved) return { ok: true, duplicate: false, record: toRecord(after) };
  return refuse("wrong_state", `money-in record ${row.id} is ${after.status}: a vote stops a record only while its member notice runs`);
}

// ── Issue ───────────────────────────────────────────────────────────────────

export type IssueOutcome = { ok: true; duplicate: boolean; record: MoneyInRecord } | MoneyInRefusal;

/**
 * How many times one issue runs its transaction when the database rolls it back as a lost race (ADV round 3, F3:
 * three was not enough for twelve second keys at once). Bounded: past it the issue answers `busy` and the record
 * stays signed off for a press again or the hourly issue.
 */
export const ISSUE_ATTEMPTS = 8;

/** The wait before attempt n + 1: doubling from 20 ms to at most 320 ms, plus up to as much again at random, so a burst spreads out. */
function issueBackoffMs(attempt: number): number {
  const base = Math.min(20 * 2 ** (attempt - 1), 320);
  return base + Math.floor(Math.random() * base);
}

/**
 * Post a signed-off record's units, once, under its own posting key, and mark
 * it issued in the same transaction. Both or neither.
 *
 * THE HOLD IS READ HERE, at the moment of issue (adversary finding 4): campaign
 * cash whose switch is off moves back to `held` instead, whatever made it
 * `signed_off` earlier. The ledger reads it again in its own money-in law.
 *
 * THE CARRY (adversary finding 1; coordinator ruling K22). What posts is the
 * crowdpool contract's `tokensWithCarry` over the person's carry at this
 * record's rate and currency: the floor of all the value paid at that rate, less
 * what already issued, so a person holds exactly the floor of their total.
 * Written to the record as `issued_units` before it posts, which is the one
 * amount the ledger accepts. A record worth less than a unit may issue 0 and post
 * nothing; its value waits in the carry for the next one at the same rate.
 *
 * A LOST RACE IS RETRIED, BOUNDED (ADV round 3, F3). In 4 of 8 bursts of twelve
 * second keys at once, 1 to 3 issues threw ER_LOCK_DEADLOCK after three tries:
 * the steward saw a 500 over a sign-off that stood, and nothing issued until the
 * hourly job. The burst did not catch the statement. The likely one is the
 * account lock on a person with no account yet, which locks a gap the posting
 * then inserts into: that pair deadlocked when measured alone (see
 * `lockLedgerAccounts`), and `ensureMemberAccount` now makes the account before
 * the transaction. Any race still lost is retried
 * up to ISSUE_ATTEMPTS times, waiting with no connection held, each logged with
 * the statement it lost at; past that the issue answers `busy`, never throws,
 * and a press again issues the record (`signOffMoneyIn`).
 */
export async function issueMoneyIn(pool: Pool, id: string, at?: Date): Promise<IssueOutcome> {
  const first = await moneyInRowById(pool, id);
  if (!first) return refuse("not_found", "no such money-in record");
  if (first.status === "issued") {
    const record = toRecord(first);
    await tellIssued(pool, record, true);
    return { ok: true, duplicate: true, record };
  }
  if (first.status === "held") return refuse("held", `money-in record ${id} is held: cash for a campaign waits for the village's legal switch`);
  if (first.status !== "signed_off") return refuse("wrong_state", `money-in record ${id} is ${first.status}: it issues once it is signed off`);
  if (await inTestCampaign(pool, first.earmark)) {
    return refuse("test_campaign", `money-in record ${id} belongs to a campaign marked TEST, which never issues (K46 c)`);
  }
  const faucet = faucetFor(first.tokenSlug);
  if (!faucet || first.tokenSlug !== EARNED_EQUITY || faucet !== EQUITY_MINT) {
    return refuse("invalid", `money-in record ${id} names ${first.tokenSlug}, and money in issues only the village's equity token`);
  }
  const to = memberAccount(first.userId);
  // The person's account is made BEFORE the transaction locks it (ADV round 3, F3): a lock on an account not made yet
  // takes its gap, and creating it inside the posting deadlocked with other first-time recipients queued on the faucet.
  await ensureMemberAccount(pool, to);

  // Set inside the loop and acted on after it, once `finally` has released the connection (ADV: never hold one
  // while the pool is asked for another, and the listener uses the pool).
  let issuedDuplicate = false;
  for (let attempt = 1; ; attempt++) {
    // The wait before a retry runs here, with no connection held (ADV round 3, F3: a burst waits in line, never on a
    // connection it is not using).
    if (attempt > 1) await new Promise((r) => setTimeout(r, issueBackoffMs(attempt - 1)));
    // Which statement this attempt is on, so a lost race names it.
    let stage = "the transaction's start";
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // The account locks FIRST, as the ledger takes them, then the record: one lock order for every issue.
      stage = "the account locks";
      await lockLedgerAccounts(conn, faucet, to);
      stage = "the record lock";
      const row = await lockedMoneyInRowById(conn, id);
      if (!row) {
        await conn.rollback();
        return refuse("not_found", "no such money-in record");
      }
      if (row.status === "issued") {
        await conn.rollback();
        issuedDuplicate = true;
        break;
      }
      if (row.status !== "signed_off") {
        await conn.rollback();
        return refuse(row.status === "held" ? "held" : "wrong_state", `money-in record ${id} is ${row.status}`);
      }
      const broken = intact(row);
      if (broken) {
        await conn.rollback();
        return broken;
      }
      // The key is BUILT here, by the one builder, and must be the key the record was given: a record whose
      // stored key is not its own would be refused by the ledger anyway, and this says so in words.
      if (keys.moneyIn(villageId(), row.id) !== row.postingKey) {
        await conn.rollback();
        return refuse("not_the_record", `money-in record ${id} carries a posting key that is not its own`);
      }
      if (holdsFor({ kind: row.kind as MoneyInKind, form: row.form as MoneyInForm, earmark: row.earmark }, { cashTokensOn: cashTokensOn() }).length > 0) {
        stage = "the move back to held";
        await moveMoneyIn(conn, id, "signed_off", "held");
        await conn.commit();
        return refuse("held", `money-in record ${id} is campaign cash and the village's legal switch for cash tokens is off, so it waits held`);
      }
      const where = carryOf(row);
      if (!where) {
        await conn.rollback();
        return refuse("invalid", `money-in record ${id} carries a rate that cannot be read back, so nothing issues`);
      }
      stage = "the carry lock";
      const step = tokensWithCarry(row.amountMinor, await lockedCarry(conn, where.key), where.rate.currencyDigits, where.rate.tokensPerUnit, where.rate.tokenDecimals);
      // The contract refuses past a safe integer with `refused` and the carry unchanged (v1.2.5): nothing posts.
      if (!step || step.refused) {
        await conn.rollback();
        const reason = step?.refused ?? "its rate cannot be read";
        return refuse("too_large", `money-in record ${id} cannot issue (${reason}): it stays signed off and owed, and nothing posts`);
      }
      const issued = step.units;
      stage = "the issued units";
      await moveMoneyIn(conn, id, "signed_off", "signed_off", { issuedUnits: issued });
      let duplicate = false;
      if (issued > 0) {
        stage = "the posting";
        const posted = await postTransferOn(conn, {
          from: faucet,
          to,
          tokenType: row.tokenSlug,
          amount: issued,
          source: moneyInSource(row.kind as MoneyInKind, row.form as MoneyInForm),
          sourceRef: row.id,
          description: `${row.form === "cash" ? "Cash" : "Goods"} received ${row.receivedOn}`,
          idempotencyKey: keys.moneyIn(villageId(), row.id),
        });
        if (!posted.ok) {
          await conn.rollback();
          return refuse("ledger_refused", posted.error ?? "the ledger refused the issue");
        }
        duplicate = posted.duplicate;
      }
      stage = "the carry write";
      await setCarry(conn, where.key, step.carry);
      stage = "the issued mark";
      await moveMoneyIn(conn, id, "signed_off", "issued", { issuedAt: at ?? new Date() });
      stage = "the commit";
      await conn.commit();
      issuedDuplicate = duplicate;
      break;
    } catch (e) {
      try { await conn.rollback(); } catch { /* already rolled back */ }
      if (!lostConcurrencyRace(e)) throw e;
      const code = String((e as { code?: unknown }).code);
      console.warn(`[money-in] the issue of ${id} lost a race at ${stage} (${code}), attempt ${attempt} of ${ISSUE_ATTEMPTS}`);
      // Past the bound the sign-off still stands and the record stays signed off: say so, never a 500 (ADV round 3, F3).
      if (attempt >= ISSUE_ATTEMPTS) {
        return refuse(
          "busy",
          `money-in record ${id} lost ${ISSUE_ATTEMPTS} database races at ${stage} (${code}) and nothing issued; its sign-off stands, ` +
            `and pressing again issues it, as the hourly issue does`,
        );
      }
    } finally {
      conn.release();
    }
  }
  // With the issue's connection released: cash Voice follows its units (R36) in its own keyed step, which takes its
  // own connection and locks, so it never runs while the issue holds one (ADV). A refusal there never undoes the units.
  if (first.form === "cash") await issueMoneyInVoice(pool, id, at ?? new Date());
  // Then read back on the pool, and tell the crowdpool.
  const record = toRecord((await moneyInRowById(pool, id)) as MoneyInRow);
  await tellIssued(pool, record, issuedDuplicate);
  return { ok: true, duplicate: issuedDuplicate, record };
}

export interface PendingOutcome {
  /** Records whose member notice ended unstopped and went on. */
  noticeEnded: string[];
  /** Records whose hold lifted and moved to `signed_off`. */
  released: string[];
  /** Records a standing hold moved back to `held` before they issued. */
  reheld: string[];
  issued: string[];
  refused: Array<{ id: string; error: string }>;
  /** Reversed records whose debt a repayment paid down in this run (K17). */
  debtsPaid: string[];
  /** Cash records whose Voice issued in this run (a held one whose person has since signed, among them). */
  voiceIssued: string[];
  /** Records of a campaign marked TEST it passed over, moving and issuing nothing (K46 c). */
  test: string[];
}

/**
 * Release what no hold holds any more, hold again what a hold now covers, and
 * issue everything signed off, oldest arrival first. Safe to run any number of
 * times: every move is a compare-and-set and every issue is keyed.
 */
export async function issuePendingMoneyIn(pool: Pool, now: Date = new Date()): Promise<PendingOutcome> {
  const out: PendingOutcome = { noticeEnded: [], released: [], reheld: [], issued: [], refused: [], debtsPaid: [], voiceIssued: [], test: [] };
  const switchOn = cashTokensOn();
  // A member notice that ran its seven days with no vote stopping it goes on, into a hold or to issue.
  for (const id of await moneyInIdsInStatus(pool, ["in_notice"])) {
    const row = await moneyInRowById(pool, id);
    // By the server's clock: `now` here only stamps what issues, so no caller can end a notice early.
    if (!row || !row.noticeEndsAt || row.noticeEndsAt.getTime() > Date.now()) continue;
    if (await inTestCampaign(pool, row.earmark)) {
      out.test.push(id);
      continue;
    }
    const holds = holdsFor({ kind: row.kind as MoneyInKind, form: row.form as MoneyInForm, earmark: row.earmark }, { cashTokensOn: switchOn });
    if (await moveMoneyIn(pool, id, "in_notice", holds.length > 0 ? "held" : "signed_off")) out.noticeEnded.push(id);
  }
  for (const id of await moneyInIdsInStatus(pool, ["held", "signed_off"])) {
    const row = await moneyInRowById(pool, id);
    if (!row) continue;
    // Held or signed off, a TEST campaign's record neither releases nor issues, whatever the cash switch says.
    if (await inTestCampaign(pool, row.earmark)) {
      out.test.push(id);
      continue;
    }
    const holds = holdsFor({ kind: row.kind as MoneyInKind, form: row.form as MoneyInForm, earmark: row.earmark }, { cashTokensOn: switchOn });
    if (row.status === "held" && holds.length === 0) {
      if (await moveMoneyIn(pool, id, "held", "signed_off")) out.released.push(id);
    } else if (row.status === "signed_off" && holds.length > 0) {
      if (await moveMoneyIn(pool, id, "signed_off", "held")) out.reheld.push(id);
      continue;
    }
    const current = await moneyInRowById(pool, id);
    if (current?.status !== "signed_off") continue;
    const issued = await issueMoneyIn(pool, id, now);
    if (issued.ok) out.issued.push(id);
    else out.refused.push({ id, error: issued.error });
  }
  out.debtsPaid = await collectMoneyInDebts(pool);
  // Voice for issued cash still waiting: worked out, or held for a person who has since signed (II.18, US10.3).
  for (const id of await issuedIdsWithVoiceStatus(pool, ["none", "held"])) {
    const v = await issueMoneyInVoice(pool, id, now);
    if (v.ok && v.status === "issued" && !v.duplicate) out.voiceIssued.push(id);
  }
  return out;
}

// ── Voice for cash (crowdpool ruling R36) ───────────────────────────────────

/** Why money_in takes no cash while the village names no currency (K25), in its own words. */
const CASH_CURRENCY_UNSET = "the village has not said what currency it counts in (the road to launch, Set the money, or a saved valuation model), so no cash is recorded until it does";
/** Why money_in takes cash in another currency only with its value named in the village's (X6), in its own words. */
const cashNamesItsValue = (currency: string, village: string): string =>
  `cash in ${currency} names its value in ${village}, the currency the village's Voice is counted in (the amount the bank credited, or the day's rate)`;

/**
 * Crowdpool K60 (G3): money_in's answer, before it records anything, for cash in `currency` that names no value in the
 * village's own currency (a crowdpool delivery names none): its refusal in the words `recordMoneyIn` refuses with, or
 * null when it takes such cash. Reads only; asked with no connection held.
 */
export async function cashCurrencyRefusal(pool: Pool, currency: string): Promise<string | null> {
  const code = String(currency ?? "").trim().toUpperCase();
  const scale = await villageVoiceScale(pool);
  if (!scale) return CASH_CURRENCY_UNSET;
  return scale.currency === code ? null : cashNamesItsValue(code, scale.currency);
}

/**
 * THE VILLAGE'S VOICE CURRENCY (K25): the saved model's when the village has
 * adopted one, else the currency its founder chose in Make This Yours. Never the
 * site's default and never the cash's own: with neither set, null, and cash is
 * refused. `model` is the saved model, or null before one exists.
 */
async function villageVoiceScale(pool: Pool): Promise<{ currency: string; model: ValuationModel | null } | null> {
  const doc = await readConfigDocument<{ project?: { fiatCurrency?: string } }>(pool, "brand");
  const chosen = String(doc?.project?.fiatCurrency ?? "").trim().toUpperCase();
  const model = await currentModel(pool, /^[A-Z]{3}$/.test(chosen) ? chosen : "XXX");
  if (model.version > 0) return { currency: model.currency, model };
  return /^[A-Z]{3}$/.test(chosen) ? { currency: chosen, model: null } : null;
}

/**
 * X6'S CHECK: the value a record names in another currency, against the latest
 * reference rate dated on or before the day the cash arrived and no more than
 * X6_WINDOW_DAYS before it, within X6_BAND_PCT. Returns the reference it used,
 * frozen with the record, or the refusal in words.
 */
async function x6Reference(
  pool: Pool,
  i: { amountMinor: number; cashCurrency: string; basisMinor: number; basisCurrency: string; receivedOn: string },
): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  const cash = await referenceRateOn(pool, FX_BASE, i.cashCurrency, i.receivedOn, X6_WINDOW_DAYS);
  const basis = await referenceRateOn(pool, FX_BASE, i.basisCurrency, i.receivedOn, X6_WINDOW_DAYS);
  if (!cash || !basis) {
    return {
      ok: false,
      error: `no reference rate from ${i.cashCurrency} to ${i.basisCurrency} is dated on ${i.receivedOn} or in the ${X6_WINDOW_DAYS} days before it, so the value it names cannot be checked; record it once a rate for that day is known`,
    };
  }
  const referenceRate = basis.rate / cash.rate;
  const verdict = x6Verdict({ amountMinor: i.amountMinor, cashDigits: minorDigits(i.cashCurrency), basisMinor: i.basisMinor, voiceDigits: minorDigits(i.basisCurrency), referenceRate });
  if (!verdict.ok) {
    return {
      ok: false,
      error: `the value named in ${i.basisCurrency} implies ${verdict.impliedRate.toPrecision(6)} per ${i.cashCurrency}, ${Math.abs(verdict.deviationPct).toFixed(1)}% from the reference rate of ${referenceRate.toPrecision(6)}; it must be within ${X6_BAND_PCT}%`,
    };
  }
  return { ok: true, ref: canonicalJson({ basisAsOf: basis.asOf, cashAsOf: cash.asOf, impliedRate: verdict.impliedRate, referenceRate }) };
}

/** The village's cash Voice percent (`voice.cash_pct`), its platform default when the dial cannot be read. */
export function cashVoicePct(): number {
  try {
    return numberVar("voice.cash_pct");
  } catch {
    return CASH_VOICE_PCT_DEFAULT;
  }
}

export type VoiceOutcome = { ok: true; status: MoneyInVoiceStatus; duplicate: boolean; waiting?: string } | MoneyInRefusal;

/**
 * THE VOICE A CASH RECORD EARNS, issued once its units have (R36).
 *
 * Worked out once, the first time it is asked: the cash's value in the currency
 * the village's Voice is scaled in (the record's own amount, or its X6 basis),
 * times the model's `voicePerUnit`, at `voice.cash_pct` percent, floored at
 * Voice's decimals, and the rates it used kept on the record. Then:
 *
 *   - the village has adopted no valuation model yet: it stays `none`, worked
 *     out by nothing, the same guard that keeps work Voice off a pay line (#995),
 *     and `issuePendingMoneyIn` works it out once a model is saved;
 *   - rounds to nothing, or the dial is 0: `zero`, and nothing ever posts;
 *   - the person has NOT signed the membership agreement: `held` at that amount
 *     (II.18; voice-from-money US10.3), and `issuePendingMoneyIn` issues it once
 *     they have signed. Nothing about the units waits on this;
 *   - otherwise it posts, once, from the Voice faucet under the record's own Voice
 *     key and its door's Voice source, which the cash cap reads as money.
 *
 * Goods earn none (S3) and are never asked. Safe to call any number of times.
 */
export async function issueMoneyInVoice(pool: Pool, id: string, now: Date = new Date()): Promise<VoiceOutcome> {
  const row = await moneyInRowById(pool, id);
  if (!row) return refuse("not_found", "no such money-in record");
  const status = row.voiceStatus as MoneyInVoiceStatus;
  if (row.form !== "cash" || row.status !== "issued") return { ok: true, status, duplicate: true };
  if (status !== "none" && status !== "held") return { ok: true, status, duplicate: true };
  // K46 c: a record of a campaign marked TEST never issues Voice, one that issued before the mark included.
  if (await inTestCampaign(pool, row.earmark)) {
    return refuse("test_campaign", `money-in record ${id} belongs to a campaign marked TEST, which never issues Voice (K46 c)`);
  }
  let voiceMinor = row.voiceMinor ?? 0;
  if (status === "none") {
    const priced = await voicePricing(pool, row);
    if (!priced.ok) return { ok: true, status: "none", duplicate: true, waiting: priced.waiting };
    voiceMinor = cashVoiceMinor(priced.basisMinor, minorDigits(priced.currency), priced.voicePerUnit, priced.cashPct, decimalsFor(VILLAGE_VOICE));
    const snapshot = canonicalJson({ basisMinor: priced.basisMinor, cashPct: priced.cashPct, currency: priced.currency, frozenAtRecording: priced.frozen, modelVersion: priced.modelVersion, voicePerUnit: priced.voicePerUnit });
    if (voiceMinor <= 0) {
      await moveMoneyInVoice(pool, id, "none", "zero", { voiceMinor: 0, voiceRateSnapshot: snapshot });
      return { ok: true, status: "zero", duplicate: false };
    }
    if (!(await membershipSigned(pool, row.userId, now))) {
      await moveMoneyInVoice(pool, id, "none", "held", { voiceMinor, voiceRateSnapshot: snapshot });
      return { ok: true, status: "held", duplicate: false };
    }
    if (!(await moveMoneyInVoice(pool, id, "none", "held", { voiceMinor, voiceRateSnapshot: snapshot }))) {
      const now2 = (await moneyInRowById(pool, id)) as MoneyInRow;
      return { ok: true, status: now2.voiceStatus as MoneyInVoiceStatus, duplicate: true };
    }
  } else if (!(await membershipSigned(pool, row.userId, now))) {
    return { ok: true, status: "held", duplicate: true };
  }
  // From `held`, with the person signed: post it, and mark it issued in the same transaction.
  const to = memberAccount(row.userId);
  await ensureMemberAccount(pool, to);
  // The units' bounded retry (ADV round 3, F3): the wait taken with no connection held, each lost race named, and past
  // the bound `busy`, never a throw. The units already stand, and the hourly issue asks for this Voice again.
  for (let attempt = 1; ; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, issueBackoffMs(attempt - 1)));
    let stage = "the transaction's start";
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      stage = "the account locks";
      await lockLedgerAccounts(conn, VOICE_MINT, to);
      stage = "the record lock";
      const locked = await lockedMoneyInRowById(conn, id);
      if (!locked || locked.voiceStatus !== "held" || locked.voiceMinor === null) {
        await conn.rollback();
        return { ok: true, status: (locked?.voiceStatus ?? status) as MoneyInVoiceStatus, duplicate: true };
      }
      stage = "the Voice mark";
      await moveMoneyInVoice(conn, id, "held", "issued", { voiceIssuedAt: now });
      stage = "the Voice posting";
      const posted = await postTransferOn(conn, {
        from: VOICE_MINT,
        to,
        tokenType: VILLAGE_VOICE,
        amount: locked.voiceMinor,
        source: moneyInVoiceSource(locked.kind as MoneyInKind),
        sourceRef: locked.id,
        description: `Voice for cash received ${locked.receivedOn}`,
        idempotencyKey: keys.moneyInVoice(villageId(), locked.id),
      });
      if (!posted.ok) {
        await conn.rollback();
        return refuse("ledger_refused", posted.error ?? "the ledger refused the Voice");
      }
      stage = "the commit";
      await conn.commit();
      return { ok: true, status: "issued", duplicate: posted.duplicate };
    } catch (e) {
      try { await conn.rollback(); } catch { /* already rolled back */ }
      if (!lostConcurrencyRace(e)) throw e;
      const code = String((e as { code?: unknown }).code);
      console.warn(`[money-in] the Voice of ${id} lost a race at ${stage} (${code}), attempt ${attempt} of ${ISSUE_ATTEMPTS}`);
      if (attempt >= ISSUE_ATTEMPTS) {
        return refuse(
          "busy",
          `the Voice of money-in record ${id} lost ${ISSUE_ATTEMPTS} database races at ${stage} (${code}); its units stand, ` +
            `its Voice waits held, and the hourly issue asks for it again`,
        );
      }
    } finally {
      conn.release();
    }
  }
}

/**
 * WHAT A CASH RECORD'S VOICE IS WORKED OUT AT (K25, option c). A price frozen at
 * recording is used as it stands, whatever model came later. With none (cash
 * recorded before any model), it waits for a saved model (#995) and is priced at
 * that model only when the model counts in the record's frozen currency, or in
 * the currency two stewards restated its basis in. Otherwise it waits, and says
 * why: nothing guesses a conversion.
 */
async function voicePricing(
  pool: Pool,
  row: MoneyInRow,
): Promise<
  | { ok: true; basisMinor: number; currency: string; voicePerUnit: number; cashPct: number; modelVersion: number; frozen: boolean }
  | { ok: false; waiting: string }
> {
  const currency = row.voiceCurrency;
  const basis = row.voiceBasisMinor;
  if (!currency || basis === null) return { ok: false, waiting: "this record froze no Voice currency or value, so its Voice cannot be worked out" };
  const frozen = frozenVoicePrice(row.voicePrice);
  if (frozen) return { ok: true, basisMinor: basis, currency, voicePerUnit: frozen.voicePerUnit, cashPct: frozen.cashPct, modelVersion: frozen.modelVersion, frozen: true };
  const scale = await villageVoiceScale(pool);
  const model = scale?.model ?? null;
  if (!model) return { ok: false, waiting: "the village has saved no valuation model yet, so no Voice is worked out (#995)" };
  const now = { voicePerUnit: model.voicePerUnit, cashPct: cashVoicePct(), modelVersion: model.version, frozen: false };
  if (model.currency === currency) return { ok: true, basisMinor: basis, currency, ...now };
  if (row.voiceRestatedBasisMinor !== null && row.voiceRestatedCurrency === model.currency) {
    return { ok: true, basisMinor: row.voiceRestatedBasisMinor, currency: model.currency, ...now };
  }
  return { ok: false, waiting: `its value is in ${currency} and the village's model counts in ${model.currency}: two stewards restate it in ${model.currency}` };
}

/** Whether a record's Voice basis may be restated at a value (K25), and the X6 reference it is checked against. Reads only. */
type RestatementCheck =
  | { ok: true; done: true; row: MoneyInRow }
  | { ok: true; done: false; row: MoneyInRow; named: number; currency: string; ref: string }
  | MoneyInRefusal;

async function restatementCheck(pool: Pool, id: string, basisMinor: unknown): Promise<RestatementCheck> {
  const row = await moneyInRowById(pool, id);
  if (!row) return refuse("not_found", "no such money-in record");
  if (row.form !== "cash" || row.voiceStatus !== "none") return refuse("wrong_state", `money-in record ${row.id} has no Voice waiting to be worked out`);
  if (frozenVoicePrice(row.voicePrice)) return refuse("wrong_state", `money-in record ${row.id} froze its Voice price when it was recorded, so its basis stands`);
  if (row.voiceRestatedBasisMinor !== null) return { ok: true, done: true, row };
  const scale = await villageVoiceScale(pool);
  const model = scale?.model ?? null;
  if (!model) return refuse("wrong_state", "the village has saved no valuation model yet: the record's Voice waits for one, in its own currency");
  if (model.currency === row.voiceCurrency) return refuse("wrong_state", `the village's model counts in ${model.currency}, the record's own Voice currency, so nothing needs restating`);
  const named = Number(basisMinor);
  if (!Number.isSafeInteger(named) || named <= 0) return refuse("invalid", `the restated value is a positive whole number of ${model.currency} minor units`);
  const checked = await x6Reference(pool, { amountMinor: row.amountMinor, cashCurrency: row.currency, basisMinor: named, basisCurrency: model.currency, receivedOn: row.receivedOn });
  if (!checked.ok) return refuse("invalid", checked.error);
  return { ok: true, done: false, row, named, currency: model.currency, ref: checked.ref };
}

/**
 * A RESTATEMENT BY TWO PRESSES (K25, through the stewards' route). The first steward's
 * press records their key and the value they name, once the value passes X6; a second
 * press by ANOTHER person (K26: not the same account and no address naming the same
 * person) at the SAME value restates the basis with both names. The same person again,
 * or anyone naming a different value, replaces the first key: two people agree on one
 * number. Decided under the record's row lock and committed before the restatement runs
 * on its own connection, so no connection is held while another is asked for.
 */
export type RestatementPress = { ok: true; stage: "first" | "done"; duplicate: boolean; record: MoneyInRecord } | MoneyInRefusal;

export async function pressMoneyInRestatement(
  pool: Pool,
  input: { id: string; by: string; byKeys: readonly string[]; basisMinor: unknown; stewardHolders: readonly string[]; now?: Date },
): Promise<RestatementPress> {
  const by = String(input.by ?? "").trim();
  if (by === "" || by.includes(",") || by.length > 64) return refuse("needs_two_stewards", "a restatement press names its steward");
  if (!new Set((input.stewardHolders ?? []).map(String)).has(by)) return refuse("needs_two_stewards", "only a holder of the steward's power restates a basis");
  const check = await restatementCheck(pool, input.id, input.basisMinor);
  if (!check.ok) return check;
  if (check.done) return { ok: true, stage: "done", duplicate: true, record: toRecord(check.row) };
  const me = { id: by, keys: Array.from(new Set((input.byKeys ?? []).map(String))) };
  const conn = await pool.getConnection();
  let second: string | null = null;
  let firstPress: { duplicate: boolean } | null = null;
  try {
    await conn.beginTransaction();
    const row = await lockedMoneyInRowById(conn, input.id);
    if (!row) {
      await conn.rollback();
      return refuse("not_found", "no such money-in record");
    }
    if (row.voiceRestatedBasisMinor !== null) {
      await conn.rollback();
      return { ok: true, stage: "done", duplicate: true, record: toRecord(row) };
    }
    const first = row.restateFirstBy ? { id: row.restateFirstBy, keys: parseKeys(row.restateFirstKeys) } : null;
    const same = first !== null && samePerson(first, me);
    if (!first || same || row.restateFirstBasisMinor !== check.named) {
      await setRestateFirstKey(conn, row.id, { by, keys: JSON.stringify(me.keys), basisMinor: check.named, at: input.now ?? new Date() });
      firstPress = { duplicate: same && row.restateFirstBasisMinor === check.named };
    } else {
      second = first.id;
    }
    await conn.commit();
  } catch (e) {
    try { await conn.rollback(); } catch { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
  if (firstPress) return { ok: true, stage: "first", duplicate: firstPress.duplicate, record: toRecord((await moneyInRowById(pool, input.id)) as MoneyInRow) };
  const done = await restateMoneyInVoiceBasis(pool, { id: input.id, basisMinor: check.named, by: [second!, by], stewardHolders: input.stewardHolders, now: input.now });
  return done.ok ? { ok: true, stage: "done", duplicate: done.duplicate, record: done.record } : done;
}

/**
 * RESTATE A WAITING RECORD'S VOICE BASIS (K25): only for cash recorded before any
 * model whose first model counts in another currency, only by two different
 * stewards (both live holders of the power the caller passes), and held to X6's
 * band and window in the model's currency. The record keeps both bases.
 */
export async function restateMoneyInVoiceBasis(
  pool: Pool,
  input: { id: string; basisMinor: number; by: readonly [string, string]; stewardHolders: readonly string[]; now?: Date },
): Promise<MoveOutcome> {
  const by = (input.by ?? []).map((v) => String(v ?? "").trim());
  if (by.length !== 2 || by.some((v) => v === "" || v.includes(",") || v.length > 64)) return refuse("needs_two_stewards", "a basis is restated by two stewards together, each named");
  if (by[0] === by[1]) return refuse("needs_two_stewards", "a basis is restated by two different stewards, never one person twice");
  const holders = new Set((input.stewardHolders ?? []).map((v) => String(v)));
  if (!holders.has(by[0]) || !holders.has(by[1])) return refuse("needs_two_stewards", "both who restate a basis hold the steward's power");
  const check = await restatementCheck(pool, input.id, input.basisMinor);
  if (!check.ok) return check;
  if (check.done) return { ok: true, duplicate: true, record: toRecord(check.row) };
  const { row, named } = check;
  const model = { currency: check.currency };
  const checked = { ref: check.ref };
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await lockedMoneyInRowById(conn, row.id);
    const done = await restateVoiceBasisRow(conn, row.id, { basisMinor: named, currency: model.currency, ref: checked.ref, by: by.join(","), at: input.now ?? new Date() });
    await conn.commit();
    const after = (await moneyInRowById(conn, row.id)) as MoneyInRow;
    return { ok: true, duplicate: !done, record: toRecord(after) };
  } catch (e) {
    try { await conn.rollback(); } catch { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
}

// ── Reverse ─────────────────────────────────────────────────────────────────

/**
 * Take back exactly what an issued record issued, through the ledger's
 * `reversal` source (`reverse()` derives the mirror from the posting, so it
 * cannot take more or less). Never twice. The record's amounts are never
 * edited: it moves to `reversed` and its receipt is free for a corrected one.
 *
 * BEFORE IT ISSUES (adversary finding 5), a record in its notice, held, or
 * signed off but not yet posted ends `reversed` with nothing to take back, so
 * cash that bounced while the switch was off never mints when it turns on.
 *
 * THE CARRY comes back too (finding 1, K22): the record's value and the units it
 * issued come off its rate's carry, so it no longer counts there and the next
 * record at that rate issues the floor of what still stands, never more.
 *
 * A LEASE LOCK the record backs (finding 7): if taking the units back cut into
 * a lock that names this record, the ledger released that lock in the
 * reversal's own transaction; this tells the lease's owner, once per lock,
 * through `setLeaseShortListener`.
 */
export async function reverseMoneyIn(pool: Pool, input: { id: string; by: string; reason: string; now?: Date }): Promise<MoveOutcome> {
  const row = await moneyInRowById(pool, input.id);
  if (!row) return refuse("not_found", "no such money-in record");
  if (row.status === "reversed") return { ok: true, duplicate: true, record: toRecord(row) };
  const reason = String(input.reason ?? "").trim();
  if (reason === "") return refuse("invalid", "a reversal says why");
  const ending = {
    endedAt: input.now ?? new Date(),
    endedBy: String(input.by ?? "").slice(0, 64),
    endReason: reason.slice(0, 2000),
    dedupeKey: `ended:${row.id}`,
  };
  for (const from of UNISSUED_ENDABLE) {
    if (await moveMoneyIn(pool, row.id, from, "reversed", ending)) {
      return { ok: true, duplicate: false, record: toRecord((await moneyInRowById(pool, row.id)) as MoneyInRow) };
    }
  }
  const current = (await moneyInRowById(pool, row.id)) as MoneyInRow;
  if (current.status === "reversed") return { ok: true, duplicate: true, record: toRecord(current) };
  if (current.status !== "issued") {
    return refuse("wrong_state", `money-in record ${row.id} is ${current.status}: before the person's yes it is disowned, before a sign-off it is declined`);
  }
  const issued = current.issuedUnits ?? 0;
  let duplicate = false;
  /*
   * K17. Taking the units back must leave every lock this record does NOT back
   * standing. When it can, the whole issue is undone through the ledger's
   * clawback (which releases any lock this record backs, if it cuts into one).
   * When it cannot, the reversal takes only what is free above those locks, the
   * rest stands as the record's debt, and the locks stand.
   */
  if (issued > 0) {
    const account = memberAccount(current.userId);
    const balance = await balanceOf(pool, account, current.tokenSlug);
    const locked = await lockedUnitsNow(pool, account, current.tokenSlug);
    const backed = await lockedUnitsBackedBy(pool, account, current.tokenSlug, current.id);
    if (balance - issued >= locked - backed.units) {
      const undone = await reverse(pool, current.postingKey, {
        from: account,
        to: EQUITY_MINT,
        tokenSlug: current.tokenSlug,
        amount: issued,
        note: reason.slice(0, 200),
      });
      if (!undone.ok) return refuse("ledger_refused", undone.error);
      duplicate = undone.duplicate;
    } else {
      const partial = await reverseIntoDebt(pool, current, issued, ending);
      if (!partial.ok) return partial;
      await reverseItsVoice(pool, current.id, reason);
      await tellLeaseOwners(pool, current.id, reason);
      return { ok: true, duplicate: false, record: toRecord((await moneyInRowById(pool, current.id)) as MoneyInRow) };
    }
  }
  // The status and the carry move together, under the same locks an issue takes.
  for (let attempt = 1; ; attempt++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockLedgerAccounts(conn, EQUITY_MINT, memberAccount(current.userId));
      const locked = await lockedMoneyInRowById(conn, current.id);
      if (locked?.status === "issued") {
        // Always readable: the record issued through this very key.
        const where = carryOf(current);
        if (where) await setCarry(conn, where.key, carryWithout(await lockedCarry(conn, where.key), current.amountMinor, issued));
        await moveMoneyIn(conn, current.id, "issued", "reversed", ending);
      }
      await conn.commit();
      break;
    } catch (e) {
      try { await conn.rollback(); } catch { /* already rolled back */ }
      if (!lostConcurrencyRace(e) || attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 25 * attempt + Math.floor(Math.random() * 25)));
    } finally {
      conn.release();
    }
  }
  await reverseItsVoice(pool, current.id, reason);
  await tellLeaseOwners(pool, current.id, reason);
  return { ok: true, duplicate, record: toRecord((await moneyInRowById(pool, current.id)) as MoneyInRow) };
}

/**
 * An issued record's Voice comes back with its units, on the whole reversal and
 * on one that leaves a debt (K17) alike: posted Voice through the ledger's
 * reversal, waiting Voice cancelled.
 */
async function reverseItsVoice(pool: Pool, id: string, reason: string): Promise<void> {
  const withVoice = (await moneyInRowById(pool, id)) as MoneyInRow;
  if (withVoice.voiceStatus === "issued") {
    const back = await reverse(pool, withVoice.voicePostingKey, { from: memberAccount(withVoice.userId), to: VOICE_MINT, tokenSlug: VILLAGE_VOICE, note: reason.slice(0, 200) });
    if (back.ok) await moveMoneyInVoice(pool, id, "issued", "reversed");
  } else if (withVoice.voiceStatus === "held" || withVoice.voiceStatus === "none") {
    await moveMoneyInVoice(pool, id, withVoice.voiceStatus, "reversed");
  }
}

/**
 * A REVERSAL THAT LEAVES A DEBT (K17), in one transaction: the record ends
 * `reversed` owing everything it issued, takes back what is free above the locks
 * it does not back (releasing any lock it does back that this cuts into), and
 * owes the rest. Its carry comes back as with any reversal.
 */
async function reverseIntoDebt(
  pool: Pool,
  record: MoneyInRow,
  issued: number,
  ending: { endedAt: Date; endedBy: string; endReason: string; dedupeKey: string },
): Promise<{ ok: true } | MoneyInRefusal> {
  const account = memberAccount(record.userId);
  for (let attempt = 1; ; attempt++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockLedgerAccounts(conn, EQUITY_MINT, account);
      const row = await lockedMoneyInRowById(conn, record.id);
      if (!row || row.status !== "issued") {
        await conn.rollback();
        return { ok: true };
      }
      const balance = await balanceOf(conn, account, row.tokenSlug);
      const locked = await lockedUnitsNow(conn, account, row.tokenSlug);
      const backed = await lockedUnitsBackedBy(conn, account, row.tokenSlug, row.id);
      const take = Math.max(0, Math.min(issued, balance - (locked - backed.units)));
      const where = carryOf(row);
      if (where) await setCarry(conn, where.key, carryWithout(await lockedCarry(conn, where.key), row.amountMinor, issued));
      await moveMoneyIn(conn, row.id, "issued", "reversed", ending);
      await setMoneyInDebt(conn, row.id, 0, issued);
      if (take > 0) {
        // What it takes from units a lock of its own holds frees that lock: the lease behind it is short now.
        if (backed.ids.length > 0 && balance - take < locked) await releaseLocksByIds(conn, backed.ids, `reversal:${row.id}`, new Date());
        const posted = await postTransferOn(conn, {
          from: account,
          to: EQUITY_MINT,
          tokenType: row.tokenSlug,
          amount: take,
          source: MONEY_IN_REPAY_SOURCE,
          sourceRef: row.id,
          description: "Units taken back: the money behind them never arrived",
          idempotencyKey: keys.moneyInRepay(villageId(), row.id, issued),
        });
        if (!posted.ok) {
          await conn.rollback();
          return refuse("ledger_refused", posted.error ?? "the ledger refused the repayment");
        }
        await setMoneyInDebt(conn, row.id, issued, issued - take);
      }
      await conn.commit();
      return { ok: true };
    } catch (e) {
      try { await conn.rollback(); } catch { /* already rolled back */ }
      if (!lostConcurrencyRace(e) || attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 25 * attempt + Math.floor(Math.random() * 25)));
    } finally {
      conn.release();
    }
  }
}

/**
 * Pay down every reversed record's debt from units that have since landed above
 * the person's locks (K17), oldest first. Safe to run any number of times: each
 * repayment is keyed on the debt it started from, and the debt only falls.
 */
export async function collectMoneyInDebts(pool: Pool, userId?: string): Promise<string[]> {
  const paid: string[] = [];
  for (const id of await moneyInIdsWithDebt(pool, userId)) {
    const first = await moneyInRowById(pool, id);
    if (!first) continue;
    const account = memberAccount(first.userId);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await lockLedgerAccounts(conn, EQUITY_MINT, account);
      const row = await lockedMoneyInRowById(conn, id);
      const owed = row?.debtUnits ?? 0;
      if (!row || owed <= 0) {
        await conn.rollback();
        continue;
      }
      const free = (await balanceOf(conn, account, row.tokenSlug)) - (await lockedUnitsNow(conn, account, row.tokenSlug));
      const take = Math.max(0, Math.min(owed, free));
      if (take <= 0) {
        await conn.rollback();
        continue;
      }
      const posted = await postTransferOn(conn, {
        from: account,
        to: EQUITY_MINT,
        tokenType: row.tokenSlug,
        amount: take,
        source: MONEY_IN_REPAY_SOURCE,
        sourceRef: row.id,
        description: "Units taken back: the money behind them never arrived",
        idempotencyKey: keys.moneyInRepay(villageId(), row.id, owed),
      });
      if (!posted.ok) {
        await conn.rollback();
        continue;
      }
      await setMoneyInDebt(conn, row.id, owed, owed - take);
      await conn.commit();
      paid.push(id);
    } catch (e) {
      try { await conn.rollback(); } catch { /* already rolled back */ }
      if (!lostConcurrencyRace(e)) throw e;
    } finally {
      conn.release();
    }
  }
  return paid;
}

/** Every reversed record that still owes units back: what a steward reads (K17). The person reads their own. */
export interface MoneyInDebt {
  recordId: string;
  userId: string;
  debtUnits: number;
  tokenSlug: string;
  receivedOn: string;
  endReason: string | null;
  /** A write-off waiting for its second steward (K24): who pressed first, and when; null when none waits. */
  writeOffFirstBy: string | null;
  writeOffFirstAt: string | null;
}

export async function moneyInDebts(pool: Pool): Promise<MoneyInDebt[]> {
  const out: MoneyInDebt[] = [];
  for (const id of await moneyInIdsWithDebt(pool)) {
    const r = await moneyInRowById(pool, id);
    if (r && r.debtUnits > 0) {
      out.push({
        recordId: r.id,
        userId: r.userId,
        debtUnits: r.debtUnits,
        tokenSlug: r.tokenSlug,
        receivedOn: r.receivedOn,
        endReason: r.endReason,
        writeOffFirstBy: r.writeOffFirstBy,
        writeOffFirstAt: iso(r.writeOffFirstAt),
      });
    }
  }
  return out;
}

/**
 * A LEAVER'S MONEY IN, AT THE EXIT (coordinator ruling K24), run by the settle
 * before it sweeps: every lock still standing on the leaver's account releases
 * (their leases end with them), then K17's pay-down takes their debts back from
 * the units that freed, and what is still owed comes back. A debt still owed
 * never stops the exit: it stays on its record, which stewards see through
 * `moneyInDebts`, until two of them write it off with a note
 * (`writeOffMoneyInDebt`). Safe to run again.
 */
export async function settleMoneyInForExit(
  pool: Pool,
  input: { userId: string; exitId: string; now?: Date },
): Promise<{ released: string[]; debtsPaid: string[]; stillOwed: Array<{ recordId: string; units: number }> }> {
  const released = await releaseActiveLocksOfAccount(pool, memberAccount(input.userId), `exit:${input.exitId}`, input.now ?? new Date());
  const debtsPaid = await collectMoneyInDebts(pool, input.userId);
  const stillOwed: Array<{ recordId: string; units: number }> = [];
  for (const id of await moneyInIdsWithDebt(pool, input.userId)) {
    const r = await moneyInRowById(pool, id);
    if (r && r.debtUnits > 0) stillOwed.push({ recordId: r.id, units: r.debtUnits });
  }
  return { released, debtsPaid, stillOwed };
}

/**
 * WRITE A DEBT OFF (K24): only two stewards together, both holding the power the
 * caller passes the live holders of, never the same person twice, and with a note
 * saying why. The record keeps the units written off, both names, the note and
 * the moment; its debt goes to 0. Nothing moves in the ledger: the units were
 * never there to take.
 */
/**
 * A WRITE-OFF BY TWO PRESSES (K24, through the stewards' route). The first steward's
 * press records their key and the note; a second press by ANOTHER person (K26: not
 * the same account and no address naming the same person, `byKeys` from the route)
 * writes the debt off with both names and the first note. The same person pressing
 * again only replaces their own first key. The decision is taken under the record's
 * row lock and committed before the write-off runs on its own connection, so no
 * connection is ever held while another is asked for.
 */
export type WriteOffPress = { ok: true; stage: "first" | "done"; duplicate: boolean; record: MoneyInRecord } | MoneyInRefusal;

export async function pressMoneyInWriteOff(
  pool: Pool,
  input: { id: string; by: string; byKeys: readonly string[]; note?: string; stewardHolders: readonly string[]; now?: Date },
): Promise<WriteOffPress> {
  const by = String(input.by ?? "").trim();
  const note = String(input.note ?? "").trim().slice(0, 2000);
  if (by === "" || by.includes(",") || by.length > 64) return refuse("writeoff_needs_two", "a write-off press names its steward");
  if (!new Set((input.stewardHolders ?? []).map(String)).has(by)) return refuse("writeoff_needs_two", "only a holder of the steward's power writes a debt off");
  const me = { id: by, keys: Array.from(new Set((input.byKeys ?? []).map(String))) };
  const conn = await pool.getConnection();
  let second: { first: string; note: string } | null = null;
  let firstPress: { duplicate: boolean } | null = null;
  try {
    await conn.beginTransaction();
    const row = await lockedMoneyInRowById(conn, input.id);
    if (!row) {
      await conn.rollback();
      return refuse("not_found", "no such money-in record");
    }
    if (row.debtUnits <= 0) {
      await conn.rollback();
      return { ok: true, stage: "done", duplicate: true, record: toRecord(row) };
    }
    const first = row.writeOffFirstBy ? { id: row.writeOffFirstBy, keys: parseKeys(row.writeOffFirstKeys) } : null;
    if (!first || samePerson(first, me)) {
      const why = note || (first ? row.writeOffFirstNote ?? "" : "");
      if (why === "") {
        await conn.rollback();
        return refuse("invalid", "a write-off says why");
      }
      await setWriteOffFirstKey(conn, row.id, { by, keys: JSON.stringify(me.keys), note: why, at: input.now ?? new Date() });
      firstPress = { duplicate: first !== null };
    } else {
      second = { first: first.id, note: row.writeOffFirstNote ?? note };
    }
    await conn.commit();
  } catch (e) {
    try { await conn.rollback(); } catch { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
  if (firstPress) return { ok: true, stage: "first", duplicate: firstPress.duplicate, record: toRecord((await moneyInRowById(pool, input.id)) as MoneyInRow) };
  const done = await writeOffMoneyInDebt(pool, { id: input.id, by: [second!.first, by], note: second!.note, stewardHolders: input.stewardHolders, now: input.now });
  return done.ok ? { ok: true, stage: "done", duplicate: done.duplicate, record: done.record } : done;
}

/** The person keys a first press stored, as JSON; none when unreadable. */
function parseKeys(stored: string | null): string[] {
  try {
    const v = JSON.parse(stored ?? "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export async function writeOffMoneyInDebt(
  pool: Pool,
  input: { id: string; by: readonly [string, string]; note: string; stewardHolders: readonly string[]; now?: Date },
): Promise<MoveOutcome> {
  const by = (input.by ?? []).map((s) => String(s ?? "").trim());
  const note = String(input.note ?? "").trim();
  if (by.length !== 2 || by.some((s) => s === "" || s.includes(",") || s.length > 64)) return refuse("writeoff_needs_two", "a debt is written off by two stewards together, each named");
  if (by[0] === by[1]) return refuse("writeoff_needs_two", "a debt is written off by two different stewards, never one person twice");
  const holders = new Set((input.stewardHolders ?? []).map((s) => String(s)));
  if (!holders.has(by[0]) || !holders.has(by[1])) return refuse("writeoff_needs_two", "both who write a debt off hold the steward's power");
  if (note === "") return refuse("invalid", "a write-off says why");
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const row = await lockedMoneyInRowById(conn, input.id);
    if (!row) {
      await conn.rollback();
      return refuse("not_found", "no such money-in record");
    }
    if (row.debtUnits <= 0) {
      await conn.rollback();
      return { ok: true, duplicate: true, record: toRecord(row) };
    }
    await writeOffMoneyInDebtRow(conn, row.id, row.debtUnits, { by: by.join(","), note: note.slice(0, 2000), at: input.now ?? new Date() });
    await conn.commit();
    const after = (await moneyInRowById(conn, row.id)) as MoneyInRow;
    return { ok: true, duplicate: false, record: toRecord(after) };
  } catch (e) {
    try { await conn.rollback(); } catch { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
}

/** Tell the lease's owner about every lock a record's reversal released. Safe to call again. */
async function tellLeaseOwners(pool: Pool, recordId: string, reason: string): Promise<void> {
  if (!leaseShortListener) return;
  for (const lock of await locksReleasedBy(pool, `reversal:${recordId}`)) {
    await leaseShortListener(pool, {
      lockRef: lock.lockRef,
      reversalRef: `money-in-reversal:${recordId}`,
      reason: `The money behind this lease was taken back: ${reason}`.slice(0, 500),
    });
  }
}

/**
 * HOW MANY RECORDS WAIT ON THE LEGAL SWITCH: held cash, for the village and for
 * each campaign (by its earmark), with the units each group is worth on its own
 * (before any carry). Counts and units, no names.
 */
export async function heldMoneyInCounts(
  pool: Pool,
): Promise<{ village: { records: number; units: number }; byCampaign: Record<string, { records: number; units: number }> }> {
  const village = { records: 0, units: 0 };
  const byCampaign: Record<string, { records: number; units: number }> = {};
  for (const g of await heldMoneyInByEarmark(pool)) {
    village.records += g.records;
    village.units += g.units;
    if (isCampaignEarmark(g.earmark)) {
      const campaignId = g.earmark.slice("campaign:".length);
      const prior = byCampaign[campaignId] ?? { records: 0, units: 0 };
      byCampaign[campaignId] = { records: prior.records + g.records, units: prior.units + g.units };
    }
  }
  return { village, byCampaign };
}

// ── Reads ───────────────────────────────────────────────────────────────────

export async function moneyInRecord(pool: Pool, id: string): Promise<MoneyInRecord | null> {
  const row = await moneyInRowById(pool, id);
  return row ? toRecord(row) : null;
}

/** How many ids one issued read asks the database about at a time. */
export const ISSUED_READ_BATCH = 500;

/**
 * WHICH OF THESE ISSUED, IN ONE QUESTION PER BATCH: the reader for FLOW's issued heal (ADV round 3). The heal asked
 * money_in about each candidate in turn and starved behind records that never issue (findings 5 and LH2). Of the ids
 * given, the records that issued, each with its issue time as money_in keeps it (the ISO string `moneyInRecord`
 * gives) and its issued units. Any number of ids, each asked once, ISSUED_READ_BATCH at a time, the filter in the
 * database. A record that waits, ended, or that money_in does not know is absent.
 */
export async function issuedMoneyInAmong(pool: Pool, ids: readonly string[]): Promise<Array<{ id: string; issuedAt: string | null; issuedUnits: number | null }>> {
  return amongInBatches(ids, async (batch) =>
    (await issuedMoneyInRowsAmong(pool, batch)).map((r) => ({ id: r.id, issuedAt: iso(r.issuedAt), issuedUnits: r.issuedUnits })),
  );
}

/**
 * WHICH OF THESE WERE REVERSED, IN ONE QUESTION PER BATCH: the twin of `issuedMoneyInAmong`, for FLOW's heal (K36 c;
 * ADV round 4, H2). A record reversed before the heal reached it kept its delivery a candidate every morning, and the
 * issued reader cannot see it. Of the ids given, the records whose status is `reversed`, each with when it ended and,
 * when it had issued before it was reversed, its issue time (null for one reversed before it issued, as a record
 * held while cash was off is). Any number of ids, each asked once, ISSUED_READ_BATCH at a time, the filter in the
 * database, in id order. A record in any other status, or one money_in does not know, is absent.
 */
export async function reversedMoneyInAmong(pool: Pool, ids: readonly string[]): Promise<Array<{ id: string; endedAt: string | null; issuedAt: string | null }>> {
  return amongInBatches(ids, async (batch) =>
    (await reversedMoneyInRowsAmong(pool, batch)).map((r) => ({ id: r.id, endedAt: iso(r.endedAt), issuedAt: iso(r.issuedAt) })),
  );
}

/**
 * WHICH OF THESE WERE DECLINED, IN ONE QUESTION PER BATCH: the twin of `reversedMoneyInAmong`, for FLOW's heal
 * (K39 e: a delivery whose record was declined is K38's twin, and leaves the heal's candidates and the Delivered
 * tally). Of the ids given, the records whose status is `declined`, each with when it ended. A declined record never
 * issued (only a record waiting, in its notice, held or signed off and not yet posted may be declined), so there is
 * no issue time. Any number of ids, each asked once, ISSUED_READ_BATCH at a time, the filter in the database, in id
 * order. A record in any other status, or one money_in does not know, is absent.
 */
export async function declinedMoneyInAmong(pool: Pool, ids: readonly string[]): Promise<Array<{ id: string; endedAt: string | null }>> {
  return amongInBatches(ids, async (batch) => (await declinedMoneyInRowsAmong(pool, batch)).map((r) => ({ id: r.id, endedAt: iso(r.endedAt) })));
}

/**
 * WHICH OF THESE THEIR PERSON DISOWNED, IN ONE QUESTION PER BATCH: the twin of `declinedMoneyInAmong`, for FLOW's
 * heal (K39 e covers every money_in ending that never issues: declined, disowned, and reversed before it issued). Of
 * the ids given, the records whose status is `disowned`, each with when it ended. A disowned record never issued (its
 * person may disown it only before their yes, or while a hold keeps it from issuing), so there is no issue time. Any
 * number of ids, each asked once, ISSUED_READ_BATCH at a time, the filter in the database, in id order. A record in
 * any other status, or one money_in does not know, is absent.
 */
export async function disownedMoneyInAmong(pool: Pool, ids: readonly string[]): Promise<Array<{ id: string; endedAt: string | null }>> {
  return amongInBatches(ids, async (batch) => (await disownedMoneyInRowsAmong(pool, batch)).map((r) => ({ id: r.id, endedAt: iso(r.endedAt) })));
}

/** Each id once, blanks dropped, asked ISSUED_READ_BATCH at a time, the answers joined in the order they came. */
async function amongInBatches<T>(ids: readonly string[], read: (batch: string[]) => Promise<T[]>): Promise<T[]> {
  const unique = Array.from(new Set(ids.map(String).filter((v) => v !== "")));
  const out: T[] = [];
  for (let i = 0; i < unique.length; i += ISSUED_READ_BATCH) out.push(...(await read(unique.slice(i, i + ISSUED_READ_BATCH))));
  return out;
}

// ── K46 (e): a TEST campaign's money in, removed with it (ENGINE's removal; the coordinator, 14 Dec 2026, under R53) ──

/**
 * Every ledger key a record could have posted under: its issue and the reversal of its issue, and on this branch its
 * Voice (X6: `money-in-voice:<v>:<id>`) and the reversal of that.
 */
export function ledgerKeysOfRecord(row: MoneyInRow): string[] {
  const voice = row.voicePostingKey ? [row.voicePostingKey, keys.reversal(villageId(), row.voicePostingKey)] : [];
  return [row.postingKey, keys.reversal(villageId(), row.postingKey), ...voice];
}

/** Why one of a campaign's money-in records may not be removed, as ENGINE's `reachedLedger` names it. */
export type MoneyInReach = "money_in.issued" | "money_in.debt_or_write_off" | "money_in.ledger_posting" | "money_in.lock_stands";

/**
 * A campaign's money-in records, locked by primary key on the caller's connection. Found by the campaign's earmark with a
 * plain read first: `earmark` has no index, and a locking read over a scan would lock every row it passed.
 */
async function lockedCampaignRecords(conn: PoolConnection, campaignId: string): Promise<MoneyInRow[]> {
  const id = String(campaignId ?? "").trim();
  const earmarked = normalizeEarmark(`campaign:${id}`);
  if (id === "" || !earmarked.ok || !isCampaignEarmark(earmarked.earmark)) throw new Error(`money_in: ${JSON.stringify(id)} names no campaign (K46)`);
  const campaignEarmark = earmarked.earmark;
  const ids = await moneyInIdsByEarmark(conn, campaignEarmark);
  return (await lockedMoneyInRowsByIds(conn, ids)).filter((r) => r.earmark === campaignEarmark);
}

/** What stops these locked records from being removed: each that issued, owes or had units written off, posted, or backs a standing lock. */
async function removalBlockers(conn: PoolConnection, rows: readonly MoneyInRow[]): Promise<Array<{ reach: MoneyInReach; recordId: string }>> {
  const out: Array<{ reach: MoneyInReach; recordId: string }> = [];
  for (const r of rows) {
    if (r.status === "issued" || r.issuedAt !== null || r.issuedUnits !== null) out.push({ reach: "money_in.issued", recordId: r.id });
    if (r.debtUnits > 0 || r.writtenOffUnits > 0) out.push({ reach: "money_in.debt_or_write_off", recordId: r.id });
  }
  const posted = new Set((await ledgerKeysAmong(conn, rows.flatMap(ledgerKeysOfRecord))).map((k) => k.toLowerCase()));
  for (const r of rows) {
    if (ledgerKeysOfRecord(r).some((k) => posted.has(k.toLowerCase()))) out.push({ reach: "money_in.ledger_posting", recordId: r.id });
  }
  const backing = await lockBackingOfRecords(conn, rows.map((r) => r.id));
  for (const recordId of Array.from(new Set(backing.filter((b) => b.releasedAt === null).map((b) => b.recordId)))) out.push({ reach: "money_in.lock_stands", recordId });
  return out;
}

/**
 * ENGINE'S `reachedLedger` FOR A TEST CAMPAIGN (K46 e), on ENGINE's connection inside its removal's one transaction,
 * after the campaign row: what of money_in reached a ledger, as `<reach>:<recordId>`, or [] when nothing did. Locks the
 * campaign's records (the lock order ENGINE gives: the campaign, then money_in, then ENGINE's offers and deliveries).
 * Takes no other connection. The offers ENGINE names are not needed: every record of the campaign carries its earmark,
 * a delivery whose own write never landed included.
 */
export async function moneyInLedgerReachOfCampaign(conn: PoolConnection, campaignId: string): Promise<string[]> {
  return (await removalBlockers(conn, await lockedCampaignRecords(conn, campaignId))).map((b) => `${b.reach}:${b.recordId}`);
}

/**
 * ENGINE'S `remove` FOR A TEST CAMPAIGN (K46 e), on ENGINE's connection inside the same transaction: deletes every
 * money-in record earmarked to the campaign, standing and ended, the backing rows that name them, the released locks only
 * they backed, and the empty carry rows at their keys (a carry row that holds value belongs to records that issued
 * elsewhere, and stays). It checks again what `reachedLedger` checks and THROWS, removing nothing, if any record issued,
 * owes or had units written off, posted, or backs a standing lock, so ENGINE's whole removal rolls back. Every DELETE
 * says its rule again in its WHERE. Whether the campaign is marked TEST is ENGINE's to check before it calls.
 */
export async function removeCampaignMoneyIn(
  conn: PoolConnection,
  campaignId: string,
): Promise<{ moneyIn: number; moneyInLockLinks: number; moneyInLocks: number; moneyInCarries: number }> {
  const rows = await lockedCampaignRecords(conn, campaignId);
  const blockers = await removalBlockers(conn, rows);
  if (blockers.length > 0) {
    throw new Error(`money_in will not remove campaign ${String(campaignId).trim()}'s money in: ${blockers.map((b) => `${b.reach}:${b.recordId}`).join(", ")} (K46)`);
  }
  const recordIds = rows.map((r) => r.id);
  if (recordIds.length === 0) return { moneyIn: 0, moneyInLockLinks: 0, moneyInLocks: 0, moneyInCarries: 0 };
  const lockIds = Array.from(new Set((await lockBackingOfRecords(conn, recordIds)).map((b) => b.lockId)));
  const mine = new Set(recordIds);
  const allBacking = await backingRecordsOfLocks(conn, lockIds);
  // A lock any other record also backs stays; only its link to these records goes.
  const onlyThese = lockIds.filter((l) => allBacking.filter((b) => b.lockId === l).every((b) => mine.has(b.recordId)));
  const carryKeys = new Map<string, CarryKey>();
  for (const r of rows) {
    const c = carryOf(r);
    if (c) carryKeys.set(JSON.stringify(c.key), c.key);
  }
  const emptyCarries = (await carryRowsAt(conn, Array.from(carryKeys.values()))).filter((c) => c.paidMinor === 0 && c.issuedUnits === 0);

  const moneyInLockLinks = await deleteLockBackingOfRecords(conn, recordIds);
  const moneyInLocks = await deleteReleasedUnitLocks(conn, onlyThese);
  let moneyInCarries = 0;
  for (const c of emptyCarries) {
    if (await deleteEmptyCarry(conn, { userId: c.userId, tokenSlug: c.tokenSlug, currency: c.currency, rateKey: c.rateKey, campaignId: c.campaignId })) moneyInCarries++;
  }
  const moneyIn = await deleteNeverIssuedMoneyIn(conn, recordIds);
  if (moneyIn !== recordIds.length) {
    throw new Error(`money_in: ${recordIds.length - moneyIn} of campaign ${String(campaignId).trim()}'s money-in records changed under the lock; nothing was removed (K46)`);
  }
  return { moneyIn, moneyInLockLinks, moneyInLocks, moneyInCarries };
}

/** One person's records, newest first. Theirs to read; a members-wide surface shows none of it (E6). */
export async function moneyInFor(pool: Pool, userId: string): Promise<MoneyInRecord[]> {
  return (await moneyInRowsForUser(pool, userId)).map(toRecord);
}

/**
 * HOW EACH MEMBER'S EQUITY UNITS WERE GOT: R18's behind-the-scenes distinction.
 *
 * One token, so one balance; the source on each row is the provenance. This is
 * the same read `workEarnedVoice` makes for Voice (server/lib/voiceProvenance.ts),
 * over the same three generic statements: every posting out of the equity
 * faucet to the member, summed by source, net of the clawback mirrors that
 * undid them (each attributed to the source of the posting its key names).
 * A mirror whose original cannot be found is reported as `unattributed`.
 *
 * Units issued, not units held: a claim across to Hypha or an exit sweep takes
 * from the balance as a whole and is not a change in how the units were got.
 */
export async function equityProvenance(
  pool: Pool,
  userIds: readonly string[],
): Promise<Map<string, { bySource: Record<string, number>; unattributed: number }>> {
  const ids = Array.from(new Set(userIds.map(String)));
  const out = new Map<string, { bySource: Record<string, number>; unattributed: number }>();
  if (ids.length === 0) return out;
  const accounts = ids.map((id) => memberAccount(id));
  const byAccount = new Map<string, { bySource: Record<string, number>; unattributed: number }>();
  accounts.forEach((a) => byAccount.set(a, { bySource: {}, unattributed: 0 }));
  for (const m of await mintedBySource(pool, EARNED_EQUITY, EQUITY_MINT, accounts)) {
    const entry = byAccount.get(m.account);
    if (entry) entry.bySource[m.source] = (entry.bySource[m.source] ?? 0) + m.total;
  }
  const mirrors = await clawbacksToFaucet(pool, EARNED_EQUITY, EQUITY_MINT, accounts);
  const originals = Array.from(new Set(mirrors.map((r) => originalKeyOf(r.key)).filter((k): k is string => k !== null)));
  const sourceOf = await sourcesOfKeys(pool, EARNED_EQUITY, originals);
  for (const r of mirrors) {
    const entry = byAccount.get(r.account);
    if (!entry) continue;
    const original = originalKeyOf(r.key);
    const source = original === null ? undefined : sourceOf.get(original);
    if (source === undefined) entry.unattributed += r.amount;
    else entry.bySource[source] = (entry.bySource[source] ?? 0) - r.amount;
  }
  ids.forEach((id, i) => out.set(id, byAccount.get(accounts[i]) as { bySource: Record<string, number>; unattributed: number }));
  return out;
}
