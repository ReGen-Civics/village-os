/**
 * THE CROWDPOOL OFFER STORE (crowdpool lane ENGINE, task ENGINE-2): offers, their holders and
 * parts, each offer's log, and the delivered figure read off the delivery records.
 *
 * `OfferRecord.offer` is the contract's `Offer` (shared/crowdpool/model.ts), so a route hands it
 * straight to `checkOffer`, `canMove`, `toTallyRow` and `acceptAll`. Everything the contract has
 * no field for (who made it, the reason a steward gave, the stamps, the name tick) sits beside it.
 *
 * ── STATES MOVE BY COMPARE-AND-SET ───────────────────────────────────────
 * `moveOffer` updates a row only from the state the caller read (`WHERE state = ?`), so two
 * presses racing on one offer land once and the second reads `false`. The route asks the
 * contract's `canMove` first; this is the database's half of the same rule.
 *
 * ── DELIVERED IS READ, NEVER KEPT ────────────────────────────────────────
 * A part's `deliveredMinor` is the sum of its CONFIRMED delivery rows, read on every load. Nothing
 * here stores a delivered or a held figure (the 0156 doctrine). K38: a confirmed row whose money_in
 * record was reversed is set aside (`deliveryCounts`) and counts in no delivered figure.
 *
 * ── PRIVATE ──────────────────────────────────────────────────────────────
 * Holder names, the maker's address and the display name are read by the routes that may show
 * them (the maker, `crowdpool.manage`) and by no public read. `forgetCrowdpoolPerson` takes them
 * out when a person is erased; the figures stay, so what a village was given is still counted
 * (constitution II.22: delivered parts keep what they earned).
 */
import crypto from "node:crypto";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import {
  APPRAISED_KINDS,
  GOODS_MODES,
  OFFER_STATES,
  SEAT_KINDS,
  TIER_STATES,
  type AppraisedKind,
  type CashPart,
  type GoodsMode,
  type HeldTokens,
  type LeaseHolding,
  type GoodsPart,
  type Offer,
  type OfferHolder,
  type OfferPart,
  type OfferPlace,
  type OfferState,
  type RolePart,
  type SeatKind,
  type ValueSettings,
  type ValueTable,
  partValue,
} from "../../shared/crowdpool";
import type { PayCeiling } from "../../shared/crowdpool";
import { CampaignBusyError, inTransaction, jsonOf, newCrowdpoolId, type Db } from "./crowdpool";
import { lostConcurrencyRace } from "../db/concurrency";
import { addressIn, eachTwice, EMAIL_KEY_IN, EMAIL_KEY_IS, NO_ADDRESS, twice } from "./exactAddress";

/** Someone on the offer who may hold a role, with what only the maker and the stewards read. */
export interface StoredHolder {
  ref: string;
  userId: string | null;
  name: string | null;
  /** K16: the address this holder confirms (the maker's own for `self`). Private. */
  emailKey?: string | null;
  /** K16: when this holder's account or address was confirmed; null while unverified. */
  verifiedAt?: string | null;
}

/**
 * A kept holder as the contract reads it (K16, K33): verified by an account or a confirmed address, and whether an
 * address is on file at all, so `checkOffer` refuses Send for a person nobody can write to (HOLDER_UNREACHABLE).
 * Only that one address exists goes to the contract, never the address itself. Pure.
 */
export function contractHolderOf(h: StoredHolder): OfferHolder {
  return { ref: h.ref, accountRef: h.userId, verifiedEmail: !!h.verifiedAt, hasAddress: typeof h.emailKey === "string" && h.emailKey.trim() !== "" };
}

/**
 * K35: the version of an offer's values, which the person's yes names. A digest of every part in the offer's order:
 * its id, its kind and its add-on answer, the person's own figure (the contract's value with no steward's figure in
 * it), and the value the contract counts now (`partValue`, with whether a steward agreed it). A steward who agrees,
 * clears or second-keys a figure changes it, and so does an add-on answered; who keyed a figure, and when, do not.
 * The maker's view serves it and the confirm compares it under the offer's lock (`moveOfferIf`). Pure.
 */
export function offerValueVersion(offer: Pick<Offer, "parts">, settings: ValueSettings, table: ValueTable): string {
  const rows = offer.parts.map((p) => {
    const now = partValue(p, settings, table);
    const stated = partValue({ ...p, agreedValueMinor: null, agreedBy: null, agreedSecondKeyBy: null }, settings, table);
    return [p.id, p.kind, p.addOn ?? null, stated.valueMinor, stated.reason ?? null, now.valueMinor, now.agreed, now.reason ?? null];
  });
  return `val-${crypto.createHash("sha256").update(JSON.stringify(rows), "utf8").digest("hex").slice(0, 32)}`;
}

/** What an offer is made of: the part of an offer its maker writes. */
export interface OfferBody {
  seatKind: SeatKind;
  holders: StoredHolder[];
  place: OfferPlace;
  parts: OfferPart[];
}

/** Village equity already held, counted toward the minimum (R25): the contract's own shape, snapshot when sent. */
export type HeldSnapshot = HeldTokens;

export interface PartLink {
  applicationId: string | null;
  openProposalId: string | null;
  agreedBy: string | null;
  /** K10: a value above the computed one, waiting for a second holder's key, and who proposed it. */
  pendingValueMinor: number | null;
  pendingBy: string | null;
}

export interface OfferRecord {
  offer: Offer;
  userId: string | null;
  emailKey: string | null;
  holders: StoredHolder[];
  stateReason: string | null;
  stateAlternative: string | null;
  waitlistPosition: number | null;
  waitlistedAt: string | null;
  submittedAt: string | null;
  committedAt: string | null;
  completedAt: string | null;
  acceptedAt: string | null;
  confirmedAt: string | null;
  agreementTextId: string | null;
  agreementTextHash: string | null;
  held: HeldSnapshot[];
  showName: boolean;
  displayName: string | null;
  partLinks: Record<string, PartLink>;
  createdAt: string;
  updatedAt: string;
}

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
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** The sha256 a private status link's token is kept as. The token itself is never stored. */
export const statusTokenHash = (token: string): string => crypto.createHash("sha256").update(token, "utf8").digest("hex");

// ── Writing an offer's body ─────────────────────────────────────────────────

function placeColumns(place: OfferPlace): { placeKind: string; categoryId: string | null; preferred: string | null; assigned: string | null } {
  if (place.kind === "lot") {
    return { placeKind: "lot", categoryId: place.categoryId, preferred: JSON.stringify(place.preferredLotIds), assigned: place.assignedLotId };
  }
  return { placeKind: place.kind, categoryId: null, preferred: null, assigned: null };
}

