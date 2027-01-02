/**
 * `hypha_links.home`, `hypha_holds` and `hypha_watch` (0480), and the sums the
 * choice of a home is shown with. Nothing here posts or touches a balance.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { isTokenHome, type HeldBy, type HoldWhy, type TokenHome, type WatchFinding } from "../../shared/hyphaHomes";

type Db = Pool | PoolConnection;

const parsed = (v: unknown): any => {
  if (v == null || typeof v !== "string") return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

// ── Homes ───────────────────────────────────────────────────────────────────

export interface HomeRow {
  slug: string;
  home: TokenHome;
  state: string;
  canMove: boolean;
  /** When balances start going on by themselves (0485). Null until somebody starts it, and then they never do. */
  startsAt: Date | null;
}

const toHome = (r: RowDataPacket): HomeRow => ({
  slug: String(r.token_slug), home: homeOf(r.home), state: String(r.state), canMove: !!r.can_move, startsAt: r.home_starts_at ? new Date(r.home_starts_at) : null,
});
const HOME_COLUMNS = "token_slug, home, state, can_move, home_starts_at";

/** A value this build does not know reads as `both`, which is what the column says for every row it did not choose. */
export const homeOf = (v: unknown): TokenHome => (isTokenHome(v) ? v : "both");

export async function homeRows(db: Db): Promise<HomeRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${HOME_COLUMNS} FROM hypha_links`);
  return rows.map(toHome);
}

/** Read under the lock `linkLocked` already holds, or on its own. */
export async function homeRow(db: Db, slug: string): Promise<HomeRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${HOME_COLUMNS} FROM hypha_links WHERE token_slug = ?`, [slug]);
  // To the letter, for the reason `named` in hyphaBridge.ts gives.
  return rows[0] && String(rows[0].token_slug) === slug ? toHome(rows[0]) : null;
}

export async function setHomeRow(db: Db, slug: string, home: TokenHome, canMove: boolean, startsAt: Date | null): Promise<void> {
  await db.query("UPDATE hypha_links SET home = ?, can_move = ?, home_starts_at = ? WHERE token_slug = ?", [home, canMove ? 1 : 0, startsAt, slug]);
}

// ── Kept here ───────────────────────────────────────────────────────────────

export async function keepHere(conn: PoolConnection, userId: string, slug: string, why: HoldWhy): Promise<void> {
  await conn.query("INSERT INTO hypha_holds (user_id, token_slug, why) VALUES (?,?,?) ON DUPLICATE KEY UPDATE why = VALUES(why)", [userId, slug, why]);
}

/** True when something was being kept. */
export async function dropHold(conn: PoolConnection, userId: string, slug: string): Promise<boolean> {
  const [r] = await conn.query<ResultSetHeader>("DELETE FROM hypha_holds WHERE user_id = ? AND token_slug = ?", [userId, slug]);
  return r.affectedRows > 0;
}

export async function isKept(db: Db, userId: string, slug: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM hypha_holds WHERE user_id = ? AND token_slug = ?", [userId, slug]);
  return rows.length > 0;
}

export async function keptSlugsOf(db: Db, userId: string): Promise<Set<string>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT token_slug FROM hypha_holds WHERE user_id = ?", [userId]);
  return new Set(rows.map((r) => String(r.token_slug)));
}

export async function keptPeople(db: Db, slug: string): Promise<Array<{ userId: string; why: HoldWhy }>> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT user_id, why FROM hypha_holds WHERE token_slug = ? ORDER BY created_at, user_id", [slug]);
  return rows.map((r) => ({ userId: String(r.user_id), why: String(r.why) as HoldWhy }));
}

export async function forgetHoldsOf(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM hypha_holds WHERE user_id = ?", [userId]);
}

/** For the member's own download. */
export async function exportHoldsOf(db: Db, userId: string): Promise<unknown[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT token_slug, why, created_at FROM hypha_holds WHERE user_id = ? ORDER BY created_at", [userId]);
  return rows;
}

// ── Sending on ──────────────────────────────────────────────────────────────

/**
 * For each wallet its member has said is theirs, by the database's own clock: how long they have had it, and how many
 * seconds are left of the days fixed when it was linked.
 */
