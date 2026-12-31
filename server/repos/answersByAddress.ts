/**
 * EVERY ADDRESS HOLDS ITS OWN ANSWER ABOUT EMAIL. An address is compared exactly (./exactAddress.ts), so an answer is read
 * for the very address it is filed under. This runs once in a village (server/index.ts, `runOnce`) and gives every address
 * the village knows a no of its own where one applies to it. From then on each address's answer changes by itself. A yes is
 * never filed for anybody.
 *
 * It also writes the account that holds an address on the contact and the emails of that address, takes an account off the
 * ones that are not its own, and puts a journey an account is on at the account's own address.
 *
 * Every write keeps what is there already. A run that stopped is run again, and files only answers from before the first
 * one began (`began`), so what an address answers in between is its own. One thing it does not know: a stop filed by the
 * run that stopped and lifted since is filed again.
 */
import { randomBytes } from "node:crypto";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { addressProblem, emailKeyOf } from "../../shared/comms/address";
import type { SuppressionReason } from "../../shared/comms/kinds";
import { contactByEmailKey, upsertContact } from "./commsContacts";
import { permissionsForContact, upsertPermission, type PermissionRow } from "./commsPermissions";
import { STARTED_BY } from "./commsPeople";
import { upsertSuppression } from "./commsSuppressions";
import { afterRaces, linkedAccount, linkedAddress, meetsApart, onlyMeets, sameAddressIn } from "./exactAddress";

const VILLAGE = "local";

/** The stops a person or the village chose. */
const CHOSEN: readonly string[] = ["manual", "unsubscribed_all", "complained"];

/**
 * The stop to file for an address beside one filed under another, or null for none. A complaint is about one mailbox and
 * holds back essential mail too, so it is filed as a complaint only for an address that complained itself (`own`), and as a
 * stop of everything else for any other.
 *
 * A bounce is about one mailbox as well, and a row keeps its strongest reason alone. So an account's own settings say
 * whether it asked for a stop (`quiet`: its notification emails are off, as stopping everything leaves them), and an address
 * with no account keeps a stop that a person at the village can lift.
 */
function stopFor(r: { reason: string; account: string | null; own: boolean; quiet: boolean; detail: string | null }): { reason: SuppressionReason; detail: string | null } | null {
  if (CHOSEN.includes(r.reason)) return { reason: r.reason === "complained" && !r.own ? "unsubscribed_all" : (r.reason as SuppressionReason), detail: r.detail };
  if (r.account !== null) return r.quiet ? { reason: "unsubscribed_all", detail: null } : null;
  return { reason: "manual", detail: "Kept as it was. Lift it if the person would like email." };
}

/** Where the village knows an address from, and the account it is of there. */
const KNOWN: ReadonlyArray<{ table: string; column: string; account: string }> = [
  { table: "users", column: "email", account: "k.id" },
  { table: "member_emails", column: "email", account: "k.user_id" },
  { table: "comms_contacts", column: "email_key", account: "NULL" },
  { table: "comms_messages", column: "email_key", account: "NULL" },
];

/** What a stored answer holds back: the no itself, or a pause that has not ended, and never a yes. */
function heldBack(row: PermissionRow, now: number): Pick<PermissionRow, "state" | "basis" | "source" | "evidence"> | null {
  const until = typeof row.evidence?.pausedUntil === "string" && Date.parse(row.evidence.pausedUntil) > now ? row.evidence.pausedUntil : null;
  if (row.state === "no" && row.evidence?.holdOnly !== true) return row;
  return until ? { state: "no", basis: "asked", source: "preferences.pause", evidence: { pausedUntil: until, holdOnly: true } } : null;
}

const reader = (pool: Pool) => async (sql: string, params: unknown[] = []): Promise<RowDataPacket[]> =>
  (await pool.query<RowDataPacket[]>(sql, params))[0]; // module-review-ok: a one-time pass over the stops and the address book, joined by index

/**
 * Put what holds an account's email back, and the journeys it is on, from one contact at the account's own address. An
 * answer that address gave stands. `onlyOnAJourney` does nothing for a contact this account has no journey at. Answers how
 * many answers were filed.
 */
