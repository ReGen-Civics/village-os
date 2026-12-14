/**
 * WHAT THE VIEWER MAY READ, ASKED ONCE (live QA pass, 25 Nov 2026; the coordinator's ruling).
 *
 *   GET /api/me/capabilities   the signed-in viewer's OWN keys, and nothing else
 *
 * Several member pages asked an admin or power-holder route to find out whether it was theirs, and read the
 * refusal as "not yours": every member's console showed one to five 401s and 403s per visit. This read lets a
 * page ask first. It is not a gate and changes no route: every route still guards itself, and a page that cannot
 * read this answer asks the route the way it always did.
 *
 * The answer is the READ side of the one gate (shared/capabilities.ts), the same question `mayStillSee` in
 * server/index.ts answers for the list routes: an admin or a founder may look at every key, and anyone else holds
 * a key when `capabilityDecision` allows it. No break-glass: a read never reaches past the village.
 *
 * A request marked to read as a plain member (server/lib/readAsMember.ts, the live view for QA) is judged as one:
 * no admin, no founder. It answers which keys, never why or from which seat, and never anybody else's.
 */
import type { Express } from "express";
import { ALL_CAPABILITIES, capabilityDecision, type Capability, type CapabilityCtx } from "../../shared/capabilities";
import type { AppDeps } from "../lib/appDeps";
import { readsAsPlainMember } from "../lib/readAsMember";
import { boolVar } from "../lib/variables";
import { mayDoAct, placesFor } from "../../shared/gardenPlacesFor";
import { ADMIN_ACTS } from "../../shared/adminActs";
import { PLACE_OPENS_TO } from "../../shared/gardenOpensTo";
import { readsTheGateBySeat } from "../lib/gateSeatReaders";
import { isAgentAccount } from "../repos/agentAccounts";
import { isOnboardingPerson } from "../lib/onboardingRole";
import { getPool } from "../db/pool";
import { ADMIN_PLACES, type AdminPlace } from "../../shared/adminTabs";

type Deps = Pick<AppDeps, "authedUser" | "capabilityCtx">;

/** The keys this viewer may look through, as the read side of the gate answers them. */
export function heldForReading(role: unknown, ctx: CapabilityCtx, plain: boolean): Capability[] {
  if (!plain && (role === "admin" || role === "founder")) return [...ALL_CAPABILITIES];
  const judged: CapabilityCtx = plain ? { ...ctx, isAdmin: false, isFounder: false } : ctx;
  return ALL_CAPABILITIES.filter((cap) => capabilityDecision(cap, { ...judged, adminOverride: false }).allowed);
}

export function register(app: Express, deps: Deps): void {
  app.get("/api/me/capabilities", async (req, res) => {
    const user = await deps.authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    res.set("Cache-Control", "private, no-store");
    res.json({ capabilities: heldForReading(user.role, await deps.capabilityCtx(user), readsAsPlainMember(req)) });
  });

  /**
   * THE GARDEN FOR A MEMBER (Rye, 28 Nov 2026): "multiple different roles with different powers and accounts with
   * different powers will be able to see this new admin command center, but the buildings and routes that only they
   * can access will be open", and of a person with no power, "They can see it as they can still do #6 and request
   * to hold parts of it."
   *
   *   GET /api/me/garden   whether this village draws Admin as the garden, whether this viewer is on the member rung,
   *                        and the places holding an act this viewer may do (shared/gardenPlacesFor.ts)
   *
   * Read from this viewer's own keys, the same read side of the gate as /api/me/capabilities, so it says nothing
   * about anybody else and opens nothing: every page and route keeps its own door. A viewer below the member rung
   * is told only that they are not on it.
   */
  app.get("/api/me/garden", async (req, res) => {
    const user = await deps.authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    res.set("Cache-Control", "private, no-store");
    // An agent account or the connector gets no garden through this (Rye): it is told it is not on the member rung.
    const id = String(user.id ?? "");
    const agent = await isAgentAccount(getPool(), id).catch(() => true);
    const welcoming = agent ? false : await isOnboardingPerson(getPool(), id).catch(() => false);
    // Anyone seated in a role, with the village's dial on: the one rule every Gate door asks (server/lib/gateSeatReaders.ts).
    const seated = agent ? false : await readsTheGateBySeat(req, { getPool, authedUser: deps.authedUser }).catch(() => false);
    res.json(gardenFor(user.role, await deps.capabilityCtx(user), readsAsPlainMember(req), boolVar("platform.admin_garden"), { agent, welcoming, seated }));
  });
}

