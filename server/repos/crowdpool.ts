/**
 * THE CROWDPOOL CAMPAIGN STORE (crowdpool lane ENGINE, task ENGINE-2): a campaign, its lots and
 * categories, its needs, the interest list, the co-founder agreement's versions and the updates.
 * The offers live in `crowdpoolOffers.ts` beside this file.
 *
 * Every statement against these tables lives in `server/repos/crowdpool*.ts` and nowhere else, so
 * the raw-SQL burn-down never counts a crowdpool route.
 *
 * ── WHAT A READ HANDS BACK ───────────────────────────────────────────────
 * `CampaignRecord.settings` is the contract's `CampaignSettings` and `.table` its `ValueTable`
 * (shared/crowdpool/model.ts), built from one row and its child rows, so every route runs the
 * contract's own functions (`checkOffer`, `acceptAll`, the tally) on exactly what is stored. The
 * rest of the record is what the contract has no field for: the address, the words, the switches.
 *
 * DRAFT LOTS ARE NOT LOTS YET (R23). A lot that came from a CSV or an agent's draft is unconfirmed
 * until a steward confirms it. `settings.lots` holds the CONFIRMED lots only, so an offer naming a
 * draft is refused by `checkOffer` as an unknown lot and a draft never counts toward a target.
 * `draftLots` lists the rest for the room. A lot a steward types by hand is confirmed as it lands.
 *
 * ── WRITES NAME EVERY COLUMN ─────────────────────────────────────────────
 * An insert names every column the table has, with the ruled default written out, so no write
 * leans on a column DEFAULT (the `dbCollection` trap, CLAUDE.md). An update to the settings writes
 * the whole settings row the same way.
 *
 * Money is whole minor units of the campaign's currency. Nothing here is a balance (the 0156
 * doctrine, migration 9999_crowdpool_village_campaigns.sql).
 */
import crypto from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import {
  APPRAISED_KINDS,
  defaultCampaignSettings,
  emptyValueTable,
  type AppraisedKind,
  type CampaignMode,
  type CampaignNeed,
  type CampaignSettings,
  type Lot,
  type LotCategory,
  type PartKind,
  type PublicBasis,
  type ValueTable,
} from "../../shared/crowdpool";
import { canonicalJson } from "../../shared/canonicalJson";

export type Db = Pool | PoolConnection;

export const CAMPAIGN_STATUSES = ["draft", "open", "accepting", "closed"] as const;
export type CampaignRowStatus = (typeof CAMPAIGN_STATUSES)[number];

/** The four tallies (R29 item 7). Offered and confirmed are public by default. */
export const TALLY_NAMES = ["offered", "shortlisted", "confirmed", "delivered"] as const;
export type TallyName = (typeof TALLY_NAMES)[number];
export type PublicTallies = Record<TallyName, boolean>;
export const DEFAULT_PUBLIC_TALLIES: PublicTallies = { offered: true, shortlisted: false, confirmed: true, delivered: false };

/** How lots are given out (R27, R29 item 2). */
export const LOT_ASSIGNMENT_RULES = ["first-come", "steward"] as const;
export type LotAssignmentRule = (typeof LOT_ASSIGNMENT_RULES)[number];

export const LOT_SOURCE_KINDS = ["hand", "csv", "agent-draft"] as const;
export type LotSourceKind = (typeof LOT_SOURCE_KINDS)[number];

/** The most years a part may take when the village has written nothing (R20, superseding R7). */
export const DEFAULT_MAX_YEARS = 7;

export interface StoredLot extends Lot {
  source: LotSourceKind;
  confirmed: boolean;
}

