/**
 * The readers and writers for the camp (drizzle/0477): the list, the votes, the codes, the schedule, offers
 * and who would come, words to the hosts, the harvest and the answers. The rules are shared/camp.ts and the
 * views are server/lib/camp.ts.
 *
 * DATES LEAVE AS TEXT. A camp day is a civil date, so every read asks for `DATE_FORMAT(col, '%Y-%m-%d')`
 * and never for a JavaScript Date, which would move it by the pool's offset.
 *
 * EVERY WRITE MOVES `camps.rev` through `bump`, called by the routes after the write, so an open page can
 * ask for one number and read the rest only when it moved.
 *
 * Raw SQL lives here and nowhere else. No cache sits above these tables.
 */
import { emailKeyOf } from "../../shared/comms/address";
import { contactFields } from "../../shared/campContact";
import { ERASED_ADDRESS, ERASED_SUBJECT } from "./commsPeople";
import { EMAIL_KEY_IS, twice } from "./exactAddress";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import {
  EMPTY_DESK_WORDS,
  EMPTY_WORDS,
  type BlockKind,
  type CampAnswer,
  type CampBlock,
  type CampDayPlan,
  type CampDecision,
  type CampDeskWords,
  type CampGroup,
  type CampPhotos,
  type CampProposal,
  type CampReply,
  type CampRide,
  type CampSleeping,
  type CampVote,
  type CampWords,
  type Day,
  type OfferKind,
  type OfferState,
} from "../../shared/camp";

type Db = Pool | PoolConnection;

export interface CampRow {
  id: string;
  title: string;
  startsOn: Day;
  endsOn: Day;
  coreFrom: Day | null;
  words: CampWords;
  desk: CampDeskWords;
  /** The secret in the camp's open link, and empty while it is closed. It stands beside the desk's words and never among them, so nothing that reads or sends those words carries it. */
  join: string;
  rev: number;
}

export interface PersonRow {
  id: string;
  campId: string;
  name: string;
  greet: string;
  role: string;
  note: string;
  group: CampGroup;
  sort: number;
  seats: number;
  email: string;
  decision: CampDecision;
  decidedBy: string | null;
  decidedAt: string | null;
  proposal: CampProposal;
  lead: string;
  invited: boolean;
  invitedBy: string | null;
  invitedAt: string | null;
  emailed: boolean;
  emailedBy: string | null;
  emailedAt: string | null;
  /** A send was started and never heard back from: it may or may not have gone. */
  emailUnsure: boolean;
  kind: boolean;
  kindBy: string | null;
  kindAt: string | null;
  invitedDays: Day[];
  reply: CampReply;
  days: Day[];
  shareName: boolean;
  sleeping: CampSleeping;
  ride: CampRide;
  rideSeats: number;
  rideFrom: string;
  withCount: number;
  withNote: string;
  food: string;
  photos: CampPhotos;
  whatsapp: string;
  forHosts: string;
  passVersion: number;
  openedAt: string | null;
  /** When the guest put the address here themselves. Null when a host did, or there is none. */
  emailAddedAt: string | null;
}

const list = (v: unknown): string[] => {
  const j = typeof v === "string" ? safe(v) : v;
  return Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : [];
};
function safe(v: string): unknown {
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}
const doc = (v: unknown): Record<string, unknown> => {
  const j = typeof v === "string" ? safe(v) : v;
  return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : {};
};
const at = (v: unknown): string | null => (v == null ? null : new Date(Number(v) * 1000).toISOString());
const str = (v: unknown): string => (v == null ? "" : String(v));
const orNull = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

async function rows(db: Db, sql: string, args: unknown[] = []): Promise<RowDataPacket[]> {
  const [r] = await db.query<RowDataPacket[]>(sql, args);
  return r;
}
async function run(db: Db, sql: string, args: unknown[] = []): Promise<number> {
  const [r] = await db.query<ResultSetHeader>(sql, args);
  return r.affectedRows;
}

// ── The camp ────────────────────────────────────────────────────────────────

/** The camp's words as they stand in the row. One saved before it had a field each for WhatsApp and email reads them out of its contact line. */
const wordsIn = (raw: unknown): CampWords => {
  const w = { ...EMPTY_WORDS, ...(doc(raw) as Partial<CampWords>) };
  return "whatsapp" in doc(raw) ? w : { ...w, ...contactFields(w.contact) };
};

const toCamp = (r: RowDataPacket): CampRow => {
  const { join, ...desk } = doc(r.desk_words);
  return {
    id: str(r.id),
    title: str(r.title),
    startsOn: str(r.starts_on),
    endsOn: str(r.ends_on),
    coreFrom: orNull(r.core_from),
    words: wordsIn(r.words),
    desk: { ...EMPTY_DESK_WORDS, ...(desk as Partial<CampDeskWords>) },
    join: typeof join === "string" ? join : "",
    rev: Number(r.rev),
  };
};

/** The open link's secret as it stands in the row, or an empty text. */
const JOIN = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(desk_words, '$.join')), '')";
/** The desk's words written whole, with the open link as the row has it: whatever a caller read or sent, only `openJoin` and `closeJoin` change it. */
const DESK_WORDS = `desk_words = JSON_SET(?, '$.join', ${JOIN})`;

/** The camp the page shows: the newest one. */
export async function currentCamp(db: Db): Promise<CampRow | null> {
  const r = await rows(
    db,
    "SELECT id, title, DATE_FORMAT(starts_on, '%Y-%m-%d') AS starts_on, DATE_FORMAT(ends_on, '%Y-%m-%d') AS ends_on, " +
      "DATE_FORMAT(core_from, '%Y-%m-%d') AS core_from, words, desk_words, rev FROM camps ORDER BY created_at DESC, id DESC LIMIT 1",
  );
  return r[0] ? toCamp(r[0]) : null;
}

