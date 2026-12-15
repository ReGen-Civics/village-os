/**
 * The statements behind `money_in` (server/lib/moneyIn.ts) and the ledger's
 * money-in law (server/lib/ledger.ts). SQL lives here so `server/lib` stays off
 * the raw-SQL burn-down register.
 *
 * Every read a transaction decides on is a LOCKING read: a caller-owned
 * transaction may have taken its snapshot long before, and a plain read would
 * answer from it (the same reason `keyClashRows` locks).
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { CarryState } from "../../shared/crowdpool/tokens";

type Db = Pool | PoolConnection;

export interface MoneyInRow {
  id: string;
  kind: string;
  form: string;
  userId: string;
  amountMinor: number;
  currency: string;
  channel: string;
  receiptRef: string;
  dedupeKey: string;
  agreementRef: string | null;
  earmark: string;
  commitmentId: string | null;
  receivedOn: string;
  tokenSlug: string;
  units: number;
  issuedUnits: number | null;
  debtUnits: number;
  writtenOffUnits: number;
  writtenOffBy: string | null;
  writtenOffNote: string | null;
  writtenOffAt: Date | null;
  writeOffFirstBy: string | null;
  writeOffFirstKeys: string | null;
  writeOffFirstNote: string | null;
  writeOffFirstAt: Date | null;
  rateSnapshot: string;
  fingerprint: string;
  status: string;
  recordedBy: string;
  recordedAt: Date;
  confirmedAt: Date | null;
  signedBy: string | null;
  signedAt: Date | null;
  postingKey: string;
  voiceBasisMinor: number | null;
  voicePostingKey: string;
  voiceMinor: number | null;
  voiceStatus: string;
  voiceRateSnapshot: string | null;
  voiceIssuedAt: Date | null;
  voiceCurrency: string | null;
  voicePrice: string | null;
  voiceRef: string | null;
  voiceRestatedBasisMinor: number | null;
  voiceRestatedCurrency: string | null;
  voiceRestatedRef: string | null;
  voiceRestatedBy: string | null;
  voiceRestatedAt: Date | null;
  restateFirstBy: string | null;
  restateFirstKeys: string | null;
  restateFirstBasisMinor: number | null;
  restateFirstAt: Date | null;
  noticeEndsAt: Date | null;
  issuedAt: Date | null;
  endedAt: Date | null;
  endedBy: string | null;
  endReason: string | null;
}

const COLUMNS =
  "id, kind, form, user_id, amount_minor, currency, channel, receipt_ref, dedupe_key, agreement_ref, earmark, " +
  "commitment_id, DATE_FORMAT(received_on, '%Y-%m-%d') AS received_on, token_slug, units, issued_units, debt_units, written_off_units, written_off_by, written_off_note, written_off_at, writeoff_first_by, writeoff_first_keys, writeoff_first_note, writeoff_first_at, rate_snapshot, fingerprint, " +
  "status, recorded_by, recorded_at, confirmed_at, signed_by, signed_at, posting_key, voice_basis_minor, voice_posting_key, voice_minor, voice_status, voice_rate_snapshot, voice_issued_at, voice_currency, voice_price, voice_ref, voice_restated_basis_minor, voice_restated_currency, voice_restated_ref, voice_restated_by, voice_restated_at, restate_first_by, restate_first_keys, restate_first_basis_minor, restate_first_at, notice_ends_at, issued_at, ended_at, ended_by, end_reason";

const date = (v: unknown): Date | null => (v == null ? null : v instanceof Date ? v : new Date(String(v)));

function toRow(r: RowDataPacket): MoneyInRow {
  return {
    id: String(r.id),
    kind: String(r.kind),
    form: String(r.form),
    userId: String(r.user_id),
    amountMinor: Number(r.amount_minor),
    currency: String(r.currency),
    channel: String(r.channel),
    receiptRef: String(r.receipt_ref),
    dedupeKey: String(r.dedupe_key),
    agreementRef: r.agreement_ref == null ? null : String(r.agreement_ref),
    earmark: String(r.earmark ?? ""),
    commitmentId: r.commitment_id == null ? null : String(r.commitment_id),
    receivedOn: String(r.received_on),
    tokenSlug: String(r.token_slug),
    units: Number(r.units),
    issuedUnits: r.issued_units == null ? null : Number(r.issued_units),
    debtUnits: Number(r.debt_units ?? 0),
    writtenOffUnits: Number(r.written_off_units ?? 0),
    writtenOffBy: r.written_off_by == null ? null : String(r.written_off_by),
    writtenOffNote: r.written_off_note == null ? null : String(r.written_off_note),
    writtenOffAt: date(r.written_off_at),
    writeOffFirstBy: r.writeoff_first_by == null ? null : String(r.writeoff_first_by),
    writeOffFirstKeys: r.writeoff_first_keys == null ? null : String(r.writeoff_first_keys),
    writeOffFirstNote: r.writeoff_first_note == null ? null : String(r.writeoff_first_note),
    writeOffFirstAt: date(r.writeoff_first_at),
    rateSnapshot: String(r.rate_snapshot),
    fingerprint: String(r.fingerprint),
    status: String(r.status),
    recordedBy: String(r.recorded_by),
    recordedAt: date(r.recorded_at) as Date,
    confirmedAt: date(r.confirmed_at),
    signedBy: r.signed_by == null ? null : String(r.signed_by),
    signedAt: date(r.signed_at),
    postingKey: String(r.posting_key),
    voiceBasisMinor: r.voice_basis_minor == null ? null : Number(r.voice_basis_minor),
    voicePostingKey: String(r.voice_posting_key),
    voiceMinor: r.voice_minor == null ? null : Number(r.voice_minor),
    voiceStatus: String(r.voice_status ?? "none"),
    voiceRateSnapshot: r.voice_rate_snapshot == null ? null : String(r.voice_rate_snapshot),
    voiceIssuedAt: date(r.voice_issued_at),
    voiceCurrency: r.voice_currency == null ? null : String(r.voice_currency),
    voicePrice: r.voice_price == null ? null : String(r.voice_price),
    voiceRef: r.voice_ref == null ? null : String(r.voice_ref),
    voiceRestatedBasisMinor: r.voice_restated_basis_minor == null ? null : Number(r.voice_restated_basis_minor),
    voiceRestatedCurrency: r.voice_restated_currency == null ? null : String(r.voice_restated_currency),
    voiceRestatedRef: r.voice_restated_ref == null ? null : String(r.voice_restated_ref),
    voiceRestatedBy: r.voice_restated_by == null ? null : String(r.voice_restated_by),
    voiceRestatedAt: date(r.voice_restated_at),
    restateFirstBy: r.restate_first_by == null ? null : String(r.restate_first_by),
    restateFirstKeys: r.restate_first_keys == null ? null : String(r.restate_first_keys),
    restateFirstBasisMinor: r.restate_first_basis_minor == null ? null : Number(r.restate_first_basis_minor),
    restateFirstAt: date(r.restate_first_at),
    noticeEndsAt: date(r.notice_ends_at),
    issuedAt: date(r.issued_at),
    endedAt: date(r.ended_at),
    endedBy: r.ended_by == null ? null : String(r.ended_by),
    endReason: r.end_reason == null ? null : String(r.end_reason),
  };
}

export interface NewMoneyInRow {
  id: string;
  kind: string;
  form: string;
  userId: string;
  amountMinor: number;
  currency: string;
  channel: string;
  receiptRef: string;
  dedupeKey: string;
  agreementRef: string | null;
  earmark: string;
  commitmentId: string | null;
  receivedOn: string;
  tokenSlug: string;
  units: number;
  rateSnapshot: string;
  fingerprint: string;
  status: string;
  recordedBy: string;
  recordedAt: Date;
  postingKey: string;
  voiceBasisMinor: number | null;
  voicePostingKey: string;
  voiceCurrency: string | null;
  voicePrice: string | null;
  voiceRef: string | null;
}

/** Insert one record. Throws ER_DUP_ENTRY when the receipt or the posting key is taken. */
export async function insertMoneyIn(db: Db, r: NewMoneyInRow): Promise<void> {
  await db.query(
    "INSERT INTO money_in (id, kind, form, user_id, amount_minor, currency, channel, receipt_ref, dedupe_key, agreement_ref, " +
      "earmark, commitment_id, received_on, token_slug, units, rate_snapshot, fingerprint, status, recorded_by, recorded_at, posting_key, " +
      "voice_basis_minor, voice_posting_key, voice_currency, voice_price, voice_ref) " +
      "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    [
      r.id,
      r.kind,
      r.form,
      r.userId,
      r.amountMinor,
      r.currency,
      r.channel,
      r.receiptRef,
      r.dedupeKey,
      r.agreementRef,
      r.earmark,
      r.commitmentId,
      r.receivedOn,
      r.tokenSlug,
      r.units,
      r.rateSnapshot,
      r.fingerprint,
      r.status,
      r.recordedBy,
      r.recordedAt,
      r.postingKey,
      r.voiceBasisMinor,
      r.voicePostingKey,
      r.voiceCurrency,
      r.voicePrice,
      r.voiceRef,
    ],
  );
}