export interface CampaignRecord {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: CampaignRowStatus;
  shared: boolean;
  /** The village's own co-founder words (R16), or null for the platform's neutral default. */
  disclaimer: string | null;
  investorUrl: string | null;
  /** REC-29: the days the village promises to answer in. */
  answerWithinDays: number | null;
  publicTallies: PublicTallies;
  lotAssignment: LotAssignmentRule;
  assignmentCriteria: string | null;
  /** The token's decimals, for reading held tokens (R25). */
  tokenDecimals: number;
  /** The contract's settings, with the confirmed lots only. */
  settings: CampaignSettings;
  table: ValueTable;
  /** Every lot, drafts included, with where it came from. For the room. */
  allLots: StoredLot[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a campaign write carries. Child rows (categories, lots, guides) are written apart. */
export interface CampaignWrite {
  slug: string;
  title: string;
  summary: string | null;
  status: CampaignRowStatus;
  shared: boolean;
  disclaimer: string | null;
  investorUrl: string | null;
  answerWithinDays: number | null;
  publicTallies: PublicTallies;
  lotAssignment: LotAssignmentRule;
  assignmentCriteria: string | null;
  tokenDecimals: number;
  /** The settings fields that live on the row: categories and lots are ignored here. */
  settings: Omit<CampaignSettings, "categories" | "lots">;
  tokensPerUnit: number | null;
}

// ── Small readers ───────────────────────────────────────────────────────────

export const newCrowdpoolId = (prefix: string): string => `${prefix}-${crypto.randomBytes(8).toString("hex")}`;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const iso = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v).replace(" ", "T") + (String(v).includes("Z") ? "" : "Z"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const day = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};
/** A JSON column, whether the driver parsed it (MySQL) or handed back its text (MariaDB). */
export function jsonOf<T>(v: unknown, fallback: T): T {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
}
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(String(v)) ? (String(v) as T) : fallback;

// ── Campaigns ───────────────────────────────────────────────────────────────

const CAMPAIGN_COLUMNS = [
  "id", "slug", "title", "summary", "status", "mode", "currency", "value_per_seat_minor", "min_cash_per_place_minor",
  "max_years", "target_value_minor", "target_cash_minor", "target_seats", "floor_value_minor", "floor_cash_minor",
  "min_role_years", "confirm_window_days", "answer_within_days", "public_basis", "public_floor", "public_offered",
  "public_shortlisted", "public_confirmed", "public_delivered", "behind_after_days", "lot_assignment",
  "assignment_criteria", "comment_window_days", "closes_on", "extended_to", "tokens_per_unit", "token_decimals",
  "disclaimer", "investor_url", "shared", "created_by", "created_at", "updated_at",
] as const;
const CAMPAIGN_SELECT = CAMPAIGN_COLUMNS.map((c) => `\`${c}\``).join(", ");

/** The row's values in `CAMPAIGN_COLUMNS` order, from id to updated_at. */
function campaignValues(id: string, w: CampaignWrite, createdBy: string | null, createdAt: Date, updatedAt: Date): unknown[] {
  const s = w.settings;
  const blankZero = (n: number) => (Number.isFinite(n) && n > 0 ? n : null);
  return [
    id, w.slug, w.title, w.summary, w.status, s.mode, s.currency.trim() === "" ? null : s.currency.trim().toUpperCase(),
    s.mode === "seats" ? blankZero(s.valuePerSeatMinor) : null, Math.max(0, s.minCashPerPlaceMinor), s.maxYears,
    s.targets.valueMinor, s.targets.cashMinor,
    s.mode === "seats" ? blankZero(s.targets.seats) : null, s.acceptFloors.valueMinor, s.acceptFloors.cashMinor,
    s.minRoleYears, s.confirmWindowDays, w.answerWithinDays, s.publicBasis, s.publicFloor,
    w.publicTallies.offered ? 1 : 0, w.publicTallies.shortlisted ? 1 : 0, w.publicTallies.confirmed ? 1 : 0, w.publicTallies.delivered ? 1 : 0,
    s.behindAfterDays, w.lotAssignment, w.assignmentCriteria, s.commentWindowDays, s.closesOn, s.extendedTo,
    w.tokensPerUnit, w.tokenDecimals, w.disclaimer, w.investorUrl, w.shared ? 1 : 0, createdBy, createdAt, updatedAt,
  ];
}

export async function insertCampaign(db: Db, w: CampaignWrite, createdBy: string | null, now: Date = new Date()): Promise<string> {
  const id = newCrowdpoolId("cp");
  const values = campaignValues(id, w, createdBy, now, now);
  await db.query(
    `INSERT INTO \`crowdpool_campaigns\` (${CAMPAIGN_SELECT}) VALUES (${CAMPAIGN_COLUMNS.map(() => "?").join(", ")})`,
    values,
  );
  return id;
}

/** Writes every settings column of one campaign. Its id, author and birth stay. */
export async function updateCampaign(db: Db, id: string, w: CampaignWrite, now: Date = new Date()): Promise<boolean> {
  const values = campaignValues(id, w, null, now, now);
  const settable = CAMPAIGN_COLUMNS.map((c, i) => [c, values[i]] as const).filter(([c]) => c !== "id" && c !== "created_by" && c !== "created_at");
  const [r] = await db.query<ResultSetHeader>(
    `UPDATE \`crowdpool_campaigns\` SET ${settable.map(([c]) => `\`${c}\` = ?`).join(", ")} WHERE \`id\` = ?`,
    [...settable.map(([, v]) => v), id],
  );
  return r.affectedRows > 0;
}