const PART_COLUMNS = [
  "offer_id", "id", "kind", "need_id", "years", "start_season_id", "add_on", "holder_ref", "role_id", "commitment_pct", "band_json",
  "commitment_min", "amount_minor", "instalments_json", "goods_mode", "quantity", "unit", "stated_value_minor",
  "agreed_value_minor", "agreed_by", "agreed_at", "agreed_second_key_by", "agreed_pending_minor", "agreed_pending_by", "application_id", "open_proposal_id", "sort", "created_at",
] as const;
const PART_INSERT = `INSERT INTO \`crowdpool_offer_parts\` (${PART_COLUMNS.map((c) => `\`${c}\``).join(", ")}) VALUES (${PART_COLUMNS.map(() => "?").join(", ")})`;

function partValues(offerId: string, p: OfferPart, sort: number, now: Date): unknown[] {
  const role = p.kind === "role" ? (p as RolePart) : null;
  const cash = p.kind === "cash" ? (p as CashPart) : null;
  const goods = !role && !cash ? (p as GoodsPart) : null;
  return [
    offerId, p.id, p.kind, p.needId ?? null, p.years, role?.startSeasonId ?? null, p.addOn ?? null,
    role ? role.holderRef : ((cash ?? goods)?.holderRef ?? null), role?.roleId ?? null, role?.commitmentPct ?? null, role?.band ? JSON.stringify(role.band) : null, role?.commitmentMin ?? null,
    cash?.amountMinor ?? null, cash?.instalments ? JSON.stringify(cash.instalments) : null,
    goods?.mode ?? null, goods?.quantity ?? null, goods?.unit ?? null, (goods ?? role)?.statedValueMinor ?? null,
    // A body the maker writes never carries an agreed value: only a steward's press writes one.
    null, null, null, null, null, null, null, null, sort, now,
  ];
}

/** What an edit keeps of a holder already on the offer: the confirmation, when it is the same person at the same address. */
type KeptHolder = { emailKey: string | null; verifiedAt: Date | null; tokenHash: string | null; sentAt: Date | null };

async function writeChildren(conn: Db, offerId: string, body: OfferBody, now: Date, kept: Map<string, KeptHolder> = new Map()): Promise<void> {
  let sort = 0;
  for (const h of body.holders) {
    const emailKey = h.emailKey ?? null;
    const before = kept.get(h.ref);
    const same = before && before.emailKey === emailKey;
    // A holder confirmed by account or proved address arrives verified (the route says so); anybody
    // else keeps the confirmation only while their ref and address are unchanged.
    const verifiedAt = h.verifiedAt ? new Date(h.verifiedAt) : same ? before!.verifiedAt : null;
    await conn.query(
      "INSERT INTO `crowdpool_offer_holders` (`offer_id`, `ref`, `user_id`, `name`, `email_key`, `verified_at`, `confirm_token_hash`, `confirm_sent_at`, `sort`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [offerId, h.ref, h.userId, h.name, emailKey, verifiedAt, same ? before!.tokenHash : null, same ? before!.sentAt : null, sort++],
    );
  }
  sort = 0;
  for (const p of body.parts) await conn.query(PART_INSERT, partValues(offerId, p, sort++, now));
}

export interface NewOffer {
  campaignId: string;
  userId: string | null;
  emailKey: string | null;
  body: OfferBody;
}

/**
 * K47: the row a person's write found gone once its locks were granted. K53 point 7: or `busy`, a lock not granted
 * within `PRESS_LOCK_WAIT_SECONDS`; nothing was written either way.
 */
export type GoneRow = "campaign" | "offer" | "busy" | PressRefused;

/**
 * K53 point 2: a press's own check, run again inside its transaction, refused it. Thrown inside `underCampaignLock`'s
 * `fn`, it rolls the transaction back, and the lock answers it as the row that was gone: `{ ok: false, gone }`.
 */
export class PressRefused extends Error {
  constructor(readonly refusal: { status: number; code: string; extra: Record<string, unknown> }) {
    super(refusal.code);
    this.name = "PressRefused";
  }
}

/**
 * K47: a person's write to a campaign's rows, in ONE transaction that takes the campaign row's shared lock first and
 * then, where there is one, the offer row's (campaign before offer: the order the removal, the TEST mark and accept-all
 * take), and that reads both again once the locks are granted. A TEST campaign's removal takes the campaign row
 * exclusively before it deletes anything, so the write lands wholly before it (and is removed with the rest) or wholly
 * after it, finds the row gone and writes nothing: `{ ok: false, gone }` names the first row missing. Everything the
 * write leaves (its history event included) goes inside `fn`, on its connection, or it could land after a removal.
 * On a pool this is its own transaction; on a connection it is the caller's, which must be open for the locks to hold.
 */
export async function underCampaignLock<T>(
  db: Db,
  campaignId: string,
  offerId: string | null,
  fn: (conn: Db) => Promise<T>,
  opts: { exclusive?: boolean } = {},
): Promise<{ ok: true; value: T } | { ok: false; gone: GoneRow }> {
  const run = async (conn: Db): Promise<{ ok: true; value: T } | { ok: false; gone: GoneRow }> => {
    // Both locks before any plain read, so no read view predates a lock (MariaDB's snapshot isolation refuses a locking
    // read of a row changed since). A locking read reads the row as committed now: gone once a removal committed.
    // K52 point 1: every steward press takes the campaign EXCLUSIVELY (`exclusive`) and runs its whole check again inside
    // (`stewardPress`), so no two presses give one lot to two offers; a person's own presses take it shared.
    const [c] = await conn.query<RowDataPacket[]>(`SELECT \`id\` FROM \`crowdpool_campaigns\` WHERE \`id\` = ? ${opts.exclusive ? "FOR UPDATE" : "LOCK IN SHARE MODE"}`, [campaignId]);
    if (c.length === 0) return { ok: false, gone: "campaign" };
    if (offerId !== null) {
      const [o] = await conn.query<RowDataPacket[]>("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? AND `campaign_id` = ? FOR UPDATE", [offerId, campaignId]);
      if (o.length === 0) return { ok: false, gone: "offer" };
    }
    return { ok: true, value: await fn(conn) };
  };
  if (typeof (db as Pool).getConnection !== "function") return run(db);
  // K50 finding 1 (a): on a pool, a lost race (a deadlock with a removal scanning its table, MariaDB's ER_CHECKREAD) is
  // asked again here, the whole transaction, so no door answers a 503 alone. Bounded: the last loss throws.
  for (let attempt = 1; ; attempt++) {
    try {
      return await inTransaction(db as Pool, run);
    } catch (err) {
      // K53 point 7: a lock wait that ran out already waited its 5 s; it is busy, never asked again.
      if (err instanceof CampaignBusyError) return { ok: false, gone: "busy" };
      // K53 point 2: the press's own check refused it inside; everything it wrote was rolled back.
      if (err instanceof PressRefused) return { ok: false, gone: err };
      if (attempt >= CAMPAIGN_LOCK_TRIES || !lostConcurrencyRace(err)) throw err;
    }
  }
}

/** K50 finding 1 (a): how many times `underCampaignLock` runs a transaction that lost a race. */
export const CAMPAIGN_LOCK_TRIES = 3;

/**
 * A new offer, as a draft. Returns its id, or null when its campaign is gone (K47: nothing is written). `also` writes
 * what goes with the offer (its "created" event) in the same transaction, so none of it can land after a removal.
 */
export async function insertOffer(db: Db, n: NewOffer, now: Date = new Date(), also?: (conn: Db, id: string) => Promise<unknown>): Promise<string | null> {
  const id = newCrowdpoolId("co");
  const place = placeColumns(n.body.place);
  // K46: the campaign row's shared lock first, so an offer never slips in beside a TEST mark being set (which takes it
  // exclusively and counts the campaign's offers). K47: and none is made in a campaign removed while it waited.
  const made = await underCampaignLock(db, n.campaignId, null, async (conn) => {
    await conn.query(
      "INSERT INTO `crowdpool_offers` (`id`, `campaign_id`, `user_id`, `email_key`, `seat_kind`, `place_kind`, `category_id`, `preferred_lot_ids`, `assigned_lot_id`, " +
        "`state`, `state_reason`, `state_alternative`, `waitlist_position`, `waitlisted_at`, `submitted_at`, `committed_at`, `completed_at`, `accepted_at`, `confirmed_at`, " +
        "`agreement_text_id`, `agreement_text_hash`, `held_json`, `show_name`, `display_name`, `status_token_hash`, `created_at`, `updated_at`) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'draft', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, ?, ?)",
      [id, n.campaignId, n.userId, n.emailKey, n.body.seatKind, place.placeKind, place.categoryId, place.preferred, now, now],
    );
    await writeChildren(conn, id, n.body, now);
    if (also) await also(conn, id);
  });
  // K53 point 7: a lock not granted in time is busy, never a campaign gone.
  if (!made.ok && made.gone === "busy") throw new CampaignBusyError();
  return made.ok ? id : null;
}

/**
 * Replaces an offer's body (seat kind, place, holders, parts) while it may still change in place:
 * only from `draft` or `submitted` (`canEditCore`, research REC-18), enforced again here so an
 * edit racing a steward's shortlist cannot land after it. An assigned lot is a steward's and is
 * never written by an edit. False when the offer moved on.
 */