export async function moneyInRowById(db: Db, id: string): Promise<MoneyInRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM money_in WHERE id = ?`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** The record, locked for this transaction. */
export async function lockedMoneyInRowById(conn: PoolConnection, id: string): Promise<MoneyInRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM money_in WHERE id = ? FOR UPDATE`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

/**
 * The record a ledger posting key names, locked. Compared BYTE for byte by the
 * caller, because the column collates case-insensitively.
 */
export async function lockedMoneyInRowByPostingKey(conn: PoolConnection, postingKey: string): Promise<MoneyInRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM money_in WHERE posting_key = ? FOR UPDATE`, [postingKey]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function moneyInRowByDedupeKey(db: Db, dedupeKey: string): Promise<MoneyInRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM money_in WHERE dedupe_key = ?`, [dedupeKey]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function moneyInRowsForUser(db: Db, userId: string): Promise<MoneyInRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM money_in WHERE user_id = ? ORDER BY recorded_at DESC, id`,
    [userId],
  );
  return rows.map(toRow);
}

/**
 * Of these record ids, the ones that issued, with when and how many units: one statement for a batch of ids, the
 * filter in the database (FLOW's issued heal; ADV round 3). Ids it does not know, and records in any other status,
 * are simply absent. The caller keeps a batch to a few hundred ids.
 */
export async function issuedMoneyInRowsAmong(db: Db, ids: readonly string[]): Promise<Array<{ id: string; issuedAt: Date | null; issuedUnits: number | null }>> {
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, issued_at, issued_units FROM money_in WHERE status = 'issued' AND id IN (${ids.map(() => "?").join(",")}) ORDER BY id`,
    [...ids],
  );
  return rows.map((r) => ({ id: String(r.id), issuedAt: date(r.issued_at), issuedUnits: r.issued_units == null ? null : Number(r.issued_units) }));
}