/** One switch, for the share route and the room. */
export async function setCampaignShared(db: Db, id: string, shared: boolean, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_campaigns` SET `shared` = ?, `updated_at` = ? WHERE `id` = ?",
    [shared ? 1 : 0, now, id],
  );
  return r.affectedRows > 0;
}

/** Moves the campaign's status only from the one it is in, so two presses never both land. */
export async function moveCampaignStatus(db: Db, id: string, from: CampaignRowStatus, to: CampaignRowStatus, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_campaigns` SET `status` = ?, `updated_at` = ? WHERE `id` = ? AND `status` = ?",
    [to, now, id, from],
  );
  return r.affectedRows > 0;
}

function settingsOf(r: RowDataPacket, categories: LotCategory[], lots: Lot[]): CampaignSettings {
  const d = defaultCampaignSettings();
  const mode = pick<CampaignMode>(r.mode, ["lots", "seats"], "seats");
  return {
    ...d,
    mode,
    currency: r.currency == null ? "" : String(r.currency).trim(),
    valuePerSeatMinor: num(r.value_per_seat_minor) ?? 0,
    categories,
    lots,
    minCashPerPlaceMinor: num(r.min_cash_per_place_minor) ?? 0,
    maxYears: num(r.max_years) ?? DEFAULT_MAX_YEARS,
    targets: {
      valueMinor: num(r.target_value_minor),
      cashMinor: num(r.target_cash_minor) ?? 0,
      seats: num(r.target_seats) ?? 0,
    },
    acceptFloors: { valueMinor: num(r.floor_value_minor), cashMinor: num(r.floor_cash_minor) },
    minRoleYears: num(r.min_role_years) ?? 1,
    confirmWindowDays: num(r.confirm_window_days),
    publicBasis: pick<PublicBasis>(r.public_basis, ["shortlisted", "confirmed"], "confirmed"),
    behindAfterDays: num(r.behind_after_days),
    commentWindowDays: num(r.comment_window_days),
    closesOn: day(r.closes_on),
    extendedTo: day(r.extended_to),
    publicFloor: num(r.public_floor) ?? 3,
  };
}

