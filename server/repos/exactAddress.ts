/**
 * ONE ADDRESS IS ONE PERSON'S, LETTER FOR LETTER. The database compares letters without their accents, so two people's
 * addresses can meet in one lookup. Every comparison of an address goes through this file: the first half of each uses
 * the index, and the second keeps only the ones truly the same. A key is what `emailKeyOf` files (shared/comms/address.ts).
 *
 * TWO ADDRESSES, ONE PLACE. Some tables keep one row per address under a UNIQUE key, and that key compares loosely too. The
 * first of two such addresses is filed as it is. The second is filed under its SPARE KEY (`spareKeyOf`): the same address
 * spelled in plain characters behind an "@", which no address starts with, so it meets nobody's. Both spellings are looked
 * for, always, and `addressOfKey` reads the address back. No index or stored row had to change for it.
 *
 * ONE ADDRESS, TWO SPELLINGS. An accented letter can be written as one character or as a plain letter and a mark. Both are the
 * same mailbox, so a key is written in the first form (`emailKeyOf`) and looked for in both.
 *
 * server/exactAddress.guard.test.ts holds the server's SQL to this file.
 */
import { createHash } from "node:crypto";
import { emailKeyOf } from "../../shared/comms/address";
import { lostConcurrencyRace } from "../db/concurrency";

/** The widest key the unique indexes hold (`email_key` varchar(191)). */
const WIDEST = 191;

