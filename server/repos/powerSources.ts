/**
 * `person_titles` and `power_grants` (9999_power_sources): the reads.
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