async function childRows(db: Db, campaignId: string) {
  const [cats] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `label`, `minimum_minor` FROM `crowdpool_lot_categories` WHERE `campaign_id` = ? ORDER BY `sort`, `id`",
    [campaignId],
  );
  const [lots] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `category_id`, `label`, `minimum_minor`, `place_ref`, `source`, `confirmed` FROM `crowdpool_lots` WHERE `campaign_id` = ? ORDER BY `sort`, `id`",
    [campaignId],
  );
  const [guides] = await db.query<RowDataPacket[]>(
    "SELECT `kind`, `unit`, `value_per_unit_minor` FROM `crowdpool_value_guides` WHERE `campaign_id` = ? ORDER BY `kind`",
    [campaignId],
  );
  const categories: LotCategory[] = cats.map((c) => ({ id: String(c.id), label: String(c.label), minimumMinor: num(c.minimum_minor) ?? 0 }));
  const allLots: StoredLot[] = lots.map((l) => ({
    id: String(l.id),
    label: String(l.label),
    categoryId: String(l.category_id),
    minimumMinor: num(l.minimum_minor),
    placeRef: l.place_ref == null ? null : String(l.place_ref),
    source: pick<LotSourceKind>(l.source, LOT_SOURCE_KINDS, "hand"),
    confirmed: Number(l.confirmed) === 1,
  }));
  const table: ValueTable = emptyValueTable();
  for (const g of guides) {
    const kind = String(g.kind) as AppraisedKind;
    if (!(APPRAISED_KINDS as readonly string[]).includes(kind)) continue;
    table.guides[kind] = { unit: String(g.unit), valuePerUnitMinor: num(g.value_per_unit_minor) ?? 0 };
  }
  return { categories, allLots, table };
}

async function recordOf(db: Db, r: RowDataPacket): Promise<CampaignRecord> {
  const id = String(r.id);
  const { categories, allLots, table } = await childRows(db, id);
  const lots: Lot[] = allLots.filter((l) => l.confirmed).map(({ source: _s, confirmed: _c, ...lot }) => lot);
  table.tokensPerUnit = num(r.tokens_per_unit);
  return {
    id,
    slug: String(r.slug),
    title: String(r.title),
    summary: r.summary == null ? null : String(r.summary),
    status: pick<CampaignRowStatus>(r.status, CAMPAIGN_STATUSES, "draft"),
    shared: Number(r.shared) === 1,
    disclaimer: r.disclaimer == null ? null : String(r.disclaimer),
    investorUrl: r.investor_url == null ? null : String(r.investor_url),
    answerWithinDays: num(r.answer_within_days),
    publicTallies: {
      offered: Number(r.public_offered) === 1,
      shortlisted: Number(r.public_shortlisted) === 1,
      confirmed: Number(r.public_confirmed) === 1,
      delivered: Number(r.public_delivered) === 1,
    },
    lotAssignment: pick<LotAssignmentRule>(r.lot_assignment, LOT_ASSIGNMENT_RULES, "first-come"),
    assignmentCriteria: r.assignment_criteria == null ? null : String(r.assignment_criteria),
    tokenDecimals: num(r.token_decimals) ?? 2,
    settings: settingsOf(r, categories, lots),
    table,
    allLots,
    createdBy: r.created_by == null ? null : String(r.created_by),
    createdAt: iso(r.created_at) ?? "",
    updatedAt: iso(r.updated_at) ?? "",
  };
}

export async function campaignById(db: Db, id: string): Promise<CampaignRecord | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${CAMPAIGN_SELECT} FROM \`crowdpool_campaigns\` WHERE \`id\` = ?`, [id]);
  return rows[0] ? recordOf(db, rows[0]) : null;
}

export async function campaignBySlug(db: Db, slug: string): Promise<CampaignRecord | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${CAMPAIGN_SELECT} FROM \`crowdpool_campaigns\` WHERE \`slug\` = ?`, [slug]);
  return rows[0] ? recordOf(db, rows[0]) : null;
}

/** Every campaign, newest first, for the room's list. */
export async function listCampaigns(db: Db): Promise<CampaignRecord[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${CAMPAIGN_SELECT} FROM \`crowdpool_campaigns\` ORDER BY \`created_at\` DESC, \`id\``);
  const out: CampaignRecord[] = [];
  for (const r of rows) out.push(await recordOf(db, r));
  return out;
}