/** Where an address is filed when another one already has its place in a UNIQUE key. */
export function spareKeyOf(emailKey: string): string {
  const spelled = Array.from(Buffer.from(emailKey, "utf8"), (b) => {
    const c = String.fromCharCode(b);
    return /[a-z0-9@.!#$&'*+/=?^_`{|}~-]/.test(c) ? c : `%${b.toString(16).padStart(2, "0")}`;
  }).join("");
  // Too long to spell out: "%%" is never a spelled letter, so this form is told apart, and only the row itself says whose it is.
  return spelled.length < WIDEST ? `@${spelled}` : `@%%${createHash("sha256").update(emailKey).digest("hex")}`;
}

/** The address a stored key stands for. `otherwise` answers for a spare key too long to have been spelled out. */
export function addressOfKey(stored: string, otherwise: string = stored): string {
  if (!stored.startsWith("@")) return stored.normalize("NFC");
  try {
    return decodeURIComponent(stored.slice(1)).normalize("NFC");
  } catch {
    return otherwise;
  }
}

/** Asked for where there is no address: no row is filed under it. */
export const NO_ADDRESS = "@";

/** The two keys one address may be written under: its own, or its spare. */
const filedAs = (emailKey: string): [string, string] => [emailKey.normalize("NFC"), spareKeyOf(emailKey.normalize("NFC"))];

/** Both of them, in each way the address can be spelled. */
const keysOf = (emailKey: string): string[] => Array.from(new Set([emailKey.normalize("NFC"), emailKey.normalize("NFD"), emailKey].flatMap((k) => [k, spareKeyOf(k)])));

/** `column` holds this one address. Takes `twice(key)`. */
export const addressIs = (column: string): string => `(${column} IN (?) AND ${column} COLLATE utf8mb4_bin IN (?))`;
export const EMAIL_KEY_IS = addressIs("email_key");
export const twice = (emailKey: string): [string[], string[]] => [keysOf(emailKey), keysOf(emailKey)];

/** `column` holds one of these addresses. Takes `eachTwice(keys)`, which matches nothing when there are none. */
export const addressIn = addressIs;
export const EMAIL_KEY_IN = addressIn("email_key");
export const eachTwice = (emailKeys: readonly string[]): [string[], string[]] => {
  const filed = emailKeys.length ? emailKeys.flatMap(keysOf) : [NO_ADDRESS];
  return [filed, filed];
};

/** `column` does not hold an address that only meets one of these: it is one of them, or it is another address altogether. Takes `eachTwice(keys)`. */
export const notMistakenFor = (column: string): string => `NOT (${column} IN (?) AND ${column} COLLATE utf8mb4_bin NOT IN (?))`;

/** Two columns hold the same address, whatever its case. */
export const sameAddressIn = (a: string, b: string): string => `(${a} = ${b} AND LOWER(${a}) COLLATE utf8mb4_bin = LOWER(${b}))`;

/** Two columns hold different addresses that meet. */
export const meetsApart = (a: string, b: string): string => `(${a} = ${b} AND LOWER(${a}) COLLATE utf8mb4_bin <> LOWER(${b}))`;

const LOOSELY = new Intl.Collator("und", { sensitivity: "base" });

/** Whether two addresses are different and would still meet in a loose lookup, as the database compares them. */
export function onlyMeets(a: unknown, b: unknown): boolean {
  const [x, y] = [a, b].map((v) => emailKeyOf(String(v ?? "")));
  return x !== "" && y !== "" && x !== y && LOOSELY.compare(x, y) === 0;
}

/**
 * WHOSE ACCOUNT A CONTACT IS. A contact names an account, and is that account's while its address is not somebody else's: one
 * another account holds, or one that only meets the account's own. `linkedAddress` reads what that takes beside a contact
 * (`table` is the contacts table or its alias), and `linkedAccount` answers the account, or null.
 *
 * AN ADDRESS THAT LEFT. A contact whose address left an account names it as `leftBy`: it is no account's for any email or
 * answer, and the account's download and its closing still find it (`leftAccount`), until somebody else uses the address.
 */
const LEFT = "left:";
export const leftBy = (userId: string): string => `${LEFT}${userId}`.slice(0, 64);

export const linkedAddress = (table: string): string =>
  `(SELECT la.email FROM users la WHERE la.id = ${table}.user_id) AS linked_address, ` +
  `(SELECT JSON_ARRAYAGG(le.email) FROM member_emails le WHERE le.user_id = ${table}.user_id) AS linked_extras, ` +
  `(${table}.user_id IS NOT NULL AND ${heldBesides(`${table}.email`, `${table}.user_id`)}) AS linked_elsewhere`;

/** An account other than `userId` holds the address in `column`, as its main one or as an extra one. All three are columns or SQL, no parameters. */
export function heldBesides(column: string, userId: string, by = ""): string {
  const held = (table: string, id: string, since: string): string =>
    `EXISTS (SELECT 1 FROM ${table} hb WHERE hb.${id} <> ${userId} AND ${sameAddressIn("hb.email", column)}${by ? ` AND ${since} <= ${by}` : ""})`;
  return `(${held("users", "id", "COALESCE(hb.email_verified_at, hb.joined_at)")} OR ${held("member_emails", "user_id", "hb.created_at")})`;
}

const listOf = (v: unknown): unknown[] => {
  const list = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(list) ? list : [];
};

export function linkedAccount(r: { [column: string]: any }): string | null {
  if (r.user_id == null || String(r.user_id).startsWith(LEFT) || Number(r.linked_elsewhere ?? 0) === 1) return null;
  const own = [r.linked_address, ...listOf(r.linked_extras)].map((a) => emailKeyOf(String(a ?? "")));
  const key = emailKeyOf(String(r.email ?? ""));
  return own.includes(key) || !own.some((a) => onlyMeets(a, key)) ? String(r.user_id) : null;
}

/** Whether the contact's address left this account, and no account holds it now. */
export const leftAccount = (r: { [column: string]: any }, userId: string): boolean => r.user_id === leftBy(userId) && Number(r.linked_elsewhere ?? 0) !== 1;

const isDuplicate = (err: unknown): boolean => (err as { code?: string } | null)?.code === "ER_DUP_ENTRY";

/** The UNIQUE key on `users.email` refused a row: the place is held, by this address or by one it meets. */
export const isAddressTaken = (err: unknown): boolean => isDuplicate(err) && /users_email_unique/.test(String((err as { message?: unknown }).message ?? ""));

/** One statement, run again when it lost a race for a lock, a few times and a moment apart. */
export async function afterRaces(run: () => Promise<unknown>): Promise<void> {
  for (let left = 5; ; left--) {
    try {
      return void (await run());
    } catch (err) {
      if (left === 0 || !lostConcurrencyRace(err)) throw err;
      await new Promise((done) => setTimeout(done, 5 + Math.random() * 25));
    }
  }
}

/**
 * The one row an address has in a table that keeps one row per address: the row that is there, or a new one, under the
 * address or under its spare key when another address has the place. `mine` reads the address's own row, by both spellings.
 */
export async function onePerAddress<T>(emailKey: string, mine: () => Promise<T | null>, insert: (key: string) => Promise<unknown>): Promise<{ row: T; made: boolean }> {
  const there = await mine();
  if (there) return { row: there, made: false };
  for (const key of filedAs(emailKey)) {
    let made = true;
    try {
      await afterRaces(() => insert(key));
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      made = false;
    }
    const row = await mine();
    if (row) return { row, made };
  }
  throw new Error("one row per address: this address has no row after two tries");
}