export async function linkedFor(db: Db): Promise<Array<{ userId: string; seconds: number; left: number }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT user_id, TIMESTAMPDIFF(SECOND, added_at, CURRENT_TIMESTAMP) AS s, TIMESTAMPDIFF(SECOND, CURRENT_TIMESTAMP, COALESCE(goes_from, added_at)) AS l FROM hypha_wallets WHERE active = 1 AND spoken_at IS NOT NULL",
  );
  return rows.map((r) => ({ userId: String(r.user_id), seconds: Number(r.s), left: Number(r.l) }));
}

/**
 * A wallet balances may go to by themselves: its member said it is theirs, the day fixed when it was linked has come,
 * and so has the one today's setting gives. The later of the two counts, so a setting moved afterwards hurries nothing.
 */
const MAY_GO_TO =
  "w.active = 1 AND w.spoken_at IS NOT NULL AND COALESCE(w.goes_from, w.added_at) <= CURRENT_TIMESTAMP AND w.added_at <= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ? SECOND)";

/** The same of one wallet, asked under the locks of the move that would go to it. */
export async function walletHasWaited(db: Db, walletId: string, days: number): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT 1 FROM hypha_wallets w WHERE w.id = ? AND ${MAY_GO_TO}`, [walletId, Math.round(days * 86_400)]);
  return rows.length > 0;
}

/**
 * Members holding free units of a token that lives on Hypha, with a wallet to
 * send them to and nothing in the way: a wallet they said is theirs and whose days
 * are over, no move of the token open, nothing kept here, and nobody who is
 * leaving, whose balance the leaving rules settle.
 */
export async function readyToSendOn(db: Db, slug: string, days: number, limit: number): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT w.user_id FROM hypha_wallets w JOIN token_balances b ON b.account_id = CONCAT('mem:', w.user_id) AND b.token_type = ? " +
      `WHERE ${MAY_GO_TO} ` +
      "AND b.balance > (SELECT COALESCE(SUM(l.units), 0) FROM unit_locks l WHERE l.account_id = b.account_id AND l.token_type = b.token_type AND l.released_at IS NULL) " +
      "AND NOT EXISTS (SELECT 1 FROM hypha_holds h WHERE h.user_id = w.user_id AND h.token_slug = ?) " +
      "AND NOT EXISTS (SELECT 1 FROM hypha_moves m WHERE m.user_id = w.user_id AND m.token_slug = ? AND m.state IN ('held','listed')) " +
      "AND NOT EXISTS (SELECT 1 FROM exits e WHERE e.user_id = w.user_id AND e.status IN ('open','settling')) " +
      "ORDER BY w.added_at, w.id LIMIT ?",
    [slug, Math.round(days * 86_400), slug, slug, limit],
  );
  return rows.map((r) => String(r.user_id));
}

/** The one notice a member gets about one start of one token. */
export const homeNoticeKey = (slug: string, startsAt: Date, userId: string): string => `hypha-home:${slug}:${startsAt.getTime()}:${userId}`;

export async function wasTold(db: Db, key: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM notifications WHERE dedupe_key = ?", [key]);
  return rows.length > 0;
}

/** Members holding some of a token who have not been told that it goes to Hypha. */
export async function holdersNotTold(db: Db, slug: string, startsAt: Date): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT SUBSTRING(b.account_id, 5) AS user_id FROM token_balances b WHERE b.token_type = ? AND b.balance > 0 AND b.account_id LIKE 'mem:%' " +
      "AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.dedupe_key = CONCAT(?, SUBSTRING(b.account_id, 5))) ORDER BY b.account_id",
    [slug, homeNoticeKey(slug, startsAt, "")],
  );
  return rows.map((r) => String(r.user_id));
}

/** How many lines of the ledger this account has in this token. It only ever grows. */
export async function ledgerLines(db: Db, accountId: string, slug: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM token_ledger WHERE token_type = ? AND (from_account = ? OR to_account = ?)",
    [slug, accountId, accountId],
  );
  return Number(rows[0]?.n ?? 0);
}

const by = (r: RowDataPacket | undefined, key: string): HeldBy => ({ people: Number(r?.[`${key}_n`] ?? 0), units: Number(r?.[`${key}_u`] ?? 0) });

/** Who holds a token here, split by what would happen to it if it lived on Hypha. */
export async function whoHolds(db: Db, slug: string): Promise<{ members: HeldBy; goes: HeldBy; waits: HeldBy; kept: HeldBy; elsewhere: HeldBy }> {
  const sum = (key: string, when: string) => `COALESCE(SUM(${when}), 0) AS ${key}_n, COALESCE(SUM(IF(${when}, x.balance, 0)), 0) AS ${key}_u`;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${sum("members", "x.member")}, ${sum("goes", "x.member AND NOT x.kept AND x.wallet")}, ` +
      `${sum("waits", "x.member AND NOT x.kept AND NOT x.wallet")}, ${sum("kept", "x.member AND x.kept")}, ${sum("elsewhere", "NOT x.member")} FROM (` +
      "SELECT b.balance, b.account_id LIKE 'mem:%' AS member, " +
      "EXISTS (SELECT 1 FROM hypha_wallets w WHERE w.active = 1 AND w.spoken_at IS NOT NULL AND w.user_id = SUBSTRING(b.account_id, 5)) AS wallet, " +
      "EXISTS (SELECT 1 FROM hypha_holds h WHERE h.token_slug = b.token_type AND h.user_id = SUBSTRING(b.account_id, 5)) AS kept " +
      "FROM token_balances b WHERE b.token_type = ? AND b.balance > 0 AND b.account_id <> 'sys:hypha-bridge') x",
    [slug],
  );
  const r = rows[0];
  return { members: by(r, "members"), goes: by(r, "goes"), waits: by(r, "waits"), kept: by(r, "kept"), elsewhere: by(r, "elsewhere") };
}