export async function replaceOfferBody(
  db: Db,
  offerId: string,
  body: OfferBody,
  now: Date = new Date(),
  opts: { committedAt?: string | null } = {},
): Promise<boolean> {
  const place = placeColumns(body.place);
  // R42: an edit may move the offer's place in line (the contract's `commitAfterEdit`, decided by the route). It is
  // written in the same update as the edit, so the place and the body never disagree; undefined leaves it as it is.
  const movesPlace = opts.committedAt !== undefined;
  const placeAt = movesPlace && opts.committedAt !== null ? new Date(opts.committedAt as string) : null;
  // K47: on a connection it runs in the caller's transaction (the door's, under its campaign lock); on a pool, its own.
  const run = async (conn: Db): Promise<boolean> => {
    const [r] = await conn.query<ResultSetHeader>(
      "UPDATE `crowdpool_offers` SET `seat_kind` = ?, `place_kind` = ?, `category_id` = ?, `preferred_lot_ids` = ?, `updated_at` = ?" +
        (movesPlace ? ", `committed_at` = ?" : "") +
        " WHERE `id` = ? AND `state` IN ('draft', 'submitted')",
      [body.seatKind, place.placeKind, place.categoryId, place.preferred, now, ...(movesPlace ? [placeAt] : []), offerId],
    );
    if (r.affectedRows === 0) return false;
    const [old] = await conn.query<RowDataPacket[]>(
      "SELECT `ref`, `email_key`, `verified_at`, `confirm_token_hash`, `confirm_sent_at` FROM `crowdpool_offer_holders` WHERE `offer_id` = ?",
      [offerId],
    );
    const kept = new Map<string, KeptHolder>(old.map((h) => [String(h.ref), { emailKey: str(h.email_key), verifiedAt: h.verified_at ?? null, tokenHash: str(h.confirm_token_hash), sentAt: h.confirm_sent_at ?? null }]));
    await conn.query("DELETE FROM `crowdpool_offer_holders` WHERE `offer_id` = ?", [offerId]);
    await conn.query("DELETE FROM `crowdpool_offer_parts` WHERE `offer_id` = ? AND `add_on` IS NULL", [offerId]);
    await writeChildren(conn, offerId, body, now, kept);
    return true;
  };
  return typeof (db as Pool).getConnection === "function" ? inTransaction(db as Pool, run) : run(db);
}

/**
 * K32: a part's value is open to a steward until its offer is confirmed (the contract's confirmed tier); after that
 * only an add-on still waiting for its own answer is. Appended to every value-setting UPDATE (agree, propose, second
 * key), so no caller moves the value of a deal a co-founder confirmed: the update finds no row and answers false.
 */
export const VALUE_OPEN =
  "AND (`add_on` = 'pending' OR NOT EXISTS (SELECT 1 FROM `crowdpool_offers` o WHERE o.`id` = `crowdpool_offer_parts`.`offer_id` AND o.`state` IN (" +
  TIER_STATES.confirmed.map((st) => `'${st}'`).join(", ") +
  ")))";

/**
 * K36 b: on an accepted offer, a part that counts (a core part, or an add-on once accepted: the contract's
 * `partCounts`) is never cleared; its value may only change. Appended to the agreed-value write when it clears, so
 * every caller holds the line, as VALUE_OPEN does for K32: the update finds no row and answers false.
 */
export const VALUE_CLEARABLE =
  "AND (`add_on` IN ('pending', 'declined') OR NOT EXISTS (SELECT 1 FROM `crowdpool_offers` o WHERE o.`id` = `crowdpool_offer_parts`.`offer_id` AND o.`state` = 'accepted'))";

/**
 * K41 a: a core part (no `add_on`) is never agreed at 0, in any state: a part worth nothing is taken out with the person.
 * Appended to the agreed-value and second-key writes when the figure is 0, so every caller holds the line. A waiting
 * add-on may still be valued 0 (it is then declined, never accepted at 0).
 */
export const VALUE_NONZERO_CORE = "AND `add_on` IS NOT NULL";

/**
 * A part added after acceptance, waiting for a steward's answer (research REC-18). False when its id is taken. K47: the
 * door runs it inside `underCampaignLock`, so no part lands on an offer removed while it waited.
 */
export async function addOnPart(db: Db, offerId: string, part: OfferPart, now: Date = new Date()): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM `crowdpool_offer_parts` WHERE `offer_id` = ?", [offerId]);
  try {
    await db.query(PART_INSERT, partValues(offerId, { ...part, addOn: "pending" }, Number(rows[0]?.n ?? 0), now));
    return true;
  } catch (e: any) {
    if (e?.code === "ER_DUP_ENTRY") return false;
    throw e;
  }
}