/**
 * Of these record ids, the ones that were reversed, with when they ended and when they had issued (null for a record
 * reversed before it issued): one statement for a batch of ids, the filter in the database (FLOW's heal, K36 c; ADV
 * round 4, H2). Ids it does not know, and records in any other status, are simply absent. The caller keeps a batch
 * to a few hundred ids.
 */
export async function reversedMoneyInRowsAmong(db: Db, ids: readonly string[]): Promise<Array<{ id: string; endedAt: Date | null; issuedAt: Date | null }>> {
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, ended_at, issued_at FROM money_in WHERE status = 'reversed' AND id IN (${ids.map(() => "?").join(",")}) ORDER BY id`,
    [...ids],
  );
  return rows.map((r) => ({ id: String(r.id), endedAt: date(r.ended_at), issuedAt: date(r.issued_at) }));
}

/**
 * Of these record ids, the ones that were declined, with when they ended: one statement for a batch of ids, the
 * filter in the database (FLOW's heal, K39 e). A declined record never issued, so there is no issue time to give.
 * Ids it does not know, and records in any other status, are simply absent. The caller keeps a batch to a few
 * hundred ids.
 */
export async function declinedMoneyInRowsAmong(db: Db, ids: readonly string[]): Promise<Array<{ id: string; endedAt: Date | null }>> {
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, ended_at FROM money_in WHERE status = 'declined' AND id IN (${ids.map(() => "?").join(",")}) ORDER BY id`,
    [...ids],
  );
  return rows.map((r) => ({ id: String(r.id), endedAt: date(r.ended_at) }));
}

