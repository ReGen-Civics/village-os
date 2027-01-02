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
import { optionalNumberVar } from "../lib/variables";
import { lostConcurrencyRace } from "../db/concurrency";
import {
  APPRAISED_KINDS,
  defaultCampaignSettings,
  emptyValueTable,
  LOT_ASSIGNMENTS,
  LOT_SOURCES,
  type AppraisedKind,
  type CampaignApprovals,
  type CampaignMode,
  type CampaignNeed,
  type CampaignSettings,
  type CofounderAcknowledgement,
  type Lot,
  type LotAssignment,
  type LotCategory,
  type LotSource,
  type PartKind,
  type PublicBasis,
  type TallyTier,
  type ValueTable,
  type TokenRate,
  testMarkChange,
  type LeftOffer,
  type PartWorkedRule,
} from "../../shared/crowdpool";
import { canonicalJson } from "../../shared/canonicalJson";
import { readConfigDocument, writeConfigDocument } from "./appConfigDocs";
import { addressIs, addressOfKey, EMAIL_KEY_IS, NO_ADDRESS, spareKeyOf, twice } from "./exactAddress";

export type Db = Pool | PoolConnection;

export const CAMPAIGN_STATUSES = ["draft", "open", "accepting", "closed"] as const;
export type CampaignRowStatus = (typeof CAMPAIGN_STATUSES)[number];

/** The most years a part may take when the village has written nothing (R20, superseding R7). */
export const DEFAULT_MAX_YEARS = 7;

export interface CampaignRecord {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: CampaignRowStatus;
  shared: boolean;
  /** When it was first shared, or null if it never was: a withdrawn document is told from a slug never shared. */
  firstSharedAt: string | null;
  /** The village's own co-founder words (R16), or null for the platform's neutral default. */
  disclaimer: string | null;
  /** The village's own acknowledgement words (R32), or null for the platform's. */
  ackText: string | null;
  investorUrl: string | null;
  /** REC-29: the days the village promises to answer in. */
  answerWithinDays: number | null;
  /**
   * The contract's settings. `lots` holds EVERY lot with its `source` and `confirmed` flag: the
   * contract reads only the confirmed ones (`campaignLots`), so a drafted lot takes no offer (R23).
   * `approvals` is the latest record in `crowdpool_approvals`, or null (R33).
   */
  settings: CampaignSettings;
  table: ValueTable;
  /**
   * K46: a TEST campaign, tried on a live village: never shared to the hub, never issuing anything, and removable whole.
   * Kept in ENGINE's own app_config document (`testMarkKey`) and merged into `settings.test` on every read, so no
   * migration is needed and nothing reads it from a cache.
   */
  test: boolean;
  /** K63: what each recorded leaving came to, by offer id (`leavingKey`). Absent while nobody left. */
  left?: Readonly<Record<string, LeftOffer>>;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a campaign write carries. Child rows (categories, lots, guides, approvals) are written apart. */
export interface CampaignWrite {
  slug: string;
  title: string;
  summary: string | null;
  status: CampaignRowStatus;
  shared: boolean;
  disclaimer: string | null;
  ackText: string | null;
  investorUrl: string | null;
  answerWithinDays: number | null;
  /** The settings fields that live on the row: categories, lots and approvals are ignored here. */
  settings: Omit<CampaignSettings, "categories" | "lots" | "approvals">;
  /** v1.2.4: a typed decimal (up to six places) or an exact fraction; the contract reads either exactly. */
  tokensPerUnit: TokenRate | null;
}

// ── Small readers ───────────────────────────────────────────────────────────

export const newCrowdpoolId = (prefix: string): string => `${prefix}-${crypto.randomBytes(8).toString("hex")}`;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
/**
 * K20 (d), K21: the village's raise of the per-part cap, the game variable `crowdpool.part_value_cap_whole`, or null for
 * none. Every campaign read carries it, so every lane that reads a campaign prices parts under the same cap. The
 * village governs it; no steward route writes it, and the contract never lets it lower the formula.
 */
export function villagePartCapWhole(): number | null {
  const raise = optionalNumberVar("crowdpool.part_value_cap_whole");
  return raise !== null && Number.isSafeInteger(raise) && raise > 0 ? raise : null;
}

/** The rate as stored: the fraction when both halves are set, else the decimal (read exactly as typed), else blank. */
function rateOf(r: RowDataPacket): TokenRate | null {
  const numerator = num(r.tokens_per_unit_numerator);
  const denominator = num(r.tokens_per_unit_denominator);
  if (numerator !== null && denominator !== null) return { numerator, denominator };
  return num(r.tokens_per_unit);
}
/** The three rate columns for a write: a decimal goes in the decimal column, a fraction in its two halves. */
function rateColumns(rate: TokenRate | null): [number | null, number | null, number | null] {
  if (rate === null) return [null, null, null];
  return typeof rate === "number" ? [rate, null, null] : [null, rate.numerator, rate.denominator];
}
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
  "assignment_criteria", "comment_window_days", "closes_on", "extended_to", "tokens_per_unit", "tokens_per_unit_numerator", "tokens_per_unit_denominator",
  "disclaimer", "ack_text", "investor_url", "shared", "created_by", "created_at", "updated_at",
] as const;
/** Read with every written column, and `first_shared_at`, which only the share switch writes. */
const CAMPAIGN_SELECT = [...CAMPAIGN_COLUMNS, "first_shared_at"].map((c) => `\`${c}\``).join(", ");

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
    s.publicTallies.offered ? 1 : 0, s.publicTallies.shortlisted ? 1 : 0, s.publicTallies.confirmed ? 1 : 0, s.publicTallies.delivered ? 1 : 0,
    s.behindAfterDays, s.lotAssignment, s.assignmentCriteria, s.commentWindowDays, s.closesOn, s.extendedTo,
    ...rateColumns(w.tokensPerUnit), w.disclaimer, w.ackText, w.investorUrl, w.shared ? 1 : 0, createdBy, createdAt, updatedAt,
  ];
}