export async function insertCamp(db: Db, c: { id: string; title: string; startsOn: Day; endsOn: Day; words: CampWords; desk: CampDeskWords; by: string }): Promise<void> {
  // created_at holds whole seconds and says which camp is the current one, so a new camp is always later than the last.
  const sql =
    "INSERT INTO camps (id, title, starts_on, ends_on, words, desk_words, created_by, created_at) " +
    "SELECT ?, ?, ?, ?, ?, ?, ?, GREATEST(CURRENT_TIMESTAMP, COALESCE(DATE_ADD(MAX(created_at), INTERVAL 1 SECOND), CURRENT_TIMESTAMP)) FROM camps";
  await run(db, sql, [
    c.id,
    c.title,
    c.startsOn,
    c.endsOn,
    JSON.stringify(c.words),
    JSON.stringify(c.desk),
    c.by,
  ]);
}

export async function updateCamp(db: Db, id: string, c: { title: string; startsOn: Day; endsOn: Day; coreFrom: Day | null; words: CampWords; desk: CampDeskWords }): Promise<void> {
  await run(db, `UPDATE camps SET title = ?, starts_on = ?, ends_on = ?, core_from = ?, words = ?, ${DESK_WORDS} WHERE id = ?`, [
    c.title,
    c.startsOn,
    c.endsOn,
    c.coreFrom,
    JSON.stringify(c.words),
    JSON.stringify(c.desk),
    id,
  ]);
}

export async function bump(db: Db, campId: string): Promise<void> {
  await run(db, "UPDATE camps SET rev = rev + 1 WHERE id = ?", [campId]);
}

/** Opens the camp's link with this secret, unless one is open already: two hosts who press at once share the one that came first. */
export async function openJoin(db: Db, campId: string, secret: string): Promise<void> {
  await run(db, `UPDATE camps SET desk_words = JSON_SET(desk_words, '$.join', ?) WHERE id = ? AND ${JOIN} = ''`, [secret, campId]);
}
/** Closes it. The secret is gone, so the link that carried it opens nothing again. */
export async function closeJoin(db: Db, campId: string): Promise<void> {
  await run(db, "UPDATE camps SET desk_words = JSON_SET(desk_words, '$.join', '') WHERE id = ?", [campId]);
}

// ── People ──────────────────────────────────────────────────────────────────

const PERSON =
  "id, camp_id, name, greet, role, note, grp, sort, seats, email, decision, decided_by, UNIX_TIMESTAMP(decided_at) AS decided_at, proposal, lead_name, " +
  "invited, invited_by, UNIX_TIMESTAMP(invited_at) AS invited_at, emailed, emailed_by, UNIX_TIMESTAMP(emailed_at) AS emailed_at, (email_try_at IS NOT NULL AND email_try_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 2 MINUTE)) AS email_unsure, kind_sent, kind_by, UNIX_TIMESTAMP(kind_at) AS kind_at, " +
  "invited_days, reply, days, share_name, sleeping, ride, ride_seats, ride_from, with_count, with_note, food, photos, whatsapp, for_hosts, pass_version, UNIX_TIMESTAMP(opened_at) AS opened_at, UNIX_TIMESTAMP(email_added_at) AS email_added_at";

const toPerson = (r: RowDataPacket): PersonRow => ({
  id: str(r.id),
  campId: str(r.camp_id),
  name: str(r.name),
  greet: str(r.greet),
  role: str(r.role),
  note: str(r.note),
  group: str(r.grp) as CampGroup,
  sort: Number(r.sort),
  seats: Math.max(1, Number(r.seats)),
  email: str(r.email),
  decision: str(r.decision) as CampDecision,
  decidedBy: orNull(r.decided_by),
  decidedAt: at(r.decided_at),
  proposal: str(r.proposal) as CampProposal,
  lead: str(r.lead_name),
  invited: Number(r.invited) === 1,
  invitedBy: orNull(r.invited_by),
  invitedAt: at(r.invited_at),
  emailed: Number(r.emailed) === 1,
  emailedBy: orNull(r.emailed_by),
  emailedAt: at(r.emailed_at),
  emailUnsure: Number(r.email_unsure) === 1,
  kind: Number(r.kind_sent) === 1,
  kindBy: orNull(r.kind_by),
  kindAt: at(r.kind_at),
  invitedDays: list(r.invited_days),
  reply: str(r.reply) as CampReply,
  days: list(r.days),
  shareName: Number(r.share_name) === 1,
  sleeping: str(r.sleeping) as CampSleeping,
  ride: str(r.ride) as CampRide,
  rideSeats: Number(r.ride_seats),
  rideFrom: str(r.ride_from),
  withCount: Number(r.with_count),
  withNote: str(r.with_note),
  food: str(r.food),
  photos: str(r.photos) as CampPhotos,
  whatsapp: str(r.whatsapp),
  forHosts: str(r.for_hosts),
  passVersion: Number(r.pass_version),
  openedAt: at(r.opened_at),
  emailAddedAt: at(r.email_added_at),
});

export async function peopleOf(db: Db, campId: string): Promise<PersonRow[]> {
  return (await rows(db, `SELECT ${PERSON} FROM camp_people WHERE camp_id = ? ORDER BY sort, created_at, id`, [campId])).map(toPerson);
}

/** Inside a transaction: everybody on the list as they stand at this moment, and nobody else changes one until it ends. An answer being written is waited for, and one that comes meanwhile is written after. */
export async function holdPeople(conn: Db, campId: string): Promise<PersonRow[]> {
  return (await rows(conn, `SELECT ${PERSON} FROM camp_people WHERE camp_id = ? FOR UPDATE`, [campId])).map(toPerson);
}

export async function personById(db: Db, campId: string, id: string): Promise<PersonRow | null> {
  const r = await rows(db, `SELECT ${PERSON} FROM camp_people WHERE camp_id = ? AND id = ?`, [campId, id]);
  return r[0] ? toPerson(r[0]) : null;
}