export async function slugTaken(db: Db, slug: string, exceptId: string | null = null): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id` FROM `crowdpool_campaigns` WHERE `slug` = ? AND (? IS NULL OR `id` <> ?) LIMIT 1",
    [slug, exceptId, exceptId],
  );
  return rows.length > 0;
}

// ── Categories, lots and guides (written whole, inside one transaction) ─────

/** Runs `fn` on one connection inside a transaction; rolls back on a throw. */
export async function inTransaction<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    throw e;
  } finally {
    conn.release();
  }
}

/**
 * Replaces a campaign's categories and the lots typed by hand. Lots that came from a CSV or an
 * agent's draft are kept as they are, since the import that brought them writes them (R23). A hand-typed
 * lot is confirmed as it lands, since the steward who typed it is the one who confirms.
 */
export async function replaceLotTable(
  pool: Pool,
  campaignId: string,
  categories: readonly LotCategory[],
  handLots: readonly Lot[],
  confirmedBy: string | null,
  now: Date = new Date(),
): Promise<void> {
  await inTransaction(pool, async (conn) => {
    await conn.query("DELETE FROM `crowdpool_lot_categories` WHERE `campaign_id` = ?", [campaignId]);
    await conn.query("DELETE FROM `crowdpool_lots` WHERE `campaign_id` = ? AND `source` = 'hand'", [campaignId]);
    let sort = 0;
    for (const c of categories) {
      await conn.query(
        "INSERT INTO `crowdpool_lot_categories` (`campaign_id`, `id`, `label`, `minimum_minor`, `sort`) VALUES (?, ?, ?, ?, ?)",
        [campaignId, c.id, c.label, c.minimumMinor, sort++],
      );
    }
    sort = 0;
    for (const l of handLots) {
      await conn.query(
        "INSERT INTO `crowdpool_lots` (`campaign_id`, `id`, `category_id`, `label`, `minimum_minor`, `place_ref`, `source`, `confirmed`, `confirmed_by`, `confirmed_at`, `sort`) " +
          "VALUES (?, ?, ?, ?, ?, ?, 'hand', 1, ?, ?, ?)",
        [campaignId, l.id, l.categoryId, l.label, l.minimumMinor, l.placeRef, confirmedBy, now, sort++],
      );
    }
  });
}

/**
 * Adds lots that came from a CSV or an agent's draft, every one UNCONFIRMED (R23). A lot whose id
 * the campaign already has is left alone and reported, never overwritten. Returns the ids added.
 */
export async function addDraftLots(db: Db, campaignId: string, lots: readonly Lot[], source: Exclude<LotSourceKind, "hand">): Promise<{ added: string[]; skipped: string[] }> {
  const added: string[] = [];
  const skipped: string[] = [];
  let sort = 1000;
  for (const l of lots) {
    const [r] = await db.query<ResultSetHeader>(
      "INSERT IGNORE INTO `crowdpool_lots` (`campaign_id`, `id`, `category_id`, `label`, `minimum_minor`, `place_ref`, `source`, `confirmed`, `confirmed_by`, `confirmed_at`, `sort`) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?)",
      [campaignId, l.id, l.categoryId, l.label, l.minimumMinor, l.placeRef, source, sort++],
    );
    (r.affectedRows > 0 ? added : skipped).push(l.id);
  }
  return { added, skipped };
}

/** A steward confirms draft lots by id (R23). Returns how many changed. */
export async function confirmLots(db: Db, campaignId: string, lotIds: readonly string[], by: string, now: Date = new Date()): Promise<number> {
  if (lotIds.length === 0) return 0;
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_lots` SET `confirmed` = 1, `confirmed_by` = ?, `confirmed_at` = ? WHERE `campaign_id` = ? AND `confirmed` = 0 AND `id` IN (?)",
    [by, now, campaignId, lotIds],
  );
  return r.affectedRows;
}

