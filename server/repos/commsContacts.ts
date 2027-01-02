/**
 * The readers and writers for `comms_contacts`, the village's one address
 * book (drizzle/0244).
 *
 * ONE ROW PER ADDRESS, keyed by `(village_id, email_key)`, where the key is
 * the address trimmed and lowercased (`emailKeyOf`, shared/comms/address.ts).
 * An address is compared exactly. The table's UNIQUE key compares loosely, so
 * of two addresses that meet in it the second is filed under its spare key
 * (server/repos/exactAddress.ts), and `ContactRow.emailKey` is always the
 * address itself, whichever way the row is filed.
 * A member and the address they signed up with are the same row: `user_id`
 * links them when it is known. It follows the address: an address that leaves
 * an account takes its row off the account, and one an account proves puts it
 * on that one (`contactLeaves`, `contactJoins`).
 *
 * THE FIRST SOURCE IS KEPT. An upsert fills a missing name, a missing user id
 * and a missing time zone, and never overwrites `first_source`, which is the
 * record of how the village first met this address.
 *
 * Raw SQL lives here and nowhere else (the comms build spec section 1,
 * rule 6). No cache sits above this table.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import { addressIs, addressOfKey, EMAIL_KEY_IS, leftBy, linkedAccount, linkedAddress, onePerAddress, twice } from "./exactAddress";

const VILLAGE = "local";

export interface ContactRow {
  id: string;
  emailKey: string;
  email: string;
  name: string | null;
  userId: string | null;
  firstSource: string;
  timezone: string | null;
  /** The site language they were using when they gave the address (0371), or null. */
  locale?: string | null;
}

const toRow = (r: RowDataPacket): ContactRow => ({
  id: String(r.id),
  emailKey: addressOfKey(String(r.email_key), emailKeyOf(String(r.email))),
  email: String(r.email),
  name: r.name == null ? null : String(r.name),
  userId: linkedAccount(r),
  firstSource: String(r.first_source),
  timezone: r.timezone == null ? null : String(r.timezone),
  locale: r.locale == null ? null : String(r.locale),
});

const COLUMNS = `id, email_key, email, name, user_id, first_source, timezone, locale, ${linkedAddress("comms_contacts")}`;