/** The database compares letters without their accents, so two different addresses can meet in one lookup. These are the ones that are truly the same. */
const exactly = (emailKey: string, found: RowDataPacket[]): PersonRow[] => found.map(toPerson).filter((p) => emailKeyOf(p.email) === emailKey);

/** Everybody on this list at one address. Two rows can share one: a family, or a slip. */
export async function peopleAt(db: Db, campId: string, emailKey: string): Promise<PersonRow[]> {
  if (!emailKey) return [];
  return exactly(emailKey, await rows(db, `SELECT ${PERSON} FROM camp_people WHERE camp_id = ? AND ${EMAIL_KEY_IS} ORDER BY sort, created_at, id`, [campId, ...twice(emailKey)]));
}

/** The columns a write may name, and how each value is stored. Anything else is a programming error, not a request. */
const COLS = {
  name: "name",
  greet: "greet",
  role: "role",
  note: "note",
  group: "grp",
  sort: "sort",
  seats: "seats",
  email: "email",
  emailKey: "email_key",
  emailAddedAt: "email_added_at",
  decision: "decision",
  decidedBy: "decided_by",
  decidedAt: "decided_at",
  proposal: "proposal",
  lead: "lead_name",
  invited: "invited",
  invitedBy: "invited_by",
  invitedAt: "invited_at",
  emailed: "emailed",
  emailedBy: "emailed_by",
  emailedAt: "emailed_at",
  emailTryAt: "email_try_at",
  kind: "kind_sent",
  kindBy: "kind_by",
  kindAt: "kind_at",
  invitedDays: "invited_days",
  reply: "reply",
  days: "days",
  shareName: "share_name",
  sleeping: "sleeping",
  ride: "ride",
  rideSeats: "ride_seats",
  rideFrom: "ride_from",
  withCount: "with_count",
  withNote: "with_note",
  food: "food",
  photos: "photos",
  whatsapp: "whatsapp",
  forHosts: "for_hosts",
} as const;
export type PersonPatch = Partial<Record<keyof typeof COLS, unknown>>;

const JSON_COLS: ReadonlySet<string> = new Set(["invitedDays", "days"]);
/** Stamped by the database's own clock when a write says true, and cleared when it says false. */
const STAMPS: ReadonlySet<string> = new Set(["decidedAt", "invitedAt", "emailedAt", "emailTryAt", "kindAt", "emailAddedAt"]);

function parts(patch: PersonPatch): { cols: string[]; marks: string[]; args: unknown[] } {
  const cols: string[] = [];
  const marks: string[] = [];
  const args: unknown[] = [];
  for (const k of Object.keys(COLS) as (keyof typeof COLS)[]) {
    if (!(k in patch)) continue;
    const v = patch[k];
    cols.push(`\`${COLS[k]}\``);
    if (STAMPS.has(k)) {
      marks.push(v ? "CURRENT_TIMESTAMP" : "NULL");
      continue;
    }
    marks.push("?");
    args.push(JSON_COLS.has(k) ? JSON.stringify(v ?? []) : typeof v === "boolean" ? (v ? 1 : 0) : (v ?? null));
  }
  return { cols, marks, args };
}

export async function insertPerson(db: Db, campId: string, id: string, patch: PersonPatch): Promise<void> {
  const p = parts(patch);
  await run(db, `INSERT INTO camp_people (id, camp_id${p.cols.map((c) => `, ${c}`).join("")}) VALUES (?, ?${p.marks.map((m) => `, ${m}`).join("")})`, [id, campId, ...p.args]);
}

export async function updatePerson(db: Db, campId: string, id: string, patch: PersonPatch): Promise<boolean> {
  const p = parts(patch);
  if (p.cols.length === 0) return true;
  await run(db, `UPDATE camp_people SET ${p.cols.map((c, i) => `${c} = ${p.marks[i]}`).join(", ")} WHERE camp_id = ? AND id = ?`, [...p.args, campId, id]);
  return true;
}

/** The address a guest proved is theirs, on a row that has none and whose link still stands. False when either changed meanwhile. */
export async function addOwnAddress(db: Db, p: Pick<PersonRow, "id" | "campId" | "passVersion">, email: string): Promise<boolean> {
  return (await run(db, "UPDATE camp_people SET email = ?, email_key = ?, email_added_at = CURRENT_TIMESTAMP WHERE camp_id = ? AND id = ? AND pass_version = ? AND COALESCE(email, '') = ''", [email, emailKeyOf(email), p.campId, p.id, p.passVersion])) > 0;
}

export async function markOpened(db: Db, id: string): Promise<void> {
  await run(db, "UPDATE camp_people SET opened_at = CURRENT_TIMESTAMP WHERE id = ? AND opened_at IS NULL", [id]);
}

/** Codes sent to somebody and not used. One by one and by id, as a guest's own press takes theirs: found by person in one statement, the two locked each other out. */
async function dropCodes(db: Db, personId: string): Promise<void> {
  for (const r of await rows(db, "SELECT id FROM camp_codes WHERE person_id = ?", [personId])) await run(db, "DELETE FROM camp_codes WHERE id = ?", [r.id]);
}

/** Every link and every device let in under the old one stops working. */
export async function newPass(db: Db, campId: string, id: string): Promise<void> {
  await run(db, "UPDATE camp_people SET pass_version = pass_version + 1 WHERE camp_id = ? AND id = ?", [campId, id]);
  // A code already in somebody's inbox would otherwise still let them in, under the new version.
  await dropCodes(db, id);
}

/** A person leaves the list, and what they wrote stays with no name on it. */
export async function deletePerson(db: Db, campId: string, id: string): Promise<boolean> {
  await unlinkWords(db, id);
  await run(db, "DELETE FROM camp_votes WHERE person_id = ?", [id]);
  await dropCodes(db, id);
  return (await run(db, "DELETE FROM camp_people WHERE camp_id = ? AND id = ?", [campId, id])) > 0;
}