/** Stays whose nights are being charged in this token right now. */
export async function staysChargedIn(db: Db, slug: string): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM stays WHERE status = 'active' AND rate_snapshot_token = ?", [slug]);
  return Number(rows[0]?.n ?? 0);
}

// ── The daily look ──────────────────────────────────────────────────────────

export interface WatchRecord<Seen> {
  subject: string;
  /** What the chain said last. Null before the first look. */
  seen: Seen | null;
  /** What the village goes by: the first reading, and then whatever a person accepted. */
  accepted: Seen | null;
  findings: WatchFinding[];
  scanBlock: number;
  checkedAt: string | null;
}

const toWatch = (r: RowDataPacket): WatchRecord<any> => ({
  subject: String(r.subject),
  seen: parsed(r.seen),
  accepted: parsed(r.accepted),
  findings: Array.isArray(parsed(r.findings)) ? parsed(r.findings) : [],
  scanBlock: Number(r.scan_block),
  checkedAt: r.checked_at == null ? null : new Date(r.checked_at).toISOString(),
});

export async function watchRows(db: Db): Promise<WatchRecord<any>[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_watch ORDER BY subject DESC");
  return rows.map(toWatch);
}

export async function watchRow<Seen>(db: Db, subject: string): Promise<WatchRecord<Seen> | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM hypha_watch WHERE subject = ?", [subject]);
  return rows[0] ? toWatch(rows[0]) : null;
}

export async function saveWatch(db: Db, w: { subject: string; seen: unknown; accepted: unknown; findings: WatchFinding[]; scanBlock: number }): Promise<void> {
  await db.query(
    "INSERT INTO hypha_watch (subject, seen, accepted, findings, scan_block, checked_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP) " +
      "ON DUPLICATE KEY UPDATE seen = VALUES(seen), accepted = VALUES(accepted), findings = VALUES(findings), scan_block = VALUES(scan_block), checked_at = CURRENT_TIMESTAMP",
    [w.subject, JSON.stringify(w.seen), JSON.stringify(w.accepted), JSON.stringify(w.findings), w.scanBlock],
  );
}

/** A person looked at a stopped token and started it again: what was read last is what the village goes by now. */
export async function acceptWatch(db: Db, subject: string): Promise<void> {
  await db.query("UPDATE hypha_watch SET accepted = seen WHERE subject = ? AND seen IS NOT NULL", [subject]);
}