/** A steward answers an add-on, only while it waits. */
export async function answerAddOn(db: Db, offerId: string, partId: string, answer: "accepted" | "declined", by: string, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_offer_parts` SET `add_on` = ?, `agreed_by` = COALESCE(`agreed_by`, ?), `agreed_at` = COALESCE(`agreed_at`, ?) WHERE `offer_id` = ? AND `id` = ? AND `add_on` = 'pending'",
    [answer, by, now, offerId, partId],
  );
  return r.affectedRows > 0;
}

/**
 * K35: a steward accepts an add-on under the offer row's lock, and only when `refuse` finds nothing wrong with the
 * offer as it stands once the lock is held. A value cleared between the steward's read and the press is seen here,
 * because the value-setting updates take the same lock. `{ ok: false, refusal: null }` when the add-on no longer
 * waits (or the offer is gone). `read` is the store's own `offerById`; a test hands in its own.
 */
export async function acceptAddOnIf<R>(
  db: Db,
  offerId: string,
  partId: string,
  by: string,
  refuse: (fresh: OfferRecord) => R | null,
  now: Date = new Date(),
  read: (conn: Db, id: string) => Promise<OfferRecord | null> = offerById,
): Promise<{ ok: true } | { ok: false; refusal: R | null }> {
  return underOfferLock(db, offerId, async (conn) => {
    const fresh = await read(conn, offerId);
    if (!fresh) return { ok: false as const, refusal: null };
    const refusal = refuse(fresh);
    if (refusal !== null) return { ok: false as const, refusal };
    return (await answerAddOn(conn, offerId, partId, "accepted", by, now)) ? { ok: true as const } : { ok: false as const, refusal: null };
  });
}

/**
 * K32 under a race: every value-setting update first takes the OFFER row's lock, then runs with VALUE_OPEN in its own
 * WHERE and answers by its affected rows. The person's confirm is a compare-and-set on that same row (`moveOffer`), so
 * it either lands first, and the update then finds no row, or waits until the update has committed: no value ever
 * moves after the yes, however the two presses interleave. On a pool this is its own transaction; on a connection it
 * is the caller's, which must be open for the lock to hold.
 */
async function underOfferLock<T>(db: Db, offerId: string, fn: (conn: Db) => Promise<T>, first?: (conn: Db) => Promise<void>): Promise<T> {
  const run = async (conn: Db): Promise<T> => {
    // K39 c: a lock taken BEFORE the offer's (the yes's shared lock on its campaign row), and both before any plain
    // read, so no read view predates a lock (MariaDB's snapshot isolation refuses a locking read of a row changed since).
    if (first) await first(conn);
    await conn.query("SELECT `id` FROM `crowdpool_offers` WHERE `id` = ? FOR UPDATE", [offerId]);
    return fn(conn);
  };
  return typeof (db as Pool).getConnection === "function" ? inTransaction(db as Pool, run) : run(db);
}

/** K36 b and K39 d: a value that empties a part. A 0 is a clear: it leaves nothing to deliver, so it is refused alike. */
export function isClear(valueMinor: number | null): boolean {
  return valueMinor === null || valueMinor === 0;
}

/** The agreed-value write itself, on a connection whose caller already holds the offer's lock. */
async function writeAgreedValue(conn: Db, offerId: string, partId: string, valueMinor: number | null, by: string, now: Date): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = ?, `agreed_by` = ?, `agreed_at` = ?, `agreed_second_key_by` = NULL WHERE `offer_id` = ? AND `id` = ? AND `kind` <> 'cash' " +
      VALUE_OPEN +
      (isClear(valueMinor) ? " " + VALUE_CLEARABLE : "") +
      (valueMinor === 0 ? " " + VALUE_NONZERO_CORE : ""),
    [valueMinor, valueMinor === null ? null : by, valueMinor === null ? null : now, offerId, partId],
  );
  return r.affectedRows > 0;
}

/** A steward's agreed value for a part (null clears it, never on an accepted offer's counted part: K36 b). Cash is never agreed: it counts at face. */
export async function agreePartValue(db: Db, offerId: string, partId: string, valueMinor: number | null, by: string, now: Date = new Date()): Promise<boolean> {
  return underOfferLock(db, offerId, (conn) => writeAgreedValue(conn, offerId, partId, valueMinor, by, now));
}

/** K39 a: a value write's answer: the offer as it stood under the lock before the write, and after it, read on the same connection before the lock is released. */
export type LockedWrite<R> = { ok: true; before: OfferRecord; after: OfferRecord | null } | { ok: false; refusal: R | null };

/**
 * K36 b: `agreePartValue` judged first by `refuse` on the offer as it stands once its lock is held, so an offer that
 * was accepted after the steward's read is seen (a clear is then refused, and the yes never meets a part a steward
 * emptied after acceptance). `{ ok: false, refusal: null }` when the write found no row (VALUE_OPEN, cash, no part)
 * or the offer is gone. K39 a: on success, `before` and `after` are the offer read under the lock either side of the
 * write, so the value event the route builds from them names this write's own move and no other steward's. `read` is
 * the store's own `offerById`; a test hands in its own.
 */
export async function agreePartValueIf<R>(
  db: Db,
  offerId: string,
  partId: string,
  valueMinor: number | null,
  by: string,
  refuse: (fresh: OfferRecord) => R | null,
  now: Date = new Date(),
  read: (conn: Db, id: string) => Promise<OfferRecord | null> = offerById,
): Promise<LockedWrite<R>> {
  return underOfferLock(db, offerId, async (conn) => {
    const fresh = await read(conn, offerId);
    if (!fresh) return { ok: false as const, refusal: null };
    const refusal = refuse(fresh);
    if (refusal !== null) return { ok: false as const, refusal };
    if (!(await writeAgreedValue(conn, offerId, partId, valueMinor, by, now))) return { ok: false as const, refusal: null };
    return { ok: true as const, before: fresh, after: await read(conn, offerId) };
  });
}

/** K10: a value above the computed one waits for a second key. Replaces any earlier pending value. */
export async function proposePartValue(db: Db, offerId: string, partId: string, valueMinor: number, by: string): Promise<boolean> {
  return underOfferLock(db, offerId, async (conn) => {
    const [r] = await conn.query<ResultSetHeader>(
      "UPDATE `crowdpool_offer_parts` SET `agreed_pending_minor` = ?, `agreed_pending_by` = ? WHERE `offer_id` = ? AND `id` = ? AND `kind` <> 'cash' " + VALUE_OPEN,
      [valueMinor, by, offerId, partId],
    );
    return r.affectedRows > 0;
  });
}

/** K10: a second holder's key makes the pending value the agreed one, only if it is still the value they saw. */
/** The second key's write itself, on a connection whose caller already holds the offer's lock. */
async function writeSecondKey(conn: Db, offerId: string, partId: string, valueMinor: number, by: string, now: Date): Promise<boolean> {
  // A figure proposed before the yes and keyed after it is refused like any other move (K32); a pending 0 keyed on an
  // accepted offer's counted part is a clear (K39 d).
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE `crowdpool_offer_parts` SET `agreed_value_minor` = `agreed_pending_minor`, `agreed_by` = `agreed_pending_by`, `agreed_second_key_by` = ?, `agreed_at` = ?, `agreed_pending_minor` = NULL, `agreed_pending_by` = NULL " +
      "WHERE `offer_id` = ? AND `id` = ? AND `agreed_pending_minor` = ? AND `agreed_pending_by` IS NOT NULL AND `agreed_pending_by` <> ? " +
      VALUE_OPEN +
      (isClear(valueMinor) ? " " + VALUE_CLEARABLE : "") +
      (valueMinor === 0 ? " " + VALUE_NONZERO_CORE : ""),
    [by, now, offerId, partId, valueMinor, by],
  );
  return r.affectedRows > 0;
}

export async function secondKeyPartValue(db: Db, offerId: string, partId: string, valueMinor: number, by: string, now: Date = new Date()): Promise<boolean> {
  return underOfferLock(db, offerId, (conn) => writeSecondKey(conn, offerId, partId, valueMinor, by, now));
}

/**
 * K39 a and d: the second key under the offer row's lock, judged first by `refuse` on the offer as it stands then (a 0
 * keyed onto an accepted offer's counted part is refused), and answered with the offer read under the lock either side
 * of the write, as `agreePartValueIf` answers. So the value event names the figure the part held when the key landed,
 * never the one the route read before the lock (ADV round 6, W21c).
 */
export async function secondKeyPartValueIf<R>(
  db: Db,
  offerId: string,
  partId: string,
  valueMinor: number,
  by: string,
  refuse: (fresh: OfferRecord) => R | null,
  now: Date = new Date(),
  read: (conn: Db, id: string) => Promise<OfferRecord | null> = offerById,
): Promise<LockedWrite<R>> {
  return underOfferLock(db, offerId, async (conn) => {
    const fresh = await read(conn, offerId);
    if (!fresh) return { ok: false as const, refusal: null };
    const refusal = refuse(fresh);
    if (refusal !== null) return { ok: false as const, refusal };
    if (!(await writeSecondKey(conn, offerId, partId, valueMinor, by, now))) return { ok: false as const, refusal: null };
    return { ok: true as const, before: fresh, after: await read(conn, offerId) };
  });
}

// ── K16: a named holder confirms their address ──────────────────────────────

/** Holders still waiting for their confirmation link: unverified, with an address, never sent one. */
export async function holdersToAsk(db: Db, offerId: string): Promise<Array<{ ref: string; emailKey: string; name: string | null }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `ref`, `email_key`, `name` FROM `crowdpool_offer_holders` WHERE `offer_id` = ? AND `verified_at` IS NULL AND `email_key` IS NOT NULL AND `confirm_sent_at` IS NULL ORDER BY `sort`, `ref`",
    [offerId],
  );
  return rows.map((r) => ({ ref: String(r.ref), emailKey: String(r.email_key), name: str(r.name) }));
}

/** Keeps the hash of the link sent to one holder. Only while they are still unverified at that address. */
export async function setHolderConfirmToken(db: Db, offerId: string, ref: string, emailKey: string, tokenHash: string, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    `UPDATE crowdpool_offer_holders SET confirm_token_hash = ?, confirm_sent_at = ? WHERE offer_id = ? AND ref = ? AND ${EMAIL_KEY_IS} AND verified_at IS NULL`,
    [tokenHash, now, offerId, ref, ...twice(emailKey)],
  );
  return r.affectedRows > 0;
}

/** The offer a delivery belongs to, for the own-offer check on a steward's press that names a delivery (K49 point 12). */
export async function offerIdOfDelivery(db: Db, deliveryId: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT `offer_id` FROM `crowdpool_deliveries` WHERE `id` = ? LIMIT 1", [deliveryId]);
  return rows[0] ? String(rows[0].offer_id) : null;
}

/** K48: the offer and campaign a holder's link names, so its press can take their locks first. Null for an unknown token. */
export async function offerOfHolderToken(db: Db, token: string): Promise<{ offerId: string; campaignId: string } | null> {
  if (!token || token.length < 20) return null;
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT h.`offer_id`, o.`campaign_id` FROM `crowdpool_offer_holders` h JOIN `crowdpool_offers` o ON o.`id` = h.`offer_id` WHERE h.`confirm_token_hash` = ? LIMIT 1",
    [statusTokenHash(token)],
  );
  const r = rows[0];
  return r ? { offerId: String(r.offer_id), campaignId: String(r.campaign_id) } : null;
}

/** The holder's press on their link: verified, once. Answers which offer and holder, or null for an unknown token. */
export async function confirmHolderByToken(db: Db, token: string, now: Date = new Date()): Promise<{ offerId: string; ref: string } | null> {
  if (!token || token.length < 20) return null;
  const hash = statusTokenHash(token);
  const [rows] = await db.query<RowDataPacket[]>("SELECT `offer_id`, `ref` FROM `crowdpool_offer_holders` WHERE `confirm_token_hash` = ? LIMIT 1", [hash]);
  const r = rows[0];
  if (!r) return null;
  await db.query(
    "UPDATE `crowdpool_offer_holders` SET `verified_at` = COALESCE(`verified_at`, ?), `confirm_token_hash` = NULL WHERE `offer_id` = ? AND `ref` = ? AND `confirm_token_hash` = ?",
    [now, r.offer_id, r.ref, hash],
  );
  return { offerId: String(r.offer_id), ref: String(r.ref) };
}

/** Keeps the seat application or open role proposal a confirmed role became (R3). Written once. */
export async function linkPartApplication(db: Db, offerId: string, partId: string, link: { applicationId?: string | null; openProposalId?: string | null }): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_offer_parts` SET `application_id` = ?, `open_proposal_id` = ? WHERE `offer_id` = ? AND `id` = ? AND `kind` = 'role' AND `application_id` IS NULL AND `open_proposal_id` IS NULL",
    [link.applicationId ?? null, link.openProposalId ?? null, offerId, partId],
  );
  return r.affectedRows > 0;
}