/** What a person offered, said and wrote down stays for the camp, with nobody's name on it. */
export async function unlinkWords(db: Db, personId: string): Promise<void> {
  await run(db, "DELETE FROM camp_interest WHERE person_id = ?", [personId]);
  await run(db, "UPDATE camp_offers SET person_id = NULL WHERE person_id = ?", [personId]);
  await run(db, "UPDATE camp_harvest SET person_id = NULL WHERE person_id = ?", [personId]);
  await run(db, "DELETE FROM camp_feedback WHERE person_id = ? AND open_to_all = 0", [personId]);
  await run(db, "UPDATE camp_feedback SET person_id = NULL WHERE person_id = ?", [personId]);
}

const FORGET = "ride = '', ride_seats = 0, ride_from = '', with_count = 0, with_note = '', food = '', sleeping = '', whatsapp = '', for_hosts = NULL";

/** The practical answers one guest gave, cleared at their word. */
export async function clearPractical(db: Db, campId: string, id: string): Promise<void> {
  await run(db, `UPDATE camp_people SET ${FORGET}, photos = '', share_name = 0 WHERE camp_id = ? AND id = ?`, [campId, id]);
}

/** Camps whose last day is `days` behind us and whose practical answers are still kept. */
export async function campsToTidy(db: Db, days: number): Promise<string[]> {
  // A guest's page still opens after the camp, so an answer written after the first clearing is found and cleared too.
  const told = "ride <> '' OR ride_seats > 0 OR ride_from <> '' OR with_count > 0 OR with_note <> '' OR food <> '' OR sleeping <> '' OR whatsapp <> '' OR COALESCE(for_hosts, '') <> ''";
  return (await rows(db, `SELECT id FROM camps WHERE ends_on < DATE_SUB(CURRENT_DATE, INTERVAL ? DAY) AND (tidied_at IS NULL OR EXISTS (SELECT 1 FROM camp_people p WHERE p.camp_id = camps.id AND (${told})))`, [days])).map((r) => str(r.id));
}
export async function tidyCamp(db: Db, id: string): Promise<number> {
  const n = await run(db, `UPDATE camp_people SET ${FORGET} WHERE camp_id = ?`, [id]);
  await run(db, "DELETE FROM camp_codes WHERE person_id IN (SELECT id FROM camp_people WHERE camp_id = ?)", [id]);
  await run(db, "UPDATE camps SET tidied_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
  return n;
}

/** Camps whose last day is `days` behind us and that still hold a guest, a vote or a word written to the hosts only. */
export async function campsToClear(db: Db, days: number): Promise<string[]> {
  return (
    await rows(
      db,
      "SELECT id FROM camps WHERE ends_on < DATE_SUB(CURRENT_DATE, INTERVAL ? DAY) AND (EXISTS (SELECT 1 FROM camp_people p WHERE p.camp_id = camps.id) OR EXISTS (SELECT 1 FROM camp_votes v WHERE v.camp_id = camps.id) OR EXISTS (SELECT 1 FROM camp_feedback f WHERE f.camp_id = camps.id AND f.open_to_all = 0) " +
        "OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(words, '$.contact')), '') <> '' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(words, '$.whatsapp')), '') <> '' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(words, '$.email')), '') <> '' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(desk_words, '$.replyTo')), '') <> '' OR COALESCE(JSON_LENGTH(JSON_EXTRACT(desk_words, '$.leads')), 0) > 0 " +
        `OR ${JOIN} <> '')`,
      [days],
    )
  ).map((r) => str(r.id));
}

/** What can outlast the people of a cleared camp: a vote written while its person was being removed, and words to the hosts only. */
export async function clearLeftovers(db: Db, id: string): Promise<void> {
  await run(db, "DELETE FROM camp_votes WHERE camp_id = ?", [id]);
  await run(db, "DELETE FROM camp_feedback WHERE camp_id = ? AND open_to_all = 0", [id]);
}

/** Codes long past their minutes. Each is a hash and opens nothing; it need not be kept. */
export async function dropSpentCodes(db: Db): Promise<void> {
  await run(db, "DELETE FROM camp_codes WHERE expires_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 DAY)");
}

const setWords = (db: Db, id: string, words: CampWords, desk: CampDeskWords) => run(db, `UPDATE camps SET words = ?, ${DESK_WORDS} WHERE id = ?`, [JSON.stringify(words), JSON.stringify(desk), id]);

/** The hosts' own details go with the guest list: where replies went, who reached out, who to call, and the open link. */
export async function clearHostDetails(db: Db, id: string): Promise<void> {
  await closeJoin(db, id);
  const r = (await rows(db, "SELECT words, desk_words FROM camps WHERE id = ?", [id]))[0];
  if (r) await setWords(db, id, { ...wordsIn(r.words), contact: "", whatsapp: "", email: "" }, { ...EMPTY_DESK_WORDS, ...(doc(r.desk_words) as Partial<CampDeskWords>), replyTo: "", leads: [] });
}

/** Somebody who leaves the village stops getting guests' replies, on every camp that sent them there. */
export async function forgetReplyAddress(db: Db, emailKey: string): Promise<void> {
  for (const r of await rows(db, "SELECT id, words, desk_words FROM camps")) {
    const desk = { ...EMPTY_DESK_WORDS, ...(doc(r.desk_words) as Partial<CampDeskWords>) };
    if (!desk.replyTo || emailKeyOf(desk.replyTo) !== emailKey) continue;
    await setWords(db, str(r.id), wordsIn(r.words), { ...desk, replyTo: "" });
    await bump(db, str(r.id));
  }
}

/**
 * One at a time in a village: the look for a camp that stands and the writing of a new one (or for an address, and the
 * writing of it) happen under one lock, on the one connection that holds it, so nobody waiting can keep the holder from
 * finishing. Null when the wait ran out.
 */
export async function alone<T>(pool: Pool, what: "start" | "address" | "words", work: (db: Db) => Promise<T>): Promise<T | null> {
  const conn = await pool.getConnection();
  const name = `LEFT(CONCAT('camp-${what}:', COALESCE(DATABASE(), '')), 64)`;
  try {
    const got = await rows(conn, `SELECT GET_LOCK(${name}, 2) AS got`);
    if (Number(got[0]?.got) !== 1) return null;
    try {
      return await work(conn);
    } finally {
      await conn.query(`SELECT RELEASE_LOCK(${name})`);
    }
  } finally {
    conn.release();
  }
}

/** Inside a transaction: nobody else changes the camp's words, its days, its times or its answers until it ends. What is read next is what stands. */
export async function holdWords(conn: Db, campId: string): Promise<void> {
  await rows(conn, "SELECT id FROM camps WHERE id = ? FOR UPDATE", [campId]);
  for (const table of ["camp_days", "camp_blocks", "camp_answers"]) await rows(conn, `SELECT camp_id FROM ${table} WHERE camp_id = ? FOR UPDATE`, [campId]);
}

// ── Votes ───────────────────────────────────────────────────────────────────

export async function votesOf(db: Db, campId: string): Promise<{ personId: string; voterId: string; vote: CampVote }[]> {
  return (await rows(db, "SELECT person_id, voter_id, vote FROM camp_votes WHERE camp_id = ?", [campId])).map((r) => ({ personId: str(r.person_id), voterId: str(r.voter_id), vote: str(r.vote) as CampVote }));
}
export async function setVote(db: Db, campId: string, personId: string, voterId: string, vote: CampVote | ""): Promise<void> {
  if (!vote) await run(db, "DELETE FROM camp_votes WHERE person_id = ? AND voter_id = ?", [personId, voterId]);
  else await run(db, "INSERT INTO camp_votes (person_id, voter_id, camp_id, vote) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE vote = VALUES(vote)", [personId, voterId, campId, vote]);
}

// ── Codes ───────────────────────────────────────────────────────────────────

export async function insertCode(db: Db, c: { id: string; personId: string; hash: string; minutes: number }): Promise<void> {
  await run(db, "INSERT INTO camp_codes (id, person_id, code_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE))", [c.id, c.personId, c.hash, c.minutes]);
}
export interface CodeRow {
  personId: string;
  hash: string;
  tries: number;
  live: boolean;
}
export async function codeById(db: Db, id: string): Promise<CodeRow | null> {
  const r = await rows(db, "SELECT person_id, code_hash, tries, (expires_at > CURRENT_TIMESTAMP) AS live FROM camp_codes WHERE id = ?", [id]);
  return r[0] ? { personId: str(r[0].person_id), hash: str(r[0].code_hash), tries: Number(r[0].tries), live: Number(r[0].live) === 1 } : null;
}
/** One try, counted before it is judged and only while tries are left, so a burst cannot buy extra guesses. */
export async function spendTry(db: Db, id: string, max: number): Promise<boolean> {
  return (await run(db, "UPDATE camp_codes SET tries = tries + 1 WHERE id = ? AND tries < ?", [id, max])) === 1;
}
/** The code is used: true for the one caller who took it. */
export async function takeCode(db: Db, id: string): Promise<boolean> {
  return (await run(db, "DELETE FROM camp_codes WHERE id = ?", [id])) === 1;
}

// ── Days, blocks and answers ────────────────────────────────────────────────

export async function dayPlans(db: Db, campId: string): Promise<CampDayPlan[]> {
  return (await rows(db, "SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, text, text_es FROM camp_days WHERE camp_id = ? ORDER BY day", [campId])).map((r) => ({ day: str(r.day), text: str(r.text), textEs: str(r.text_es) }));
}
export async function setDayPlan(db: Db, campId: string, p: CampDayPlan): Promise<void> {
  await run(db, "INSERT INTO camp_days (camp_id, day, text, text_es) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE text = VALUES(text), text_es = VALUES(text_es)", [campId, p.day, p.text, p.textEs]);
}

const toBlock = (r: RowDataPacket): CampBlock => ({
  id: str(r.id),
  day: str(r.day),
  start: Number(r.start_min),
  end: Number(r.end_min),
  title: str(r.title),
  titleEs: str(r.title_es),
  text: str(r.text),
  textEs: str(r.text_es),
  place: str(r.place),
  kind: str(r.kind) as BlockKind,
  offerId: orNull(r.offer_id),
});
const BLOCK = "id, DATE_FORMAT(day, '%Y-%m-%d') AS day, start_min, end_min, title, title_es, text, text_es, place, kind, offer_id";
export async function blocksOf(db: Db, campId: string): Promise<CampBlock[]> {
  return (await rows(db, `SELECT ${BLOCK} FROM camp_blocks WHERE camp_id = ? ORDER BY camp_blocks.day, start_min, end_min, id`, [campId])).map(toBlock);
}
export async function saveBlock(db: Db, campId: string, b: CampBlock): Promise<void> {
  await run(
    db,
    "INSERT INTO camp_blocks (id, camp_id, day, start_min, end_min, title, title_es, text, text_es, place, kind, offer_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON DUPLICATE KEY UPDATE day = VALUES(day), start_min = VALUES(start_min), end_min = VALUES(end_min), title = VALUES(title), title_es = VALUES(title_es), text = VALUES(text), text_es = VALUES(text_es), place = VALUES(place), kind = VALUES(kind), offer_id = VALUES(offer_id)",
    [b.id, campId, b.day, b.start, b.end, b.title, b.titleEs, b.text, b.textEs, b.place, b.kind, b.offerId],
  );
}
/** A time that stands, changed. False when it went meanwhile: a change never brings one back. */
export async function changeBlock(db: Db, campId: string, b: CampBlock): Promise<boolean> {
  return (
    (await run(
      db,
      "UPDATE camp_blocks SET day = ?, start_min = ?, end_min = ?, title = ?, title_es = ?, text = ?, text_es = ?, place = ?, kind = ? WHERE camp_id = ? AND id = ?",
      [b.day, b.start, b.end, b.title, b.titleEs, b.text, b.textEs, b.place, b.kind, campId, b.id],
    )) > 0
  );
}
/** An offer placed in a time, while that time stands and is open. */
export async function placeOffer(db: Db, campId: string, blockId: string, offerId: string): Promise<boolean> {
  return (await run(db, "UPDATE camp_blocks SET offer_id = ? WHERE camp_id = ? AND id = ? AND kind = 'open'", [offerId, campId, blockId])) > 0;
}
export async function deleteBlock(db: Db, campId: string, id: string): Promise<boolean> {
  await run(db, "UPDATE camp_offers SET for_block = NULL WHERE camp_id = ? AND for_block = ?", [campId, id]);
  return (await run(db, "DELETE FROM camp_blocks WHERE camp_id = ? AND id = ?", [campId, id])) > 0;
}

export async function answersOf(db: Db, campId: string): Promise<CampAnswer[]> {
  return (await rows(db, "SELECT id, text, text_es, answer, answer_es, shown, sort FROM camp_answers WHERE camp_id = ? ORDER BY sort, id", [campId])).map((r) => ({
    id: str(r.id),
    text: str(r.text),
    textEs: str(r.text_es),
    answer: str(r.answer),
    answerEs: str(r.answer_es),
    shown: Number(r.shown) === 1,
    sort: Number(r.sort),
  }));
}
export async function saveAnswer(db: Db, campId: string, a: CampAnswer): Promise<void> {
  await run(
    db,
    "INSERT INTO camp_answers (id, camp_id, text, text_es, answer, answer_es, shown, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON DUPLICATE KEY UPDATE text = VALUES(text), text_es = VALUES(text_es), answer = VALUES(answer), answer_es = VALUES(answer_es), shown = VALUES(shown), sort = VALUES(sort)",
    [a.id, campId, a.text, a.textEs, a.answer, a.answerEs, a.shown ? 1 : 0, a.sort],
  );
}
export async function deleteAnswer(db: Db, campId: string, id: string): Promise<boolean> {
  return (await run(db, "DELETE FROM camp_answers WHERE camp_id = ? AND id = ?", [campId, id])) > 0;
}

// ── Offers, asks and who would come ─────────────────────────────────────────

/** An offer goes for good, with who would come to it. What had been joined with it goes back on the board. */
export async function deleteOffer(db: Db, campId: string, id: string): Promise<void> {
  await unplaceOffer(db, campId, id);
  await run(db, "UPDATE camp_offers SET state = 'open', merged_into = NULL WHERE camp_id = ? AND merged_into = ?", [campId, id]);
  await run(db, "DELETE FROM camp_interest WHERE offer_id = ?", [id]);
  await run(db, "DELETE FROM camp_offers WHERE camp_id = ? AND id = ?", [campId, id]);
}
export interface OfferRow {
  id: string;
  personId: string | null;
  kind: OfferKind;
  title: string;
  text: string;
  minutes: number;
  needs: string;
  forBlock: string | null;
  state: OfferState;
  mergedInto: string | null;
  createdAt: string;
}
const toOffer = (r: RowDataPacket): OfferRow => ({
  id: str(r.id),
  personId: orNull(r.person_id),
  kind: str(r.kind) as OfferKind,
  title: str(r.title),
  text: str(r.text),
  minutes: Number(r.minutes),
  needs: str(r.needs),
  forBlock: orNull(r.for_block),
  state: str(r.state) as OfferState,
  mergedInto: orNull(r.merged_into),
  createdAt: at(r.created_at) ?? "",
});
const OFFER = "id, person_id, kind, title, text, minutes, needs, for_block, state, merged_into, UNIX_TIMESTAMP(created_at) AS created_at";
export async function offersOf(db: Db, campId: string): Promise<OfferRow[]> {
  return (await rows(db, `SELECT ${OFFER} FROM camp_offers WHERE camp_id = ? ORDER BY camp_offers.created_at, id`, [campId])).map(toOffer);
}
export async function offerById(db: Db, campId: string, id: string): Promise<OfferRow | null> {
  const r = await rows(db, `SELECT ${OFFER} FROM camp_offers WHERE camp_id = ? AND id = ?`, [campId, id]);
  return r[0] ? toOffer(r[0]) : null;
}
export async function insertOffer(db: Db, campId: string, o: Omit<OfferRow, "createdAt" | "state" | "mergedInto">): Promise<void> {
  await run(db, "INSERT INTO camp_offers (id, camp_id, person_id, kind, title, text, minutes, needs, for_block) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [
    o.id,
    campId,
    o.personId,
    o.kind,
    o.title,
    o.text,
    o.minutes,
    o.needs,
    o.forBlock,
  ]);
}
export async function updateOffer(db: Db, campId: string, o: Pick<OfferRow, "id" | "title" | "text" | "minutes" | "needs" | "forBlock">): Promise<void> {
  await run(db, "UPDATE camp_offers SET title = ?, text = ?, minutes = ?, needs = ?, for_block = ? WHERE camp_id = ? AND id = ?", [o.title, o.text, o.minutes, o.needs, o.forBlock, campId, o.id]);
}
export async function setOfferState(db: Db, campId: string, id: string, state: OfferState, mergedInto: string | null = null): Promise<void> {
  await run(db, "UPDATE camp_offers SET state = ?, merged_into = ? WHERE camp_id = ? AND id = ?", [state, mergedInto, campId, id]);
}
/** The blocks holding this offer let go of it, all but the one it was just placed in. */
export async function unplaceOffer(db: Db, campId: string, offerId: string, but = ""): Promise<void> {
  await run(db, "UPDATE camp_blocks SET offer_id = NULL WHERE camp_id = ? AND offer_id = ? AND id <> ?", [campId, offerId, but]);
}

