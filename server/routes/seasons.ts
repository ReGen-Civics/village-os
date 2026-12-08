/**
 * THE SEASON LIST, AND THE SEATS THAT END WITH IT.
 *
 * `GET /api/season`, `GET /api/admin/seasons` and `PUT /api/admin/seasons`,
 * moved out of server/index.ts unchanged except for one thing: since 0199 a
 * save is two acts. It writes the calendar, and then it moves every seat whose
 * term is its season's end onto the calendar as it now stands
 * (`restampSeatsToCalendar`, server/lib/seatTermLanding.ts). Rye, 2026-09-14:
 * "we have a seasonal schedule set up and need to make sure these are talking."
 *
 * What the save writes is `seasonDocumentToStore`'s decision
 * (server/lib/seasonCalendar.ts), carried over from the handler this file
 * replaced: an unknown zone is refused in words, and an empty list or the
 * derived list the Season tab was shown stores `seasons: []`. A stored [] still
 * moves the seats, onto the list it derives.
 *
 * Registered at exactly the point the handlers used to sit, which keeps them
 * ahead of `/api/admin/seasons/patterns` in registration order.
 *
 * ── THE SAVE LANDS BEFORE THE SEATS MOVE, AND SAYS SO IF THEY DO NOT ────────
 *
 * The calendar and the seats are different tables with a cache between them,
 * so they cannot share a transaction. If moving the seats throws, the answer is
 * a 500 whose sentence says the season saved and the seats did not move, and
 * saving again retries: `restampsFor` answers from the calendar as it stands,
 * so a second save moves exactly what the first one missed and nothing twice.
 *
 * `PUT /api/admin/season`, the singular, used to sit beside these: the
 * single-season save from before a village could hold more than one. It was
 * kept "so nothing that still points here breaks", and nothing pointed there.
 * Two writers of one document, one of them with no door, is the shape that
 * round removed, and it stays removed.
 *
 * ── ONE SAVE, AND THE LAUNCH USES IT TOO ────────────────────────────────────
 *
 * `saveCalendar` is the whole save with the request taken out of it: the store
 * rule, the write, the pulse line when the running season changed, the seats
 * that follow a season, and the sweep of waiting seat applications. The route
 * is that plus who may call it. The launch turns the season through the same
 * function (server/lib/launchSeasonTurn.ts; Rye, 2026-11-27: "The launch is
 * the turn of the season"), so a season that turned because a vote carried and
 * one that turned because a founder saved this tab are one event with one set
 * of consequences.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { seasonDocumentToStore, suggestNextSeasonDates } from "../lib/seasonCalendar";
import { restampSeatsToCalendar, type RestampDeps } from "../lib/seatTermLanding";
import { followingOrgSeatings } from "../repos/orgSeatTerms";
import { villageClock } from "../lib/stewardship";
import { seasonSaved } from "../lib/seasonTurn";
import { refreshLinkedGoalWords } from "../lib/sessionTemplates";
import { planTargetAt, planWindowPayload } from "../../shared/seasonPlans";
import { registerGoalLinkRemap } from "./seasonGoalLinks";
import { refuse } from "../lib/refuse";

type SeasonConfig = { seasons: any[]; cadence: string; timezone: string };

type Deps = Pick<AppDeps, "isAdmin" | "adminActor" | "getPool" | "notify"> & {
  seasonState(): any;
  getSeasonConfig(): SeasonConfig;
  seasonRepo: { put(doc: SeasonConfig): Promise<unknown> };
  addActivity(
    kind: string,
    text: string,
    extra?: { actorUserId?: string | null; entityType?: string | null; entityRef?: string | null },
  ): Promise<void>;
  loadRoles(): Array<{ id: string; name?: string }>;
  permissionHoldings: RestampDeps["permissionHoldings"];
  writePermissionTerms: RestampDeps["writePermissionTerms"];
  /** When a seat vote opened now would land (`seatVoteLandsAt`, server/lib/seatTermLanding.ts). */
  seatVoteLandsAt(): Date;
};