async function fileAtOwnAddress(
  pool: Pool,
  from: { contactId: string; source: unknown },
  to: { address: string; account: string | null },
  when: { now: number; before?: number; onlyOnAJourney?: boolean },
): Promise<number> {
  const read = reader(pool);
  const held = (await permissionsForContact(pool, from.contactId)).flatMap((row) => {
    const no = when.before === undefined || row.changedAt <= when.before ? heldBack(row, when.now) : null;
    return no ? [{ kind: row.kind, ...no }] : [];
  });
  const journeys = to.account == null ? [] : (await read(`SELECT e.id FROM comms_enrollments e WHERE e.village_id = ? AND e.contact_id = ? AND e.state = 'active' AND ${STARTED_BY}`, [VILLAGE, from.contactId, to.account, to.account])).map((e) => String(e.id));
  if (!journeys.length && (when.onlyOnAJourney || !held.length)) return 0;
  const own = await upsertContact(pool, { id: `ct_${randomBytes(12).toString("hex")}`, emailKey: to.address, email: to.address, name: null, userId: to.account, source: String(from.source), timezone: null });
  const has = new Set((await permissionsForContact(pool, own.id)).map((row) => row.kind));
  let filed = 0;
  for (const { kind, state, basis, source, evidence } of held) {
    if (has.has(kind)) continue;
    await upsertPermission(pool, { contactId: own.id, kind, state, basis, source, evidence });
    filed += 1;
  }
  if (journeys.length) {
    await pool.query("UPDATE IGNORE comms_enrollments SET contact_id = ? WHERE id IN (?)", [own.id, journeys]); // module-review-ok: journeys read above by id
    await pool.query("UPDATE path_enrollments SET contact_id = ? WHERE village_id = ? AND contact_id = ? AND user_id = ?", [own.id, VILLAGE, from.contactId, to.account]); // module-review-ok: one account's paths at one contact
  }
  return filed;
}

/**
 * An address is about to leave an account: the journeys the account is on there go on at its main address, with whatever
 * holds that email back. An address the account is on no journey at changes nothing.
 */
export async function journeysToMain(pool: Pool, account: { id: string; email: string }, leaving: string, now: number = Date.now()): Promise<void> {
  const contact = await contactByEmailKey(pool, emailKeyOf(leaving));
  if (contact) await fileAtOwnAddress(pool, { contactId: contact.id, source: contact.firstSource }, { address: emailKeyOf(account.email), account: account.id }, { now, onlyOnAJourney: true });
}

/** Where a run that has not finished keeps when the first one began. */
const BEGAN = "answers-by-address-began";

