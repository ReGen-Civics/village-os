/**
 * LANE FLOW'S READS AND WRITES ON ENGINE'S CROWDPOOL TABLES (drizzle/0471_crowdpool_village_campaigns.sql, first as 9999_, vendored
 * from wt/crowdpool-engine 5e910b48). SQL only: the rules live in server/lib/crowdpoolDelivery.ts,
 * server/lib/crowdpoolJobs.ts and server/routes/crowdpoolShare.ts, which name what they need as interfaces and are
 * handed these.
 *
 * Reuses ENGINE's own repo wherever it already answers (`campaignBySlug`, `listCampaigns`, `offersOfCampaign`,
 * `needsOf`, `moveOffer`, `appendOfferEvent`), so a campaign or an offer is read one way.
 *
 * ENGINE's v1.2 store (wt/crowdpool-engine ecbccd25) carries `received_on` on deliveries (the arrival day every rule
 * about arrival reads, K8) and `first_shared_at` on campaigns (a withdrawn document for a campaign once shared, a 404
 * for one never shared).
 *
 * THE CARRY (contract v1.2.2): ENGINE's `crowdpool_token_carry` (campaign_id, user_id, rate_key, paid_minor,
 * issued_units; one row per person per campaign per rate). On a schema without the table `lockCarry` answers
 * `EMPTY_CARRY` and `saveCarry` keeps nothing, which is the behaviour before the carry (each posting floored alone).
 * Only MySQL's "no such table" answers that way; every other error throws.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { EMPTY_CARRY, GOODS_KINDS, inTier, type CampaignStatus, type CofounderEntry, type Offer, type PartKind, type TokenRate } from "../../shared/crowdpool";
import { campaignById, campaignBySlug, inTransaction, listCampaigns, needsOf } from "./crowdpool";
import { campaignIsTest } from "../lib/crowdpoolTestMark";
import { appendOfferEvent, moveOffer, offerById, offersOfCampaign } from "./crowdpoolOffers";
import type { DeliveryFacts, DeliveryOutcome, DeliveryStore, EndedRecord, SecondKeyCandidate, SetAsideMark } from "../lib/crowdpoolDelivery";
import type { AcceptedOffer, Addressee, CrowdpoolJobStore, JobCampaign, LapsedOffer, OpenDelivery } from "../lib/crowdpoolJobs";
import type { ShareSourceCampaign } from "../routes/crowdpoolShare";

type Db = Pool | PoolConnection;

const at = (v: unknown): Date | null => {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
/** A DATE column: the pool runs at `timezone: 'Z'` (server/db/pool.ts), so a Date here is UTC midnight of that day. */
const day = (v: unknown): string => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").slice(0, 10));

// ── Deliveries (crowdpoolDelivery.ts) ───────────────────────────────────────

/**
 * K35 (d): what money_in's record differed in from a delivery's ask is kept in the row's `holds_json` beside its holds,
 * each as `differs:<fact>`, since the row has no column of its own for it. Every reader here splits the two apart
 * (`splitHolds`), so a hold list never carries one and the stewards' list names each in `moneyInDiffers`.
 */
export const DIFFERS_MARK = "differs:";

/**
 * K41 (c), ROOM's ask: each money_in record a delivery had before it was recorded again, kept in `holds_json` as
 * `earlier:<status>:<record>:<recorded by>` (oldest first), as `differs:` is. Never a hold: every reader splits it out
 * (`splitHolds`), the stewards' list serves it as `earlierMoneyIn`, and an exact read of a hold ("declined") never
 * matches one.
 */
export const EARLIER_MARK = "earlier:";

/** A record a delivery had before it was recorded again (K41 c): how it ended, and who recorded it. */
export interface EarlierMoneyIn {
  id: string;
  status: EndedRecord;
  recordedBy: string | null;
}

const earlierMark = (e: EarlierMoneyIn): string => `${EARLIER_MARK}${e.status}:${e.id}:${e.recordedBy ?? ""}`;

function earlierOf(mark: string): EarlierMoneyIn | null {
  const [status, id, ...by] = mark.slice(EARLIER_MARK.length).split(":");
  if ((status !== "declined" && status !== "disowned" && status !== "reversed") || !id) return null;
  const recordedBy = by.join(":");
  return { id, status, recordedBy: recordedBy === "" ? null : recordedBy };
}

const isMark = (h: string): boolean => h.startsWith(DIFFERS_MARK) || h.startsWith(EARLIER_MARK);

/** A row's `holds_json`, written: its holds, what money_in's record differed in, and its earlier records, in that order. */
export function holdsWithDiffers(holds: readonly string[], differs: readonly string[] | undefined, earlier: readonly EarlierMoneyIn[] = []): string[] {
  return [...holds.filter((h) => !isMark(h)), ...Array.from(new Set(differs ?? [])).map((d) => `${DIFFERS_MARK}${d}`), ...earlier.map(earlierMark)];
}

/**
 * K36 (c), ADV round 4 (H2): money_in's own status for a record reversed (ECON's `reverseMoneyIn`), and the one hold its
 * delivery reads from then on. A delivery the heal set aside keeps it in `holds_json` (`recordSetAside`), which is what
 * keeps it out of the issued heal's candidates; the read says it as soon as money_in's record does.
 */
export const REVERSED_HOLD: SetAsideMark = "reversed";

/**
 * K39 (e), ADV round 6: money_in's own status for a record a sign-off holder refused (`declineMoneyIn`), and the one hold
 * its delivery reads from then on: K38's twin. The record never issues, so the delivery leaves the heal and every
 * delivered figure, as a reversed one does.
 */
export const DECLINED_HOLD = "declined";

/**
 * K39 (e), widened by the coordinator: money_in's own status for a record its person disowned ("it never left my bank"),
 * and the hold its delivery reads from then on. It never issues either, so it is set aside as a declined one is.
 */
export const DISOWNED_HOLD = "disowned";

/** The marks that set a delivery aside (K36 c, K38, K39 e): it will never issue, or its units were taken back. */
export const SET_ASIDE_HOLDS: readonly SetAsideMark[] = [REVERSED_HOLD, DECLINED_HOLD, DISOWNED_HOLD];

/** The hold a money_in delivery carries until it issues (K39 f: dropped once it is stamped issued). */
export const AWAITING_MONEY_IN = "awaiting-money-in";

/**
 * SQL: the holds column `col` holds no set-aside mark. Takes `SET_ASIDE_HOLDS` as its parameters, in order. A NULL column
 * holds nothing.
 */
const notSetAside = (col: string): string => SET_ASIDE_HOLDS.map(() => `NOT JSON_CONTAINS(COALESCE(${col}, JSON_ARRAY()), JSON_QUOTE(?))`).join(" AND ");

/**
 * What a delivery's holds read as. Once money_in's record says reversed (K36 c), declined or disowned (K39 e), only that, never
 * "awaiting money in" for a record that will not issue. A delivery stamped issued never reads `awaiting-money-in` (K39 f,
 * a row stamped before the store dropped it included). Otherwise the holds as stored. A delivery with no record, or with
 * no reader wired, reads what is stored, which says how its record ended once the heal set it aside.
 */
export function holdsRead(stored: readonly string[], record: { status: string } | undefined, issued = false): string[] {
  if (record !== undefined && (SET_ASIDE_HOLDS as readonly string[]).includes(record.status)) return [record.status];
  return issued ? stored.filter((h) => h !== AWAITING_MONEY_IN) : [...stored];
}