export async function insertCampaign(db: Db, w: CampaignWrite, createdBy: string | null, now: Date = new Date()): Promise<string> {
  const id = newCrowdpoolId("cp");
  const values = campaignValues(id, w, createdBy, now, now);
  await db.query(
    `INSERT INTO \`crowdpool_campaigns\` (${CAMPAIGN_COLUMNS.map((c) => `\`${c}\``).join(", ")}, \`first_shared_at\`) VALUES (${CAMPAIGN_COLUMNS.map(() => "?").join(", ")}, NULL)`,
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

/**
 * K52 point 3: a settings save writes the settings only, never `status` nor `shared` (nor when it was first shared), so a
 * colleague's close, reopening or share is never undone by a save read before it.
 */
export async function updateCampaignSettings(db: Db, id: string, w: CampaignWrite, now: Date = new Date()): Promise<boolean> {
  const values = campaignValues(id, w, null, now, now);
  const settable = CAMPAIGN_COLUMNS.map((c, i) => [c, values[i]] as const).filter(([c]) => !["id", "created_by", "created_at", "status", "shared", "first_shared_at"].includes(c));
  const [r] = await db.query<ResultSetHeader>(
    `UPDATE \`crowdpool_campaigns\` SET ${settable.map(([c]) => `\`${c}\` = ?`).join(", ")} WHERE \`id\` = ?`,
    [...settable.map(([, v]) => v), id],
  );
  return r.affectedRows > 0;
}

/**
 * The share switch. Turning it on stamps `first_shared_at` the first time and never again, so the
 * share route can tell a campaign that was shared and withdrawn from a slug that never was.
 */
