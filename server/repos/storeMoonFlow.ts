/**
 * The Store's money in and out this moon (server/routes/storeMoonFlow.ts): two summing reads, one over `fiat_charges`
 * (0021) and one over `cash_owed` (0285). Each hands back the driver's rows; the shape is checked by the caller
 * (`flowRows`, shared/storeMoonFlow.ts). Times are MySQL `DATETIME` strings in UTC, from the moon's first instant to
 * just before its last.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

type Db = Pool | PoolConnection;

/** One summed row as the database returns it. */
export interface FlowSqlRow extends RowDataPacket {
  status?: string;
  currency?: unknown;
  minor?: unknown;
  n?: unknown;
}

/** Payments taken in the window, by status (`paid`, `reversed`) and currency. */
export async function chargesInWindow(db: Db, from: string, to: string): Promise<FlowSqlRow[]> {
  const [rows] = await db.query<FlowSqlRow[]>(
    "SELECT `status`, UPPER(`currency`) AS currency, SUM(`amount_minor`) AS minor, COUNT(*) AS n FROM `fiat_charges` " +
      "WHERE `paid_at` >= ? AND `paid_at` < ? GROUP BY `status`, UPPER(`currency`)",
    [from, to],
  );
  return rows;
}

/** Cash marked paid to members in the window, by currency. */
export async function cashPaidInWindow(db: Db, from: string, to: string): Promise<FlowSqlRow[]> {
  const [rows] = await db.query<FlowSqlRow[]>(
    "SELECT UPPER(`currency`) AS currency, SUM(`amount_minor`) AS minor, COUNT(*) AS n FROM `cash_owed` " +
      "WHERE `state` = 'paid' AND `paid_at` >= ? AND `paid_at` < ? GROUP BY UPPER(`currency`)",
    [from, to],
  );
  return rows;
}