/** What a save answers. `refused` is a sentence when nothing was stored, and null when the list saved and its seats did not move. */
export type CalendarSave =
  | { ok: true; after: any; seatsMoved: { permission: number; org: number } }
  | { ok: false; refused: string }
  | { ok: false; refused: null; after: any };

type SaveDeps = Pick<Deps, "getPool" | "notify" | "seasonState" | "getSeasonConfig" | "seasonRepo" | "addActivity" | "loadRoles" | "permissionHoldings" | "writePermissionTerms">;

/** Store a season list and run everything a save runs after it. See the header. */
export async function saveCalendar(deps: SaveDeps, body: unknown, actorUserId: string | null): Promise<CalendarSave> {
  const { getPool, notify, seasonState, getSeasonConfig, seasonRepo, addActivity, loadRoles } = deps;
  // An unknown zone is refused in words and nothing is stored (D2-8). An empty
  // list, or the derived list the Season tab was shown, stores [] so the village
  // keeps deriving (D2-9). Both rules live in server/lib/seasonCalendar.ts. The
  // seats below still move, onto whatever the stored document now derives.
  // The document as it stands, so a save can tell a CHANGED zone from the
  // normalised one this tab was handed, and so an ordinary save carries an
  // existing answer forward instead of quietly dropping it.
  const standing = getSeasonConfig();
  const saving = seasonDocumentToStore(body, new Date(), standing, actorUserId);
  if (!saving.ok) return { ok: false, refused: saving.error };
  const before = seasonState().current?.id ?? null;
  await seasonRepo.put(saving.doc);
  // 0298: links to a reworded goal take its new words. A failure is logged and never fails the save.
  await refreshLinkedGoalWords(getPool(), seasonState().seasons).catch((e) => console.error("[seasons] linked goal words were not refreshed", e));
  const after = seasonState();
  if (after.current && after.current.id !== before) {
    await addActivity("season", `The season has turned: ${after.current.name}`, { actorUserId: actorUserId ?? undefined, entityType: "season" });
  }
  let seatsMoved: { permission: number; org: number };
  try {
    seatsMoved = await restampSeatsToCalendar({
      pool: getPool(),
      calendar: { seasons: after.seasons ?? [], currentSeasonId: after.current?.id ?? null, timezone: after.timezone },
      permissionHoldings: deps.permissionHoldings,
      writePermissionTerms: deps.writePermissionTerms,
      roleName: (id) => loadRoles().find((r) => r.id === id)?.name ?? id,
      notify,
    });
  } catch (e: any) {
    console.error("[seasons] the season list saved and moving its roles failed:", e?.message ?? e);
    return { ok: false, refused: null, after };
  }
  // Seat applications waiting for the turn are seated now, not up to an hour later (season plans RC2).
  await seasonSaved();
  return { ok: true, after, seatsMoved };
}

/** A running seat whose term ends with its season: what a save of the season list can move. By role, never by person. */
export interface FollowingSeat {
  id: string;
  roleName: string;
  seasonId: string;
  termEndsAt: string;
}