/** K41 (c), K44 (c): how a delivery's record ended, from its stored holds, when it is one a first key may record again. */
function endedRecordOf(holds: readonly string[]): EndedRecord | null {
  if (holds.includes(DECLINED_HOLD)) return "declined";
  if (holds.includes(DISOWNED_HOLD)) return "disowned";
  if (holds.includes(REVERSED_HOLD)) return "reversed";
  return null;
}

/** K39 f: a delivery just stamped issued no longer waits for money in. Its other holds and what differed stay. */
async function dropAwaitingMoneyIn(conn: PoolConnection, deliveryId: string): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT holds_json FROM crowdpool_deliveries WHERE id = ?", [deliveryId]);
  const { holds, differs, earlier } = splitHolds(rows[0]?.holds_json);
  if (!holds.includes(AWAITING_MONEY_IN)) return;
  await conn.query("UPDATE crowdpool_deliveries SET holds_json = ? WHERE id = ?", [JSON.stringify(holdsWithDiffers(holds.filter((h) => h !== AWAITING_MONEY_IN), differs, earlier)), deliveryId]);
}

/**
 * A row's `holds_json`, read: its holds, the facts money_in's record differed in, and its earlier records (K41 c).
 * Anything unreadable is none of them.
 */
export function splitHolds(raw: unknown): { holds: string[]; differs: string[]; earlier: EarlierMoneyIn[] } {
  let list: unknown;
  try {
    list = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    list = [];
  }
  const all = Array.isArray(list) ? list.map(String) : [];
  return {
    holds: all.filter((h) => !isMark(h)),
    differs: all.filter((h) => h.startsWith(DIFFERS_MARK) && h.length > DIFFERS_MARK.length).map((h) => h.slice(DIFFERS_MARK.length)),
    earlier: all.filter((h) => h.startsWith(EARLIER_MARK)).map(earlierOf).filter((e): e is EarlierMoneyIn => e !== null),
  };
}

/** ENGINE's `crowdpool_deliveries`, as `DeliveryStore`. Every call runs on the caller's transaction. */
/**
 * The deliveries a condition names and what each needs, in two reads however many there are (H3 of K60's review). `lock`:
 * `SELECT ... FOR UPDATE` (the press, the heal); without it, reads that lock nothing (K60's live view of what an unpaid
 * delivery waits for).
 */
async function deliveryFacts(db: Db, where: string, params: unknown[], lock: boolean): Promise<DeliveryFacts[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT d.id, d.offer_id, d.part_id, d.due_on, d.value_minor, d.confirmed_at, d.confirmed_by, d.second_key_by, d.said_at, d.paused_at, d.issued_at, d.money_in_id, d.holds_json, " +
      "p.kind, p.holder_ref, o.campaign_id, o.user_id AS maker, o.email_key AS maker_email_key, o.confirmed_at AS offer_confirmed_at, o.state AS offer_state, h.user_id AS holder_user, d.received_on, " +
      "EXISTS(SELECT 1 FROM crowdpool_offer_parts rp WHERE rp.offer_id = d.offer_id AND rp.kind = 'role' AND (rp.add_on IS NULL OR rp.add_on = 'accepted')) AS has_role " +
      "FROM crowdpool_deliveries d " +
      "JOIN crowdpool_offer_parts p ON p.offer_id = d.offer_id AND p.id = d.part_id " +
      "JOIN crowdpool_offers o ON o.id = d.offer_id " +
      "LEFT JOIN crowdpool_offer_holders h ON h.offer_id = p.offer_id AND h.ref = p.holder_ref " +
      `WHERE ${where}${lock ? " FOR UPDATE" : " ORDER BY d.id"}`,
    params,
  );
  if (rows.length === 0) return [];
  const [holders] = await db.query<RowDataPacket[]>("SELECT offer_id, user_id, email_key, verified_at FROM crowdpool_offer_holders WHERE offer_id IN (?)", [Array.from(new Set(rows.map((r) => String(r.offer_id))))]);
  const byOffer = new Map<string, RowDataPacket[]>();
  for (const h of holders) byOffer.set(String(h.offer_id), [...(byOffer.get(String(h.offer_id)) ?? []), h]);
  return rows.map((r) => factsOf(r, byOffer.get(String(r.offer_id)) ?? []));
}

/** An offer in one of these stands; one withdrawn after its person confirmed it does not. */
const STANDING_OFFER: readonly string[] = ["confirmed", "delivering", "complete"];

/** One delivery's row and its offer's named holders, as facts. PURE. */
function factsOf(r: RowDataPacket, named: readonly RowDataPacket[]): DeliveryFacts {
  const people = Array.from(new Set([...(r.maker == null ? [] : [String(r.maker)]), ...named.filter((n) => n.user_id != null).map((n) => String(n.user_id))]));
  // K6, K10 through a household (ENGINE's K16): each holder's address once they VERIFIED it, beside the maker's own.
  const holderKeys = named.filter((n) => n.email_key != null && n.verified_at != null).map((n) => String(n.email_key).trim().toLowerCase());
  // A part named under a holder earns for that holder, and for nobody while they have no account (L10).
  const recipient = r.holder_ref != null ? (r.holder_user == null ? null : String(r.holder_user)) : r.maker == null ? null : String(r.maker);
  const kept = splitHolds(r.holds_json);
  return {
    id: String(r.id),
    partId: String(r.part_id),
    offerId: String(r.offer_id),
    campaignId: String(r.campaign_id),
    kind: String(r.kind) as PartKind,
    dueOn: day(r.due_on),
    valueMinor: Number(r.value_minor),
    recipientUserId: recipient,
    offerPeople: people,
    offerEmailKeys: Array.from(new Set([...(r.maker_email_key == null || String(r.maker_email_key).trim() === "" ? [] : [String(r.maker_email_key).trim().toLowerCase()]), ...holderKeys])),
    offerConfirmed: r.offer_confirmed_at != null,
    offerHasRole: Number(r.has_role) === 1,
    confirmedBy: r.confirmed_by == null ? null : String(r.confirmed_by),
    confirmedAt: at(r.confirmed_at),
    secondKeyBy: r.second_key_by == null ? null : String(r.second_key_by),
    receivedOn: r.received_on == null ? null : day(r.received_on),
    saidAt: at(r.said_at),
    pausedAt: at(r.paused_at),
    issuedAt: at(r.issued_at),
    moneyInId: r.money_in_id == null ? null : String(r.money_in_id),
    endedRecord: endedRecordOf(kept.holds),
    earlierMoneyIn: kept.earlier.map((e) => e.id),
    offerStands: STANDING_OFFER.includes(String(r.offer_state)),
    refusedBefore: kept.holds.includes("refused"),
  };
}

/**
 * K63: every delivery of one offer, as facts, by its due day. `lock` for the press that records a leaving, which holds the
 * campaign's row and the offer's already; without it, the dry run's read.
 */
export async function deliveryFactsOfOffer(db: Db, offerId: string, lock: boolean): Promise<DeliveryFacts[]> {
  return (await deliveryFacts(db, "d.offer_id = ?", [offerId], lock)).sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id));
}

