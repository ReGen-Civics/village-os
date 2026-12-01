/**
 * MAKE A POWER GROUP (the lead, 1 Dec 2026: "Because the UI/UX to do those don't exist, which we should send a lane
 * on so that I can actually do it myself in the future").
 *
 *   POST /api/admin/roles   { name, purpose }   ->   201 { role }
 *
 * Until this route, a power group came into being only by accepting an AI draft (`POST /api/admin/drafts/:id/accept`)
 * or by a carried `role_declare` vote. The Power groups page (client/src/components/admin/powerGroups/) makes one here.
 *
 * ── IT IS BORN EMPTY ──────────────────────────────────────────────────────
 *
 * A new group carries no power and nobody holds it, exactly as a group the village declares by vote is born
 * (`role_declare` writes `capabilities: []`). Giving it powers is the existing route, `PUT
 * /api/admin/roles/:id/capabilities`, with all its refusals (the steward's veto, a first-of-its-kind power confirmed
 * by name, only what you hold yourself, a holding the village gave this group). Seating people is the existing
 * `POST /api/admin/roles/:id/holders`, with its stage floor. So this route widens nothing anybody can already do.
 *
 * ── WHO ───────────────────────────────────────────────────────────────────
 *
 * The same door as giving a group its powers: `power.assign`, holder-only (`makePowerAssignGate`). Before the village
 * holds that power, an admin passes it, as for every other act on a group's powers.
 *
 * A NEW MODULE, NOT A NEW ROUTE IN server/index.ts: route modules are free on the index ratchet.
 */
import type { Express } from "express";
import type { Pool } from "mysql2/promise";
import { recordEvent } from "../lib/events";
import { reservedRoleIdRefusal } from "../lib/capabilityHolding";
import { slugify } from "../lib/villageBrain";
import { markAdminGate } from "../lib/adminGate";
import { makePowerAssignGate, type PowerAssignGateDeps } from "./seatPowerGroups";

export const GROUP_NAME_MAX = 120;
export const GROUP_PURPOSE_MIN = 10;
export const GROUP_PURPOSE_MAX = 2000;

export interface NewGroup {
  id: string;
  name: string;
  purpose: string;
}

/** What is wrong with a new group, as the 400 or 409 the route sends, or the group to write. Pure. */
export function newGroupOf(
  body: unknown,
  existingIds: readonly string[],
): { ok: true; group: NewGroup } | { ok: false; status: number; body: { error: string; field?: string } } {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = (typeof b.name === "string" ? b.name : "").replace(/\s+/g, " ").trim().slice(0, GROUP_NAME_MAX);
  const purpose = (typeof b.purpose === "string" ? b.purpose : "").trim().slice(0, GROUP_PURPOSE_MAX);
  if (name.length < 2) return { ok: false, status: 400, body: { error: "Give the group a name people will recognise it by.", field: "name" } };
  if (purpose.length < GROUP_PURPOSE_MIN) {
    return { ok: false, status: 400, body: { error: "Say in a sentence what this group is for. It becomes the group's own description.", field: "purpose" } };
  }
  const id = slugify(name, "").slice(0, 64);
  if (!id) return { ok: false, status: 400, body: { error: "That name has no letters or numbers in it, so there is nothing to call the group.", field: "name" } };
  const reserved = reservedRoleIdRefusal(id);
  if (reserved) return { ok: false, status: 409, body: { error: reserved, field: "name" } };
  if (existingIds.includes(id)) return { ok: false, status: 409, body: { error: "This village already has a group by that name. Choose another, or open that one.", field: "name" } };
  return { ok: true, group: { id, name, purpose } };
}

interface Deps extends PowerAssignGateDeps {
  getPool(): Pool;
  rolesRepo: { all(): any[]; insert(row: any): Promise<unknown> };
}

export function register(app: Express, deps: Deps): void {
  const powerAssignGate = makePowerAssignGate(deps);

  app.post("/api/admin/roles", async (req, res) => {
    markAdminGate(req); // a gate is consulted here: the default-deny under /api/admin needs to hear it
    if (!(await deps.authedUser(req))) return res.status(401).json({ error: "auth_required" }); // a stranger is turned away before anything is read
    const may = await powerAssignGate(req); // "power.assign", holder-only: the door that gives a group its powers
    if (!may.ok) return res.status(may.status).json(may.body);
    const all = deps.rolesRepo.all();
    const out = newGroupOf(req.body, all.map((r: any) => String(r.id)));
    if (!out.ok) return res.status(out.status).json(out.body);
    const row = {
      id: out.group.id,
      name: out.group.name,
      description: out.group.purpose,
      capabilities: [],
      minStage: null,
      circleId: null,
      seats: 1,
      order: all.length + 1,
      isExample: false,
      grantsAdmin: false,
    };
    await deps.rolesRepo.insert(row);
    void recordEvent(deps.getPool(), {
      kind: "audit",
      text: `role:created:${row.id}`,
      actorUserId: may.actor?.id ?? null,
      entityType: "role",
      entityRef: row.id,
      audience: "admin",
    });
    res.status(201).json({ role: row });
  });
}
