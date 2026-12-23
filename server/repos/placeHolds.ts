/**
 * WHO HOLDS A PLACE, ON EITHER DOOR (tasks.md ENGINE-9, lane FLOW; clarify Q16, S13).
 *
 * One village inventory of places serves two doors: the crowdpool (a co-founder's lot, `crowdpool_lots.place_ref`)
 * and the investor path (an invitation's `place_ref`, a home handed over on its lease, a parcel sold; drizzle 0349).
 * The key on both sides is the places registry's `structure_key` (drizzle 0354). A lot is never held on both doors
 * at once, and these reads are what both doors ask before they write.
 *
 * SQL only. The rules that decide what a hold means live in server/lib/crowdpoolLots.ts.
 *
 * THE CROWDPOOL'S TABLES ARE ENGINE'S (plan.md section 3, `0471_crowdpool_village_campaigns.sql`). Until they exist on a deployment, a
 * crowdpool read answers "nothing held", which is the truth: no crowdpool lot can hold a place on a database with no
 * crowdpool lots. Only MySQL's own "no such table" answers that way; every other error throws.
 *
 * NO AMOUNT IS READ OR WRITTEN about a person here, as in the investor path's own repo: a lot's minimum and the
 * campaign's rate are the village's settings, and what a person holds stays in the ledger.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

/** Single-village build, matching server/repos/investorMilestones.ts. */
const VILLAGE = "local";

type Db = Pool | PoolConnection;

const noTable = (e: unknown): boolean => (e as { code?: string })?.code === "ER_NO_SUCH_TABLE";

export interface InvestorHold {
  kind: "invitation" | "handover" | "parcel";
  id: string;
  /** Who holds it: the person a home was handed to, or who bought the parcel. Null for an open invitation. */
  userId: string | null;
}

/** Every way the investor path holds this place now: an open invitation naming it, a home handed over, a parcel sold. */
export async function investorHoldsOn(db: Db, placeRef: string): Promise<InvestorHold[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 'invitation' AS kind, i.id AS id, NULL AS user_id FROM investor_invitations i " +
      "WHERE i.village_id = ? AND i.place_ref = ? AND i.status = 'open' " +
      "UNION ALL SELECT 'handover', h.id, h.user_id FROM investor_home_handovers h WHERE h.village_id = ? AND h.home_ref = ? " +
      "UNION ALL SELECT 'parcel', s.id, s.user_id FROM investor_parcel_sales s JOIN investor_invitations i2 ON i2.id = s.invitation_id " +
      "WHERE s.village_id = ? AND i2.place_ref = ?",
    [VILLAGE, placeRef, VILLAGE, placeRef, VILLAGE, placeRef],
  );
  return rows.map((r) => ({ kind: String(r.kind) as InvestorHold["kind"], id: String(r.id), userId: r.user_id == null ? null : String(r.user_id) }));
}

export interface CrowdpoolHold {
  offerId: string;
  lotId: string;
  state: string;
  /** The offer's maker and every holder with an account: the people the lot is theirs for. */
  userIds: string[];
}

/** The confirmed tier: a lot is reserved against the investor path from confirmation (Q16, S13). */
const RESERVING_STATES = ["confirmed", "delivering", "complete"] as const;

/** Offers that hold this place through a lot assigned to them, from confirmation on. */
export async function crowdpoolHoldsOn(db: Db, placeRef: string): Promise<CrowdpoolHold[]> {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT o.id AS offer_id, l.id AS lot_id, o.state AS state, o.user_id AS maker, h.user_id AS holder " +
        // A lot id is unique only inside its campaign (ENGINE's key is campaign_id, id).
        "FROM crowdpool_lots l JOIN crowdpool_offers o ON o.campaign_id = l.campaign_id AND o.assigned_lot_id = l.id " +
        "LEFT JOIN crowdpool_offer_holders h ON h.offer_id = o.id " +
        `WHERE l.place_ref = ? AND o.state IN (${RESERVING_STATES.map(() => "?").join(",")}) ORDER BY o.id`,
      [placeRef, ...RESERVING_STATES],
    );
    const byOffer = new Map<string, CrowdpoolHold>();
    for (const r of rows) {
      const id = String(r.offer_id);
      const hold = byOffer.get(id) ?? { offerId: id, lotId: String(r.lot_id), state: String(r.state), userIds: [] };
      for (const u of [r.maker, r.holder]) if (u != null && !hold.userIds.includes(String(u))) hold.userIds.push(String(u));
      byOffer.set(id, hold);
    }
    return Array.from(byOffer.values());
  } catch (e) {
    if (noTable(e)) return [];
    throw e;
  }
}

/** Whether a confirmed-tier offer holds this lot for this person (its maker or a holder it names). */
export async function offerHoldsLotFor(db: Db, input: { offerId: string; campaignId: string; lotId: string; userId: string }): Promise<boolean> {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT o.id FROM crowdpool_offers o LEFT JOIN crowdpool_offer_holders h ON h.offer_id = o.id AND h.user_id = ? " +
        `WHERE o.id = ? AND o.campaign_id = ? AND o.assigned_lot_id = ? AND o.state IN (${RESERVING_STATES.map(() => "?").join(",")}) ` +
        "AND (o.user_id = ? OR h.user_id IS NOT NULL) LIMIT 1",
      [input.userId, input.offerId, input.campaignId, input.lotId, ...RESERVING_STATES, input.userId],
    );
    return rows.length > 0;
  } catch (e) {
    if (noTable(e)) return false;
    throw e;
  }
}

export interface CrowdpoolLease {
  id: string;
  campaignId: string;
  lotId: string;
  offerId: string;
  userId: string;
  /** Whole token units the lease locks (`leaseUnitsForLot`), fixed when it was recorded. */
  units: number;
  holds: boolean;
}