// ── Moving an offer ─────────────────────────────────────────────────────────

export interface MoveStamps {
  reason?: string | null;
  alternative?: string | null;
  waitlistPosition?: number | null;
  assignedLotId?: string | null;
  agreementTextId?: string | null;
  agreementTextHash?: string | null;
  /** Stamps that are set once and never moved: written only while the column is still empty. */
  submittedAt?: Date;
  committedAt?: Date;
  completedAt?: Date;
  /** Stamps a move sets each time it happens. */
  waitlistedAt?: Date | null;
  acceptedAt?: Date | null;
  confirmedAt?: Date | null;
}

/**
 * Moves one offer from `from` to `to`, and only from `from` (compare-and-set). The caller asked
 * `canMove` first. Every stamp named in `stamps` is written; the rest stay as they are.
 */
export async function moveOffer(db: Db, offerId: string, from: OfferState, to: OfferState, stamps: MoveStamps = {}, now: Date = new Date()): Promise<boolean> {
  const sets: string[] = ["`state` = ?", "`updated_at` = ?"];
  const args: unknown[] = [to, now];
  const set = (col: string, v: unknown) => {
    sets.push(`\`${col}\` = ?`);
    args.push(v);
  };
  const once = (col: string, v: Date) => {
    sets.push(`\`${col}\` = COALESCE(\`${col}\`, ?)`);
    args.push(v);
  };
  if ("reason" in stamps) set("state_reason", stamps.reason ?? null);
  if ("alternative" in stamps) set("state_alternative", stamps.alternative ?? null);
  if ("waitlistPosition" in stamps) set("waitlist_position", stamps.waitlistPosition ?? null);
  if ("assignedLotId" in stamps) set("assigned_lot_id", stamps.assignedLotId ?? null);
  if ("agreementTextId" in stamps) set("agreement_text_id", stamps.agreementTextId ?? null);
  if ("agreementTextHash" in stamps) set("agreement_text_hash", stamps.agreementTextHash ?? null);
  if ("waitlistedAt" in stamps) set("waitlisted_at", stamps.waitlistedAt ?? null);
  if ("acceptedAt" in stamps) set("accepted_at", stamps.acceptedAt ?? null);
  if ("confirmedAt" in stamps) set("confirmed_at", stamps.confirmedAt ?? null);
  if (stamps.submittedAt) once("submitted_at", stamps.submittedAt);
  if (stamps.committedAt) once("committed_at", stamps.committedAt);
  if (stamps.completedAt) once("completed_at", stamps.completedAt);
  const [r] = await db.query<ResultSetHeader>(
    `UPDATE \`crowdpool_offers\` SET ${sets.join(", ")} WHERE \`id\` = ? AND \`state\` = ?`,
    [...args, offerId, from],
  );
  return r.affectedRows > 0;
}

/** K39 c: what the move holds and reads before the offer: a lock taken first (the campaign row's, shared) and its read. */
export interface MoveHold<C> {
  lock: (conn: Db) => Promise<void>;
  read: (conn: Db) => Promise<C>;
}

/**
 * K35: `moveOffer` under the offer row's lock, and only when `refuse` finds nothing wrong with the offer as it stands
 * once the lock is held. Every value-setting update takes the same lock first (`underOfferLock`), so no figure moves
 * between the guard's read and the move: a yes lands on exactly the values it was checked against. K39 c: `hold`
 * takes its lock before the offer's (the person's yes takes its campaign row's, shared, which every settings write
 * takes exclusively first), and its read is judged beside the offer, so no minimum moves between the read and the move
 * either. "moved"; "refused" with the guard's reason, and nothing written; "not-moved" when the offer is gone or no
 * longer in `from`. `read` is the store's own `offerById`; a test hands in its own.
 */
export async function moveOfferIf<R, C = null>(
  db: Db,
  offerId: string,
  from: OfferState,
  to: OfferState,
  refuse: (fresh: OfferRecord, held: C) => R | null,
  stamps: MoveStamps = {},
  now: Date = new Date(),
  read: (conn: Db, id: string) => Promise<OfferRecord | null> = offerById,
  hold?: MoveHold<C>,
): Promise<{ outcome: "moved"; held: C } | { outcome: "refused"; refusal: R } | { outcome: "not-moved" }> {
  return underOfferLock(
    db,
    offerId,
    async (conn) => {
      const held = hold ? await hold.read(conn) : (null as C);
      const fresh = await read(conn, offerId);
      if (!fresh || fresh.offer.state !== from) return { outcome: "not-moved" as const };
      const refusal = refuse(fresh, held);
      if (refusal !== null) return { outcome: "refused" as const, refusal };
      return (await moveOffer(conn, offerId, from, to, stamps, now)) ? { outcome: "moved" as const, held } : { outcome: "not-moved" as const };
    },
    hold?.lock,
  );
}

/** A steward assigns (or clears) a lot without moving the offer, only while it is in `state`. */
/**
 * K53 point 4: clears the lot an offer holds once the offer is no longer in that lot's category (a person's save moved
 * it, or it asks for no lot now), or the lot is no longer in the table. True when it cleared one.
 */
export async function clearLotOutsideCategory(db: Db, offerId: string, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_offers` o SET o.`assigned_lot_id` = NULL, o.`updated_at` = ? WHERE o.`id` = ? AND o.`assigned_lot_id` IS NOT NULL " +
      "AND (o.`place_kind` <> 'lot' OR NOT EXISTS (SELECT 1 FROM `crowdpool_lots` l WHERE l.`campaign_id` = o.`campaign_id` AND l.`id` = o.`assigned_lot_id` AND l.`category_id` = o.`category_id`))",
    [now, offerId],
  );
  return r.affectedRows > 0;
}

export async function assignLot(db: Db, offerId: string, state: OfferState, lotId: string | null, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_offers` SET `assigned_lot_id` = ?, `updated_at` = ? WHERE `id` = ? AND `state` = ? AND `place_kind` = 'lot'",
    [lotId, now, offerId, state],
  );
  return r.affectedRows > 0;
}