/**
 * K63 point 8: the running role period cut to the part worked, before it is confirmed. The row keeps its id, so its one
 * posting key stays the same. Never a confirmed row. True when it was cut.
 */
export async function cutDelivery(conn: PoolConnection, deliveryId: string, to: { dueOn: string; valueMinor: number }): Promise<boolean> {
  const [r]: any = await conn.query("UPDATE crowdpool_deliveries SET due_on = ?, value_minor = ? WHERE id = ? AND confirmed_at IS NULL", [to.dueOn, to.valueMinor, deliveryId]);
  return Number(r?.affectedRows ?? 0) === 1;
}

export const deliveryStore: DeliveryStore = {
  // K50 finding 3: the offer first. Read on the pool before the press's transaction opens; a delivery's offer never changes.
  async offerOfDelivery(pool, of) {
    const [rows] = await pool.query<RowDataPacket[]>(
      "deliveryId" in of ? "SELECT offer_id FROM crowdpool_deliveries WHERE id = ?" : "SELECT offer_id FROM crowdpool_deliveries WHERE money_in_id = ? ORDER BY id LIMIT 1",
      ["deliveryId" in of ? of.deliveryId : of.moneyInId],
    );
    return rows[0] ? String(rows[0].offer_id) : null;
  },
  async lockOffer(conn, offerId) {
    await conn.query("SELECT id FROM crowdpool_offers WHERE id = ? FOR UPDATE", [offerId]);
  },
  lockForUpdate: async (conn, deliveryId) => (await deliveryFacts(conn, "d.id = ?", [deliveryId], true))[0] ?? null,
  // K60 G1, G2: confirmed, no record id, nothing issued, not goods (the heal records goods), not set aside: cash a steward
  // records again, or work its first key pays. Read without a lock; the press locks it.
  pressCandidates: (conn, campaignId) =>
    deliveryFacts(
      conn,
      `d.confirmed_at IS NOT NULL AND d.money_in_id IS NULL AND d.issued_at IS NULL AND p.kind NOT IN (?) AND ${notSetAside("d.holds_json")}${campaignId === null ? "" : " AND o.campaign_id = ?"}`,
      [[...GOODS_KINDS], ...SET_ASIDE_HOLDS, ...(campaignId === null ? [] : [campaignId])],
      false,
    ),
  async recordConfirm(conn, deliveryId, c) {
    await conn.query("UPDATE crowdpool_deliveries SET confirmed_at = ?, confirmed_by = ?, received_on = ? WHERE id = ? AND confirmed_at IS NULL", [c.confirmedAt, c.confirmedBy, c.receivedOn, deliveryId]);
  },
  async recordSignOff(conn, deliveryId, c) {
    const [r]: any = await conn.query("UPDATE crowdpool_deliveries SET second_key_by = ?, issued_at = COALESCE(issued_at, ?) WHERE id = ? AND second_key_by IS NULL", [c.secondKeyBy, c.issuedAt, deliveryId]);
    if (c.issuedAt && Number(r?.affectedRows ?? 0) === 1) await dropAwaitingMoneyIn(conn, deliveryId);
  },
  async recordOutcome(conn, deliveryId, o: DeliveryOutcome) {
    // K39 f: an outcome that issued waits for nothing from money_in. K41 c: the earlier records the row names stay.
    const holds = o.issuedAt ? o.holds.filter((h) => h !== AWAITING_MONEY_IN) : o.holds;
    const [rows] = await conn.query<RowDataPacket[]>("SELECT holds_json FROM crowdpool_deliveries WHERE id = ?", [deliveryId]);
    const { earlier } = splitHolds(rows[0]?.holds_json);
    await conn.query(
      "UPDATE crowdpool_deliveries SET token_slug = ?, token_units = ?, holds_json = ?, posting_key = ?, money_in_id = ?, issued_at = ? WHERE id = ?",
      [o.tokenSlug, o.tokenUnits, JSON.stringify(holdsWithDiffers(holds, o.moneyInDiffers, earlier)), o.postingKey, o.moneyInId, o.issuedAt, deliveryId],
    );
  },
  async deliveryOfMoneyIn(conn, moneyInId) {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM crowdpool_deliveries WHERE money_in_id = ? ORDER BY id LIMIT 1", [moneyInId]);
    return rows[0] ? String(rows[0].id) : null;
  },
  async recordReceivedOn(conn, deliveryId, receivedOn) {
    await conn.query("UPDATE crowdpool_deliveries SET received_on = ? WHERE id = ? AND received_on IS NULL", [receivedOn, deliveryId]);
  },
  async recordIssued(conn, deliveryId, issuedAt) {
    const [r]: any = await conn.query("UPDATE crowdpool_deliveries SET issued_at = ? WHERE id = ? AND issued_at IS NULL", [issuedAt, deliveryId]);
    const stamped = Number(r?.affectedRows ?? 0) === 1;
    if (stamped) await dropAwaitingMoneyIn(conn, deliveryId);
    return stamped;
  },
  async reopenDelivery(conn, deliveryId, h) {
    // K41 (c): only a delivery that never issued and still holds the record that ended; the caller holds its lock. The
    // record, how it ended and who recorded it join the row's earlier records (served as `earlierMoneyIn`).
    const [rows] = await conn.query<RowDataPacket[]>("SELECT holds_json, confirmed_by FROM crowdpool_deliveries WHERE id = ?", [deliveryId]);
    const cur = splitHolds(rows[0]?.holds_json);
    const was: EarlierMoneyIn = { id: h.previousMoneyInId, status: h.ending, recordedBy: rows[0]?.confirmed_by == null ? null : String(rows[0].confirmed_by) };
    // K44 (c): an issued delivery reopens only when its record was reversed (its units taken back), and then its issue
    // stamp goes too, so the new record can stamp it.
    const [r]: any = await conn.query(
      "UPDATE crowdpool_deliveries SET confirmed_at = NULL, confirmed_by = NULL, second_key_by = NULL, received_on = NULL, issued_at = NULL, holds_json = ? WHERE id = ? AND money_in_id = ? AND (issued_at IS NULL OR ? = 'reversed')",
      [JSON.stringify(holdsWithDiffers(cur.holds, cur.differs, [...cur.earlier, was])), deliveryId, h.previousMoneyInId, h.ending],
    );
    if (Number(r?.affectedRows ?? 0) !== 1) return false;
    await appendOfferEvent(
      conn,
      { offerId: h.offerId, partId: h.partId, kind: "note", actorRole: "steward", note: `Recorded again: money in record ${h.previousMoneyInId} was ${h.ending}, so the delivery went back to waiting for money.` },
      h.at,
    );
    return true;
  },
  async recordSetAside(conn, deliveryId, mark) {
    // The row is the caller's, locked (`lockForUpdate`); what money_in's record differed in stays beside the hold. Only
    // the holds change: an issued delivery keeps its `issued_at` (K38).
    const [rows] = await conn.query<RowDataPacket[]>("SELECT holds_json FROM crowdpool_deliveries WHERE id = ?", [deliveryId]);
    const row = rows[0];
    if (!row) return false;
    const { holds, differs, earlier } = splitHolds(row.holds_json);
    if (holds.length === 1 && holds[0] === mark) return false;
    const [r]: any = await conn.query("UPDATE crowdpool_deliveries SET holds_json = ? WHERE id = ?", [JSON.stringify(holdsWithDiffers([mark], differs, earlier)), deliveryId]);
    return Number(r?.affectedRows ?? 0) === 1;
  },
  async setPaused(conn, deliveryId, pausedAt) {
    await conn.query("UPDATE crowdpool_deliveries SET paused_at = ? WHERE id = ? AND confirmed_at IS NULL", [pausedAt, deliveryId]);
  },
  async recordSaid(conn, deliveryId, saidAt) {
    await conn.query("UPDATE crowdpool_deliveries SET said_at = ? WHERE id = ? AND said_at IS NULL AND confirmed_at IS NULL", [saidAt, deliveryId]);
  },
  async lockCarry(conn, campaignId, userId, rateKey) {
    try {
      // The row is made first so the lock below always has a row to hold: two presses for one person queue here.
      await conn.query("INSERT IGNORE INTO crowdpool_token_carry (campaign_id, user_id, rate_key, paid_minor, issued_units, updated_at) VALUES (?, ?, ?, 0, 0, ?)", [campaignId, userId, rateKey, new Date()]);
      const [rows] = await conn.query<RowDataPacket[]>("SELECT paid_minor, issued_units FROM crowdpool_token_carry WHERE campaign_id = ? AND user_id = ? AND rate_key = ? FOR UPDATE", [campaignId, userId, rateKey]);
      const r = rows[0];
      if (!r) return EMPTY_CARRY;
      const total = (v: unknown) => {
        const n = Number(v);
        return Number.isSafeInteger(n) && n > 0 ? n : 0;
      };
      return { paidMinor: total(r.paid_minor), issuedUnits: total(r.issued_units) };
    } catch (e) {
      if (noTable(e)) return EMPTY_CARRY;
      throw e;
    }
  },
  async saveCarry(conn, campaignId, userId, rateKey, carry) {
    try {
      await conn.query(
        "UPDATE crowdpool_token_carry SET paid_minor = ?, issued_units = ?, updated_at = ? WHERE campaign_id = ? AND user_id = ? AND rate_key = ?",
        [Math.max(0, Math.floor(carry.paidMinor)), Math.max(0, Math.floor(carry.issuedUnits)), new Date(), campaignId, userId, rateKey],
      );
    } catch (e) {
      if (!noTable(e)) throw e;
    }
  },
};