export async function setCampaignShared(db: Db, id: string, shared: boolean, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_campaigns` SET `shared` = ?, `first_shared_at` = IF(? = 1, COALESCE(`first_shared_at`, ?), `first_shared_at`), `updated_at` = ? WHERE `id` = ?",
    [shared ? 1 : 0, shared ? 1 : 0, now, now, id],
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

function settingsOf(r: RowDataPacket, categories: LotCategory[], lots: Lot[], approvals: CampaignApprovals | null): CampaignSettings {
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
    publicTallies: {
      offered: Number(r.public_offered) === 1,
      shortlisted: Number(r.public_shortlisted) === 1,
      confirmed: Number(r.public_confirmed) === 1,
      delivered: Number(r.public_delivered) === 1,
    } satisfies Record<TallyTier, boolean>,
    lotAssignment: pick<LotAssignment>(r.lot_assignment, LOT_ASSIGNMENTS, "first-come"),
    assignmentCriteria: r.assignment_criteria == null ? null : String(r.assignment_criteria),
    approvals,
    behindAfterDays: num(r.behind_after_days),
    commentWindowDays: num(r.comment_window_days),
    closesOn: day(r.closes_on),
    extendedTo: day(r.extended_to),
    publicFloor: num(r.public_floor) ?? 3,
    partValueCapWhole: villagePartCapWhole(),
  };
}

async function childRows(db: Db, campaignId: string) {
  const [cats] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `label`, `minimum_minor`, `description` FROM `crowdpool_lot_categories` WHERE `campaign_id` = ? ORDER BY `sort`, `id`",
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
  // K34: a description only where one is stored; the contract reads an absent one as the label alone.
  const categories: LotCategory[] = cats.map((c) => ({ id: String(c.id), label: String(c.label), minimumMinor: num(c.minimum_minor) ?? 0, ...(c.description == null ? {} : { description: String(c.description) }) }));
  const allLots: Lot[] = lots.map((l) => ({
    id: String(l.id),
    label: String(l.label),
    categoryId: String(l.category_id),
    minimumMinor: num(l.minimum_minor),
    placeRef: l.place_ref == null ? null : String(l.place_ref),
    source: pick<LotSource>(l.source, LOT_SOURCES, "hand"),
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
  table.tokensPerUnit = rateOf(r);
  const test = await readTestMark(db, id);
  const leaving = await readConfigDocument<LeavingDocument>(db as Pool | PoolConnection, leavingKey(id));
  return {
    id,
    slug: String(r.slug),
    title: String(r.title),
    summary: r.summary == null ? null : String(r.summary),
    status: pick<CampaignRowStatus>(r.status, CAMPAIGN_STATUSES, "draft"),
    shared: Number(r.shared) === 1,
    firstSharedAt: iso(r.first_shared_at),
    disclaimer: r.disclaimer == null ? null : String(r.disclaimer),
    ackText: r.ack_text == null ? null : String(r.ack_text),
    investorUrl: r.investor_url == null ? null : String(r.investor_url),
    answerWithinDays: num(r.answer_within_days),
    // K46: the mark rides in the settings too (the contract's `test`, v1.2.14), so every reader of the settings sees it.
    // Only when marked: the contract reads a missing mark as real, and a real campaign's settings read back as written.
    // K63: so does the campaign's word on an unfinished role period, only when it is `lost`: absent reads `kept`.
    settings: Object.assign(settingsOf(r, categories, allLots, await approvalsOf(db, id)), test ? { test: true } : {}, leaving?.partWorked === "lost" ? { partWorked: "lost" as const } : {}),
    table,
    test,
    ...(leaving?.left ? { left: leaving.left } : {}),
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

/**
 * K53 point 7: how long a crowdpool press waits for a lock, in seconds, before it says it is busy and writes nothing. The
 * village's pool holds 8 connections; at the server's own 50 s, eight presses waiting on one stuck holder filled it
 * and an unrelated read waited too (the third review of the locks).
 */
export const PRESS_LOCK_WAIT_SECONDS = 5;

/**
 * K53 point 7: a press whose lock was not granted within `PRESS_LOCK_WAIT_SECONDS`. The transaction was rolled back and
 * nothing was written; the route answers 503 `BUSY`. It keeps the engine's code, so a caller that already reads
 * `ER_LOCK_WAIT_TIMEOUT` (the TEST removal's own busy answer) still does.
 */
export class CampaignBusyError extends Error {
  readonly code = "ER_LOCK_WAIT_TIMEOUT";
  constructor() {
    super("a crowdpool press waited too long for a lock");
    this.name = "CampaignBusyError";
  }
}

/**
 * Runs `fn` on one connection inside a transaction; rolls back on a throw. K53 point 7: the connection's lock waits are
 * capped at `PRESS_LOCK_WAIT_SECONDS` for the transaction and put back as they were before the connection returns to
 * the pool. One whose setting could not be put back is destroyed, never handed to anybody else. A lock wait that ran out
 * throws `CampaignBusyError`. MySQL 8 and MariaDB both read the session variable.
 */
/**
 * K53 point 7, K56 point 5: a press's lock wait, on its own connection. `keepLockWait` keeps the connection's own value,
 * `capLockWait` caps it at `PRESS_LOCK_WAIT_SECONDS` for the transaction, and `putBackLockWait` puts the kept value
 * back before the connection returns to the pool. Every crowdpool transaction runs between them (this file's and the
 * deliveries'), so one that cannot put it back destroys its connection.
 */
export async function keepLockWait(conn: Db): Promise<void> {
  await conn.query("SET @crowdpool_lock_wait = @@SESSION.innodb_lock_wait_timeout");
}
export async function capLockWait(conn: Db): Promise<void> {
  await conn.query(`SET SESSION innodb_lock_wait_timeout = ${PRESS_LOCK_WAIT_SECONDS}`);
}
export async function putBackLockWait(conn: Db): Promise<void> {
  await conn.query("SET SESSION innodb_lock_wait_timeout = @crowdpool_lock_wait");
}

export async function inTransaction<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  let capped = false;
  let clean = true;
  namedLocked.delete(conn);
  try {
    await keepLockWait(conn);
    capped = true;
    await capLockWait(conn);
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    if ((e as { code?: unknown } | null)?.code === "ER_LOCK_WAIT_TIMEOUT" && !(e instanceof CampaignBusyError)) throw new CampaignBusyError();
    throw e;
  } finally {
    // K56 point 2: the named locks the transaction took go with it, committed or not.
    if (namedLocked.has(conn)) {
      namedLocked.delete(conn);
      try {
        await conn.query("SELECT RELEASE_ALL_LOCKS()");
      } catch {
        clean = false;
      }
    }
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

/**
 * Replaces a campaign's categories and the lots typed by hand. Lots that came from a CSV or an
 * agent's draft are kept as they are, since the import that brought them writes them (R23). A hand-typed
 * lot is confirmed as it lands, since the steward who typed it is the one who confirms.
 */
/**
 * K39 c: the campaign row under a SHARED lock, the first lock the person's yes takes, before its offer's. Every write
 * that changes what the yes judges (the row itself, its lot table, its categories, which lots are live) takes the row
 * EXCLUSIVELY first (`lockCampaignForWrite`), so no minimum or cap moves between the yes's read of the campaign and
 * its move. One order everywhere, campaign then offer, so the two never wait on each other in a ring.
 */
export async function lockCampaignShared(conn: Db, id: string): Promise<void> {
  await conn.query("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? LOCK IN SHARE MODE", [id]);
}

/** K50 finding 4: a campaign write met a campaign a TEST campaign's removal took meanwhile; nothing was written. */
export class CampaignGoneError extends Error {
  constructor(id: string) {
    super(`crowdpool campaign ${id} is gone`);
    this.name = "CampaignGoneError";
  }
}

/**
 * K39 c: the campaign row taken exclusively, first, by a settings write that runs in a transaction of its own. K50
 * finding 4: and found still there, or the write throws `CampaignGoneError` and writes nothing.
 */
async function lockCampaignForWrite(conn: Db, id: string): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [id]);
  if (rows.length === 0) throw new CampaignGoneError(id);
}

/** K56 point 2: the connections that hold named locks, released by `inTransaction` as its transaction ends. */
const namedLocked = new WeakSet<object>();

/**
 * K56 point 2: named locks (`GET_LOCK`) on the transaction's own connection, one a name, taken in sorted order so two
 * presses never wait on each other in a ring, each waited for at most `PRESS_LOCK_WAIT_SECONDS`; one not granted throws
 * `CampaignBusyError`. They are released when the transaction ends, whatever happens (`inTransaction`), and with the
 * session if its connection is destroyed. Take them before any plain read in the transaction, so its read view is made
 * after the last holder's commit.
 */
export async function takeNamedLocks(conn: Db, names: readonly string[]): Promise<void> {
  for (const name of Array.from(new Set(names)).sort()) {
    namedLocked.add(conn);
    const [rows] = await conn.query<RowDataPacket[]>("SELECT GET_LOCK(?, ?) AS `got`", [name, PRESS_LOCK_WAIT_SECONDS]);
    if (Number(rows[0]?.got) !== 1) throw new CampaignBusyError();
  }
}

/** K56 point 2: the named lock an account's village equity is counted under while an offer is sent (at most 64 characters). */
export const heldLockName = (userId: string): string => `crowdpool-held:${crypto.createHash("sha256").update(userId, "utf8").digest("hex").slice(0, 40)}`;

/**
 * K53 point 6, K56 point 6: a transaction asked again after a lost race (a deadlock, MariaDB's `ER_CHECKREAD`), three tries
 * in all; a lock wait that ran out is busy (K53 point 7) and never asked again.
 */
export async function inTransactionRetrying<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await inTransaction(pool, fn);
    } catch (err) {
      if (err instanceof CampaignBusyError || attempt >= CAMPAIGN_WRITE_TRIES || !lostConcurrencyRace(err)) throw err;
    }
  }
}

/**
 * K50 finding 4: one campaign write in its own transaction, under the campaign row's exclusive lock (`CampaignGoneError`
 * when it went). K53 point 6: a lost race (a deadlock, MariaDB's `ER_CHECKREAD`) is asked again, the whole transaction,
 * as `underCampaignLock` asks it, three tries in all; a lock wait that ran out is busy (point 7) and never asked again.
 */
export async function withCampaignWrite<T>(pool: Pool, campaignId: string, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  return inTransactionRetrying(pool, async (conn) => {
    await lockCampaignForWrite(conn, campaignId);
    return fn(conn);
  });
}

/** K53 point 6: how many times `withCampaignWrite` runs a transaction that lost a race. */
export const CAMPAIGN_WRITE_TRIES = 3;

// ── K46: a TEST campaign ────────────────────────────────────────────────────

/**
 * K46: the app_config key that marks one campaign TEST. One key per campaign (the document family
 * `crowdpool-test-campaign:<id>`), written once and removed only with the campaign, so setting one mark never
 * rewrites another's. Nothing caches these keys: every read goes to the table.
 */
export function testMarkKey(campaignId: string): string {
  return `crowdpool-test-campaign:${campaignId}`;
}

/**
 * K46: whether a campaign is marked TEST, read from the table every time (never a cache), on the caller's own pool or
 * connection, so a read inside a transaction sees what that transaction sees. Every campaign read merges it into
 * `settings.test`, which the contract's `isTestCampaign(settings)` (v1.2.14) and lanes FLOW and ECON read.
 */
export async function readTestMark(db: Db, campaignId: string): Promise<boolean> {
  // Any row under the key marks the campaign, whatever its value holds (SPEC's edge): only this platform writes it,
  // and a TEST mark must never read as real, so a row whose value is not a JSON object still marks it (fail closed).
  const [rows] = await db.query<RowDataPacket[]>("SELECT `config_key` FROM `app_config` WHERE `config_key` = ? LIMIT 1", [testMarkKey(campaignId)]);
  return rows.length > 0;
}

/** How setting or clearing the mark ended. */
export type TestMarkOutcome = "set" | "cleared" | "unchanged" | "locked" | "shared" | "no-campaign";

/**
 * K46: marks a campaign TEST, or clears the mark, only while the campaign holds no offer (any offer row ever made,
 * drafts and withdrawn ones included): once one exists the mark is locked either way ("locked"). A shared campaign is
 * never marked ("shared"). Under the campaign row's exclusive lock; every path that makes an offer takes that row's
 * shared lock first (`insertOffer`), so no offer slips in beside the count. "unchanged" when the mark is already as
 * asked.
 */
export async function setTestMark(pool: Pool, campaignId: string, test: boolean, by: string | null, now: Date = new Date()): Promise<TestMarkOutcome> {
  // K56 point 6 (A7): a lost race is asked again.
  return inTransactionRetrying(pool, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT `id`, `shared` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [campaignId]);
    if (!rows[0]) return "no-campaign";
    const before = await readTestMark(conn, campaignId);
    if (before === test) return "unchanged";
    // The contract's own rule (v1.2.14), on every offer record ever made in the campaign, drafts included.
    const [[n]] = await conn.query<RowDataPacket[]>("SELECT COUNT(*) AS `n` FROM `crowdpool_offers` WHERE `campaign_id` = ?", [campaignId]);
    if (!testMarkChange({ test: before }, { test }, Number(n?.n ?? 0)).ok) return "locked";
    if (test && Number(rows[0].shared) === 1) return "shared";
    if (test) await writeConfigDocument(conn, testMarkKey(campaignId), { campaignId, markedAt: now.toISOString(), markedBy: by });
    else await conn.query("DELETE FROM `app_config` WHERE `config_key` = ?", [testMarkKey(campaignId)]);
    return test ? "set" : "cleared";
  });
}

// ── K63: leaving after confirming ───────────────────────────────────────────

/**
 * K63 point 11: the app_config key that holds what a campaign says of an unfinished role period, and what each recorded
 * leaving came to. One key per campaign, as the TEST mark's, gone with the campaign, and never read from a cache.
 */
export function leavingKey(campaignId: string): string {
  return `crowdpool-leaving:${campaignId}`;
}

interface LeavingDocument {
  campaignId: string;
  /** Only `lost` is ever written: absent reads `kept`. */
  partWorked?: "lost";
  left?: Record<string, LeftOffer & { at: string; by: string | null }>;
}

/**
 * K63 point 2: what the campaign says of an unfinished role period. On a connection that holds the campaign row
 * exclusively, for a campaign still a draft (the settings route judges both), so nobody has left it yet.
 */
export async function setPartWorked(conn: PoolConnection, campaignId: string, rule: PartWorkedRule): Promise<void> {
  // Said as it already is, nothing is written: an open campaign's save sends its rule back unchanged, beside its leavings.
  const doc = await readConfigDocument<LeavingDocument>(conn, leavingKey(campaignId));
  if ((doc?.partWorked === "lost") === (rule === "lost")) return;
  if (rule === "lost") await writeConfigDocument(conn, leavingKey(campaignId), { ...(doc ?? {}), campaignId, partWorked: "lost" });
  else await conn.query("DELETE FROM `app_config` WHERE `config_key` = ?", [leavingKey(campaignId)]);
}

/** K63: what one offer's leaving came to, as the pages, the room and the letter read it (never who recorded it), or null. */
export function leftOf(c: Pick<CampaignRecord, "left">, offerId: string): LeftOffer | null {
  const l = c.left?.[offerId];
  return l ? { lastDay: l.lastDay, rule: l.rule, running: l.running, notDone: l.notDone, payments: l.payments } : null;
}

/** K63 point 8: what one leaving came to, beside the campaign's rule. On a connection that holds the campaign row exclusively. */
export async function recordLeft(conn: PoolConnection, campaignId: string, offerId: string, left: LeftOffer, by: string | null, now: Date): Promise<void> {
  const doc = (await readConfigDocument<LeavingDocument>(conn, leavingKey(campaignId))) ?? { campaignId };
  await writeConfigDocument(conn, leavingKey(campaignId), { ...doc, left: { ...(doc.left ?? {}), [offerId]: { ...left, at: now.toISOString(), by } } });
}

/**
 * K46: the share switch under the campaign row's lock, so a TEST campaign is never shared to the hub, however the
 * switch and the mark race: "test" when it is marked and sharing was asked, and nothing is written.
 */
export async function shareCampaignIf(pool: Pool, campaignId: string, shared: boolean, now: Date = new Date()): Promise<"ok" | "test" | "no-campaign"> {
  // K56 point 6 (A7): a lost race is asked again.
  return inTransactionRetrying(pool, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [campaignId]);
    if (!rows[0]) return "no-campaign";
    if (shared && (await readTestMark(conn, campaignId))) return "test";
    await setCampaignShared(conn, campaignId, shared, now);
    return "ok";
  });
}

/**
 * K46 (e): what of a campaign reached a ledger in ENGINE's own tables: a delivery that issued or posted
 * (`issued_at`, `posting_key`), and a token carry (only issuance keeps one). Empty when nothing did. Lanes FLOW and
 * ECON answer for theirs through the removal's seams.
 */
export async function campaignReachedLedger(db: Db, campaignId: string): Promise<string[]> {
  const what: string[] = [];
  const [[d]] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS `n` FROM `crowdpool_deliveries` d JOIN `crowdpool_offers` o ON o.`id` = d.`offer_id` WHERE o.`campaign_id` = ? AND (d.`issued_at` IS NOT NULL OR d.`posting_key` IS NOT NULL)",
    [campaignId],
  );
  if (Number(d?.n ?? 0) > 0) what.push("crowdpool_deliveries.issued");
  const [[c]] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS `n` FROM `crowdpool_token_carry` WHERE `campaign_id` = ?", [campaignId]);
  if (Number(c?.n ?? 0) > 0) what.push("crowdpool_token_carry");
  return what;
}

/**
 * K46 (e): what one lane removes of a TEST campaign, called INSIDE ENGINE's removal transaction on its connection,
 * after the campaign row's exclusive lock (lock order: the campaign, then each lane's rows, then ENGINE's offers and
 * what is under them), so the removal is one atomic act across the lanes. `reachedLedger` names what of the lane's
 * reached a ledger (empty when nothing did); `remove` is called only once ENGINE and every lane answered empty, and
 * answers what it removed, by name. Lane FLOW (letters, jobs, lease postings) and lane ECON (money_in records) implement
 * it; deliveries, lot leases and the token carry are ENGINE's tables and ENGINE removes them.
 */
export interface TestCampaignSeam {
  reachedLedger(conn: PoolConnection, campaignId: string, offerIds: readonly string[], deliveryIds: readonly string[]): Promise<string[]>;
  remove(conn: PoolConnection, campaignId: string, offerIds: readonly string[], deliveryIds: readonly string[]): Promise<Record<string, number>>;
}

/** How a removal ended: what it removed, or why it removed nothing. */
export type TestRemoval =
  | { outcome: "removed"; offers: number; lots: number; deliveries: number; lanes: Record<string, number> }
  | { outcome: "not-test" }
  | { outcome: "reached"; what: string[] }
  | { outcome: "no-campaign" };

/** K46 (e): ENGINE's tables keyed by the offer, child rows first. */
const OFFER_CHILD_TABLES = ["crowdpool_offer_holders", "crowdpool_offer_parts", "crowdpool_offer_events", "crowdpool_deliveries", "crowdpool_lot_leases"] as const;
/** K46 (e): ENGINE's tables keyed by the campaign, the campaign row last. */
const CAMPAIGN_TABLES = [
  "crowdpool_lots",
  "crowdpool_lot_categories",
  "crowdpool_value_guides",
  "crowdpool_needs",
  "crowdpool_interest",
  "crowdpool_agreements",
  "crowdpool_acknowledgements",
  "crowdpool_approvals",
  "crowdpool_updates",
  "crowdpool_token_carry",
  // K14: a TEST campaign's member notices (a TEST campaign opens no village vote, so nothing of them is outside).
  "crowdpool_notices",
] as const;

/**
 * K46 (e): removes a TEST campaign whole, in ONE transaction, under the campaign row's exclusive lock (which every
 * offer's making and every settings write take too): first ENGINE and then every lane's seam is asked what of it reached
 * a ledger, and on any answer nothing is removed; then each lane removes its own (`TestCampaignSeam.remove`, on this
 * connection), and ENGINE its offers and everything under them (holders, parts, history, deliveries, leases), its lots,
 * categories, guides, needs, interest, agreements, acknowledgements, approvals and updates, the campaign row, and last its
 * mark. A lane that throws rolls the whole removal back. Refused, and nothing removed, when the campaign is not marked.
 */
export async function removeTestCampaign(pool: Pool, campaignId: string, lanes: readonly TestCampaignSeam[] = []): Promise<TestRemoval> {
  return inTransaction(pool, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_campaigns` WHERE `id` = ? FOR UPDATE", [campaignId]);
    if (!rows[0]) return { outcome: "no-campaign" as const };
    // K50 finding 3: its offers' rows next, before any plain read and before their children (campaign, offer, parts,
    // holders, deliveries, events), so a press holding one of them finishes first and nothing waits in a ring.
    const [offerRows] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_offers` WHERE `campaign_id` = ? ORDER BY `id` FOR UPDATE", [campaignId]);
    if (!(await readTestMark(conn, campaignId))) return { outcome: "not-test" as const };
    const offerIds = offerRows.map((o) => String(o.id));
    let deliveryIds: string[] = [];
    if (offerIds.length > 0) {
      const [deliveryRows] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_deliveries` WHERE `offer_id` IN (?) ORDER BY `id`", [offerIds]);
      deliveryIds = deliveryRows.map((d) => String(d.id));
    }
    const what = await campaignReachedLedger(conn, campaignId);
    for (const lane of lanes) what.push(...(await lane.reachedLedger(conn, campaignId, offerIds, deliveryIds)));
    if (what.length > 0) return { outcome: "reached" as const, what };
    const removedByLanes: Record<string, number> = {};
    for (const lane of lanes) Object.assign(removedByLanes, await lane.remove(conn, campaignId, offerIds, deliveryIds));
    let deliveries = 0;
    if (offerIds.length > 0) {
      for (const t of OFFER_CHILD_TABLES) {
        const [r] = await conn.query<ResultSetHeader>(`DELETE FROM \`${t}\` WHERE \`offer_id\` IN (?)`, [offerIds]);
        if (t === "crowdpool_deliveries") deliveries = r.affectedRows;
      }
    }
    const [offers] = await conn.query<ResultSetHeader>("DELETE FROM `crowdpool_offers` WHERE `campaign_id` = ?", [campaignId]);
    let lots = 0;
    for (const t of CAMPAIGN_TABLES) {
      const [r] = await conn.query<ResultSetHeader>(`DELETE FROM \`${t}\` WHERE \`campaign_id\` = ?`, [campaignId]);
      if (t === "crowdpool_lots") lots = r.affectedRows;
    }
    await conn.query("DELETE FROM `crowdpool_campaigns` WHERE `id` = ?", [campaignId]);
    await conn.query("DELETE FROM `app_config` WHERE `config_key` IN (?)", [[testMarkKey(campaignId), leavingKey(campaignId)]]);
    return { outcome: "removed" as const, offers: offers.affectedRows, lots, deliveries, lanes: removedByLanes };
  });
}