export async function interestOf(db: Db, campId: string): Promise<{ offerId: string; personId: string }[]> {
  return (await rows(db, "SELECT i.offer_id, i.person_id FROM camp_interest i JOIN camp_offers o ON o.id = i.offer_id WHERE o.camp_id = ?", [campId])).map((r) => ({ offerId: str(r.offer_id), personId: str(r.person_id) }));
}
export async function setInterest(db: Db, offerId: string, personId: string, on: boolean): Promise<void> {
  if (on) await run(db, "INSERT IGNORE INTO camp_interest (offer_id, person_id) VALUES (?, ?)", [offerId, personId]);
  else await run(db, "DELETE FROM camp_interest WHERE offer_id = ? AND person_id = ?", [offerId, personId]);
}
/** The people who would come to one offer would come to the one it joins. */
export async function moveInterest(db: Db, from: string, to: string): Promise<void> {
  await run(db, "INSERT IGNORE INTO camp_interest (offer_id, person_id) SELECT ?, person_id FROM camp_interest WHERE offer_id = ?", [to, from]);
}

// ── Words to the hosts, and the harvest ─────────────────────────────────────

export interface FeedbackRow {
  id: string;
  personId: string | null;
  about: string;
  text: string;
  open: boolean;
  answer: string;
  createdAt: string;
}
export async function feedbackOf(db: Db, campId: string): Promise<FeedbackRow[]> {
  return (await rows(db, "SELECT id, person_id, about, text, open_to_all, answer, UNIX_TIMESTAMP(created_at) AS created_at FROM camp_feedback WHERE camp_id = ? ORDER BY camp_feedback.created_at DESC, id", [campId])).map((r) => ({
    id: str(r.id),
    personId: orNull(r.person_id),
    about: str(r.about),
    text: str(r.text),
    open: Number(r.open_to_all) === 1,
    answer: str(r.answer),
    createdAt: at(r.created_at) ?? "",
  }));
}
/** Words about a time are written while it stands: the row is held as it is read, so one going in this moment is waited for. */
const WHILE_IT_STANDS = "FROM camp_blocks WHERE camp_id = ? AND id = ? LOCK IN SHARE MODE";
/** About a time that went meanwhile, they are about the camp. */
export async function insertFeedback(db: Db, campId: string, f: Omit<FeedbackRow, "answer" | "createdAt">): Promise<void> {
  const [cols, words] = ["INSERT INTO camp_feedback (id, camp_id, person_id, about, text, open_to_all)", [f.id, campId, f.personId, f.about, f.text, f.open ? 1 : 0]];
  if (f.about !== "camp" && (await run(db, `${cols} SELECT ?, ?, ?, ?, ?, ? ${WHILE_IT_STANDS}`, [...words, campId, f.about])) > 0) return;
  await run(db, `${cols} VALUES (?, ?, ?, ?, ?, ?)`, words.with(3, "camp"));
}
export async function answerFeedback(db: Db, campId: string, id: string, answer: string, by: string): Promise<boolean> {
  return (await run(db, "UPDATE camp_feedback SET answer = ?, answered_by = ? WHERE camp_id = ? AND id = ?", [answer || null, by, campId, id])) > 0;
}
export async function deleteFeedback(db: Db, campId: string, id: string, personId: string | null): Promise<boolean> {
  return personId
    ? (await run(db, "DELETE FROM camp_feedback WHERE camp_id = ? AND id = ? AND person_id = ?", [campId, id, personId])) > 0
    : (await run(db, "DELETE FROM camp_feedback WHERE camp_id = ? AND id = ?", [campId, id])) > 0;
}