const noTable = (e: unknown): boolean => (e as { code?: string })?.code === "ER_NO_SUCH_TABLE";

/**
 * The campaign's currency and rate, on the caller's transaction. The rate is ENGINE's as stored (v1.2.4): the exact fraction
 * when both its halves are set, else the decimal, else blank; the same reading as ENGINE's own repo.
 */
export async function campaignRate(conn: PoolConnection, campaignId: string): Promise<{ currency: string; tokensPerUnit: TokenRate | null; test: boolean }> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT currency, tokens_per_unit, tokens_per_unit_numerator, tokens_per_unit_denominator FROM crowdpool_campaigns WHERE id = ?",
    [campaignId],
  );
  const r = rows[0];
  const whole = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const numerator = whole(r?.tokens_per_unit_numerator);
  const denominator = whole(r?.tokens_per_unit_denominator);
  const tokensPerUnit: TokenRate | null = numerator !== null && denominator !== null ? { numerator, denominator } : whole(r?.tokens_per_unit);
  // K46 (c): a TEST campaign's press settles nothing. The mark is read where ENGINE keeps it (`campaignIsTest`).
  const test = r ? campaignIsTest(await campaignById(conn, campaignId)) : false;
  return { currency: r?.currency == null ? "" : String(r.currency), tokensPerUnit, test };
}

// ── Deliveries in the maker's own view (MEMBER-8) ───────────────────────────

export interface MakerDelivery {
  id: string;
  partId: string;
  kind: PartKind;
  dueOn: string;
  valueMinor: number;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
  /**
   * What is owed or was issued, in the token's units; null while a blank rate holds it. Never a balance. For a delivery
   * money_in recorded, money_in's own figure (`shownTokenUnits`, K23), so the two never stand one apart.
   */
  tokenUnits: number | null;
  /**
   * What keeps it from issuing now (owe reasons, or `awaiting-money-in`). Empty once issued. Only `reversed` once
   * money_in reversed its record (K36 c), issued or not: its units never issue, or were taken back.
   */
  holds: string[];
  issued: boolean;
  /** Delivered and signed off, waiting on the village's legal switch for cash (R35): `money_in` holds its units. */
  held: boolean;
  /**
   * K8's two dates: the day it arrived (`received_on`, what every rule about arrival reads) and the moment its units
   * issued.
   */
  receivedOn: string | null;
  issuedAt: string | null;
  /**
   * What the person confirms with their yes (E1): `money_in`'s fingerprint of the record, shown only while that record
   * waits on their yes (E2E's finding at `40c11c8a`). Null for work and role parts, before the record exists, once
   * they have answered, and while the reader is not wired.
   */
  fingerprint: string | null;
}

/**
 * What the maker view reads of one `money_in` record: its status (for `held`), what the person confirms (E1), and money_in's
 * own units (K23): what the record shows, and what it issued once it has issued. Absent units are money_in's to give.
 */
export interface MoneyInGlimpse {
  status: string;
  fingerprint: string;
  units?: number | null;
  issuedUnits?: number | null;
  /** When money_in issued the record's units (its `issuedAt`), or null until it has. */
  issuedAt?: string | null;
  /** K43 (a): the record's own person, recorder and figures, what a second key signs. Absent when money_in gives none. */
  userId?: string | null;
  recordedBy?: string | null;
  amountMinor?: number | null;
  currency?: string | null;
  receivedOn?: string | null;
}

/**
 * The units a delivery shows (K23: for crowdpool cash, the units FLOW shows equal the units money_in issued for the same
 * campaign, never one apart). For a delivery money_in has recorded, money_in's own figure: what it issued once it has
 * issued (its per-campaign carry, K22), else what its record shows. Otherwise FLOW's own figure. A zero from money_in is
 * money_in's zero, never replaced by FLOW's.
 */
export function shownTokenUnits(own: number | null, record: MoneyInGlimpse | undefined): number | null {
  if (record === undefined) return own;
  if (typeof record.issuedUnits === "number") return record.issuedUnits;
  if (typeof record.units === "number") return record.units;
  return own;
}
export type MoneyInReader = (ids: string[]) => Promise<Map<string, MoneyInGlimpse>>;

/** `money_in`'s status for a record that waits on its person's yes (the economics lane's `awaiting_holder_yes`). */
export const AWAITING_PERSON_YES = "awaiting_holder_yes";

/**
 * The reader, from the economics lane's own `moneyInRecord(pool, id)` (server/lib/moneyIn.ts on #2493). The one line the
 * server adds at composition: `moneyInOf: moneyInOfFrom(getPool(), moneyInRecord)`.
 */