export async function setShowName(db: Db, offerId: string, show: boolean, displayName: string | null, now: Date = new Date()): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_offers` SET `show_name` = ?, `display_name` = ?, `updated_at` = ? WHERE `id` = ?",
    [show ? 1 : 0, show ? displayName : null, now, offerId],
  );
  return r.affectedRows > 0;
}

/** Keeps the hash of a new private status link's token, replacing any earlier one. */
export async function setStatusTokenHash(db: Db, offerId: string, hash: string): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE `crowdpool_offers` SET `status_token_hash` = ? WHERE `id` = ?", [hash, offerId]);
  return r.affectedRows > 0;
}

/** The R25 snapshot, written when the offer is sent. */
export async function setHeld(db: Db, offerId: string, held: readonly HeldSnapshot[]): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE `crowdpool_offers` SET `held_json` = ? WHERE `id` = ?",
    [held.length > 0 ? JSON.stringify(held) : null, offerId],
  );
  return r.affectedRows > 0;
}

// ── The log (REC-46), append only ───────────────────────────────────────────

export interface OfferEvent {
  id: string;
  offerId: string;
  partId: string | null;
  kind: string;
  fromState: string | null;
  toState: string | null;
  /** A role ("steward", "the person", "the village"), never a stranger's name. */
  actorRole: string | null;
  note: string | null;
  at: string;
}

export async function appendOfferEvent(
  db: Db,
  e: { offerId: string; partId?: string | null; kind: string; fromState?: string | null; toState?: string | null; actorRole: string | null; note?: string | null },
  now: Date = new Date(),
): Promise<string> {
  const id = newCrowdpoolId("ce");
  await db.query(
    "INSERT INTO `crowdpool_offer_events` (`id`, `offer_id`, `part_id`, `kind`, `from_state`, `to_state`, `actor_role`, `note`, `at`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [id, e.offerId, e.partId ?? null, e.kind, e.fromState ?? null, e.toState ?? null, e.actorRole, e.note ?? null, now],
  );
  return id;
}

export async function offerEvents(db: Db, offerId: string): Promise<OfferEvent[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `offer_id`, `part_id`, `kind`, `from_state`, `to_state`, `actor_role`, `note`, `at` FROM `crowdpool_offer_events` WHERE `offer_id` = ? ORDER BY `at`, `id`",
    [offerId],
  );
  return rows.map((r) => ({
    id: String(r.id),
    offerId: String(r.offer_id),
    partId: str(r.part_id),
    kind: String(r.kind),
    fromState: str(r.from_state),
    toState: str(r.to_state),
    actorRole: str(r.actor_role),
    note: str(r.note),
    at: iso(r.at) ?? "",
  }));
}

// ── Reading offers ──────────────────────────────────────────────────────────

const OFFER_SELECT =
  "SELECT `id`, `campaign_id`, `user_id`, `email_key`, `seat_kind`, `place_kind`, `category_id`, `preferred_lot_ids`, `assigned_lot_id`, `state`, " +
  "`state_reason`, `state_alternative`, `waitlist_position`, `waitlisted_at`, `submitted_at`, `committed_at`, `completed_at`, `accepted_at`, `confirmed_at`, " +
  "`agreement_text_id`, `agreement_text_hash`, `held_json`, `show_name`, `display_name`, `created_at`, `updated_at` FROM `crowdpool_offers`";

/**
 * K38 (from K36 c): the hold lane FLOW writes into a delivery's `holds_json` once money_in reversed its record
 * (`recordReversed`, server/repos/flowStore.ts `REVERSED_HOLD`). The same word, so both lanes read one mark.
 */
export const REVERSED_HOLD = "reversed";

/** K39 e: K38's twin, the hold FLOW writes once money_in DECLINED a delivery's record: the money never arrived as recorded. */
export const DECLINED_HOLD = "declined";

/** K39 e widened: the hold FLOW writes once money_in records the person DISOWNED the record ("it never left my bank"). */
export const DISOWNED_HOLD = "disowned";

/** The holds that set a confirmed delivery aside from every delivered figure (K38, K39 e), as FLOW's `SET_ASIDE_HOLDS`. */
const SET_ASIDE_HOLDS: readonly string[] = [REVERSED_HOLD, DECLINED_HOLD, DISOWNED_HOLD];

/**
 * K38 and K39 e: whether a confirmed delivery counts as delivered. One whose money_in record was reversed, declined or
 * disowned is set aside (FLOW's hold `reversed`, `declined` or `disowned`): it stays
 * confirmed in the contract's terms, but it counts in no delivered figure, admin or public (the parts' `deliveredMinor`,
 * so every tally and value built on them), and FLOW keeps it out of the chase. `holds_json` is read as FLOW reads it:
 * a JSON array of strings, or its text (MariaDB serves JSON as text); anything unreadable holds nothing. Pure.
 */
export function deliveryCounts(holdsJson: unknown): boolean {
  let list: unknown = holdsJson;
  if (typeof holdsJson === "string") {
    try {
      list = JSON.parse(holdsJson);
    } catch {
      list = [];
    }
  }
  return !(Array.isArray(list) && list.some((h) => SET_ASIDE_HOLDS.includes(String(h))));
}

function partOf(r: RowDataPacket, delivered: number): OfferPart {
  const base = {
    id: String(r.id),
    needId: str(r.need_id),
    years: num(r.years) ?? 0,
    agreedValueMinor: num(r.agreed_value_minor),
    agreedBy: str(r.agreed_by),
    agreedSecondKeyBy: str(r.agreed_second_key_by),
    deliveredMinor: delivered,
    ...(r.add_on == null ? {} : { addOn: String(r.add_on) as "pending" | "accepted" | "declined" }),
  };
  const kind = String(r.kind);
  if (kind === "role") {
    return {
      ...base,
      kind: "role",
      roleId: String(r.role_id ?? ""),
      holderRef: String(r.holder_ref ?? ""),
      commitmentPct: num(r.commitment_pct) ?? 0,
      band: jsonOf<PayCeiling | null>(r.band_json, null),
      commitmentMin: num(r.commitment_min),
      ...(r.stated_value_minor == null ? {} : { statedValueMinor: Number(r.stated_value_minor) }),
      ...(r.start_season_id == null ? {} : { startSeasonId: String(r.start_season_id) }),
    } satisfies RolePart;
  }
  if (kind === "cash") {
    const instalments = jsonOf<CashPart["instalments"] | null>(r.instalments_json, null);
    return { ...base, kind: "cash", amountMinor: num(r.amount_minor) ?? 0, ...(instalments ? { instalments } : {}), ...(r.holder_ref == null ? {} : { holderRef: String(r.holder_ref) }) } satisfies CashPart;
  }
  return {
    ...base,
    kind: ((APPRAISED_KINDS as readonly string[]).includes(kind) ? kind : "other") as AppraisedKind,
    mode: ((GOODS_MODES as readonly string[]).includes(String(r.goods_mode)) ? String(r.goods_mode) : "give") as GoodsMode,
    quantity: num(r.quantity) ?? 0,
    unit: String(r.unit ?? ""),
    statedValueMinor: num(r.stated_value_minor) ?? 0,
    ...(r.holder_ref == null ? {} : { holderRef: String(r.holder_ref) }),
  } satisfies GoodsPart;
}

async function hydrate(db: Db, rows: RowDataPacket[]): Promise<OfferRecord[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const [holders] = await db.query<RowDataPacket[]>(
    "SELECT `offer_id`, `ref`, `user_id`, `name`, `email_key`, `verified_at` FROM `crowdpool_offer_holders` WHERE `offer_id` IN (?) ORDER BY `offer_id`, `sort`, `ref`",
    [ids],
  );
  const [parts] = await db.query<RowDataPacket[]>(
    "SELECT * FROM `crowdpool_offer_parts` WHERE `offer_id` IN (?) ORDER BY `offer_id`, `sort`, `id`",
    [ids],
  );
  // K38: the confirmed rows one by one, so a row set aside as reversed is left out of the sum (`deliveryCounts`).
  const [delivered] = await db.query<RowDataPacket[]>(
    "SELECT `offer_id`, `part_id`, `value_minor`, `holds_json` FROM `crowdpool_deliveries` WHERE `offer_id` IN (?) AND `confirmed_at` IS NOT NULL",
    [ids],
  );
  const deliveredOf = new Map<string, number>();
  for (const d of delivered) {
    if (!deliveryCounts(d.holds_json)) continue;
    const key = `${d.offer_id}\u0000${d.part_id}`;
    deliveredOf.set(key, (deliveredOf.get(key) ?? 0) + (num(d.value_minor) ?? 0));
  }
  const holdersOf = new Map<string, StoredHolder[]>();
  for (const h of holders) {
    const list = holdersOf.get(String(h.offer_id)) ?? [];
    list.push({ ref: String(h.ref), userId: str(h.user_id), name: str(h.name), emailKey: str(h.email_key), verifiedAt: iso(h.verified_at) });
    holdersOf.set(String(h.offer_id), list);
  }
  const partsOf = new Map<string, OfferPart[]>();
  const linksOf = new Map<string, Record<string, PartLink>>();
  for (const p of parts) {
    const offerId = String(p.offer_id);
    const list = partsOf.get(offerId) ?? [];
    list.push(partOf(p, deliveredOf.get(`${offerId}\u0000${p.id}`) ?? 0));
    partsOf.set(offerId, list);
    const links = linksOf.get(offerId) ?? {};
    links[String(p.id)] = { applicationId: str(p.application_id), openProposalId: str(p.open_proposal_id), agreedBy: str(p.agreed_by), pendingValueMinor: num(p.agreed_pending_minor), pendingBy: str(p.agreed_pending_by) };
    linksOf.set(offerId, links);
  }
  return rows.map((r) => {
    const id = String(r.id);
    const h = holdersOf.get(id) ?? [];
    const placeKind = String(r.place_kind);
    const place: OfferPlace =
      placeKind === "lot"
        ? { kind: "lot", categoryId: String(r.category_id ?? ""), preferredLotIds: jsonOf<string[]>(r.preferred_lot_ids, []), assignedLotId: str(r.assigned_lot_id) }
        : placeKind === "seat"
          ? { kind: "seat" }
          : { kind: "none" };
    const state = (OFFER_STATES as readonly string[]).includes(String(r.state)) ? (String(r.state) as OfferState) : "draft";
    const seatKind = (SEAT_KINDS as readonly string[]).includes(String(r.seat_kind)) ? (String(r.seat_kind) as SeatKind) : "person";
    return {
      offer: {
        id,
        campaignId: String(r.campaign_id),
        seatKind,
        // K16 in the contract's words: an account, or an address confirmed by link (the maker's by the one they wrote with).
        // K33: and whether an address is on file, so Send refuses a holder the link can never reach.
        holders: h.map(contractHolderOf),
        place,
        parts: partsOf.get(id) ?? [],
        state,
        committedAt: iso(r.committed_at),
        heldUnits: jsonOf<HeldTokens[]>(r.held_json, []),
      },
      userId: str(r.user_id),
      emailKey: str(r.email_key),
      holders: h,
      stateReason: str(r.state_reason),
      stateAlternative: str(r.state_alternative),
      waitlistPosition: num(r.waitlist_position),
      waitlistedAt: iso(r.waitlisted_at),
      submittedAt: iso(r.submitted_at),
      committedAt: iso(r.committed_at),
      completedAt: iso(r.completed_at),
      acceptedAt: iso(r.accepted_at),
      confirmedAt: iso(r.confirmed_at),
      agreementTextId: str(r.agreement_text_id),
      agreementTextHash: str(r.agreement_text_hash),
      held: jsonOf<HeldSnapshot[]>(r.held_json, []),
      showName: Number(r.show_name) === 1,
      displayName: str(r.display_name),
      partLinks: linksOf.get(id) ?? {},
      createdAt: iso(r.created_at) ?? "",
      updatedAt: iso(r.updated_at) ?? "",
    };
  });
}

export async function offerById(db: Db, id: string): Promise<OfferRecord | null> {
  const [rows] = await db.query<RowDataPacket[]>(`${OFFER_SELECT} WHERE \`id\` = ?`, [id]);
  return (await hydrate(db, rows))[0] ?? null;
}

