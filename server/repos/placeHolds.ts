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
 * THE CROWDPOOL'S TABLES ARE ENGINE'S (plan.md section 3, `9999_crowdpool_*`). Until they exist on a deployment, a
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
        "FROM crowdpool_lots l JOIN crowdpool_offers o ON o.assigned_lot_id = l.id " +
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

export interface CrowdpoolLease {
  handoverId: string;
  homeRef: string;
  lotId: string;
  /** The lot's own minimum, else its category's, campaign minor units. */
  lotMinimumMinor: number | null;
  currency: string | null;
  /** The campaign's rate (R13), or null while blank. */
  tokensPerUnit: number | null;
}

/**
 * The leases this person holds on crowdpool lots: a home handed over (the home way, Q16) on a place a crowdpool lot
 * names. R19 locks the units each one needs for as long as it holds.
 */
export async function crowdpoolLeasesOf(db: Db, userId: string): Promise<CrowdpoolLease[]> {
  try {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT h.id AS handover_id, h.home_ref, l.id AS lot_id, COALESCE(l.minimum_minor, c.minimum_minor) AS minimum_minor, " +
        "k.currency, k.tokens_per_unit FROM investor_home_handovers h " +
        "JOIN crowdpool_lots l ON l.place_ref = h.home_ref " +
        "LEFT JOIN crowdpool_lot_categories c ON c.id = l.category_id " +
        "JOIN crowdpool_campaigns k ON k.id = l.campaign_id " +
        "WHERE h.village_id = ? AND h.user_id = ? ORDER BY h.id, l.id",
      [VILLAGE, userId],
    );
    return rows.map((r) => ({
      handoverId: String(r.handover_id),
      homeRef: String(r.home_ref),
      lotId: String(r.lot_id),
      lotMinimumMinor: r.minimum_minor == null ? null : Number(r.minimum_minor),
      currency: r.currency == null ? null : String(r.currency),
      tokensPerUnit: r.tokens_per_unit == null ? null : Number(r.tokens_per_unit),
    }));
  } catch (e) {
    if (noTable(e)) return [];
    throw e;
  }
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