/**
 * Of these record ids, the ones their person disowned, with when they ended: one statement for a batch of ids, the
 * filter in the database (FLOW's heal, K39 e). A disowned record never issued, so there is no issue time to give.
 * Ids it does not know, and records in any other status, are simply absent. The caller keeps a batch to a few
 * hundred ids.
 */
export async function disownedMoneyInRowsAmong(db: Db, ids: readonly string[]): Promise<Array<{ id: string; endedAt: Date | null }>> {
  if (ids.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, ended_at FROM money_in WHERE status = 'disowned' AND id IN (${ids.map(() => "?").join(",")}) ORDER BY id`,
    [...ids],
  );
  return rows.map((r) => ({ id: String(r.id), endedAt: date(r.ended_at) }));
}

/** Ids of records in any of `statuses`, oldest first, so a release issues in the order things arrived. */
export async function moneyInIdsInStatus(db: Db, statuses: readonly string[]): Promise<string[]> {
  if (statuses.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id FROM money_in WHERE status IN (${statuses.map(() => "?").join(",")}) ORDER BY received_on, recorded_at, id`,
    [...statuses],
  );
  return rows.map((r) => String(r.id));
}

export interface MoneyInStatusPatch {
  confirmedAt?: Date;
  signedBy?: string;
  signedAt?: Date;
  noticeEndsAt?: Date;
  issuedAt?: Date;
  issuedUnits?: number;
  endedAt?: Date;
  endedBy?: string;
  endReason?: string;
  /** Rewrite the dedupe key (an ended record frees its receipt as `ended:<id>`). */
  dedupeKey?: string;
}

/**
 * Move a record from `from` to `to`, and only from `from`: the WHERE on the
 * old status is the compare-and-set, so two racing moves cannot both win.
 * Returns whether this call moved it.
 */
export async function moveMoneyIn(db: Db, id: string, from: string, to: string, patch: MoneyInStatusPatch = {}): Promise<boolean> {
  const sets: string[] = ["status = ?"];
  const args: unknown[] = [to];
  const put = (column: string, value: unknown) => {
    sets.push(`${column} = ?`);
    args.push(value);
  };
  if (patch.confirmedAt !== undefined) put("confirmed_at", patch.confirmedAt);
  if (patch.signedBy !== undefined) put("signed_by", patch.signedBy);
  if (patch.signedAt !== undefined) put("signed_at", patch.signedAt);
  if (patch.noticeEndsAt !== undefined) put("notice_ends_at", patch.noticeEndsAt);
  if (patch.issuedAt !== undefined) put("issued_at", patch.issuedAt);
  if (patch.issuedUnits !== undefined) put("issued_units", patch.issuedUnits);
  if (patch.endedAt !== undefined) put("ended_at", patch.endedAt);
  if (patch.endedBy !== undefined) put("ended_by", patch.endedBy);
  if (patch.endReason !== undefined) put("end_reason", patch.endReason);
  if (patch.dedupeKey !== undefined) put("dedupe_key", patch.dedupeKey);
  const [res] = await db.query<ResultSetHeader>(`UPDATE money_in SET ${sets.join(", ")} WHERE id = ? AND status = ?`, [...args, id, from]);
  return res.affectedRows === 1;
}

/**
 * Which carry a record moves: its person, token, currency, exact rate (the
 * contract's `carryRateKey`; K22) and campaign (K23: the id in its
 * `campaign:<id>` earmark, "" outside a campaign), one to one with FLOW's.
 */
export interface CarryKey {
  userId: string;
  tokenSlug: string;
  currency: string;
  rateKey: string;
  campaignId: string;
}