export interface HarvestRow {
  id: string;
  blockId: string;
  personId: string | null;
  learned: string;
  needed: string;
  carried: string;
  createdAt: string;
}
export async function harvestOf(db: Db, campId: string): Promise<HarvestRow[]> {
  return (await rows(db, "SELECT id, block_id, person_id, learned, needed, carried, UNIX_TIMESTAMP(created_at) AS created_at FROM camp_harvest WHERE camp_id = ? ORDER BY camp_harvest.created_at, id", [campId])).map((r) => ({
    id: str(r.id),
    blockId: str(r.block_id),
    personId: orNull(r.person_id),
    learned: str(r.learned),
    needed: str(r.needed),
    carried: str(r.carried),
    createdAt: at(r.created_at) ?? "",
  }));
}
/** False when the time went meanwhile, and nothing is kept: words under a time that is gone stand on no page. */
export async function insertHarvest(db: Db, campId: string, h: Omit<HarvestRow, "createdAt">): Promise<boolean> {
  const words = [h.id, campId, h.blockId, h.personId, h.learned, h.needed, h.carried];
  return (await run(db, `INSERT INTO camp_harvest (id, camp_id, block_id, person_id, learned, needed, carried) SELECT ?, ?, ?, ?, ?, ?, ? ${WHILE_IT_STANDS}`, [...words, campId, h.blockId])) > 0;
}
export async function deleteHarvest(db: Db, campId: string, id: string, personId: string | null): Promise<boolean> {
  return personId
    ? (await run(db, "DELETE FROM camp_harvest WHERE camp_id = ? AND id = ? AND person_id = ?", [campId, id, personId])) > 0
    : (await run(db, "DELETE FROM camp_harvest WHERE camp_id = ? AND id = ?", [campId, id])) > 0;
}