export async function replaceValueGuides(pool: Pool, campaignId: string, guides: ValueTable["guides"]): Promise<void> {
  await inTransaction(pool, async (conn) => {
    await conn.query("DELETE FROM `crowdpool_value_guides` WHERE `campaign_id` = ?", [campaignId]);
    for (const kind of APPRAISED_KINDS) {
      const g = guides[kind];
      if (!g) continue;
      await conn.query(
        "INSERT INTO `crowdpool_value_guides` (`campaign_id`, `kind`, `unit`, `value_per_unit_minor`) VALUES (?, ?, ?, ?)",
        [campaignId, kind, g.unit, g.valuePerUnitMinor],
      );
    }
  });
}

// ── Needs ───────────────────────────────────────────────────────────────────

export interface StoredNeed extends CampaignNeed {
  unit: string | null;
  dueOn: string | null;
}

export async function needsOf(db: Db, campaignId: string): Promise<StoredNeed[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `kind`, `label`, `wanted`, `unit`, `due_on`, `role_id` FROM `crowdpool_needs` WHERE `campaign_id` = ? ORDER BY `sort`, `id`",
    [campaignId],
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind) as PartKind,
    label: String(r.label),
    wanted: num(r.wanted) ?? 0,
    roleId: r.role_id == null ? null : String(r.role_id),
    unit: r.unit == null ? null : String(r.unit),
    dueOn: day(r.due_on),
  }));
}

/** Replaces the campaign's needs whole. A need keeps its id when the caller hands it back. */
export async function replaceNeeds(pool: Pool, campaignId: string, needs: ReadonlyArray<Omit<StoredNeed, "id"> & { id?: string | null }>): Promise<string[]> {
  return inTransaction(pool, async (conn) => {
    await conn.query("DELETE FROM `crowdpool_needs` WHERE `campaign_id` = ?", [campaignId]);
    const ids: string[] = [];
    let sort = 0;
    for (const n of needs) {
      const id = n.id && /^[A-Za-z0-9-]{1,40}$/.test(n.id) ? n.id : newCrowdpoolId("cn");
      ids.push(id);
      await conn.query(
        "INSERT INTO `crowdpool_needs` (`id`, `campaign_id`, `kind`, `label`, `wanted`, `unit`, `due_on`, `role_id`, `sort`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [id, campaignId, n.kind, n.label, n.wanted, n.unit, n.dueOn, n.roleId ?? null, sort++],
      );
    }
    return ids;
  });
}

// ── Interest (REC-03) ───────────────────────────────────────────────────────

/** One row per address per campaign. True when this ask is new; a second ask is a no-op. */
export async function addInterest(
  db: Db,
  i: { campaignId: string; emailKey: string; userId: string | null; categoryId: string | null },
  now: Date = new Date(),
): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "INSERT IGNORE INTO `crowdpool_interest` (`id`, `campaign_id`, `email_key`, `user_id`, `category_id`, `created_at`, `notified_at`) VALUES (?, ?, ?, ?, ?, ?, NULL)",
    [newCrowdpoolId("ci"), i.campaignId, i.emailKey, i.userId, i.categoryId, now],
  );
  return r.affectedRows > 0;
}

/** The addresses still waiting to hear that offers are open, oldest first. */
export async function interestToTell(db: Db, campaignId: string, limit = 500): Promise<Array<{ id: string; emailKey: string; userId: string | null; categoryId: string | null }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `email_key`, `user_id`, `category_id` FROM `crowdpool_interest` WHERE `campaign_id` = ? AND `notified_at` IS NULL ORDER BY `created_at`, `id` LIMIT ?",
    [campaignId, limit],
  );
  return rows.map((r) => ({ id: String(r.id), emailKey: String(r.email_key), userId: r.user_id == null ? null : String(r.user_id), categoryId: r.category_id == null ? null : String(r.category_id) }));
}