export function moneyInOfFrom(
  pool: Pool,
  moneyInRecord: (
    pool: Pool,
    id: string,
  ) => Promise<{
    status: string;
    fingerprint: string;
    units?: number | null;
    issuedUnits?: number | null;
    issuedAt?: string | null;
    userId?: string | null;
    recordedBy?: string | null;
    amountMinor?: number | null;
    currency?: string | null;
    receivedOn?: string | null;
  } | null>,
): MoneyInReader {
  const whole = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) ? v : null);
  const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
  return async (ids) => {
    const out = new Map<string, MoneyInGlimpse>();
    for (const id of Array.from(new Set(ids))) {
      const r = await moneyInRecord(pool, id);
      if (r) {
        out.set(id, {
          status: String(r.status), fingerprint: String(r.fingerprint), units: whole(r.units), issuedUnits: whole(r.issuedUnits), issuedAt: typeof r.issuedAt === "string" ? r.issuedAt : null,
          userId: text(r.userId), recordedBy: text(r.recordedBy), amountMinor: whole(r.amountMinor), currency: text(r.currency), receivedOn: text(r.receivedOn),
        });
      }
    }
    return out;
  };
}

/**
 * One offer's deliveries for its maker's own page (ENGINE's maker view): the schedule and where each stands. `held`
 * and `fingerprint` read `money_in`'s own record through `moneyInOf` (the economics lane's), so neither is guessed
 * here; without that reader nothing reads as held and no fingerprint shows.
 */
export async function deliveriesOfOffer(db: Db, offerId: string, opts: { moneyInOf?: MoneyInReader } = {}): Promise<MakerDelivery[]> {
  return (await deliveriesWithRecords(db, offerId, opts)).map((x) => x.delivery);
}

/** One offer's deliveries, each beside money_in's own record for it when the reader is wired (what the stewards' list reads too). */
async function deliveriesWithRecords(db: Db, offerId: string, opts: { moneyInOf?: MoneyInReader }): Promise<Array<{ delivery: MakerDelivery; record: MoneyInGlimpse | undefined }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT d.id, d.part_id, d.due_on, d.value_minor, d.said_at, d.confirmed_at, d.paused_at, d.token_units, d.holds_json, d.issued_at, d.money_in_id, d.received_on, p.kind " +
      "FROM crowdpool_deliveries d JOIN crowdpool_offer_parts p ON p.offer_id = d.offer_id AND p.id = d.part_id WHERE d.offer_id = ? ORDER BY d.due_on, d.id",
    [offerId],
  );
  const ids = rows.map((r) => r.money_in_id).filter((v): v is string => v != null).map(String);
  const records = ids.length && opts.moneyInOf ? await opts.moneyInOf(ids) : new Map<string, MoneyInGlimpse>();
  return rows.map((r) => {
    const record = r.money_in_id == null ? undefined : records.get(String(r.money_in_id));
    const holds = holdsRead(splitHolds(r.holds_json).holds, record, r.issued_at != null);
    const delivery: MakerDelivery = {
      id: String(r.id),
      partId: String(r.part_id),
      kind: String(r.kind) as PartKind,
      dueOn: day(r.due_on),
      valueMinor: Number(r.value_minor),
      saidDelivered: r.said_at != null,
      confirmed: r.confirmed_at != null,
      paused: r.paused_at != null,
      tokenUnits: shownTokenUnits(r.token_units == null ? null : Number(r.token_units), record),
      holds,
      issued: r.issued_at != null,
      held: record !== undefined && record.status === "held",
      receivedOn: r.received_on == null ? null : day(r.received_on),
      issuedAt: r.issued_at == null ? null : (at(r.issued_at) as Date).toISOString(),
      fingerprint: record !== undefined && record.status === AWAITING_PERSON_YES ? record.fingerprint : null,
    };
    return { delivery, record };
  });
}

/** A campaign's deliveries for its stewards (K15): the maker's shape, and whose offer, who recorded it, who signed it off. */
export interface StewardDelivery extends MakerDelivery {
  offerId: string;
  recordedBy: string | null;
  secondKeyBy: string | null;
  moneyInId: string | null;
  /**
   * K35 (d): the facts money_in's record differs in from what this delivery asked it (`rate`, `amountMinor`,
   * `receivedOn`, ...), when a repeat ask met the delivery's first record. The record's figures stand: `tokenUnits` is
   * its units. Empty when nothing differed.
   */
  moneyInDiffers: string[];
  /**
   * money_in's own state for the record (`awaiting_holder_yes`, `signed_off`, `held`, `issued`, `reversed`, ...), so a
   * steward reads why a delivery stands as it does (a record reversed after it issued, say). Null with no record, or
   * while the reader is not wired.
   */
  moneyInStatus: string | null;
  /**
   * K41 (c), ROOM's ask: the money_in records this delivery had before it was recorded again, oldest first, each with
   * how it ended and who recorded it. Empty when it was never recorded again.
   */
  earlierMoneyIn: EarlierMoneyIn[];
}

export async function deliveriesOfCampaign(db: Db, campaignId: string, opts: { moneyInOf?: MoneyInReader } = {}): Promise<StewardDelivery[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT d.id, d.offer_id FROM crowdpool_deliveries d JOIN crowdpool_offers o ON o.id = d.offer_id WHERE o.campaign_id = ? ORDER BY d.due_on, d.id",
    [campaignId],
  );
  const offers = Array.from(new Set(rows.map((r) => String(r.offer_id))));
  const out: StewardDelivery[] = [];
  for (const offerId of offers) {
    const [keys] = await db.query<RowDataPacket[]>("SELECT id, confirmed_by, second_key_by, money_in_id, holds_json FROM crowdpool_deliveries WHERE offer_id = ?", [offerId]);
    const byId = new Map(keys.map((k) => [String(k.id), k]));
    for (const { delivery: d, record } of await deliveriesWithRecords(db, offerId, opts)) {
      const k = byId.get(d.id);
      out.push({
        ...d,
        offerId,
        recordedBy: k?.confirmed_by == null ? null : String(k.confirmed_by),
        secondKeyBy: k?.second_key_by == null ? null : String(k.second_key_by),
        moneyInId: k?.money_in_id == null ? null : String(k.money_in_id),
        moneyInDiffers: splitHolds(k?.holds_json).differs,
        moneyInStatus: record?.status ?? null,
        earlierMoneyIn: splitHolds(k?.holds_json).earlier,
      });
    }
  }
  return out.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id));
}

/**
 * K43 (a): every delivery whose money_in record may wait for a second key: recorded in money_in, first key given, no
 * second key yet, not issued, not set aside. With the people the offer names, so the read can leave the caller's own
 * out. Which of them really wait is money_in's to say (`secondKeyWaits`, by each record's status).
 */
