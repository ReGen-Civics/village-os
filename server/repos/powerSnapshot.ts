/**
 * THE ROWS A POWER SNAPSHOT READS, and nothing else (docs/POWER_SOURCES.md).
 *
 * `server/lib/powerSnapshot.ts` decides who holds which power and through
 * what. This file only reads the tables it decides from, so the decision stays
 * pure and testable, and so every statement the snapshot makes is in one place
 * a reviewer can open.
 *
 * EVERY STATEMENT HERE IS A SELECT. The snapshot is a proof instrument: it is
 * run before and after a change to the power tables, and an instrument that
 * wrote would change the thing it measures. The CLI (scripts/power-snapshot.ts)
 * runs the whole read inside `runReadOnly`, so the guarded pool refuses any
 * write a later edit might add here.
 *
 * THE FILTERS ARE THE GATE'S OWN. The badge read is `badgeCapabilityRows`'s
 * join with the award's dates added, and keeps its two conditions verbatim: a
 * retired badge (`b.active = 0`) and an expired award grant nothing. The other
 * reads return every row and leave each verdict (a lapsed term, a dormant
 * badge, an agent) to the lib, which asks the same functions the gate asks.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";

/** One account, with the facts the gate and the former-member test read. */
export interface SnapshotUserRow {
  id: string;
  role: string;
  isAgent: boolean;
  isExample: boolean;
  email: string;
  membershipGranted: boolean;
  stageGranted: string | null;
}

/** One power group, with its capability list as stored. */
export interface SnapshotRoleRow {
  id: string;
  name: string;
  capabilities: unknown;
  isExample: boolean;
}

/** One `role_holders` row, lapsed or not. */
export interface SnapshotHoldingRow {
  id: string;
  roleId: string;
  userId: string;
  grantedBy: string | null;
  grantedAt: string | null;
  termEndsAt: string | null;
  seasonId: string | null;
}

/** One live badge award, with the badge's grants and denies as the columns hold them. */
export interface SnapshotAwardRow {
  userId: string;
  badgeId: string;
  awardedBy: string | null;
  awardedAt: string | null;
  expiresAt: string | null;
  capabilities: unknown;
  denies: unknown;
}

const iso = (v: unknown): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export async function snapshotUsers(pool: Pool): Promise<SnapshotUserRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, role, is_agent, is_example, email, membership_granted, stage_granted FROM users ORDER BY id",
  );
  return rows.map((r) => ({
    id: String(r.id),
    role: String(r.role ?? ""),
    isAgent: Number(r.is_agent ?? 0) === 1,
    isExample: Number(r.is_example ?? 0) === 1,
    email: String(r.email ?? ""),
    membershipGranted: Number(r.membership_granted ?? 0) === 1,
    stageGranted: r.stage_granted == null ? null : String(r.stage_granted),
  }));
}

export async function snapshotRoles(pool: Pool): Promise<SnapshotRoleRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, name, capabilities, is_example FROM roles ORDER BY sort_order, id",
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name ?? r.id),
    capabilities: r.capabilities,
    isExample: Number(r.is_example ?? 0) === 1,
  }));
}

export async function snapshotRoleHolders(pool: Pool): Promise<SnapshotHoldingRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, role_id, user_id, granted_by, granted_at, term_ends_at, season_id FROM role_holders ORDER BY user_id, role_id",
  );
  return rows.map((r) => ({
    id: String(r.id),
    roleId: String(r.role_id),
    userId: String(r.user_id),
    grantedBy: r.granted_by == null ? null : String(r.granted_by),
    grantedAt: iso(r.granted_at),
    termEndsAt: iso(r.term_ends_at),
    seasonId: r.season_id == null ? null : String(r.season_id),
  }));
}

export async function snapshotBadgeAwards(pool: Pool): Promise<SnapshotAwardRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT a.user_id, a.awarded_by, a.created_at, a.expires_at, b.id AS badge_id, b.capabilities, b.denies " +
      "FROM badge_awards a JOIN badges b ON b.id = a.badge_id " +
      "WHERE b.active = 1 AND (a.expires_at IS NULL OR a.expires_at > NOW()) ORDER BY a.user_id, b.id",
  );
  return rows.map((r) => ({
    userId: String(r.user_id),
    badgeId: String(r.badge_id),
    awardedBy: r.awarded_by == null ? null : String(r.awarded_by),
    awardedAt: iso(r.created_at),
    expiresAt: iso(r.expires_at),
    capabilities: r.capabilities,
    denies: r.denies,
  }));
}