export async function offerByStatusToken(db: Db, token: string): Promise<OfferRecord | null> {
  if (!token || token.length < 20) return null;
  const [rows] = await db.query<RowDataPacket[]>(`${OFFER_SELECT} WHERE \`status_token_hash\` = ?`, [statusTokenHash(token)]);
  return (await hydrate(db, rows))[0] ?? null;
}

/** Every offer of a campaign, oldest first, drafts included unless asked otherwise. */
export async function offersOfCampaign(db: Db, campaignId: string, opts: { withDrafts?: boolean } = {}): Promise<OfferRecord[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `${OFFER_SELECT} WHERE \`campaign_id\` = ? ${opts.withDrafts === false ? "AND `state` <> 'draft'" : ""} ORDER BY \`created_at\`, \`id\``,
    [campaignId],
  );
  return hydrate(db, rows);
}

/**
 * The offers one person made: by their account, or by the verified address they made them with. An offer another account
 * made is that account's, whatever address it still carries: addresses change hands (K64). Somebody known by their address
 * alone finds every offer made from it, as an account holder coming back with a code does.
 */
export async function offersByMaker(db: Db, maker: { userId: string | null; emailKey: string | null }, campaignId: string | null = null): Promise<OfferRecord[]> {
  if (!maker.userId && !maker.emailKey) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `${OFFER_SELECT} WHERE ((? IS NOT NULL AND \`user_id\` = ?) OR (${EMAIL_KEY_IS} AND (? IS NULL OR \`user_id\` IS NULL OR \`user_id\` = ?))) AND (? IS NULL OR \`campaign_id\` = ?) ORDER BY \`created_at\`, \`id\``,
    [maker.userId, maker.userId, ...twice(maker.emailKey ?? NO_ADDRESS), maker.userId, maker.userId, campaignId, campaignId],
  );
  return hydrate(db, rows);
}

// ── Leases, deliveries, and whether a role still holds ──────────────────────

/** The lot leases a member holds, as the contract reads them (R19, R25). Units are whole equity units. */
export async function leasesOfUser(db: Db, userId: string): Promise<LeaseHolding[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `lot_id`, `units`, `holds`, `ended_at` FROM `crowdpool_lot_leases` WHERE `user_id` = ? ORDER BY `started_at`, `id`",
    [userId],
  );
  return rows.map((r) => ({ lotId: String(r.lot_id), units: num(r.units) ?? 0, holds: Number(r.holds) === 1 && r.ended_at == null }));
}

/** The leases an offer holds now, for ending them when the offer ends or its lot moves (R19, ADV K-9). */
export async function holdingLeasesOfOffer(db: Db, offerId: string): Promise<Array<{ id: string; lotId: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `lot_id` FROM `crowdpool_lot_leases` WHERE `offer_id` = ? AND `holds` = 1 AND `ended_at` IS NULL ORDER BY `started_at`, `id`",
    [offerId],
  );
  return rows.map((r) => ({ id: String(r.id), lotId: String(r.lot_id) }));
}

export interface DeliveryRow {
  id: string;
  partId: string;
  /** YYYY-MM-DD. */
  dueOn: string;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
}

/** An offer's schedule, for its maker and the room (lane FLOW writes it). No figure, no token: states only. */
export async function deliveriesOfOffer(db: Db, offerId: string): Promise<DeliveryRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT `id`, `part_id`, `due_on`, `said_at`, `confirmed_at`, `paused_at` FROM `crowdpool_deliveries` WHERE `offer_id` = ? ORDER BY `due_on`, `part_id`, `id`",
    [offerId],
  );
  return rows.map((r) => ({
    id: String(r.id),
    partId: String(r.part_id),
    dueOn: r.due_on instanceof Date ? r.due_on.toISOString().slice(0, 10) : String(r.due_on).slice(0, 10),
    saidDelivered: r.said_at != null,
    confirmed: r.confirmed_at != null,
    paused: r.paused_at != null,
  }));
}