/** The /admin addresses a person who is not an admin opens today, by their own page's code (the size pass's ruling). */
export const MEMBER_ADMIN_PAGES = ["/admin/review", "/admin/proposals", "/admin/role-progress"] as const;

/** Whether a page's address is one a person without an admin sign-in can open: outside /admin, or one of the three. */
export function memberCanOpen(path: string): boolean {
  const bare = path.replace(/[?#].*$/, "");
  if (bare !== "/admin" && !bare.startsWith("/admin/")) return true;
  return MEMBER_ADMIN_PAGES.some((p) => bare === p || bare.startsWith(`${p}/`));
}

export interface GardenAnswer {
  on: boolean;
  member: boolean;
  /** The places that are open to this viewer, in the grounds' order. */
  places: AdminPlace[];
  /** For a viewer without an admin sign-in: each open place's door, the first page there they may act on and can open. */
  doors: Partial<Record<AdminPlace, string>>;
}

/**
 * The garden's answer for one viewer: the village's switch, the member rung, and the places their own keys open.
 *
 * An admin's places are the registry's (placesFor): their doors are Admin's own tabs. For anyone else a place is open
 * only where they may do an act whose page they can open without an admin sign-in, and that page is its door. A place
 * whose acts for them live only in Admin's own tabs stays closed, so an open door never leads to a sign-in wall.
 */
export function gardenFor(role: unknown, ctx: CapabilityCtx, plain: boolean, on: boolean, who: { agent: boolean; welcoming: boolean; seated?: boolean } = { agent: false, welcoming: false }): GardenAnswer {
  // Agents never: an agent account (or the connector reading as one) gets no garden through this.
  if (who.agent) return { on, member: false, places: [], doors: {} };
  const member = ctx.stageIndex >= ctx.stageIndexOf("member");
  if (!member) return { on, member: false, places: [], doors: {} };
  // A power is what a seat or a badge gives (Rye: "a member with no power sees no garden"): what the member stage alone
  // gives every member is not a power here, so a member with no seat and no badge holds none.
  const stageOnly = new Set<string>(heldForReading(role, { ...ctx, roleCapabilities: [], badgeCapabilities: [], badgeVoteCapabilities: [] }, plain));
  const all = heldForReading(role, ctx, plain);
  const isAdminView = !plain && (role === "admin" || role === "founder");
  const held = new Set<string>(isAdminView ? all : all.filter((c) => !stageOnly.has(c)));
  const reader = { isAdmin: !plain && role === "admin", isFounder: !plain && role === "founder", passes: (p: string) => held.has(p) };
  if (reader.isAdmin) return { on, member: true, places: placesFor(reader), doors: {} };
  const doors: Partial<Record<AdminPlace, string>> = {};
  for (const a of ADMIN_ACTS) {
    if (doors[a.place] || a.tab || !a.path || !memberCanOpen(a.path) || !mayDoAct(a, reader)) continue;
    doors[a.place] = a.path;
  }
  // A place that names who it opens to (shared/gardenOpensTo.ts) opens to them, its door its own view inside /admin.
  const opened = new Set<AdminPlace>();
  for (const [place, o] of Object.entries(PLACE_OPENS_TO) as [AdminPlace, NonNullable<(typeof PLACE_OPENS_TO)[AdminPlace]>][]) {
    if (o.everyone || (o.role === "onboarding" && who.welcoming) || (o.seated && who.seated === true) || o.powers.some((p) => held.has(p))) {
      doors[place] = o.door;
      opened.add(place);
    }
  }
  // Only the places this person may open, in the grounds' order. None open: they have no garden.
  const places = ADMIN_PLACES.filter((p) => !!doors[p] && (opened.has(p) || placesFor(reader).includes(p)));
  return { on, member: true, places, doors: Object.fromEntries(places.map((p) => [p, doors[p]!])) as Partial<Record<AdminPlace, string>> };
}