export async function fileAnswersByAddress(pool: Pool, now: number = Date.now()): Promise<{ stops: number; answers: number }> {
  const read = reader(pool);
  await pool.query("INSERT IGNORE INTO app_config (config_key, value) VALUES (?, ?)", [BEGAN, JSON.stringify({ at: Math.floor(now / 1000) })]); // module-review-ok: this step's own note
  const began = Number((await read("SELECT JSON_EXTRACT(value, '$.at') AS at FROM app_config WHERE config_key = ?", [BEGAN]))[0]?.at ?? now / 1000);
  const write = (sql: string, params: unknown[]): Promise<void> => afterRaces(() => pool.query(sql, params)); // module-review-ok: the one-time pass's own writes
  const done = { stops: 0, answers: 0 };
  const seen = new Set<string>();
  /** Each pair of an address and a row once, and only when the two are different addresses. */
  const first = (kind: string, address: string, filed: string): boolean => {
    const key = JSON.stringify([kind, address, filed]);
    if (seen.has(key) || !onlyMeets(address, filed) || addressProblem(address) !== null) return false;
    seen.add(key);
    return true;
  };
  for (const { table, column, account } of KNOWN) {
    const apart = (filed: string) => meetsApart(`k.${column}`, filed);
    for (const r of await read(`SELECT k.${column} AS address, s.email_key AS filed, s.reason, s.detail, s.created_by, ${account} AS account, (SELECT JSON_UNQUOTE(JSON_EXTRACT(u.prefs, '$.notify.emailsOff')) FROM users u WHERE u.id = ${account}) AS quiet, (s.reason = 'complained' AND EXISTS (SELECT 1 FROM comms_messages cm WHERE cm.status = 'complained' AND ${sameAddressIn("cm.email_key", `k.${column}`)})) AS own FROM comms_suppressions s JOIN ${table} k ON ${apart("s.email_key")} WHERE s.village_id = ? AND UNIX_TIMESTAMP(s.created_at) <= ?`, [VILLAGE, began])) {
      const address = emailKeyOf(String(r.address));
      if (!first("stop", address, String(r.filed))) continue;
      const stop = stopFor({ reason: String(r.reason), account: r.account == null ? null : String(r.account), own: Number(r.own) === 1, quiet: r.quiet === "true", detail: r.detail == null ? null : String(r.detail) });
      if (!stop) continue;
      await upsertSuppression(pool, { emailKey: address, ...stop, createdBy: r.created_by == null ? null : String(r.created_by) });
      done.stops += 1;
    }
    for (const r of await read(`SELECT k.${column} AS address, ${account} AS account, c.id, c.email_key AS filed, c.first_source FROM comms_contacts c JOIN ${table} k ON ${apart("c.email_key")} WHERE c.village_id = ?`, [VILLAGE])) {
      const address = emailKeyOf(String(r.address));
      if (!first("answer", address, String(r.filed))) continue;
      done.answers += await fileAtOwnAddress(pool, { contactId: String(r.id), source: r.first_source }, { address, account: r.account == null ? null : String(r.account) }, { now, before: began });
    }
  }
  for (const [table, account, since] of [["users", "h.id", "COALESCE(h.email_verified_at, h.joined_at)"], ["member_emails", "h.user_id", "h.created_at"]]) {
    // What names an account at an address that only meets one of the account's is not the account's, whatever its addresses become.
    const strays = (await read(`SELECT c.id, c.email, c.user_id, ${linkedAddress("c")} FROM comms_contacts c JOIN ${table} h ON ${account} = c.user_id AND ${meetsApart("h.email", "c.email")} WHERE c.village_id = ?`, [VILLAGE])).filter((r) => linkedAccount(r) === null);
    for (const r of strays) await write("UPDATE comms_contacts SET name = CASE WHEN name = (SELECT u.name FROM users u WHERE u.id = ?) THEN NULL ELSE name END, user_id = NULL WHERE id = ? AND user_id = ?", [r.user_id, r.id, r.user_id]);
    const emails = (await read(`SELECT m.id, m.email_key, h.email FROM comms_messages m JOIN ${table} h ON ${account} = m.user_id AND ${meetsApart("h.email", "m.email_key")} WHERE m.village_id = ?`, [VILLAGE])).filter((r) => onlyMeets(r.email, r.email_key));
    if (emails.length) await write("UPDATE comms_messages SET user_id = NULL WHERE id IN (?)", [emails.map((r) => String(r.id))]);
    // The contact at an address an account holds is that account's. A yes from before it held the address goes, and a name that is not its own.
    // An answer keeps the second it was given in and a proof may be kept rounded up, so a yes given as the address was proved stays.
    const holds = `JOIN ${table} h ON ${sameAddressIn("h.email", "c.email_key")}`;
    await write(`DELETE p FROM comms_permissions p JOIN comms_contacts c ON c.id = p.contact_id ${holds} WHERE c.village_id = ? AND c.user_id <> ${account} AND p.state = 'yes' AND p.changed_at < ${since} - INTERVAL 2 SECOND`, [VILLAGE]);
    await write(`UPDATE comms_contacts c ${holds} JOIN users n ON n.id = ${account} SET c.user_id = ${account}, c.name = IF(c.name = n.name, c.name, NULL) WHERE c.village_id = ? AND c.user_id <> ${account}`, [VILLAGE]);
    // The emails written to an address since an account held it.
    await write(`UPDATE comms_messages m JOIN ${table} h ON ${sameAddressIn("h.email", "m.email_key")} SET m.user_id = ${account} WHERE m.village_id = ? AND m.user_id <> ${account} AND m.created_at >= ${since}`, [VILLAGE]);
  }
  await write("DELETE FROM app_config WHERE config_key = ?", [BEGAN]);
  return done;
}
