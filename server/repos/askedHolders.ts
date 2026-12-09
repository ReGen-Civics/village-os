/**
 * THE LIVE HOLDERS A ROLE PROPOSAL'S ROUND ASKS, read on their own (QA finding 57). The minimum-of-yeses check runs
 * inside a change set's validation (server/lib/changeset.ts), and a module that moves value must never reach the seat
 * settings model (shared/seatSettings.boundary.test.ts). server/repos/roleProposals.ts reads the proposal model, so
 * these reads live here, with no import from it, and that repository re-exports them for its own callers.
 */
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { anchorCircleId } from "../../shared/circlePicker";

type Db = Pool | PoolConnection;

/** The live roles seated in one circle, by id: what the word "anchor" names in the consenting roles' dial. */
export async function rolesInCircle(db: Db, circleId: string): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id FROM org_roles WHERE circle_id = ? AND active = 1 AND is_example = 0 ORDER BY id", [circleId]);
  return rows.map((r: any) => String(r.id));
}

/** Every live member holding a role seated in any circle, once each: the most a round on the circle default can ask. */
export async function holdersInAnyCircle(db: Db): Promise<string[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT DISTINCT a.user_id FROM org_role_assignments a JOIN org_roles r ON r.id = a.org_role_id LEFT JOIN users u ON u.id = a.user_id " +
      "WHERE a.ended_at IS NULL AND a.holder_kind = 'member' AND a.is_example = 0 AND a.user_id IS NOT NULL AND (u.is_agent IS NULL OR u.is_agent <> 1) AND r.is_example = 0 AND r.active = 1 AND r.circle_id IS NOT NULL",
  );
  return rows.map((r: any) => String(r.user_id));
}

/**
 * Every live member holding one of these roles, with the circle the role sits in (null for a role in no circle):
 * the same live holders `holdersInCircles` reads, by role instead of by circle (shared/proposalAskedRoles.ts).
 */
export async function holdersOfRoles(db: Db, roleIds: readonly string[]): Promise<Array<{ userId: string; roleId: string; roleName: string; circleId: string | null }>> {
  if (!roleIds.length) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT a.user_id, a.org_role_id, r.name, r.circle_id FROM org_role_assignments a JOIN org_roles r ON r.id = a.org_role_id LEFT JOIN users u ON u.id = a.user_id " +
      "WHERE a.ended_at IS NULL AND a.holder_kind = 'member' AND a.is_example = 0 AND a.user_id IS NOT NULL AND (u.is_agent IS NULL OR u.is_agent <> 1) AND r.is_example = 0 AND r.active = 1 AND r.id IN (?) " +
      "ORDER BY a.started_at, a.id",
    [[...roleIds]],
  );
  return rows.map((r: any) => ({ userId: String(r.user_id), roleId: String(r.org_role_id), roleName: String(r.name ?? ""), circleId: r.circle_id == null ? null : String(r.circle_id) }));
}

/** The village's anchor circle's id, or null when it marks none (the same reading as applicationReview's `anchorCircleIdOf`). */
export async function anchorCircleIdOnly(db: Db): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, name, status, is_anchor, parent_circle_id, is_example FROM circles");
  const circles = rows.map((r: any) => ({ id: String(r.id), name: String(r.name ?? ""), status: r.status ?? null, isAnchor: !!r.is_anchor, parentCircleId: r.parent_circle_id ?? null, isExample: !!r.is_example }));
  return anchorCircleId(circles) ?? null;
}
