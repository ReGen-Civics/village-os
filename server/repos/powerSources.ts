/**
 * `person_titles` and `power_grants` (0446_titles_and_direct_grants): the reads.
 *
 * A power reaches a person through a title's grant or a direct grant here, and
 * `server/lib/powerSources.ts` decides which rows count (docs/POWER_SOURCES.md
 * 2.3). Read live on every call, never cached, for the reason
 * `server/lib/capabilityHolding.ts` gives for its own table: a permission that
 * depends on which process answered is not a permission.
 *
 * WHAT "LIVE" MEANS HERE, and the rest is the lib's. A grant that has ended
 * (`ended_at`) is gone, and a title's grant goes with its title: when the title
 * is taken away every power it brought ends at once, even if a writer failed to
 * end the grant rows one by one. A grant's own end date (`ends_at`) is decided
 * on read by the lib, the way a role holding's term is (`holdingHasLapsed`), so
 * a lapse needs no write to take effect.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

/** One live grant, with its title's name when it comes with one. */
export interface GrantRow {
  id: string;
  userId: string;
  capability: string;
  sourceKind: "title" | "direct";
  titleId: string | null;
  /** The title's own word (`steward`), for a title's grant. */
  title: string | null;
  startsAt: string | null;
  endsAt: string | null;
  givenBy: string | null;
  givenByBallotId: string | null;
}

const iso = (v: unknown): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const LIVE =
  "SELECT g.id, g.user_id, g.capability, g.source_kind, g.title_id, t.title, g.starts_at, g.ends_at, g.given_by, g.given_by_ballot_id " +
  "FROM power_grants g LEFT JOIN person_titles t ON t.id = g.title_id " +
  "WHERE g.ended_at IS NULL AND (g.title_id IS NULL OR (t.id IS NOT NULL AND t.ended_at IS NULL))";

function rowOf(r: RowDataPacket): GrantRow {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    capability: String(r.capability),
    sourceKind: String(r.source_kind) === "title" ? "title" : "direct",
    titleId: r.title_id == null ? null : String(r.title_id),
    title: r.title == null ? null : String(r.title),
    startsAt: iso(r.starts_at),
    endsAt: iso(r.ends_at),
    givenBy: r.given_by == null ? null : String(r.given_by),
    givenByBallotId: r.given_by_ballot_id == null ? null : String(r.given_by_ballot_id),
  };
}

/** Every live grant in the village, for the holder count and the snapshot. */
export async function liveGrantRows(pool: Pool): Promise<GrantRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`${LIVE} ORDER BY g.user_id, g.capability, g.id`);
  return rows.map(rowOf);
}

/** One person's live grants, for the gate's context. One indexed query per request. */
export async function liveGrantRowsFor(pool: Pool, userId: string): Promise<GrantRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(`${LIVE} AND g.user_id = ? ORDER BY g.capability, g.id`, [userId]);
  return rows.map(rowOf);
}

// ── The writes (docs/POWER_SOURCES.md 2.4, 2.8 and 2.10) ──────────────────

/** One live title, with its live powers. */
export interface TitleRow {
  id: string;
  userId: string;
  title: string;
  givenAt: string | null;
  givenBy: string | null;
  givenByBallotId: string | null;
  capabilities: string[];
}

/** A person's live title of this kind, or null. */
export async function liveTitleOf(pool: Pool, userId: string, title: string): Promise<TitleRow | null> {
  return (await liveTitles(pool, title)).find((t) => t.userId === userId) ?? null;
}

/** Every live title of this kind, each with its live powers, oldest first. */
export async function liveTitles(pool: Pool, title: string): Promise<TitleRow[]> {
  const [titles] = await pool.query<RowDataPacket[]>(
    "SELECT id, user_id, title, given_at, given_by, given_by_ballot_id FROM person_titles WHERE title = ? AND ended_at IS NULL ORDER BY given_at, id",
    [title],
  );
  if (titles.length === 0) return [];
  const [grants] = await pool.query<RowDataPacket[]>(
    "SELECT title_id, capability FROM power_grants WHERE title_id IN (?) AND ended_at IS NULL ORDER BY capability",
    [titles.map((t) => String(t.id))],
  );
  return titles.map((t) => ({
    id: String(t.id),
    userId: String(t.user_id),
    title: String(t.title),
    givenAt: iso(t.given_at),
    givenBy: t.given_by == null ? null : String(t.given_by),
    givenByBallotId: t.given_by_ballot_id == null ? null : String(t.given_by_ballot_id),
    capabilities: grants.filter((g) => String(g.title_id) === String(t.id)).map((g) => String(g.capability)),
  }));
}

export interface NewTitle {
  titleId: string;
  userId: string;
  title: string;
  givenBy: string | null;
  givenByBallotId: string | null;
  reason: string | null;
  /** One row per power the title brings: its id and its key. */
  grants: ReadonlyArray<{ id: string; capability: string }>;
  /** One history row per power given. */
  events: ReadonlyArray<{ id: string; capability: string }>;
}

/**
 * Write a title, its powers and their history in one transaction, or nothing.
 * Returns false when the person already holds a live title of this kind (the
 * unique `live_slot` says so), and writes nothing then.
 */
export async function insertTitleWithGrants(pool: Pool, t: NewTitle): Promise<boolean> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    try {
      await conn.query(
        "INSERT INTO person_titles (id, user_id, title, live_slot, given_by, given_by_ballot_id, reason) VALUES (?,?,?,?,?,?,?)",
        [t.titleId, t.userId, t.title, `${t.userId}:${t.title}`, t.givenBy, t.givenByBallotId, t.reason],
      );
    } catch (e) {
      if ((e as { code?: string })?.code === "ER_DUP_ENTRY") {
        await conn.rollback();
        return false;
      }
      throw e;
    }
    for (const g of t.grants) {
      await conn.query(
        "INSERT INTO power_grants (id, user_id, capability, source_kind, title_id, given_by, given_by_ballot_id, reason) VALUES (?,?,?,?,?,?,?,?)",
        [g.id, t.userId, g.capability, "title", t.titleId, t.givenBy, t.givenByBallotId, t.reason],
      );
    }
    for (const ev of t.events) {
      await conn.query(
        "INSERT INTO power_events (id, act, user_id, capability, source_kind, source_ref, actor_user_id, ballot_id, reason) VALUES (?,?,?,?,?,?,?,?,?)",
        [ev.id, "give", t.userId, ev.capability, "title", t.title, t.givenBy, t.givenByBallotId, t.reason],
      );
    }
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * MEMBER ERASURE: every live title and grant of this person ends, and the free text
 * on their rows and history goes. The acts themselves stay: when a power was given
 * and taken away is the village's record, the words are the person's. Idempotent.
 */
export async function forgetTitlesAndGrantsOf(pool: Pool, userId: string, why: string): Promise<void> {
  await pool.query(
    "UPDATE power_grants SET ended_at = COALESCE(ended_at, CURRENT_TIMESTAMP), end_kind = COALESCE(end_kind, 'taken'), end_reason = ?, reason = NULL WHERE user_id = ?",
    [why, userId],
  );
  await pool.query(
    "UPDATE person_titles SET ended_at = COALESCE(ended_at, CURRENT_TIMESTAMP), live_slot = id, end_reason = ?, reason = NULL WHERE user_id = ?",
    [why, userId],
  );
  await pool.query("UPDATE power_events SET reason = NULL WHERE user_id = ?", [userId]);
}
