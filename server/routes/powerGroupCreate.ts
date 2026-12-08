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
 *   PUT /api/admin/roles/:id/words   { name?, purpose? }   ->   200 { role }
 *
 * Renames a group or rewords what it is for, behind the same door. The id never changes, so every holding, seat
 * link and village holding that names the group keeps naming it. The Steward seat's words are the village's and are
 * refused here, as its veto is on the powers route.
 *
 * A NEW MODULE, NOT A NEW ROUTE IN server/index.ts: route modules are free on the index ratchet.
 */
import type { Express } from "express";
import type { Pool } from "mysql2/promise";
import { recordEvent } from "../lib/events";
import { reservedRoleIdRefusal, STEWARD_ROLE_ID } from "../lib/capabilityHolding";
import { EXAMPLE_REFUSAL_BODY } from "../lib/examples";
import { slugify } from "../lib/villageBrain";
import { markAdminGate } from "../lib/adminGate";
import { makePowerAssignGate, type PowerAssignGateDeps } from "./seatPowerGroups";
import { refusalWords, refuse } from "../lib/refuse";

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
  if (name.length < 2) return { ok: false, status: 400, body: { ...refusalWords("power.giveGroupNamePeopleRecognise", "Give the group a name people will recognise it by."), field: "name" } };
  if (purpose.length < GROUP_PURPOSE_MIN) {
    return { ok: false, status: 400, body: { ...refusalWords("power.saySentenceWhatGroupBecomes", "Say in a sentence what this group is for. It becomes the group's own description."), field: "purpose" } };
  }
  const id = slugify(name, "").slice(0, 64);
  if (!id) return { ok: false, status: 400, body: { ...refusalWords("power.nameNoLettersNumbersThere", "That name has no letters or numbers in it, so there is nothing to call the group."), field: "name" } };
  const reserved = reservedRoleIdRefusal(id);
  if (reserved) return { ok: false, status: 409, body: { error: reserved, field: "name" } };
  if (existingIds.includes(id)) return { ok: false, status: 409, body: { ...refusalWords("power.villageAlreadyGroupNameChoose", "This village already has a group by that name. Choose another, or open that one."), field: "name" } };
  return { ok: true, group: { id, name, purpose } };
}

/** The new words for a group, or what is wrong with them. Pure. Only the fields sent change. */
export function groupWordsOf(
  body: unknown,
  group: { id: string; name?: string; description?: string },
  everyGroup: ReadonlyArray<{ id: string; name?: string }>,
): { ok: true; name: string; purpose: string } | { ok: false; status: number; body: { error: string; field?: string } } {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim().slice(0, GROUP_NAME_MAX) : String(group.name ?? "");
  const purpose = typeof b.purpose === "string" ? b.purpose.trim().slice(0, GROUP_PURPOSE_MAX) : String(group.description ?? "");
  if (typeof b.name !== "string" && typeof b.purpose !== "string") return { ok: false, status: 400, body: { ...refusalWords("power.sendNewNameNewPurpose", "Send a new name, a new purpose, or both.") } };
  if (name.length < 2) return { ok: false, status: 400, body: { ...refusalWords("power.giveGroupNamePeopleRecognise", "Give the group a name people will recognise it by."), field: "name" } };
  if (typeof b.purpose === "string" && purpose.length < GROUP_PURPOSE_MIN) {
    return { ok: false, status: 400, body: { ...refusalWords("power.saySentenceWhatGroupBecomes", "Say in a sentence what this group is for. It becomes the group's own description."), field: "purpose" } };
  }
  const taken = everyGroup.some((g) => g.id !== group.id && String(g.name ?? "").trim().toLowerCase() === name.toLowerCase());
  if (taken) return { ok: false, status: 409, body: { ...refusalWords("power.villageAlreadyGroupNameChooseAnother", "This village already has a group by that name. Choose another."), field: "name" } };
  return { ok: true, name, purpose };
}

interface Deps extends PowerAssignGateDeps {
  getPool(): Pool;
  rolesRepo: { all(): any[]; insert(row: any): Promise<unknown>; replaceAll(rows: any[]): Promise<unknown> };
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

  app.put("/api/admin/roles/:id/words", async (req, res) => {
    markAdminGate(req); // a gate is consulted here: the default-deny under /api/admin needs to hear it
    if (!(await deps.authedUser(req))) return res.status(401).json({ error: "auth_required" }); // a stranger is turned away before anything is read
    const may = await powerAssignGate(req); // "power.assign", holder-only: the door that gives a group its powers
    if (!may.ok) return res.status(may.status).json(may.body);
    const all = deps.rolesRepo.all();
    const idx = all.findIndex((r: any) => r.id === req.params.id);
    if (idx === -1) return refuse(res, 404, "common.groupNotFound", "Group not found");
    if (all[idx].isExample) return res.status(409).json(EXAMPLE_REFUSAL_BODY);
    if (all[idx].id === STEWARD_ROLE_ID) {
      return res.status(409).json({ error: "The Steward role is the village's. Its name and purpose change by the village's own vote.", code: "steward_seat_is_the_villages" });
    }
    const out = groupWordsOf(req.body, all[idx], all);
    if (!out.ok) return res.status(out.status).json(out.body);
    const before = all[idx];
    all[idx] = { ...before, name: out.name, description: out.purpose };
    await deps.rolesRepo.replaceAll(all);
    void recordEvent(deps.getPool(), {
      kind: "audit",
      text: `role:words:${before.id}${String(before.name ?? "") !== out.name ? ":renamed" : ""}${String(before.description ?? "") !== out.purpose ? ":purpose" : ""}`,
      actorUserId: may.actor?.id ?? null,
      entityType: "role",
      entityRef: String(before.id),
      audience: "admin",
    });
    res.json({ role: all[idx] });
  });
}