// ── Leaving ─────────────────────────────────────────────────────────────────

/**
 * Takes the right to send one person their invitation, before it is sent, so two presses at once send one email. Nothing says
 * it was sent until `emailed` is written after the mail door answered: a server that stops in between leaves `email_try_at`
 * standing, which the desk reads as "not known" (`emailUnsure`). `again` is a second send, never within half a minute of the
 * last. A first send is only ever for somebody no send was started for: after one in doubt, it takes `again`. False when
 * somebody else just took it, or when it was sent or started and `again` was not asked.
 */
export async function claimInvitation(db: Db, campId: string, id: string, again: boolean): Promise<boolean> {
  const rested = (col: string) => `(${col} IS NULL OR ${col} < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 30 SECOND))`;
  return (await run(db, `UPDATE camp_people SET email_try_at = CURRENT_TIMESTAMP WHERE camp_id = ? AND id = ? AND ${again ? `${rested("email_try_at")} AND (emailed = 0 OR ${rested("emailed_at")})` : "email_try_at IS NULL AND emailed = 0"}`, [campId, id])) === 1;
}

/** Every row invited at this address, in any camp. */
export async function rowsAt(db: Db, emailKey: string): Promise<PersonRow[]> {
  return exactly(emailKey, await rows(db, `SELECT ${PERSON} FROM camp_people WHERE ${EMAIL_KEY_IS}`, twice(emailKey)));
}