export async function secondKeyCandidates(db: Db): Promise<SecondKeyCandidate[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT d.id, d.money_in_id, d.value_minor, d.received_on, d.confirmed_by, d.offer_id, p.kind, p.unit, p.holder_ref, " +
      "o.user_id AS maker, o.email_key AS maker_email_key, h.user_id AS holder_user, c.id AS campaign_id, c.title AS campaign_title, c.currency " +
      "FROM crowdpool_deliveries d JOIN crowdpool_offer_parts p ON p.offer_id = d.offer_id AND p.id = d.part_id " +
      "JOIN crowdpool_offers o ON o.id = d.offer_id JOIN crowdpool_campaigns c ON c.id = o.campaign_id " +
      "LEFT JOIN crowdpool_offer_holders h ON h.offer_id = p.offer_id AND h.ref = p.holder_ref " +
      `WHERE d.money_in_id IS NOT NULL AND d.confirmed_at IS NOT NULL AND d.second_key_by IS NULL AND d.issued_at IS NULL AND ${notSetAside("d.holds_json")} ` +
      "ORDER BY d.received_on, d.id",
    [...SET_ASIDE_HOLDS],
  );
  if (rows.length === 0) return [];
  const offerIds = Array.from(new Set(rows.map((r) => String(r.offer_id))));
  const [named] = await db.query<RowDataPacket[]>("SELECT offer_id, user_id, email_key, verified_at FROM crowdpool_offer_holders WHERE offer_id IN (?)", [offerIds]);
  return rows.map((r) => {
    const mine = named.filter((n) => String(n.offer_id) === String(r.offer_id));
    const maker = r.maker == null ? null : String(r.maker);
    const people = Array.from(new Set([...(maker ? [maker] : []), ...mine.filter((n) => n.user_id != null).map((n) => String(n.user_id))]));
    // K6, K10: the maker's address and each holder's address once they verified it.
    const keys = [...(r.maker_email_key == null || String(r.maker_email_key).trim() === "" ? [] : [String(r.maker_email_key).trim().toLowerCase()]), ...mine.filter((n) => n.email_key != null && n.verified_at != null).map((n) => String(n.email_key).trim().toLowerCase())];
    const recipient = r.holder_ref != null ? (r.holder_user == null ? null : String(r.holder_user)) : maker;
    const unit = String(r.unit ?? "").trim();
    return {
      deliveryId: String(r.id),
      moneyInId: String(r.money_in_id),
      campaignId: String(r.campaign_id),
      campaignTitle: String(r.campaign_title ?? ""),
      currency: String(r.currency ?? ""),
      kind: String(r.kind),
      unit: unit === "" ? null : unit,
      valueMinor: Number(r.value_minor),
      receivedOn: r.received_on == null ? null : day(r.received_on),
      confirmedBy: r.confirmed_by == null ? null : String(r.confirmed_by),
      recipientUserId: recipient,
      offerPeople: people,
      offerEmailKeys: Array.from(new Set(keys)),
    };
  });
}

/** Account names by id, for a read that names people (K43 a). A blank name is left out. */
export async function userNamesOf(db: Db, userIds: readonly string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(userIds.map(String).filter((v) => v !== "")));
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, name FROM users WHERE id IN (?)", [ids]);
  for (const r of rows) {
    const name = String(r.name ?? "").trim();
    if (name) out.set(String(r.id), name);
  }
  return out;
}

// ── Who a letter goes to (crowdpoolMail.ts) ─────────────────────────────────

/** An offer maker's account address and name, for a letter about their own offer. Null when there is no such account. */
export async function crowdpoolMakerAccount(db: Db, userId: string): Promise<{ email: string; name: string | null } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT email, name FROM users WHERE id = ? LIMIT 1", [userId]);
  const r = rows[0];
  return r && r.email ? { email: String(r.email), name: r.name == null ? null : String(r.name) } : null;
}

/**
 * The role cards' names (`org_roles.name`, the one role system) for the letters, which name a role by its card (walk 3,
 * W22, W25). A card with a blank name, or none, is left out, and the letter says "your role".
 */
export async function roleNamesOf(db: Db, roleIds: readonly string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(roleIds.map(String).filter((v) => v !== "")));
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const [rows] = await db.query<RowDataPacket[]>("SELECT `id`, `name` FROM `org_roles` WHERE `id` IN (?)", [ids]);
  for (const r of rows) {
    const name = String(r.name ?? "").trim();
    if (name) out.set(String(r.id), name);
  }
  return out;
}

// ── The jobs (crowdpoolJobs.ts) ─────────────────────────────────────────────

/** A person's address: their account's, else the address their offer was made with. */
const addressee = (r: RowDataPacket): Addressee | null => {
  const email = String(r.email ?? r.email_key ?? "").trim();
  if (!email) return null;
  return { email, name: r.name == null ? null : String(r.name), userId: r.user_id == null ? null : String(r.user_id) };
};

/** What a part is called in a note to the person, in their own terms. */
export function partLabel(kind: string, unit: string | null): string {
  const u = String(unit ?? "").trim();
  if (u && kind !== "role" && kind !== "cash") return `The ${u}`;
  if (kind === "role") return "Your role";
  if (kind === "cash") return "A payment";
  return `Your ${kind}`;
}

const LIVE_CAMPAIGN = new Set(["open", "accepting", "closed"]);