export async function replaceLotTable(
  pool: Pool,
  campaignId: string,
  categories: readonly LotCategory[],
  handLots: readonly Lot[],
  confirmedBy: string | null,
  now: Date = new Date(),
): Promise<void> {
  await inTransaction(pool, async (conn) => {
    await lockCampaignForWrite(conn, campaignId);
    await replaceLotTableLocked(conn, campaignId, categories, handLots, confirmedBy, now);
  });
}

/**
 * K52 point 2: the table replaced on a connection that already holds the campaign row exclusively, so the route judges
 * the lots offers hold, and writes, under one lock.
 */
export async function replaceLotTableLocked(
  conn: Db,
  campaignId: string,
  categories: readonly LotCategory[],
  handLots: readonly Lot[],
  confirmedBy: string | null,
  now: Date = new Date(),
): Promise<void> {
  await conn.query("DELETE FROM `crowdpool_lot_categories` WHERE `campaign_id` = ?", [campaignId]);
  await conn.query("DELETE FROM `crowdpool_lots` WHERE `campaign_id` = ? AND `source` = 'hand'", [campaignId]);
  let sort = 0;
  for (const c of categories) {
    await conn.query(
      "INSERT INTO `crowdpool_lot_categories` (`campaign_id`, `id`, `label`, `minimum_minor`, `description`, `sort`) VALUES (?, ?, ?, ?, ?, ?)",
      [campaignId, c.id, c.label, c.minimumMinor, c.description ?? null, sort++],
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
}

/**
 * Adds lots that came from a CSV or an agent's draft, every one UNCONFIRMED (R23). A lot whose id
 * the campaign already has is left alone and reported, never overwritten. Returns the ids added.
 */
export async function addDraftLots(db: Db, campaignId: string, lots: readonly Lot[], source: Exclude<LotSource, "hand">): Promise<{ added: string[]; skipped: string[] }> {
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

/**
 * K34: one category's description, set or cleared (null) alone, so the room's editor never resends the lot table.
 * The caller passes what the contract's `descriptionVerdict` returned. False when the campaign has no such category.
 */
export async function setCategoryDescription(pool: Pool, campaignId: string, categoryId: string, description: string | null): Promise<boolean> {
  // K50 finding 4: the campaign row first, exclusively, and still there. K56 point 6 (A7): a lost race is asked again.
  return withCampaignWrite(pool, campaignId, async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_lot_categories` WHERE `campaign_id` = ? AND `id` = ? FOR UPDATE", [campaignId, categoryId]);
    if (rows.length === 0) return false;
    await conn.query("UPDATE `crowdpool_lot_categories` SET `description` = ? WHERE `campaign_id` = ? AND `id` = ?", [description, campaignId, categoryId]);
    return true;
  });
}

/**
 * Categories an import brings (R23): a new one is added after the campaign's own; one the campaign
 * already has must carry the same minimum, and a differing one is reported and nothing is written.
 * K34: likewise its description. A file that gives one for a category the campaign has must give the
 * campaign's own (`describedOtherwise`); a file that gives none says nothing and keeps the campaign's.
 */
export async function mergeCategories(pool: Pool, campaignId: string, categories: readonly LotCategory[]): Promise<{ added: string[]; differing: string[]; describedOtherwise: string[] }> {
  return inTransaction(pool, async (conn) => {
    await lockCampaignForWrite(conn, campaignId);
    return mergeCategoriesLocked(conn, campaignId, categories);
  });
}

/** K52 point 1: the merge on a connection that already holds the campaign row exclusively (the CSV import's one lock). */
export async function mergeCategoriesLocked(conn: Db, campaignId: string, categories: readonly LotCategory[]): Promise<{ added: string[]; differing: string[]; describedOtherwise: string[] }> {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT `id`, `minimum_minor`, `description`, `sort` FROM `crowdpool_lot_categories` WHERE `campaign_id` = ? FOR UPDATE", [campaignId]);
  const have = new Map(rows.map((r) => [String(r.id), num(r.minimum_minor)]));
  const described = new Map(rows.map((r) => [String(r.id), r.description == null ? null : String(r.description)]));
  const differing = categories.filter((c) => have.has(c.id) && have.get(c.id) !== c.minimumMinor).map((c) => c.id);
  const describedOtherwise = categories.filter((c) => have.has(c.id) && c.description !== undefined && described.get(c.id) !== c.description).map((c) => c.id);
  if (differing.length > 0 || describedOtherwise.length > 0) return { added: [], differing, describedOtherwise };
  let sort = rows.reduce((m, r) => Math.max(m, Number(r.sort) + 1), 0);
  const added: string[] = [];
  for (const c of categories) {
    if (have.has(c.id)) continue;
    await conn.query("INSERT INTO `crowdpool_lot_categories` (`campaign_id`, `id`, `label`, `minimum_minor`, `description`, `sort`) VALUES (?, ?, ?, ?, ?, ?)", [campaignId, c.id, c.label, c.minimumMinor, c.description ?? null, sort++]);
    added.push(c.id);
  }
  return { added, differing: [], describedOtherwise: [] };
}

/** A steward confirms draft lots by id (R23). Returns how many changed. */
export async function confirmLots(db: Db, campaignId: string, lotIds: readonly string[], by: string, now: Date = new Date()): Promise<number> {
  if (lotIds.length === 0) return 0;
  // A confirmed lot is live, so it can change an assigned lot's minimum: the campaign row first (K39 c). K56 point 6
  // (A7): on a pool, through `withCampaignWrite`, so a lost race is asked again.
  const write = async (conn: Db): Promise<number> => {
    const [r] = await conn.query<ResultSetHeader>(
      "UPDATE `crowdpool_lots` SET `confirmed` = 1, `confirmed_by` = ?, `confirmed_at` = ? WHERE `campaign_id` = ? AND `confirmed` = 0 AND `id` IN (?)",
      [by, now, campaignId, lotIds],
    );
    return r.affectedRows;
  };
  if (typeof (db as Pool).getConnection === "function") return withCampaignWrite(db as Pool, campaignId, write);
  await lockCampaignForWrite(db, campaignId);
  return write(db);
}

export async function replaceValueGuides(pool: Pool, campaignId: string, guides: ValueTable["guides"]): Promise<void> {
  // K50 finding 4: the campaign row first, exclusively, and still there. K56 point 6 (A7): a lost race is asked again.
  await withCampaignWrite(pool, campaignId, async (conn) => {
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
  // K50 finding 4: the campaign row first, exclusively, and still there. K56 point 6 (A7): a lost race is asked again.
  return withCampaignWrite(pool, campaignId, async (conn) => {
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

/**
 * One row, once, under a key that ends in an address: true when this call wrote it. A key another address has the place
 * of is filed under its spare (./exactAddress.ts). `mine` is asked again with a locking read after a refused insert,
 * since the row that refused it may be newer than this transaction's view.
 */
async function writtenOnce(key: string, mine: (lock: string) => Promise<[RowDataPacket[], unknown]>, insert: (key: string) => Promise<[ResultSetHeader, unknown]>): Promise<boolean> {
  if ((await mine(""))[0].length > 0) return false;
  for (const k of [key, spareKeyOf(key)]) {
    if ((await insert(k))[0].affectedRows > 0) return true;
    if ((await mine("LOCK IN SHARE MODE"))[0].length > 0) return false;
  }
  return false;
}

/** One row per address per campaign. True when this ask is new; a second ask is a no-op. */
export async function addInterest(
  db: Db,
  i: { campaignId: string; emailKey: string; userId: string | null; categoryId: string | null },
  now: Date = new Date(),
): Promise<boolean> {
  return writtenOnce(
    i.emailKey,
    (lock) => db.query<RowDataPacket[]>(`SELECT id FROM crowdpool_interest WHERE campaign_id = ? AND ${EMAIL_KEY_IS} LIMIT 1 ${lock}`, [i.campaignId, ...twice(i.emailKey)]),
    (key) =>
      db.query<ResultSetHeader>(
        "INSERT IGNORE INTO `crowdpool_interest` (`id`, `campaign_id`, `email_key`, `user_id`, `category_id`, `created_at`, `notified_at`) VALUES (?, ?, ?, ?, ?, ?, NULL)",
        [newCrowdpoolId("ci"), i.campaignId, key, i.userId, i.categoryId, now],
      ),
  );
}

/** The addresses still waiting to hear that offers are open, oldest first. */
export async function interestToTell(db: Db, campaignId: string, limit = 500): Promise<Array<{ id: string; emailKey: string; userId: string | null; categoryId: string | null }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `email_key`, `user_id`, `category_id` FROM `crowdpool_interest` WHERE `campaign_id` = ? AND `notified_at` IS NULL ORDER BY `created_at`, `id` LIMIT ?",
    [campaignId, limit],
  );
  return rows.map((r) => ({ id: String(r.id), emailKey: addressOfKey(String(r.email_key)), userId: r.user_id == null ? null : String(r.user_id), categoryId: r.category_id == null ? null : String(r.category_id) }));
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

// ── Approvals (R33), append only ────────────────────────────────────────────

/** The approvals record in force: the latest one written, or null. A campaign with none takes no offers. */
export async function approvalsOf(db: Db, campaignId: string): Promise<CampaignApprovals | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `recorded_by`, `recorded_at`, `note` FROM `crowdpool_approvals` WHERE `campaign_id` = ? ORDER BY `recorded_at` DESC, `id` DESC LIMIT 1",
    [campaignId],
  );
  const r = rows[0];
  return r ? { recordedBy: String(r.recorded_by), recordedAt: iso(r.recorded_at) ?? "", approved: true as const, note: String(r.note) } : null;
}

/** Every approvals record a campaign has had, newest first: the log. */
export async function approvalsLog(db: Db, campaignId: string): Promise<CampaignApprovals[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `recorded_by`, `recorded_at`, `note` FROM `crowdpool_approvals` WHERE `campaign_id` = ? ORDER BY `recorded_at` DESC, `id` DESC",
    [campaignId],
  );
  return rows.map((r) => ({ recordedBy: String(r.recorded_by), recordedAt: iso(r.recorded_at) ?? "", approved: true as const, note: String(r.note) }));
}

/** Records that the village's approvals are in place (R33). Only a `crowdpool.manage` holder's route calls it. */
export async function recordApprovals(db: Db, campaignId: string, by: string, note: string, now: Date = new Date()): Promise<CampaignApprovals> {
  await db.query(
    "INSERT INTO `crowdpool_approvals` (`id`, `campaign_id`, `recorded_by`, `recorded_at`, `note`) VALUES (?, ?, ?, ?, ?)",
    [newCrowdpoolId("cap"), campaignId, by, now, note],
  );
  return { recordedBy: by, recordedAt: now.toISOString(), approved: true, note };
}

// ── The co-founder acknowledgement (R32) ────────────────────────────────────

/** The version of a set of acknowledgement words: a digest of the words themselves, so it can never be typed wrong. */
export function ackVersionOf(words: string): string {
  return `ack-${crypto.createHash("sha256").update(words.trim(), "utf8").digest("hex").slice(0, 16)}`;
}

/** The ref a person acknowledges under: `user:<id>` for a member, `addr:<email key>` for a proved visitor. */
export function personRefOf(who: { userId: string | null; emailKey: string | null }): string | null {
  if (who.userId) return `user:${who.userId}`;
  if (who.emailKey) return `addr:${who.emailKey}`;
  return null;
}

/**
 * The person's acknowledgement of this version, by their account or by the address they proved,
 * whichever they acknowledged under, handed back under the ref they ask with now. Null when they
 * have not acknowledged these words.
 */
export async function acknowledgementOf(db: Db, who: { userId: string | null; emailKey: string | null }, textVersion: string): Promise<CofounderAcknowledgement | null> {
  const ref = personRefOf(who);
  if (!ref) return null;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT at FROM crowdpool_acknowledgements WHERE text_version = ? AND ((? IS NOT NULL AND user_id = ?) OR ${EMAIL_KEY_IS} OR ${addressIs("person_ref")}) ORDER BY at LIMIT 1`,
    [textVersion, who.userId, who.userId, ...twice(who.emailKey ?? NO_ADDRESS), ...twice(ref)],
  );
  return rows[0] ? { personRef: ref, at: iso(rows[0].at) ?? "", textVersion } : null;
}

/** Records the acknowledgement once per person per version; a second press is a no-op. */
export async function recordAcknowledgement(
  db: Db,
  a: { userId: string | null; emailKey: string | null; textVersion: string; campaignId: string | null },
  now: Date = new Date(),
): Promise<boolean> {
  const ref = personRefOf(a);
  if (!ref) return false;
  return writtenOnce(
    ref,
    (lock) => db.query<RowDataPacket[]>(`SELECT id FROM crowdpool_acknowledgements WHERE text_version = ? AND ${addressIs("person_ref")} LIMIT 1 ${lock}`, [a.textVersion, ...twice(ref)]),
    (key) =>
      db.query<ResultSetHeader>(
        "INSERT IGNORE INTO `crowdpool_acknowledgements` (`id`, `person_ref`, `user_id`, `email_key`, `text_version`, `campaign_id`, `at`) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [newCrowdpoolId("cak"), key, a.userId, a.emailKey, a.textVersion, a.campaignId, now],
      ),
  );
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