/**
 * The carry at one key, locked for this transaction (created empty the first
 * time). Taken after the account locks, so every issue and reversal for one
 * person serialises on it in the same order. In the contract's shape: the value
 * paid in at this rate, and the units issued against it.
 */
export async function lockedCarry(conn: PoolConnection, k: CarryKey): Promise<CarryState> {
  await conn.query(
    "INSERT IGNORE INTO money_in_carry (user_id, token_slug, currency, rate_key, campaign_id, paid_minor, issued_units) VALUES (?,?,?,?,?,0,0)",
    [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId],
  );
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT paid_minor, issued_units FROM money_in_carry WHERE user_id = ? AND token_slug = ? AND currency = ? AND rate_key = ? AND campaign_id = ? FOR UPDATE",
    [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId],
  );
  return { paidMinor: Number(rows[0]?.paid_minor ?? 0), issuedUnits: Number(rows[0]?.issued_units ?? 0) };
}

export async function setCarry(conn: PoolConnection, k: CarryKey, carry: CarryState): Promise<void> {
  await conn.query(
    "UPDATE money_in_carry SET paid_minor = ?, issued_units = ? WHERE user_id = ? AND token_slug = ? AND currency = ? AND rate_key = ? AND campaign_id = ?",
    [carry.paidMinor, carry.issuedUnits, k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId],
  );
}

/** The carry at one key, for a reader. Empty when none was ever kept. */
export async function carryNow(db: Db, k: CarryKey): Promise<CarryState> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT paid_minor, issued_units FROM money_in_carry WHERE user_id = ? AND token_slug = ? AND currency = ? AND rate_key = ? AND campaign_id = ?",
    [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId],
  );
  return { paidMinor: Number(rows[0]?.paid_minor ?? 0), issuedUnits: Number(rows[0]?.issued_units ?? 0) };
}

/** Held records grouped by earmark: how many, and their units. */
export async function heldMoneyInByEarmark(db: Db): Promise<Array<{ earmark: string; records: number; units: number }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT earmark, COUNT(*) AS n, COALESCE(SUM(units), 0) AS u FROM money_in WHERE status = 'held' GROUP BY earmark ORDER BY earmark",
  );
  return rows.map((r) => ({ earmark: String(r.earmark ?? ""), records: Number(r.n), units: Number(r.u) }));
}

/** Set a reversed record's outstanding debt, only from the value the caller read (compare-and-set). */
export async function setMoneyInDebt(db: Db, id: string, from: number, to: number): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>("UPDATE money_in SET debt_units = ? WHERE id = ? AND debt_units = ?", [to, id, from]);
  return res.affectedRows === 1;
}

/** Ids of records that still owe units back, oldest arrival first. */
export async function moneyInIdsWithDebt(db: Db, userId?: string): Promise<string[]> {
  const [rows] = userId === undefined
    ? await db.query<RowDataPacket[]>("SELECT id FROM money_in WHERE debt_units > 0 ORDER BY received_on, recorded_at, id")
    : await db.query<RowDataPacket[]>("SELECT id FROM money_in WHERE debt_units > 0 AND user_id = ? ORDER BY received_on, recorded_at, id", [userId]);
  return rows.map((r) => String(r.id));
}

/** Record (or replace) the first steward's press on a write-off (K24), only while the record still owes. */
export async function setWriteOffFirstKey(conn: PoolConnection, id: string, k: { by: string; keys: string; note: string; at: Date }): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE money_in SET writeoff_first_by = ?, writeoff_first_keys = ?, writeoff_first_note = ?, writeoff_first_at = ? WHERE id = ? AND debt_units > 0",
    [k.by, k.keys, k.note, k.at, id],
  );
  return r.affectedRows === 1;
}