/** A member's own marks on other people's rows: their votes go, and their name comes off what they decided or sent. */
export async function forgetStaff(db: Db, userId: string): Promise<void> {
  await run(db, "DELETE FROM camp_votes WHERE voter_id = ?", [userId]);
  await run(db, "UPDATE camp_people SET decided_by = NULL WHERE decided_by = ?", [userId]);
  await run(db, "UPDATE camp_people SET invited_by = NULL WHERE invited_by = ?", [userId]);
  await run(db, "UPDATE camp_people SET emailed_by = NULL WHERE emailed_by = ?", [userId]);
  await run(db, "UPDATE camp_people SET kind_by = NULL WHERE kind_by = ?", [userId]);
  await run(db, "UPDATE camp_feedback SET answered_by = NULL WHERE answered_by = ?", [userId]);
  await run(db, "UPDATE camps SET created_by = NULL WHERE created_by = ?", [userId]);
}

/** What one person offered, said and wrote down, for their own export. */
export async function wordsOf(db: Db, personId: string): Promise<{ offers: string[]; feedback: string[]; harvest: string[] }> {
  const offers = (await rows(db, "SELECT title, text FROM camp_offers WHERE person_id = ?", [personId])).map((r) => [str(r.title), str(r.text)].filter(Boolean).join(": "));
  const feedback = (await rows(db, "SELECT text FROM camp_feedback WHERE person_id = ?", [personId])).map((r) => str(r.text));
  const harvest = (await rows(db, "SELECT learned, needed, carried FROM camp_harvest WHERE person_id = ?", [personId])).map((r) => [str(r.learned), str(r.needed), str(r.carried)].filter(Boolean).join(" / "));
  return { offers, feedback, harvest };
}

// ── The village's record of the camp's emails ───────────────────────────────

/** The emails this module sends, by the `origin` each is recorded under. */
const CAMP_ORIGINS = ["camp.code", "camp.invite"];
const VILLAGE = "local";

/** The camp's emails to one address keep their row, which counts what was sent, and lose who it was and what it said. */
export async function blankCampMail(db: Db, emailKey: string): Promise<void> {
  const ids = (await rows(db, `SELECT id FROM comms_messages WHERE village_id = ? AND ${EMAIL_KEY_IS} AND origin IN (?)`, [VILLAGE, ...twice(emailKey), CAMP_ORIGINS])).map((r) => str(r.id));
  if (ids.length === 0) return;
  const sent = (await rows(db, "SELECT provider_message_id FROM comms_messages WHERE id IN (?) AND provider_message_id IS NOT NULL", [ids])).map((r) => str(r.provider_message_id));
  await run(db, "DELETE FROM comms_provider_events WHERE message_id IN (?)", [ids]);
  if (sent.length > 0) await run(db, "DELETE FROM comms_provider_events WHERE provider_message_id IN (?)", [sent]);
  await run(db, "UPDATE comms_messages SET to_email = ?, email_key = ?, subject = ?, contact_id = NULL, reply_to = NULL, updated_at = CURRENT_TIMESTAMP WHERE id IN (?)", [ERASED_ADDRESS, ERASED_ADDRESS, ERASED_SUBJECT, ids]);
}

/** The addresses a camp's code went to some days ago. The caller lets go of those nobody has (`forgetMailTo` in server/lib/camp.ts looks, letter by letter). */
export async function codedAddresses(db: Db, days: number): Promise<string[]> {
  const sql = "SELECT email_key FROM comms_messages WHERE village_id = ? AND origin = 'camp.code' AND email_key <> ? AND created_at < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ? DAY)";
  return Array.from(new Set((await rows(db, sql, [VILLAGE, ERASED_ADDRESS, days])).map((r) => str(r.email_key))));
}

/** An address-book entry the camp made, when nothing else holds on to it: no account, no other email, no choice about email, no letter, journey or gathering. */
export async function dropCampContact(db: Db, emailKey: string): Promise<void> {
  const mine = (await rows(db, `SELECT id FROM comms_contacts WHERE village_id = ? AND ${EMAIL_KEY_IS} AND user_id IS NULL AND first_source IN (?)`, [VILLAGE, ...twice(emailKey), CAMP_ORIGINS])).map((r) => str(r.id));
  for (const id of mine) {
    const held = await rows(
      db,
      "SELECT 1 FROM comms_messages WHERE contact_id = ? UNION ALL SELECT 1 FROM comms_permissions WHERE contact_id = ? UNION ALL SELECT 1 FROM comms_enrollments WHERE contact_id = ? " +
        "UNION ALL SELECT 1 FROM comms_letter_recipients WHERE contact_id = ? UNION ALL SELECT 1 FROM path_enrollments WHERE contact_id = ? UNION ALL SELECT 1 FROM event_guest_requests WHERE contact_id = ? " +
        `UNION ALL SELECT 1 FROM comms_suppressions WHERE village_id = ? AND ${EMAIL_KEY_IS} LIMIT 1`,
      [id, id, id, id, id, id, VILLAGE, ...twice(emailKey)],
    );
    if (held.length === 0) await run(db, "DELETE FROM comms_contacts WHERE id = ?", [id]);
  }
}
