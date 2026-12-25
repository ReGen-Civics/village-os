/**
 * `credit_reserve_entries` (0466): the reserve's record, as rows. Append only: there is an insert and there are
 * reads, and deliberately no update and no delete. server/lib/creditReserve.ts is the only caller.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

export interface ReserveEntryRow {
  id: string;
  kind: string;
  amountMinor: number;
  currency: string;
  reference: string | null;
  note: string | null;
  recordedBy: string | null;
  recordedAt: string;
}

export async function insertReserveEntry(
  conn: Pool | PoolConnection,
  row: Omit<ReserveEntryRow, "recordedAt">,
): Promise<void> {
  await conn.query(
    "INSERT INTO `credit_reserve_entries` (`id`, `entry_kind`, `amount_minor`, `currency`, `reference`, `note`, `recorded_by`) " +
      "VALUES (?,?,?,?,?,?,?)",
    [row.id, row.kind, row.amountMinor, row.currency, row.reference, row.note, row.recordedBy],
  );
}

/**
 * The reserve's balance per currency, in minor units: deposits, interest and corrections add, withdrawals subtract.
 * Summed in SQL as DECIMAL so a long record cannot lose a unit to floating point on the way out.
 */
export async function reserveBalanceRows(conn: Pool | PoolConnection): Promise<Array<{ currency: string; minor: number; entries: number }>> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT `currency`, CAST(SUM(CASE WHEN `entry_kind` = 'withdrawal' THEN -ABS(`amount_minor`) ELSE `amount_minor` END) AS CHAR) AS minor, " +
      "COUNT(*) AS entries FROM `credit_reserve_entries` GROUP BY `currency`",
  );
  return rows.map((r) => ({ currency: String(r.currency), minor: Number(r.minor), entries: Number(r.entries) }));
}

/** The newest entries first. */
export async function recentReserveEntries(conn: Pool | PoolConnection, limit: number): Promise<ReserveEntryRow[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT `id`, `entry_kind`, `amount_minor`, `currency`, `reference`, `note`, `recorded_by`, `recorded_at` " +
      "FROM `credit_reserve_entries` ORDER BY `recorded_at` DESC, `id` DESC LIMIT ?",
    [Math.max(1, Math.min(500, Math.trunc(limit)))],
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.entry_kind),
    amountMinor: Number(r.amount_minor),
    currency: String(r.currency),
    reference: r.reference == null ? null : String(r.reference),
    note: r.note == null ? null : String(r.note),
    recordedBy: r.recorded_by == null ? null : String(r.recorded_by),
    recordedAt: (r.recorded_at instanceof Date ? r.recorded_at : new Date(String(r.recorded_at))).toISOString(),
  }));
}