/** Write a reversed record's remaining debt off (K24), only from the value the caller read (compare-and-set). */
export async function writeOffMoneyInDebtRow(
  conn: PoolConnection,
  id: string,
  owed: number,
  w: { by: string; note: string; at: Date },
): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>(
    "UPDATE money_in SET debt_units = 0, written_off_units = written_off_units + ?, written_off_by = ?, written_off_note = ?, written_off_at = ? WHERE id = ? AND debt_units = ?",
    [owed, w.by, w.note, w.at, id, owed],
  );
  return r.affectedRows === 1;
}

/**
 * The reference rate X6 checks a named value against: the latest stored rate for
 * `quote` dated ON OR BEFORE `day` and no more than `windowDays` before it
 * (units of `quote` per one unit of `base`, the table's base). The base itself
 * is 1 on any day. Null when no rate falls in that window.
 */
export async function referenceRateOn(db: Db, base: string, quote: string, day: string, windowDays: number): Promise<{ rate: number; asOf: string } | null> {
  if (quote === base) return { rate: 1, asOf: day };
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT rate, DATE_FORMAT(as_of, '%Y-%m-%d') AS as_of FROM fx_rates WHERE quote = ? AND as_of <= ? AND as_of >= DATE_SUB(?, INTERVAL ? DAY) ORDER BY as_of DESC LIMIT 1",
    [quote, day, day, windowDays],
  );
  const r = rows[0];
  return r && Number(r.rate) > 0 ? { rate: Number(r.rate), asOf: String(r.as_of) } : null;
}

/** Restate a waiting record's Voice basis (K25), once, and only while its Voice is still `none` (compare-and-set). */
export async function restateVoiceBasisRow(
  conn: PoolConnection,
  id: string,
  r: { basisMinor: number; currency: string; ref: string; by: string; at: Date },
): Promise<boolean> {
  const [res] = await conn.query<ResultSetHeader>(
    "UPDATE money_in SET voice_restated_basis_minor = ?, voice_restated_currency = ?, voice_restated_ref = ?, voice_restated_by = ?, voice_restated_at = ? " +
      "WHERE id = ? AND voice_status = 'none' AND voice_restated_basis_minor IS NULL",
    [r.basisMinor, r.currency, r.ref, r.by, r.at, id],
  );
  return res.affectedRows === 1;
}

/** Record (or replace) the first steward's press on a restatement (K25), only while the basis is unrestated. */
export async function setRestateFirstKey(conn: PoolConnection, id: string, k: { by: string; keys: string; basisMinor: number; at: Date }): Promise<boolean> {
  const [res] = await conn.query<ResultSetHeader>(
    "UPDATE money_in SET restate_first_by = ?, restate_first_keys = ?, restate_first_basis_minor = ?, restate_first_at = ? WHERE id = ? AND voice_restated_basis_minor IS NULL",
    [k.by, k.keys, k.basisMinor, k.at, id],
  );
  return res.affectedRows === 1;
}

/** The record a Voice posting key names, locked. Compared byte for byte by the caller. */
export async function lockedMoneyInRowByVoiceKey(conn: PoolConnection, voicePostingKey: string): Promise<MoneyInRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM money_in WHERE voice_posting_key = ? FOR UPDATE`, [voicePostingKey]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** Ids of issued records whose Voice is in one of `voiceStatuses`, oldest arrival first. */
export async function issuedIdsWithVoiceStatus(db: Db, voiceStatuses: readonly string[]): Promise<string[]> {
  if (voiceStatuses.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id FROM money_in WHERE status = 'issued' AND form = 'cash' AND voice_status IN (${voiceStatuses.map(() => "?").join(",")}) ORDER BY received_on, recorded_at, id`,
    [...voiceStatuses],
  );
  return rows.map((r) => String(r.id));
}

/**
 * Move a record's Voice from one status to another, and only from that one (the
 * compare-and-set), writing what the move decided. Returns whether this call moved it.
 */