/** The contact filed under one key, or null. */
export async function contactByEmailKey(pool: Pool, emailKey: string): Promise<ContactRow | null> {
  const [rows] = await pool.query<RowDataPacket[]>( // module-review-ok: the address book's one table, no cache above it
    `SELECT ${COLUMNS} FROM comms_contacts WHERE village_id = ? AND ${EMAIL_KEY_IS} LIMIT 1`,
    [VILLAGE, ...twice(emailKey)],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** One contact by its id, or null. */
export async function contactById(pool: Pool, id: string): Promise<ContactRow | null> {
  const [rows] = await pool.query<RowDataPacket[]>( // module-review-ok: the address book's one table, no cache above it
    `SELECT ${COLUMNS} FROM comms_contacts WHERE village_id = ? AND id = ? LIMIT 1`,
    [VILLAGE, id],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/**
 * Make sure an address has its row, and answer the row's id.
 *
 * Two posts to a new address at the same moment cannot make two rows: the
 * unique key admits one INSERT, and the other finds the row that won. A row
 * that was already there is filled only where something is still missing, and
 * it is only ever this address's own row (`onePerAddress`).
 */
export async function upsertContact(
  pool: Pool,
  input: {
    id: string;
    emailKey: string;
    email: string;
    name: string | null;
    userId: string | null;
    source: string;
    timezone: string | null;
    locale?: string | null;
  },
): Promise<{ id: string; created: boolean }> {
  const name = input.name ? input.name.slice(0, 255) : null;
  const timezone = input.timezone ? input.timezone.slice(0, 64) : null;
  const locale = input.locale ? input.locale.slice(0, 16) : null;
  const { row, made } = await onePerAddress(
    input.emailKey,
    () => contactByEmailKey(pool, input.emailKey),
    (key) =>
      pool.query( // module-review-ok: the address book's one table, one row, no cache above it
        "INSERT INTO comms_contacts (id, village_id, email_key, email, name, user_id, first_source, timezone, locale) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [input.id, VILLAGE, key, input.email.slice(0, 320), name, input.userId, input.source.slice(0, 64), timezone, locale],
      ),
  );
  if (!made) {
    // A row that is no account's (`linkedAccount`) takes the one given now, and one whose address left an account is no
    // longer that account's past once the address is used again (`leftBy`).
    const account = row.userId === null ? "COALESCE(?, IF(user_id LIKE 'left:%', NULL, user_id))" : "COALESCE(user_id, ?)";
    await pool.query( // module-review-ok: the address book's one table, one row by id
      `UPDATE comms_contacts SET name = COALESCE(name, ?), user_id = ${account}, timezone = COALESCE(timezone, ?), ` +
        "locale = COALESCE(?, locale), updated_at = CURRENT_TIMESTAMP WHERE village_id = ? AND id = ?",
      [name, input.userId, timezone, locale, VILLAGE, row.id],
    );
  }
  return { id: row.id, created: made };
}

/** An account proved this address, so the address's contact is that account's. A name and a yes another account gave it go. */
export async function contactJoins(db: Pool | PoolConnection, userId: string, emailKey: string): Promise<void> {
  await db.query( // module-review-ok: one contact's answers
    `DELETE FROM comms_permissions WHERE state = 'yes' AND contact_id IN (SELECT c.id FROM comms_contacts c WHERE c.village_id = ? AND c.user_id <> ? AND ${addressIs("c.email_key")})`,
    [VILLAGE, userId, ...twice(emailKey)],
  );
  await db.query( // module-review-ok: the address book's one table, one row by its key
    `UPDATE comms_contacts SET name = CASE WHEN user_id <> ? THEN NULL ELSE name END, user_id = ? WHERE village_id = ? AND ${EMAIL_KEY_IS}`,
    [userId, userId, VILLAGE, ...twice(emailKey)],
  );
}

/**
 * An address left this account, so its contact is no account's: the account's name goes from it, and every yes the account
 * gave there. A no stays, because it is about what the mailbox receives. The contact keeps whose it was (`leftBy`,
 * ./exactAddress.ts), and the emails that went there naming nobody since the account proved it (`provedAt`) are written down
 * as the account's, so the account's download and its closing still cover them. An earlier one names nobody still.
 */
export async function contactLeaves(db: Pool | PoolConnection, userId: string, emailKey: string, provedAt: Date): Promise<void> {
  const [rows] = await db.query<RowDataPacket[]>( // module-review-ok: the address book's one table, one row by its key
    `SELECT id FROM comms_contacts WHERE village_id = ? AND (user_id = ? OR user_id IS NULL) AND ${EMAIL_KEY_IS}`,
    [VILLAGE, userId, ...twice(emailKey)],
  );
  // An email keeps the second it was written in and a proof may be kept rounded up, so one written as the address was proved counts.
  const since = new Date(provedAt.getTime() - 2000);
  await db.query(`UPDATE comms_messages SET user_id = ? WHERE village_id = ? AND user_id IS NULL AND created_at >= ? AND ${EMAIL_KEY_IS}`, [userId, VILLAGE, since, ...twice(emailKey)]); // module-review-ok: the emails of one address
  for (const { id } of rows) {
    await db.query("DELETE FROM comms_permissions WHERE contact_id = ? AND state = 'yes'", [id]); // module-review-ok: one contact's answers
    await db.query( // module-review-ok: the address book's one table, one row by id
      "UPDATE comms_contacts SET name = CASE WHEN name = (SELECT u.name FROM users u WHERE u.id = ?) THEN NULL ELSE name END, user_id = ? WHERE village_id = ? AND id = ?",
      [userId, leftBy(userId), VILLAGE, id],
    );
  }
}

/**
 * Record the time zone a person's own device reported, replacing an older
 * one. The upsert above keeps the FIRST zone it hears, which is right for a
 * name and a source and wrong for a zone: somebody who moves, or answers from
 * a phone set to where they actually are, is better served by the newest
 * reading. Callers validate the zone first (server/lib/comms/contacts.ts).
 */
export async function setContactTimezone(pool: Pool, id: string, timezone: string): Promise<void> {
  await pool.query( // module-review-ok: the address book's one table, one row by id
    "UPDATE comms_contacts SET timezone = ?, updated_at = CURRENT_TIMESTAMP WHERE village_id = ? AND id = ? " +
      "AND (timezone IS NULL OR timezone <> ?)",
    [timezone.slice(0, 64), VILLAGE, id, timezone.slice(0, 64)],
  );
}