/** Marks one row told. Only from untold, so a retried job tells nobody twice. */
export async function markInterestTold(db: Db, id: string, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_interest` SET `notified_at` = ? WHERE `id` = ? AND `notified_at` IS NULL", [now, id]);
  return r.affectedRows > 0;
}

export async function interestCount(db: Db, campaignId: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM `crowdpool_interest` WHERE `campaign_id` = ?", [campaignId]);
  return Number(rows[0]?.n ?? 0);
}

// ── The co-founder agreement (clarify Q20), one row per version ─────────────

export interface AgreementVersion {
  id: string;
  campaignId: string;
  version: number;
  title: string;
  body: string;
  contentHash: string;
  createdAt: string;
}

/** The hash a version is accepted by: sha256 over the campaign, the version and the words. */
export function agreementHash(campaignId: string, version: number, title: string, body: string): string {
  return crypto.createHash("sha256").update(canonicalJson({ campaignId, version, title, body })).digest("hex");
}

const agreementOf = (r: RowDataPacket): AgreementVersion => ({
  id: String(r.id),
  campaignId: String(r.campaign_id),
  version: Number(r.version),
  title: String(r.title),
  body: String(r.body),
  contentHash: String(r.content_hash),
  createdAt: iso(r.created_at) ?? "",
});

export async function currentAgreement(db: Db, campaignId: string): Promise<AgreementVersion | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `campaign_id`, `version`, `title`, `body`, `content_hash`, `created_at` FROM `crowdpool_agreements` WHERE `campaign_id` = ? ORDER BY `version` DESC LIMIT 1",
    [campaignId],
  );
  return rows[0] ? agreementOf(rows[0]) : null;
}

export async function agreementById(db: Db, id: string): Promise<AgreementVersion | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `campaign_id`, `version`, `title`, `body`, `content_hash`, `created_at` FROM `crowdpool_agreements` WHERE `id` = ?",
    [id],
  );
  return rows[0] ? agreementOf(rows[0]) : null;
}

/**
 * Writes the next version. APPEND ONLY: an earlier version is never changed, so every version
 * anybody confirmed stays readable. Two writers racing for one version number: the unique key
 * refuses the second, and it throws.
 */
export async function addAgreementVersion(db: Db, campaignId: string, title: string, body: string, by: string | null, now: Date = new Date()): Promise<AgreementVersion> {
  const prev = await currentAgreement(db, campaignId);
  const version = (prev?.version ?? 0) + 1;
  const id = `cpa-${campaignId.replace(/^cp-/, "")}-v${version}`;
  const contentHash = agreementHash(campaignId, version, title, body);
  await db.query(
    "INSERT INTO `crowdpool_agreements` (`id`, `campaign_id`, `version`, `title`, `body`, `content_hash`, `created_by`, `created_at`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [id, campaignId, version, title, body, contentHash, by, now],
  );
  return { id, campaignId, version, title, body, contentHash, createdAt: now.toISOString() };
}

// ── Updates (REC-37) ────────────────────────────────────────────────────────

export interface CampaignUpdate {
  id: string;
  title: string;
  body: string;
  postedAt: string;
}

export async function addUpdate(db: Db, campaignId: string, title: string, body: string, by: string | null, now: Date = new Date()): Promise<string> {
  const id = newCrowdpoolId("cu");
  await db.query(
    "INSERT INTO `crowdpool_updates` (`id`, `campaign_id`, `title`, `body`, `posted_at`, `posted_by`) VALUES (?, ?, ?, ?, ?, ?)",
    [id, campaignId, title, body, now, by],
  );
  return id;
}

/** Newest first. Names nobody: who posted stays in the row. */
export async function updatesOf(db: Db, campaignId: string, limit = 50): Promise<CampaignUpdate[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `title`, `body`, `posted_at` FROM `crowdpool_updates` WHERE `campaign_id` = ? ORDER BY `posted_at` DESC, `id` LIMIT ?",
    [campaignId, limit],
  );
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), body: String(r.body), postedAt: iso(r.posted_at) ?? "" }));
}