export async function moveMoneyInVoice(
  db: Db,
  id: string,
  from: string,
  to: string,
  patch: { voiceMinor?: number; voiceRateSnapshot?: string; voiceIssuedAt?: Date } = {},
): Promise<boolean> {
  const sets = ["voice_status = ?"];
  const args: unknown[] = [to];
  if (patch.voiceMinor !== undefined) {
    sets.push("voice_minor = ?");
    args.push(patch.voiceMinor);
  }
  if (patch.voiceRateSnapshot !== undefined) {
    sets.push("voice_rate_snapshot = ?");
    args.push(patch.voiceRateSnapshot);
  }
  if (patch.voiceIssuedAt !== undefined) {
    sets.push("voice_issued_at = ?");
    args.push(patch.voiceIssuedAt);
  }
  const [res] = await db.query<ResultSetHeader>(`UPDATE money_in SET ${sets.join(", ")} WHERE id = ? AND voice_status = ?`, [...args, id, from]);
  return res.affectedRows === 1;
}

// ── K46: a TEST campaign's money in that never issued, removed ──────────────

/**
 * The records a delivery has had (K46): its standing record by its delivery key (`delivery:<ref>`), and every record by
 * the receipt it was recorded with, ended ones included, whose key is `ended:<id>` now. A plain read, taken before any
 * lock: `receipt_ref` has no index, and a locking read over a scan would lock every row it passed.
 */
export async function moneyInIdsForDeliveries(db: Db, dedupeKeys: readonly string[], receiptRefs: readonly string[]): Promise<Array<{ id: string; earmark: string }>> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (dedupeKeys.length > 0) {
    where.push(`dedupe_key IN (${dedupeKeys.map(() => "?").join(",")})`);
    args.push(...dedupeKeys);
  }
  if (receiptRefs.length > 0) {
    where.push(`receipt_ref IN (${receiptRefs.map(() => "?").join(",")})`);
    args.push(...receiptRefs);
  }
  if (where.length === 0) return [];
  const [rows] = await db.query<RowDataPacket[]>(`SELECT id, earmark FROM money_in WHERE ${where.join(" OR ")} ORDER BY id`, args);
  return rows.map((r) => ({ id: String(r.id), earmark: String(r.earmark ?? "") }));
}

/** These records, locked for the transaction by their primary key, in id order (K46). */
export async function lockedMoneyInRowsByIds(conn: PoolConnection, ids: readonly string[]): Promise<MoneyInRow[]> {
  if (ids.length === 0) return [];
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT ${COLUMNS} FROM money_in WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY id FOR UPDATE`,
    [...ids],
  );
  return rows.map(toRow);
}

/**
 * Delete records that never issued (K46). The WHERE says the rule again, so a record that issued, owes, or had units
 * written off is never deleted here whatever the caller checked. Returns how many went.
 */
export async function deleteNeverIssuedMoneyIn(conn: PoolConnection, ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const [r] = await conn.query<ResultSetHeader>(
    `DELETE FROM money_in WHERE id IN (${ids.map(() => "?").join(",")}) AND status <> 'issued' AND issued_at IS NULL AND issued_units IS NULL ` +
      "AND debt_units = 0 AND written_off_units = 0",
    [...ids],
  );
  return r.affectedRows;
}

/** The carry rows that exist at these keys, with what each holds (K46). A plain read: only rows that exist are deleted. */
export async function carryRowsAt(db: Db, keys: readonly CarryKey[]): Promise<Array<CarryKey & CarryState>> {
  const out: Array<CarryKey & CarryState> = [];
  for (const k of keys) {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT paid_minor, issued_units FROM money_in_carry WHERE user_id = ? AND token_slug = ? AND currency = ? AND rate_key = ? AND campaign_id = ?",
      [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId],
    );
    if (rows[0]) out.push({ ...k, paidMinor: Number(rows[0].paid_minor ?? 0), issuedUnits: Number(rows[0].issued_units ?? 0) });
  }
  return out;
}

/** Delete one carry row, only while it holds nothing (K46). */
export async function deleteEmptyCarry(conn: PoolConnection, k: CarryKey): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>(
    "DELETE FROM money_in_carry WHERE user_id = ? AND token_slug = ? AND currency = ? AND rate_key = ? AND campaign_id = ? AND paid_minor = 0 AND issued_units = 0",
    [k.userId, k.tokenSlug, k.currency, k.rateKey, k.campaignId],
  );
  return r.affectedRows === 1;
}