/**
 * Whether a role part's commitment still holds: its offer is confirmed or delivering, the part is a role
 * that counts, and none of its deliveries is paused. Lane ROLES asks it at each season turn before opening
 * a renewal (`answerCommitmentLive`), so a withdrawn, completed or paused commitment opens none (S1).
 */
export async function commitmentStillLive(db: Db, terms: { offerId: string; partId: string }): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT o.`state`, p.`kind`, p.`add_on`, (SELECT COUNT(*) FROM `crowdpool_deliveries` d WHERE d.`offer_id` = p.`offer_id` AND d.`part_id` = p.`id` AND d.`paused_at` IS NOT NULL) AS paused " +
      "FROM `crowdpool_offers` o JOIN `crowdpool_offer_parts` p ON p.`offer_id` = o.`id` WHERE o.`id` = ? AND p.`id` = ?",
    [terms.offerId, terms.partId],
  );
  const r = rows[0];
  if (!r) return false;
  const counts = r.add_on == null || String(r.add_on) === "accepted";
  return ["confirmed", "delivering"].includes(String(r.state)) && String(r.kind) === "role" && counts && Number(r.paused) === 0;
}

// ── Erasure ─────────────────────────────────────────────────────────────────

/**
 * An account closed before its closing reached the crowdpool (the first start with that step): the offers its person went on
 * with AFTERWARDS, from the same address, with a new account or a code. They are not the closed account's to end, so its id
 * leaves them and they stay with whoever proves the address, as an offer made with no account does. `since` is when the
 * closing finished. Only the maker's own acts are logged as "the person", so nobody else's act keeps an offer here. The offer
 * row goes last: a run that stopped before it finds the offer again. Answers the offers it let go.
 */
export async function releaseOffersGoneOnWith(db: Db, userId: string, since: Date): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT o.`id` FROM `crowdpool_offers` o WHERE o.`user_id` = ? AND o.`email_key` IS NOT NULL AND EXISTS " +
      "(SELECT 1 FROM `crowdpool_offer_events` e WHERE e.`offer_id` = o.`id` AND e.`actor_role` = 'the person' AND e.`at` > ?) ORDER BY o.`id`",
    [userId, since],
  );
  const ids = rows.map((r) => String(r.id));
  if (ids.length === 0) return [];
  await db.query("UPDATE `crowdpool_offer_holders` SET `user_id` = NULL WHERE `user_id` = ? AND `offer_id` IN (?)", [userId, ids]);
  await db.query("UPDATE `crowdpool_offers` SET `user_id` = NULL WHERE `user_id` = ? AND `id` IN (?)", [userId, ids]);
  return ids;
}

/** Closing an account: every private link to the person's offers, and the names they chose to show, end at once. */
export async function endCrowdpoolLinksOf(db: Db, who: { userId: string; emailKeys: readonly string[] }): Promise<void> {
  await db.query(
    `UPDATE crowdpool_offers SET show_name = 0, display_name = NULL, status_token_hash = NULL WHERE user_id = ? OR (user_id IS NULL AND ${EMAIL_KEY_IN})`,
    [who.userId, ...eachTwice(who.emailKeys)],
  );
}

/**
 * Takes a person out of the crowdpool's records: their name on any offer, the name they chose to
 * show, the address they made offers with, their status links, their interest rows, and the notes and
 * the stewards' reasons on their offers, which may name them. On an offer they never confirmed the words
 * for what they would bring go too: nothing was planned with them. The figures and the states stay, so
 * the village's totals and what was delivered still add up (II.22), and an offer they made reads as made
 * by nobody.
 *
 * Returns the rows it changed, so the erasure step can record what it did.
 */
export async function forgetCrowdpoolPerson(db: Db, who: { userId: string | null; emailKeys: readonly string[] }): Promise<number> {
  let changed = 0;
  const keys = who.emailKeys.filter((k) => typeof k === "string" && k.trim() !== "");
  const [offers] = await db.query<RowDataPacket[]>(
    `SELECT id FROM crowdpool_offers WHERE (? IS NOT NULL AND user_id = ?) OR (${EMAIL_KEY_IN} AND (user_id IS NULL OR user_id = ?))`,
    [who.userId, who.userId, ...eachTwice(keys), who.userId],
  );
  const ids = offers.map((o) => String(o.id));
  if (ids.length > 0) {
    // On an offer they confirmed, whoever holds it WITH them stays as they are: their role is still paid to them. On any
    // other, everybody they named goes, since only their own words put them there.
    const [b] = await db.query<ResultSetHeader>(
      "UPDATE `crowdpool_offer_holders` h JOIN `crowdpool_offers` o ON o.`id` = h.`offer_id` SET h.`name` = NULL, h.`user_id` = NULL, h.`email_key` = NULL, h.`confirm_token_hash` = NULL " +
        `WHERE h.offer_id IN (?) AND (o.confirmed_at IS NULL OR h.ref = 'self' OR (? IS NOT NULL AND h.user_id = ?) OR (${addressIn("h.email_key")} AND (h.user_id IS NULL OR h.user_id = ?)))`,
      [ids, who.userId, who.userId, ...eachTwice(keys), who.userId],
    );
    const [c] = await db.query<ResultSetHeader>("UPDATE `crowdpool_offer_events` SET `note` = NULL WHERE `offer_id` IN (?) AND `note` IS NOT NULL", [ids]);
    const [w] = await db.query<ResultSetHeader>("UPDATE `crowdpool_offer_parts` SET `unit` = NULL WHERE `unit` IS NOT NULL AND `offer_id` IN (SELECT `id` FROM `crowdpool_offers` WHERE `id` IN (?) AND `confirmed_at` IS NULL)", [ids]);
    // LAST, because these two keys are how a second run finds the offer: a run that stopped above starts again here.
    const [a] = await db.query<ResultSetHeader>(
      "UPDATE `crowdpool_offers` SET `user_id` = NULL, `email_key` = NULL, `show_name` = 0, `display_name` = NULL, `status_token_hash` = NULL, `state_reason` = NULL, `state_alternative` = NULL WHERE `id` IN (?)",
      [ids],
    );
    changed += a.affectedRows + b.affectedRows + c.affectedRows + w.affectedRows;
  }
  if (who.userId) {
    const [d] = await db.query<ResultSetHeader>("UPDATE `crowdpool_offer_holders` SET `name` = NULL, `user_id` = NULL, `email_key` = NULL, `confirm_token_hash` = NULL WHERE `user_id` = ?", [who.userId]);
    const [e] = await db.query<ResultSetHeader>("DELETE FROM `crowdpool_interest` WHERE `user_id` = ?", [who.userId]);
    changed += d.affectedRows + e.affectedRows;
  }
  if (keys.length > 0) {
    const [f] = await db.query<ResultSetHeader>(`DELETE FROM crowdpool_interest WHERE ${EMAIL_KEY_IN} AND (user_id IS NULL OR user_id = ?)`, [...eachTwice(keys), who.userId]);
    const [g] = await db.query<ResultSetHeader>(`DELETE FROM crowdpool_acknowledgements WHERE ${EMAIL_KEY_IN} AND (user_id IS NULL OR user_id = ?)`, [...eachTwice(keys), who.userId]);
    const [k] = await db.query<ResultSetHeader>(`UPDATE crowdpool_offer_holders SET name = NULL, email_key = NULL, confirm_token_hash = NULL WHERE ${EMAIL_KEY_IN} AND (user_id IS NULL OR user_id = ?)`, [...eachTwice(keys), who.userId]);
    changed += f.affectedRows + g.affectedRows + k.affectedRows;
  }
  if (who.userId) {
    const [h] = await db.query<ResultSetHeader>("DELETE FROM `crowdpool_acknowledgements` WHERE `user_id` = ?", [who.userId]);
    changed += h.affectedRows;
  }
  return changed;
}
