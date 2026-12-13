/**
 * THE STEWARD'S DOORS INTO THE ONE ROLE SYSTEM, for the crowdpool (lane ROLES; R3).
 *
 *   GET  /api/admin/crowdpool/roles                 every live role of the village's own, with the crowdpool's mark
 *   PUT  /api/admin/crowdpool/roles/:roleId          mark or unmark one role: { listed: true | false }
 *   GET  /api/admin/crowdpool/offers/:id/role-seats  where one offer's roles stand in the role system (S1)
 *
 * THE BODY'S WORD IS `listed`, for the column it writes (`org_roles.crowdpool_listed`): the shape lane E2E's stand-up
 * already calls. In these payloads `listed` is always the crowdpool's mark; the role card's own listing (0362) is
 * `roleListed`.
 *
 * WHY THE MARK HAS A DOOR. Roles are mandatory in every offer (R5, K7), and the offer builder offers only the roles
 * the village marked (`crowdpoolRoleLibrary`). Until something calls `markCrowdpoolRole`, the library is empty and
 * nobody can send an offer: the integration build (#2502) found exactly that. The Store's Crowdpool room draws the
 * toggle (lane ROOM) and calls PUT here.
 *
 * WHO. Every door asks the one gate for `crowdpool.manage`, the power the crowdpool's other steward doors ask
 * (server/routes/crowdpoolAdmin.ts `MANAGE`); admins pass as the gate says. The key is cast here because this
 * branch does not carry ENGINE's capability list, as lane FLOW's server/routes/crowdpoolDeliveries.ts casts it.
 *
 * THE MODULE. With `crowdpool` off, every door answers 404, as the module's own mount does for the rest of
 * `/api/admin/crowdpool` once composed (requireModule, R102).
 *
 * Nothing here adopts, seats, pauses or posts anything. The mark only decides which roles a co-founder may pick, and
 * the seats read only shows the steward what the role system decided, so the steward can act (nothing in the
 * crowdpool moves on a timer but a lapse, C5).
 */
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { Capability } from "../../shared/capabilities";
import { crowdpoolRoleMarks, crowdpoolSeatsOfOffer, markCrowdpoolRole, type CrowdpoolRoleMark, type CrowdpoolRoleSeat } from "../lib/crowdpoolRoles";

/** The power the crowdpool's steward doors ask (ENGINE's `crowdpool.manage`). */
export const MANAGE = "crowdpool.manage" as Capability;

/** The paths, for the Store room's calls. Registered below with the same paths written out, so every gate that reads a route's literal path sees them. */
export const ROLE_MARK_ROUTES = {
  list: "/api/admin/crowdpool/roles",
  mark: "/api/admin/crowdpool/roles/:roleId",
  seats: "/api/admin/crowdpool/offers/:id/role-seats",
} as const;

/** The words each refusal carries. Keyed by the code, so a new code fails the compiler until it has words. */
export const ROLE_MARK_WORDS = {
  module_off: "The crowdpool is not switched on in this village.",
  listed_boolean: "Send listed as true or false.",
  no_such_role: "There is no role by that id.",
  bad_id: "That id is longer than any this village keeps.",
} as const;
export type RoleMarkRefusal = keyof typeof ROLE_MARK_WORDS;

export interface CrowdpoolRoleRouteDeps {
  getPool(): Pool;
  /** The one gate. Answers the refusal itself and resolves false when the person may not pass. */
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  /** Whether the `crowdpool` module is on (any lifecycle but off). */
  moduleOn(): boolean;
  /** The reads and the write, as server/lib/crowdpoolRoles.ts gives them. A test hands its own. */
  marks?(pool: Pool): Promise<CrowdpoolRoleMark[]>;
  mark?(pool: Pool, roleId: string, on: boolean): Promise<boolean>;
  seatsOfOffer?(pool: Pool, offerId: string): Promise<CrowdpoolRoleSeat[]>;
}

const ID = /^[A-Za-z0-9_.:-]{1,128}$/;

export function registerCrowdpoolRoleRoutes(app: Express, deps: CrowdpoolRoleRouteDeps): void {
  const marks = deps.marks ?? crowdpoolRoleMarks;
  const mark = deps.mark ?? markCrowdpoolRole;
  const seatsOfOffer = deps.seatsOfOffer ?? crowdpoolSeatsOfOffer;
  const { guardCapability } = deps;
  const no = (res: Response, status: number, error: RoleMarkRefusal) => res.status(status).json({ error, message: ROLE_MARK_WORDS[error] });

  app.get("/api/admin/crowdpool/roles", async (req, res) => {
    if (!deps.moduleOn()) return no(res, 404, "module_off");
    if (!(await guardCapability(req, res, MANAGE))) return;
    res.json({ roles: await marks(deps.getPool()) });
  });

  app.put("/api/admin/crowdpool/roles/:roleId", async (req, res) => {
    if (!deps.moduleOn()) return no(res, 404, "module_off");
    if (!(await guardCapability(req, res, MANAGE))) return;
    const roleId = String(req.params.roleId ?? "");
    if (!ID.test(roleId)) return no(res, 400, "bad_id");
    const on = (req.body as { listed?: unknown } | undefined)?.listed;
    if (typeof on !== "boolean") return no(res, 400, "listed_boolean");
    const pool = deps.getPool();
    if (!(await mark(pool, roleId, on))) return no(res, 404, "no_such_role");
    const now = (await marks(pool)).find((r) => r.roleId === roleId) ?? null;
    res.json({ roleId, listed: on, inLibrary: now?.inLibrary ?? false });
  });

  app.get("/api/admin/crowdpool/offers/:id/role-seats", async (req, res) => {
    if (!deps.moduleOn()) return no(res, 404, "module_off");
    if (!(await guardCapability(req, res, MANAGE))) return;
    const offerId = String(req.params.id ?? "");
    if (!ID.test(offerId)) return no(res, 400, "bad_id");
    res.json({ seats: await seatsOfOffer(deps.getPool(), offerId) });
  });
}