export function jobStore(pool: Pool): CrowdpoolJobStore & { submittedCount(campaignId: string): Promise<number> } {
  return {
    async campaigns(): Promise<JobCampaign[]> {
      return (await listCampaigns(pool))
        .filter((c) => LIVE_CAMPAIGN.has(c.status))
        .map((c) => ({
          id: c.id,
          slug: c.slug,
          title: c.title,
          confirmWindowDays: c.settings.confirmWindowDays,
          behindAfterDays: c.settings.behindAfterDays,
          disclaimer: c.disclaimer,
          investorUrl: c.investorUrl,
          test: campaignIsTest(c),
        }));
    },
    async acceptedOffers(campaignId): Promise<AcceptedOffer[]> {
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT o.id, o.accepted_at, o.user_id, o.email_key, u.email, u.name FROM crowdpool_offers o LEFT JOIN users u ON u.id = o.user_id " +
          "WHERE o.campaign_id = ? AND o.state = 'accepted' AND o.accepted_at IS NOT NULL ORDER BY o.accepted_at, o.id",
        [campaignId],
      );
      return rows.map((r) => ({ id: String(r.id), acceptedAt: at(r.accepted_at) as Date, to: addressee(r) }));
    },
    async lapse(offerId, when) {
      return inTransaction(pool, async (conn) => {
        if (!(await moveOffer(conn, offerId, "accepted", "lapsed", {}, when))) return false;
        await appendOfferEvent(conn, { offerId, kind: "lapsed", fromState: "accepted", toState: "lapsed", actorRole: "the village", note: "The window to confirm closed." }, when);
        return true;
      });
    },
    async lapsedSince(campaignId, since): Promise<LapsedOffer[]> {
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT o.id, o.accepted_at, e.at AS lapsed_at, o.user_id, o.email_key, u.email, u.name FROM crowdpool_offers o " +
          "JOIN crowdpool_offer_events e ON e.offer_id = o.id AND e.to_state = 'lapsed' LEFT JOIN users u ON u.id = o.user_id " +
          "WHERE o.campaign_id = ? AND o.state = 'lapsed' AND o.accepted_at IS NOT NULL AND e.at >= ? ORDER BY e.at, o.id",
        [campaignId, since],
      );
      return rows.map((r) => ({ id: String(r.id), acceptedAt: at(r.accepted_at) as Date, lapsedAt: at(r.lapsed_at) as Date, to: addressee(r) }));
    },
    async openDeliveries(campaignId): Promise<OpenDelivery[]> {
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT d.id, d.offer_id, d.due_on, d.said_at, d.confirmed_at, d.paused_at, p.kind, p.unit, o.user_id, o.email_key, u.email, u.name " +
          "FROM crowdpool_deliveries d JOIN crowdpool_offers o ON o.id = d.offer_id " +
          "JOIN crowdpool_offer_parts p ON p.offer_id = d.offer_id AND p.id = d.part_id LEFT JOIN users u ON u.id = o.user_id " +
          "WHERE o.campaign_id = ? AND d.confirmed_at IS NULL AND o.state IN ('confirmed', 'delivering') ORDER BY d.due_on, d.id",
        [campaignId],
      );
      return rows.map((r) => ({
        id: String(r.id),
        offerId: String(r.offer_id),
        part: { kind: String(r.kind), unit: r.unit == null ? null : String(r.unit) },
        dueOn: day(r.due_on),
        saidDelivered: r.said_at != null,
        confirmed: r.confirmed_at != null,
        paused: r.paused_at != null,
        to: addressee(r),
      }));
    },
    async submittedCount(campaignId) {
      const [[r]] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM crowdpool_offers WHERE campaign_id = ? AND state = 'submitted'", [campaignId]);
      return Number(r?.n ?? 0);
    },
    // The stewards' notice of a sent offer (server/lib/crowdpoolOfferSent.ts): ENGINE's own reads of the offer and its
    // campaign, the TEST mark merged in as every campaign read merges it, and a steward's account address.
    async sentOffer(offerId) {
      const rec = await offerById(pool, offerId);
      const c = rec ? await campaignById(pool, rec.offer.campaignId) : null;
      if (!rec || !c) return null;
      return { campaignId: c.id, title: c.title, test: campaignIsTest(c), names: { userId: rec.userId, emailKey: rec.emailKey, holders: rec.holders } };
    },
    async accountAddress(userId) {
      return (await crowdpoolMakerAccount(pool, userId))?.email ?? null;
    },
    async moneyInAwaitingIssueStamp(after?: string | null): Promise<string[]> {
      // A delivery money_in recorded whose row still says it has not issued: money_in may have issued it while the
      // issued listener's call was lost (ADV round 2, L3). The heal reads money_in before it stamps anything. One page
      // after `after`, in record-id order; the heal reads every page (ADV round 3, finding 5). A delivery the heal set
      // aside as reversed (K36 c), declined or disowned (K39 e) is none of them: its record will never issue.
      const from = typeof after === "string" && after !== "" ? after : null;
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT DISTINCT money_in_id FROM crowdpool_deliveries WHERE money_in_id IS NOT NULL AND issued_at IS NULL" +
          ` AND ${notSetAside("holds_json")}` +
          (from === null ? "" : " AND money_in_id > ?") +
          " ORDER BY money_in_id LIMIT ?",
        from === null ? [...SET_ASIDE_HOLDS, LEASE_SWEEP_MAX] : [...SET_ASIDE_HOLDS, from, LEASE_SWEEP_MAX],
      );
      return rows.map((r) => String(r.money_in_id));
    },
    async deliveriesAwaitingRecord(after?: string | null): Promise<string[]> {
      // K58 (D1): confirmed by their first key, through money_in (cash and goods), no record id on the row, nothing
      // issued, not set aside: money_in may hold the record already. One page after `after`, in delivery-id order.
      const from = typeof after === "string" && after !== "" ? after : null;
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT d.id FROM crowdpool_deliveries d JOIN crowdpool_offer_parts p ON p.offer_id = d.offer_id AND p.id = d.part_id" +
          " WHERE d.confirmed_at IS NOT NULL AND d.money_in_id IS NULL AND d.issued_at IS NULL AND p.kind IN (?)" +
          ` AND ${notSetAside("d.holds_json")}` +
          (from === null ? "" : " AND d.id > ?") +
          " ORDER BY d.id LIMIT ?",
        from === null ? [["cash", ...GOODS_KINDS], ...SET_ASIDE_HOLDS, LEASE_SWEEP_MAX] : [["cash", ...GOODS_KINDS], ...SET_ASIDE_HOLDS, from, LEASE_SWEEP_MAX],
      );
      return rows.map((r) => String(r.id));
    },
    async moneyInIssuedStillCounted(after?: string | null): Promise<string[]> {
      // K38: a delivery that issued and is not set aside as reversed. money_in may have reversed its record since (ECON's
      // reversal of an issuing record); the heal asks money_in's reversed reader about each page and sets those aside.
      const from = typeof after === "string" && after !== "" ? after : null;
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT DISTINCT money_in_id FROM crowdpool_deliveries WHERE money_in_id IS NOT NULL AND issued_at IS NOT NULL" +
          ` AND ${notSetAside("holds_json")}` +
          (from === null ? "" : " AND money_in_id > ?") +
          " ORDER BY money_in_id LIMIT ?",
        from === null ? [...SET_ASIDE_HOLDS, LEASE_SWEEP_MAX] : [...SET_ASIDE_HOLDS, from, LEASE_SWEEP_MAX],
      );
      return rows.map((r) => String(r.money_in_id));
    },
    async offersAwaitingSchedule(): Promise<string[]> {
      // A confirmed or delivering offer with a counted part (a core part, or an add-on accepted) that has no row yet.
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT DISTINCT o.id FROM crowdpool_offers o JOIN crowdpool_offer_parts p ON p.offer_id = o.id " +
          "WHERE o.state IN ('confirmed', 'delivering') AND (p.add_on IS NULL OR p.add_on = 'accepted') " +
          "AND NOT EXISTS (SELECT 1 FROM crowdpool_deliveries d WHERE d.offer_id = o.id AND d.part_id = p.id) " +
          "ORDER BY o.id LIMIT ?",
        [LEASE_SWEEP_MAX],
      );
      return rows.map((r) => String(r.id));
    },
    async offersAwaitingLease(): Promise<string[]> {
      // Confirmed or delivering, never complete: ENGINE ends a completed offer's lease, and the sweep must not record it again.
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT o.id FROM crowdpool_offers o " +
          "WHERE o.place_kind = 'lot' AND o.assigned_lot_id IS NOT NULL AND o.state IN ('confirmed', 'delivering') " +
          "AND NOT EXISTS (SELECT 1 FROM crowdpool_lot_leases l WHERE l.offer_id = o.id AND l.holds = 1) " +
          "ORDER BY o.id LIMIT ?",
        [LEASE_SWEEP_MAX],
      );
      return rows.map((r) => String(r.id));
    },
    async offersOutlivedByLease(): Promise<string[]> {
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT DISTINCT o.id FROM crowdpool_lot_leases l JOIN crowdpool_offers o ON o.id = l.offer_id " +
          "WHERE l.holds = 1 AND l.ended_at IS NULL AND o.state IN (?) ORDER BY o.id LIMIT ?",
        [[...ENDED_WITH_LEASE], LEASE_SWEEP_MAX],
      );
      return rows.map((r) => String(r.id));
    },
  };
}

/**
 * K65: the offers a lease that still holds for them outlived. K66 point 3: never a complete one's, whose lease is a steward's
 * to record and to end (the move to complete ends it, and one recorded again after that stands).
 */
const ENDED_WITH_LEASE: readonly string[] = ["withdrawn", "lapsed"];

/** The most offers one daily sweep asks about; the rest wait a day. A village's lot offers are far fewer. */
export const LEASE_SWEEP_MAX = 500;

/** The parts of an offer that already have a delivery row: each is scheduled once (server/lib/crowdpoolSchedule.ts). */
export async function scheduledPartsOf(pool: Pool, offerId: string): Promise<Set<string>> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT DISTINCT part_id FROM crowdpool_deliveries WHERE offer_id = ?", [offerId]);
  return new Set(rows.map((r) => String(r.part_id)));
}

/** What the schedule's write came to: the rows it added, or which of the two it writes under was gone (K47). */
export type ScheduleWrite = { ok: true; added: number } | { ok: false; code: "CAMPAIGN_GONE" | "OFFER_GONE" };