const toLease = (r: RowDataPacket): CrowdpoolLease => ({
  id: String(r.id),
  campaignId: String(r.campaign_id),
  lotId: String(r.lot_id),
  offerId: String(r.offer_id),
  userId: String(r.user_id),
  units: Number(r.units),
  holds: Number(r.holds) === 1,
});

/** Every lease this person holds now (`crowdpool_lot_leases`, ENGINE's table): what R19 locks. */
export async function holdingLeasesOf(db: Db, userId: string): Promise<CrowdpoolLease[]> {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT id, campaign_id, lot_id, offer_id, user_id, units, holds FROM crowdpool_lot_leases WHERE user_id = ? AND holds = 1 ORDER BY started_at, id",
      [userId],
    );
    return rows.map(toLease);
  } catch (e) {
    if (noTable(e)) return [];
    throw e;
  }
}

/** The lease that holds one lot now, if any. */
export async function holdingLeaseOn(db: Db, campaignId: string, lotId: string): Promise<CrowdpoolLease | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, campaign_id, lot_id, offer_id, user_id, units, holds FROM crowdpool_lot_leases WHERE campaign_id = ? AND lot_id = ? AND holds = 1 ORDER BY started_at, id LIMIT 1",
    [campaignId, lotId],
  );
  return rows[0] ? toLease(rows[0]) : null;
}

/** Record a lease. False when one with this id already stands (a retry): the id is the lease's occurrence. */
export async function insertLease(db: Db, l: Omit<CrowdpoolLease, "holds">, startedAt: Date): Promise<boolean> {
  try {
    await db.query(
      "INSERT INTO crowdpool_lot_leases (id, campaign_id, lot_id, offer_id, user_id, units, holds, started_at) VALUES (?,?,?,?,?,?,1,?)",
      [l.id, l.campaignId, l.lotId, l.offerId, l.userId, l.units, startedAt],
    );
    return true;
  } catch (e) {
    if ((e as { code?: string })?.code === "ER_DUP_ENTRY") return false;
    throw e;
  }
}

/** Every lease row an offer has had, holding, short or ended: how many generations its lot's lease has run. */
export async function leasesOfOffer(db: Db, offerId: string): Promise<CrowdpoolLease[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, campaign_id, lot_id, offer_id, user_id, units, holds FROM crowdpool_lot_leases WHERE offer_id = ? ORDER BY started_at, id",
    [offerId],
  );
  return rows.map(toLease);
}

/**
 * Mark a holding lease SHORT: it stops counting as held, and it has not ended (its `ended_at` stays null, which is how
 * a short lease reads apart from an ended one until ENGINE gives the table a column of its own). Once, true when this
 * call marked it.
 */
export async function markLeaseShortRow(db: Db, id: string): Promise<boolean> {
  const [r]: any = await db.query("UPDATE crowdpool_lot_leases SET holds = 0 WHERE id = ? AND holds = 1 AND ended_at IS NULL", [id]);
  return Number(r?.affectedRows ?? 0) === 1;
}

/** One lease by id, read with no lock, with the id as STORED (the column's collation matches any case). */
export async function leaseById(db: Db, id: string): Promise<(CrowdpoolLease & { ended: boolean }) | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, campaign_id, lot_id, offer_id, user_id, units, holds, ended_at FROM crowdpool_lot_leases WHERE id = ?", [id]);
  return rows[0] ? { ...toLease(rows[0]), ended: rows[0].ended_at != null } : null;
}

/** One lease by id, LOCKED for the caller's transaction, with the id as STORED (the column's collation matches any case). */
export async function leaseForUpdate(conn: PoolConnection, id: string): Promise<(CrowdpoolLease & { ended: boolean }) | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT id, campaign_id, lot_id, offer_id, user_id, units, holds, ended_at FROM crowdpool_lot_leases WHERE id = ? FOR UPDATE",
    [id],
  );
  return rows[0] ? { ...toLease(rows[0]), ended: rows[0].ended_at != null } : null;
}

/** The money_in records an offer's own cash and goods made (deliveries' `money_in_id`): what may back its lease's lock. */
export async function moneyInIdsOfOffer(db: Db, offerId: string): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT DISTINCT money_in_id FROM crowdpool_deliveries WHERE offer_id = ? AND money_in_id IS NOT NULL ORDER BY money_in_id",
    [offerId],
  );
  return rows.map((r) => String(r.money_in_id));
}

/** End a lease that has not ended, holding or short, once. True when this call ended it. Always by the STORED id. */
export async function endLease(db: Db, id: string, endedAt: Date): Promise<boolean> {
  const [r]: any = await db.query("UPDATE crowdpool_lot_leases SET holds = 0, ended_at = ? WHERE id = ? AND ended_at IS NULL", [endedAt, id]);
  return Number(r?.affectedRows ?? 0) === 1;
}

/** The database this connection works in, for a lock name that two villages on one server never share. */
export async function currentDatabase(conn: PoolConnection): Promise<string> {
  const [[row]] = await conn.query<RowDataPacket[]>("SELECT DATABASE() AS db");
  return String(row?.db ?? "");
}

/** Take a named lock on this connection. True when held. */
export async function takeNamedLock(conn: PoolConnection, name: string, timeoutSeconds: number): Promise<boolean> {
  const [[row]] = await conn.query<RowDataPacket[]>("SELECT GET_LOCK(?, ?) AS ok", [name, timeoutSeconds]);
  return Number(row?.ok ?? 0) === 1;
}

export async function releaseNamedLock(conn: PoolConnection, name: string): Promise<void> {
  await conn.query("SELECT RELEASE_LOCK(?)", [name]);
}