/** Registers the routes, and hands back the save so the launch can turn the season through it. */
export function register(app: Express, deps: Deps): { saveCalendar(body: unknown, actorUserId: string | null): Promise<CalendarSave> } {
  const { isAdmin, adminActor, getPool, seasonState, getSeasonConfig, loadRoles } = deps;

  /**
   * THE SEATS A SAVE CAN MOVE, read before the save (the Admin Garden overseer's Greenhouse design, C3, 28 Nov 2026).
   * The same two lists `restampSeatsToCalendar` moves: the permission plane's holdings that follow their season, and
   * the org chart's seatings that do, while their term is still running. The Season tab runs `restampsFor`
   * (shared/seatTerms.ts) over these and the list as typed, so it can say which terms a save would end or move before
   * anybody presses Save. Read only; a read that fails answers null and the tab says nothing rather than "none".
   */
  async function seatsFollowing(now: Date): Promise<FollowingSeat[] | null> {
    try {
      const roles = loadRoles();
      const roleName = (id: string) => roles.find((r) => r.id === id)?.name ?? id;
      const permission = deps.permissionHoldings().flatMap((h) => {
        const ends = h.termEndsAt ? new Date(h.termEndsAt instanceof Date ? h.termEndsAt.getTime() : String(h.termEndsAt)) : null;
        if (!h.termFollowsSeason || !h.seasonId || !ends || Number.isNaN(ends.getTime()) || ends.getTime() <= now.getTime()) return [];
        return [{ id: h.id, roleName: roleName(h.roleId), seasonId: String(h.seasonId), termEndsAt: ends.toISOString() }];
      });
      const org = (await followingOrgSeatings(getPool(), now))
        .filter((a) => a.seasonId)
        .map((a) => ({ id: a.id, roleName: a.roleName, seasonId: String(a.seasonId), termEndsAt: a.termEndsAt.toISOString() }));
      return [...permission, ...org];
    } catch (e: any) {
      console.error("[seasons] the role terms that follow a season could not be read:", e?.message ?? e);
      return null;
    }
  }

  // Public: the computed season state (current picked by date, never stale),
  // and when a seat vote opened now would land, so the seat form measures a
  // voted seat's term from the same instant the vote route does.
  //
  // The forecast reads the clock and the governance dials. Every page that
  // shows the season reads this route, so a forecast that throws sends null
  // and never takes the season down with it. The form then previews from the
  // close and the vote route's own refusal still decides.
  app.get("/api/season", async (_req, res) => {
    let seatVoteLandsAt: string | null = null;
    try {
      seatVoteLandsAt = deps.seatVoteLandsAt().toISOString();
    } catch (err) {
      console.warn("[season] role vote landing forecast failed:", (err as Error)?.message ?? err);
    }
    // Season plans (2026-10-09): the season members plan now and its window,
    // so the banner can say "Plan your season" while it is open. Days only, and
    // null when no window has opened. Like the forecast, it never takes the
    // season down with it.
    const state = seasonState();
    let planWindow: ReturnType<typeof planWindowPayload> = null;
    try {
      const now = new Date();
      planWindow = planWindowPayload(planTargetAt(state.seasons ?? [], villageClock(), state.timezone || "UTC", now), now);
    } catch (err) {
      console.warn("[season] plan window failed:", (err as Error)?.message ?? err);
    }
    res.json({ ...state, seatVoteLandsAt, planWindow });
  });

  // Admin: the whole season list + cadence + timezone.
  app.get("/api/admin/seasons", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const cfg = getSeasonConfig();
    const state = seasonState();
    const last = [...cfg.seasons].sort((a, b) => (a.endsOn ?? "").localeCompare(b.endsOn ?? "")).pop();
    res.json({
      ...cfg,
      currentId: state.current?.id ?? null,
      needsNextSeason: state.needsNextSeason,
      suggestion: suggestNextSeasonDates(cfg.cadence, last?.endsOn ?? ""),
      seatsFollowing: await seatsFollowing(new Date()),
    });
  });

  app.put("/api/admin/seasons", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    if (!req.body || typeof req.body !== "object") return refuse(res, 400, "common.bodyRequired", "Body required");
    const saved = await saveCalendar(deps, req.body, adminActor(req)?.id ?? null);
    if (saved.ok) return res.json({ success: true, ...saved.after, seatsMoved: saved.seatsMoved });
    if (saved.refused !== null) return res.status(400).json({ error: saved.refused });
    res.status(500).json({
      ...saved.after,
      error: "The season list saved, and moving the roles that end with a season failed. Save again to retry moving them.",
    });
  });

  // A season's links move from a goal id it no longer holds to one it does (server/routes/seasonGoalLinks.ts).
  registerGoalLinkRemap(app, { isAdmin, adminActor, getPool, seasonState });

  return { saveCalendar: (body, actorUserId) => saveCalendar(deps, body, actorUserId) };
}