/**
 * An offer's schedule rows, all or none, in one transaction. A row whose offer, part and day already stand is left as
 * it is (the unique key refuses it, and only that statement rolls back), so two writers at once write it once. Answers
 * the rows this call added. Not `ON DUPLICATE KEY UPDATE`: the pool connects with FOUND_ROWS, so a duplicate would
 * count as added.
 *
 * K47 (ADV `3d19e3e`, T4: a TEST campaign's removal held open, and the daily backfill left 61 deliveries with no offer):
 * the write first takes the campaign's row under a shared lock, then the offer's, the order the removal (the campaign
 * row exclusively, first) and the person's yes take, so it waits behind a removal and a removal waits behind it. Once
 * the locks are granted it writes only if both still stand: after a removal commits, the campaign is gone and nothing is
 * written (CAMPAIGN_GONE); an offer gone from a campaign that stands answers OFFER_GONE. The two lock reads are the
 * transaction's first, so MariaDB holds no earlier snapshot to refuse them against.
 */
export async function insertScheduleRows(
  pool: Pool,
  target: { campaignId: string; offerId: string },
  rows: ReadonlyArray<{ id: string; partId: string; dueOn: string; valueMinor: number }>,
): Promise<ScheduleWrite> {
  const { campaignId, offerId } = target;
  return inTransaction<ScheduleWrite>(pool, async (conn) => {
    const [campaign] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? LOCK IN SHARE MODE", [campaignId]);
    if (campaign.length === 0) return { ok: false, code: "CAMPAIGN_GONE" };
    const [offer] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? AND `campaign_id` = ? LOCK IN SHARE MODE", [offerId, campaignId]);
    if (offer.length === 0) return { ok: false, code: "OFFER_GONE" };
    let added = 0;
    for (const r of rows) {
      try {
        await conn.query("INSERT INTO crowdpool_deliveries (id, offer_id, part_id, due_on, value_minor) VALUES (?, ?, ?, ?, ?)", [r.id, offerId, r.partId, r.dueOn, r.valueMinor]);
        added += 1;
      } catch (e: any) {
        if (e?.code !== "ER_DUP_ENTRY") throw e;
      }
    }
    return { ok: true, added };
  });
}

// ── The share publisher (crowdpoolShare.ts) ─────────────────────────────────

/**
 * Delivered value per part, from confirmed deliveries: what the tally's delivered tier reads (L12, never a balance). A
 * delivery set aside as reversed (K38), declined or disowned (K39 e) counts for nothing, ENGINE's `deliveryCounts` rule.
 */
async function deliveredByPart(db: Db, campaignId: string): Promise<Map<string, number>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT d.offer_id, d.part_id, SUM(d.value_minor) AS delivered FROM crowdpool_deliveries d JOIN crowdpool_offers o ON o.id = d.offer_id " +
      `WHERE o.campaign_id = ? AND d.confirmed_at IS NOT NULL AND ${notSetAside("d.holds_json")} GROUP BY d.offer_id, d.part_id`,
    [campaignId, ...SET_ASIDE_HOLDS],
  );
  return new Map(rows.map((r) => [`${r.offer_id}\u0000${r.part_id}`, Number(r.delivered)]));
}

export function shareSource(pool: Pool): { campaignBySlug(slug: string): Promise<ShareSourceCampaign | null>; sharedSlugs(): Promise<string[]> } {
  return {
    async campaignBySlug(slug) {
      const c = await campaignBySlug(pool, slug);
      // A draft is not a campaign anybody can be told about.
      if (!c || c.status === "draft") return null;
      const records = await offersOfCampaign(pool, c.id);
      const delivered = await deliveredByPart(pool, c.id);
      const offers: Offer[] = records.map((r) => ({
        ...r.offer,
        parts: r.offer.parts.map((p) => ({ ...p, deliveredMinor: delivered.get(`${r.offer.id}\u0000${p.id}`) ?? 0 })),
      }));
      const cofounders: CofounderEntry[] = records.map((r) => ({
        displayName: r.displayName ?? "",
        seatKind: r.offer.seatKind,
        showName: r.showName,
        confirmed: inTier(r.offer.state, "confirmed"),
      }));
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        summary: c.summary ?? "",
        status: c.status as CampaignStatus,
        shared: c.shared,
        everShared: c.firstSharedAt !== null,
        settings: c.settings,
        table: c.table,
        needs: await needsOf(pool, c.id),
        offers,
        cofounders,
        disclaimer: c.disclaimer,
        investorUrl: c.investorUrl,
        test: campaignIsTest(c),
      };
    },
    async sharedSlugs() {
      // K46 (d): a TEST campaign is never listed to the hub, whatever its share switch says.
      return (await listCampaigns(pool)).filter((c) => c.shared && c.status !== "draft" && !campaignIsTest(c)).map((c) => c.slug);
    },
  };
}

// ── K46 (e): FLOW's seam for ENGINE's removal of a TEST campaign ────────────

/**
 * K46 (e): lane FLOW's part of ENGINE's removal (`TestCampaignSeam`, server/repos/crowdpool.ts, ENGINE `fc8de190`;
 * wired at composition as `testCampaignSeams: { flow: flowTestCampaignSeam }`). ENGINE's `removeTestCampaign` calls it
 * on its own transaction's connection, after it locked the campaign row and checked the mark, and before it deletes
 * anything; a throw here rolls the whole removal back. ENGINE deletes its own tables itself, the deliveries (the
 * schedule's rows) and the lot leases among them, and names its own facts that reached a ledger (an issued or posted
 * delivery, a token carry). So this seam answers what only FLOW knows:
 *
 *   reachedLedger  a lot lease, held or ended, on the campaign or any of its offers (`crowdpool_lot_leases`). A lease
 *                  is taken only once the person holds the lot's units on the ledger, and it may lock them there; a
 *                  TEST campaign takes none (K46 c), so one found means the campaign was settled as a real one. A
 *                  plain read: no lease can be written for a TEST campaign, and a locking read across unindexed offers
 *                  would lock other campaigns' leases.
 *   remove         nothing: FLOW keeps no letters waiting (a crowdpool letter is essential mail, sent within the press
 *                  that asked for it, never queued) and no job rows (each job pass reads ENGINE's tables). Its steward
 *                  notices stay in the bell, each saying TEST, and age out as every read notice does.
 */
export const flowTestCampaignSeam: {
  reachedLedger(conn: PoolConnection, campaignId: string, offerIds: readonly string[]): Promise<string[]>;
  remove(conn: PoolConnection, campaignId: string, offerIds: readonly string[]): Promise<{ letters: number; jobs: number }>;
} = {
  async reachedLedger(conn, campaignId, offerIds) {
    const [rows] = await conn.query<RowDataPacket[]>(
      offerIds.length > 0
        ? "SELECT `id` FROM crowdpool_lot_leases WHERE campaign_id = ? OR offer_id IN (?) LIMIT 1"
        : "SELECT `id` FROM crowdpool_lot_leases WHERE campaign_id = ? LIMIT 1",
      offerIds.length > 0 ? [campaignId, [...offerIds]] : [campaignId],
    );
    return rows.length > 0 ? ["crowdpool_lot_leases"] : [];
  },
  async remove() {
    return { letters: 0, jobs: 0 };
  },
};
