/**
 * YOUR SEASON: EVERY MEMBER'S PLAN, AND THE VILLAGE'S PAGE OF THEM (season plans RC1).
 *
 *   GET  /api/season-plans               everyone's plan for the season (terms.read)
 *   GET  /api/season-plans?handle=<h>    one member's, for their profile (terms.read)
 *   GET  /api/season-plans/mine          your own plan, seats and applications
 *   PUT  /api/season-plans/mine          save your plan as its next version
 *   POST /api/season-plans/mine/file     file the newest version
 *   PUT  /api/season-plans/mine/card     save only the card's groups: goals served
 *                                        and how each helps, seasonal goals, card
 *                                        words; the rest carries from the newest
 *                                        version (player role card PR 6)
 *   PUT  /api/season-plans/mine/load     this moon's load, 1 (Healthy) to 5 (Heavy)
 *
 * Plus one job, `season-plan-notices`, twice a day: "Plan your season" when the
 * window opens, and a reminder to anybody not filed halfway through it and three
 * days before it closes (server/lib/seasonPlanNotices.ts).
 *
 * ── TWO KINDS OF CHOICE, TWO ROADS ─────────────────────────────────────────
 *
 * A seat a member keeps or applies for needs the village's word, so it goes
 * through the member door as an ordinary seat application
 * (server/routes/seatApplications.ts), decided the way every application is.
 * This file only reads those back, by `candidate_user_id` and
 * `term_season_id`. A seat handed back, and everything a member commits to
 * personally, is FILED here and never voted (Rye, 2026-10-09).
 *
 * ── THE OPEN BOOK, WITH NO MONEY ON IT ─────────────────────────────────────
 *
 * The village page answers 401 to a visitor and to a signed-in guest: it is
 * `terms.read`, asked through the one gate. And even a member reads no terms
 * here. A card carries seat names, application statuses linking each
 * application's own page, the member's aim, this moon's quest pips and their
 * measures in words: nothing from an application's settings. Every card is
 * ordered by name, never by progress, and the members who have not filed are
 * named, never ranked (Rye, 2026-10-09, decision 2).
 *
 * ── NO PUBLIC EVENT ────────────────────────────────────────────────────────
 *
 * No `recordEvent` and no `addActivity` anywhere here: both reach the village's
 * public record by default. The plan row is the record, and the notices carry
 * the season and a link.
 *
 * ── MOUNTED BEHIND THE GOVERNANCE MODULE ───────────────────────────────────
 *
 * `/api/season-plans` is one of the governance module's prefixes
 * (shared/modules.ts), and the gate for it is mounted here, first, with the
 * routes it guards.
 */
import type { Express, RequestHandler } from "express";
import type { Pool } from "mysql2/promise";
import { termWarningOpensFor, type CycleClock } from "../../shared/cycleClock";
import { runsByMoon } from "../../shared/moonRenewal";
import { hasCapability } from "../../shared/capabilities";
import {
  fileRefusal,
  parsePlanInput,
  planTargetAt,
  planWindowPayload,
  type PlanSeason,
  type PlanTarget,
} from "../../shared/seasonPlans";
import { parseCardWords, parseMoonLoad, parseSeasonalGoals, parseServesGoals } from "../../shared/seasonPlanWords";
import { applicationHref, STATUS_WORDS, type ApplicationStatus } from "../../shared/seatApplications";
import { partSuggestions, type PartSuggestions, type SuggestionSeat, type TermsRank } from "../../shared/seasonPartSuggestions";
import { civilDateKey } from "../../shared/lunar";
import type { AppDeps } from "../lib/appDeps";
import { listOrgAssignments, listOrgRoles, type LapseContext, type OrgAssignment, type OrgRole } from "../lib/orgChart";
import { placeTakenSince, seasonTurnedAt } from "../lib/carryOn";
import { rolesCarryingPower, seatingsEndingWithSeason } from "../repos/roleAccess";
import { userIdForHandle } from "../lib/profile";
import { villageClock } from "../lib/stewardship";
import { registerJob } from "../lib/scheduler";
import { runSeasonPlanNotices } from "../lib/seasonPlanNotices";
import {
  consentedBetween,
  fileNewestVersion,
  filedMembers,
  insertPlanVersion,
  latestCardWords,
  moonLoadOf,
  planToStore,
  planVersions,
  plansInSeason,
  setMoonLoad,
  type StoredPlan,
} from "../repos/seasonPlans";
import { applicationsInSeason, readApplications, type StoredApplication } from "../repos/seatApplications";
import { refuse } from "../lib/refuse";
import { asksFor, proposalsForApplications } from "../repos/roleProposals";
import { consentView } from "../lib/roleProposals";
import { numberVar } from "../lib/variables";
import { ROLE_PROPOSAL_MIN_CONSENTS_KEY } from "../../shared/proposalAskedRoles";
import type { ConsentState } from "../../shared/roleProposalConsent";

/** Where a role proposal's consent stands, on the village page: counts and a state, never a name or a reason. */
interface ConsentSummary {
  state: ConsentState;
  words: string;
  asked: number;
  consented: number;
  objected: number;
  closesOn: string | null;
}

/** Everything a member's plans hold, for `GET /api/profile/export`. */
export { plansOfMember as seasonPlansForMember } from "../repos/seasonPlans";

export const SEASON_PLAN_JOB = "season-plan-notices";
/** Twice a day, for the reason the season-end reminders give: a daily job that drifts can skip a date. */
export const SEASON_PLAN_EVERY_MS = 12 * 60 * 60 * 1000;

/** Thirty saves in ten minutes per member: a page saving as somebody types stays under it. */
const SAVES_PER_WINDOW = 30;
const SAVE_WINDOW_MS = 10 * 60 * 1000;

/** Twelve moon reads in ten minutes per member: a slider dragged and let go a few times stays under it. */
const LOADS_PER_WINDOW = 12;

/** The groups the card's own editor saves. Everything else on a plan belongs to Your season. */
const CARD_GROUPS = ["servesGoals", "seasonalGoals", "cardWords"] as const;

/**
 * DID THE FILED PART CHANGE? PURE.
 *
 * True when the newest version differs from the filed one in anything the
 * village reads. Card words are the player's own description, saved from the
 * card at any time, so a save that changed only them leaves the plan filed.
 */
export function changedSinceFiling(newest: StoredPlan | null, filed: StoredPlan | null): boolean {
  if (!newest || !filed || newest.version <= filed.version) return false;
  const part = (p: StoredPlan) =>
    JSON.stringify([p.aim, p.servesGoals, p.seasonalGoals, p.commitments ?? {}, p.handingBack]);
  return part(newest) !== part(filed);
}

/** The statuses that mean the village has not answered yet. */
const WAITING: readonly ApplicationStatus[] = ["awaiting-holder", "voting"];
/**
 * Asked for the season and not taken back or refused. A proposal carries the season's aim and goals, so whoever has sent
 * one has said what they do, and is not told that their season is not filed.
 */
const sent = (a: Pick<StoredApplication, "status">): boolean => a.status !== "withdrawn" && a.status !== "not-adopted";

/** Everybody who has said what they do in this season: a plan filed, or a proposal sent. */
export async function haveAnswered(pool: Pool, seasonId: string): Promise<Set<string>> {
  const [filed, asked] = await Promise.all([filedMembers(pool, seasonId), applicationsInSeason(pool, seasonId)]);
  return new Set([...Array.from(filed), ...asked.filter(sent).map((a) => a.candidateUserId)]);
}

/** An application's terms speak for its seats while it is adopted or still being answered. */
const TERMS_RANK_OF: Partial<Record<ApplicationStatus, TermsRank>> = {
  adopted: "adopted",
  "awaiting-holder": "applied",
  voting: "applied",
  "held-full": "applied",
};

/**
 * YOUR PART, STARTED FROM YOUR SEATS (2026-10-21). PURE.
 *
 * The seats a member holds, then the seats they applied for this season, each
 * with the terms that speak for it: the application a seating came through,
 * the member's own applications naming the seat, and the seat's offer. Terms
 * are read only for a reader holding `terms.read`, the rung every other read
 * of terms needs; below it a seat brings only what it answers for, which is on
 * the public role card. Only quests and measures leave this function
 * (shared/seasonPartSuggestions.ts), so no money key reaches the page.
 */
export function suggestionsFor(input: {
  held: ReadonlyArray<{ id: string; heldThrough: string | null }>;
  applications: readonly StoredApplication[];
  /** The applications seatings came through, by id, read in one batch. */
  heldThrough: ReadonlyMap<string, StoredApplication>;
  roles: readonly Pick<OrgRole, "id" | "name" | "accountabilities" | "termsOffer">[];
  termsReadable: boolean;
}): PartSuggestions {
  const roleOf = new Map(input.roles.map((r) => [r.id, r]));
  const live = input.applications.filter((a) => TERMS_RANK_OF[a.status] !== undefined);
  const order: string[] = [];
  for (const h of input.held) if (!order.includes(h.id)) order.push(h.id);
  for (const a of live) for (const id of a.seatIds) if (!order.includes(id)) order.push(id);
  const seats: SuggestionSeat[] = order.map((seatId) => {
    const role = roleOf.get(seatId);
    const terms: Array<{ rank: TermsRank; settings: unknown }> = [];
    if (input.termsReadable) {
      const seen = new Set<string>();
      const through = input.held.find((h) => h.id === seatId)?.heldThrough;
      const seated = through ? input.heldThrough.get(through) : undefined;
      if (seated) {
        seen.add(seated.id);
        terms.push({ rank: "adopted", settings: seated.settings });
      }
      for (const a of live) {
        if (seen.has(a.id) || !a.seatIds.includes(seatId)) continue;
        seen.add(a.id);
        terms.push({ rank: TERMS_RANK_OF[a.status] as TermsRank, settings: a.settings });
      }
      if (role && role.termsOffer != null) terms.push({ rank: "offer", settings: role.termsOffer });
    }
    return { seatId, name: role?.name ?? seatId, accountabilities: role?.accountabilities ?? [], terms };
  });
  return partSuggestions(seats);
}

/** One role a member holds, as their plan and their profile read it. */
interface HeldRow {
  id: string;
  name: string;
  termEndsOn: string | null;
  /** Ready to be re-chosen: its date has come, or the season has turned. */
  lapsed: boolean;
  termOver: boolean;
  /** The application this seating came through, or null. */
  heldThrough: string | null;
  /** Set on a role that runs by the moon: the day its own "carry on" opens. */
  moonAsksOn?: string;
  /** Set on a role that waits to be re-chosen and carries a Power group: what it lends is off until it is (server/lib/seatGrants.ts). */
  powersOff?: boolean;
  /** Set on the member's own rows when somebody else was chosen for the place since. */
  placeTaken?: boolean;
}

type Deps = Pick<AppDeps, "authedUser" | "guardCapability" | "getPool" | "notify" | "overLimit" | "members" | "isPresent"> & {
  /** The one gate's context, so the page can say whether this member may apply (terms.read) before they try (red team U5). */
  capabilityCtx?: AppDeps["capabilityCtx"];
  /** `seasonState()`: the dated seasons, goals and hand-set windows, and the village's zone. */
  seasonState(): { seasons: PlanSeason[]; timezone: string };
  /** The village clock. Defaults to the live `cycle.mode` (`villageClock`); tests hand one in. */
  clock?: () => CycleClock;
  lapse(): LapseContext;
  /** `requireModule("governance")`, mounted on this file's prefix before its routes. */
  moduleGate: RequestHandler;
  /** Tests hand in a fixed instant. */
  now?: () => Date;
};

const MEMBERS_ONLY = { error: "auth_required", message: "Members read the village's season plans." };

export function register(app: Express, deps: Deps): void {
  const { authedUser, guardCapability, getPool, notify, overLimit, members, isPresent, seasonState, lapse } = deps;
  const clock = deps.clock ?? villageClock;
  const now = () => (deps.now ? deps.now() : new Date());

  app.use("/api/season-plans", deps.moduleGate);

  registerJob(SEASON_PLAN_JOB, SEASON_PLAN_EVERY_MS, async () => {
    const at = now();
    const r = await runSeasonPlanNotices({
      target: targetAt(at),
      now: at,
      members: await members.all(),
      isPresent,
      filed: (seasonId) => haveAnswered(getPool(), seasonId),
      notify,
    });
    if (r.opened || r.reminded) return `${r.opened} told planning opened, ${r.reminded} reminded`;
  });

  function targetAt(at: Date): PlanTarget | null {
    const s = seasonState();
    return planTargetAt(s.seasons ?? [], clock(), s.timezone || "UTC", at);
  }

  function seasonOut(t: PlanTarget) {
    return {
      id: t.season.id,
      name: String(t.season.name ?? ""),
      startsOn: t.season.startsOn,
      endsOn: t.season.endsOn || null,
      // Said here, on the village's own day: what is carried on begins on the first day, or the day it is accepted once that has come.
      begun: t.season.startsOn <= civilDateKey(now(), seasonState().timezone || "UTC"),
      goals: (t.season.goals ?? []).map((g) => String(g?.text ?? "").trim()).filter(Boolean),
    };
  }

  /** Every live seating with whether its term is over, the roles, and the seatings that end with their season. */
  async function seatingsNow() {
    const pool = getPool();
    const at = now();
    const [live, roles, bySeason, powered] = await Promise.all([listOrgAssignments(pool, { ...lapse(), now: at }), listOrgRoles(pool), seatingsEndingWithSeason(pool), rolesCarryingPower(pool)]);
    return { at, live, roles, bySeason, powered };
  }

  /** The member's live seats, by member, with names. Examples and documented holders are left out. */
  async function heldSeats(read?: Awaited<ReturnType<typeof seatingsNow>>): Promise<Map<string, HeldRow[]>> {
    const { at, live, roles, bySeason, powered } = read ?? (await seatingsNow());
    const tz = seasonState().timezone || "UTC";
    const nameOf = new Map(roles.map((r) => [r.id, r.name]));
    const out = new Map<string, HeldRow[]>();
    for (const a of live) {
      if (a.holderKind !== "member" || !a.userId || a.isExample) continue;
      const list = out.get(a.userId) ?? [];
      if (list.some((s) => s.id === a.orgRoleId)) continue;
      const over = !!a.termEndsAt && a.termEndsAt.getTime() <= at.getTime();
      list.push({
        id: a.orgRoleId,
        name: nameOf.get(a.orgRoleId) ?? a.orgRoleId,
        termEndsOn: a.termEndsAt ? civilDateKey(a.termEndsAt, tz) : null,
        lapsed: !!a.lapsed,
        // Its own date has come, which a season's turn alone does not mean: a role can be ready to be re-chosen and still run.
        termOver: over,
        // The application this seating came through, so "carry on" is said only of a seat held before it (red team U9).
        heldThrough: a.applicationId ?? null,
        // A role that runs by the moon has a "carry on" of its own, in its last week, so the season's is not offered for it.
        ...(a.termEndsAt && !over && runsByMoon({ startedAt: a.startedAt, termEndsAt: a.termEndsAt, followsSeason: bySeason.has(a.id) })
          ? { moonAsksOn: civilDateKey(termWarningOpensFor(a.startedAt, a.termEndsAt, clock()), tz) }
          : {}),
        ...(a.lapsed && powered.has(a.orgRoleId) ? { powersOff: true } : {}),
      });
      out.set(a.userId, list);
    }
    return out;
  }

  /**
   * The member's own rows, each saying whether its place went to somebody chosen since their term was over, which is
   * when the door refuses "carry on" (server/lib/carryOn.ts). Asked only for a role whose term is over.
   */
  async function ownSeats(userId: string): Promise<HeldRow[]> {
    const read = await seatingsNow();
    const rows = (await heldSeats(read)).get(userId) ?? [];
    const { seasons, timezone } = seasonState();
    const at = { now: read.at, turnedAt: seasonTurnedAt(seasons, lapse().currentSeasonId, timezone || "UTC") };
    const seating = (a: OrgAssignment) => ({ userId: a.userId, startedAt: a.startedAt, termEndsAt: a.termEndsAt, lapsed: !!a.lapsed });
    return Promise.all(
      rows.map(async (r) => {
        const role = r.lapsed ? read.roles.find((x) => x.id === r.id) : null;
        const here = role ? read.live.filter((a) => a.orgRoleId === r.id && !a.isExample).map(seating) : [];
        const mine = here.find((s) => s.userId === userId);
        return role && mine && (await placeTakenSince(getPool(), role, mine, here, at)) ? { ...r, placeTaken: true } : r;
      }),
    );
  }

  /** An application as a plan shows it: the seats and where it stands. Never its terms. */
  function appOut(a: StoredApplication, nameOf: (id: string) => string, consent?: Map<string, ConsentSummary>) {
    return {
      id: a.id,
      href: applicationHref(a.id),
      status: a.status,
      statusWords: STATUS_WORDS[a.status],
      seats: a.seatIds.map((id) => ({ id, name: nameOf(id) })),
      // Where the circle's consent stands on a role proposal, as counts and a state: never a name, never a reason.
      ...(consent?.has(a.id) ? { consent: consent.get(a.id)! } : {}),
    };
  }

  /**
   * Where the circle's consent stands on each application that came from a role proposal, for the village page:
   * the state, the sentence and the counts. The reasons and the titles of who objected are left out, so the
   * roster says no more than any member reads on the proposal's page. Three reads however many applications.
   */
  async function consentSummaries(pool: ReturnType<typeof getPool>, apps: readonly StoredApplication[], at: Date, tz: string): Promise<Map<string, ConsentSummary>> {
    const out = new Map<string, ConsentSummary>();
    const waiting = apps.filter((a) => a.status !== "withdrawn");
    if (!waiting.length) return out;
    const proposals = await proposalsForApplications(pool, waiting.map((a) => a.id));
    if (!proposals.size) return out;
    const asks = await asksFor(pool, Array.from(proposals.values()).map((p) => p.id));
    for (const [appId, p] of Array.from(proposals.entries())) {
      const v = consentView(asks.get(p.id) ?? [], at, tz, null, undefined, numberVar(ROLE_PROPOSAL_MIN_CONSENTS_KEY));
      out.set(appId, { state: v.state, words: v.words, asked: v.asked, consented: v.consented, objected: v.objected, closesOn: v.closesOn });
    }
    return out;
  }

  async function seatNamer(): Promise<(id: string) => string> {
    const roles = await listOrgRoles(getPool());
    const names = new Map(roles.map((r) => [r.id, r.name]));
    return (id: string) => names.get(id) ?? id;
  }

  /** This moon on the village clock: the window the pips count in. */
  function thisMoon(at: Date) {
    const b = clock().boundsFor(at);
    return { from: b.startsAt, to: b.endsAt };
  }

  /** Newest version, and newest filed version. */
  function latestOf(versions: StoredPlan[]) {
    const newest = versions.length ? versions[versions.length - 1] : null;
    const filed = [...versions].reverse().find((v) => v.filedAt) ?? null;
    return { newest, filed };
  }

  /** The words of a plan anybody may read: never a draft. */
  function planWords(p: StoredPlan | null) {
    if (!p) return null;
    return {
      aim: p.aim,
      servesGoal: p.servesGoal,
      servesGoals: p.servesGoals,
      seasonalGoals: p.seasonalGoals,
      quests: p.commitments?.quests ? { min: p.commitments.quests.perMoonMin ?? null, max: p.commitments.quests.perMoonMax ?? null } : null,
      measures: (p.commitments?.scoreboard?.measures ?? []).map((m) => ({ measure: m.measure, target: m.target ?? null })),
    };
  }

  // ── The village page ──────────────────────────────────────────────────────
  app.get("/api/season-plans", async (req, res) => {
    if (!(await guardCapability(req, res, "terms.read", { status: 401, body: MEMBERS_ONLY }))) return;
    const viewer = await authedUser(req);
    if (!viewer) return res.status(401).json(MEMBERS_ONLY);
    const at = now();
    const target = targetAt(at);
    if (!target) return res.json({ season: null, window: null, people: [], filedCount: 0, memberCount: 0, notFiled: [], holderCount: 0, proposedCount: 0, notProposed: [] });

    const pool = getPool();
    const seasonId = target.season.id;
    let people = (await members.all()).filter((m) => isPresent(m));
    const handle = typeof req.query.handle === "string" ? req.query.handle.trim() : "";
    if (handle) {
      const id = await userIdForHandle(pool, handle);
      people = people.filter((m) => String(m.id) === id);
      if (!people.length) return refuse(res, 404, "common.thereNoMemberName", "There is no member by that name.");
    }
    const [seats, plans, apps, nameOf, consented] = await Promise.all([
      heldSeats(),
      plansInSeason(pool, seasonId),
      applicationsInSeason(pool, seasonId),
      seatNamer(),
      (async () => {
        const moon = thisMoon(at);
        return consentedBetween(pool, moon.from, moon.to);
      })(),
    ]);

    const tz = seasonState().timezone || "UTC";
    const consent = await consentSummaries(pool, apps, at, tz);
    const cards = people
      .map((m) => {
        const id = String(m.id);
        const { newest, filed } = latestOf(plans.filter((p) => p.userId === id));
        const mine = apps.filter((a) => a.candidateUserId === id && a.status !== "withdrawn").map((a) => appOut(a, nameOf, consent));
        const words = planWords(filed);
        const asked = apps.filter((a) => a.candidateUserId === id && sent(a));
        // The later word counts: a role asked for since the plan was filed is one they changed their mind about, and do not hand back.
        const since = new Set(asked.filter((a) => !filed?.filedAt || a.createdAt > filed.filedAt).flatMap((a) => a.seatIds));
        return {
          userId: id,
          name: String(m.name ?? "").trim() || "A member",
          handle: typeof m.handle === "string" && m.handle ? m.handle : null,
          filed: !!filed,
          sent: asked.length > 0,
          filedOn: filed?.filedAt ? civilDateKey(filed.filedAt, tz) : null,
          changedSinceFiling: changedSinceFiling(newest, filed),
          seats: (seats.get(id) ?? []).map((s) => ({ id: s.id, name: s.name })),
          handingBack: (filed?.handingBack ?? []).filter((sid) => !since.has(sid)).map((sid) => ({ id: sid, name: nameOf(sid) })),
          applications: mine,
          waiting: mine.some((a) => WAITING.includes(a.status)),
          aim: words?.aim ?? null,
          servesGoal: words?.servesGoal ?? null,
          servesGoals: words?.servesGoals ?? [],
          seasonalGoals: words?.seasonalGoals ?? [],
          questsThisMoon: { done: consented.get(id) ?? 0, min: words?.quests?.min ?? null, max: words?.quests?.max ?? null },
          measures: words?.measures ?? [],
        };
      })
      // By name, never by progress.
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.userId.localeCompare(b.userId));

    // Who holds a role now and has not yet said what happens to it next season: no application for the season
    // (a role proposal or the member door), and a filed plan that does not hand every role they hold back.
    // A role that runs by the moon asks nothing of the season, so it leaves nobody owing an answer.
    const forSeason = (c: (typeof cards)[number]) => (seats.get(c.userId) ?? []).filter((s) => !s.moonAsksOn);
    const holders = cards.filter((c) => forSeason(c).length > 0);
    const answered = (c: (typeof cards)[number]) => c.applications.length > 0 || (c.filed && forSeason(c).every((s) => c.handingBack.some((h) => h.id === s.id)));
    res.json({
      season: seasonOut(target),
      window: planWindowPayload(target, at),
      people: cards,
      filedCount: cards.filter((c) => c.filed || c.sent).length,
      memberCount: cards.length,
      notFiled: cards.filter((c) => !c.filed && !c.sent).map((c) => ({ userId: c.userId, name: c.name, handle: c.handle })),
      holderCount: holders.length,
      proposedCount: holders.filter(answered).length,
      notProposed: holders.filter((c) => !answered(c)).map((c) => ({ userId: c.userId, name: c.name, handle: c.handle, roles: forSeason(c).map((s) => s.name) })),
    });
  });

  // ── Your own ──────────────────────────────────────────────────────────────
  async function yours(req: any, res: any) {
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required", message: "Sign in to plan your season." });
      return null;
    }
    return user;
  }

  /** The one gate's word on `terms.read` for this member. Without a context the route is in a test that grants it. */
  async function readsTerms(user: any): Promise<boolean> {
    return deps.capabilityCtx ? hasCapability("terms.read", await deps.capabilityCtx(user)) : true;
  }

  /** This moon's id on the village clock, the key a moon load is stored under. */
  const moonId = (at: Date) => clock().idFor(at);

  /** This moon's load as the page reads it. */
  async function loadOut(userId: string, at: Date) {
    const l = await moonLoadOf(getPool(), userId, moonId(at));
    return l ? { cycleId: l.cycleId, level: l.level } : null;
  }

  /** The terms each seating came through, in one read, and only for a reader who may read terms. */
  async function throughOf(seats: readonly HeldRow[], termsReadable: boolean): Promise<Map<string, StoredApplication>> {
    const ids = termsReadable ? Array.from(new Set(seats.map((s) => s.heldThrough).filter((id): id is string => !!id))) : [];
    return new Map((ids.length ? await readApplications(getPool(), ids) : []).map((a) => [a.id, a]));
  }

  /** Each seat with the commitment its own agreement names, so "How much you give" starts from what was agreed. Shown to the member alone. */
  const withAgreed = (seats: readonly HeldRow[], through: ReadonlyMap<string, StoredApplication>) =>
    seats.map((s) => ({ ...s, agreedPct: (s.heldThrough ? through.get(s.heldThrough)?.settings?.clocks?.commitmentPct : null) ?? null }));

  async function mineOut(userId: string, termsReadable: boolean) {
    const at = now();
    const target = targetAt(at);
    // No season to plan still has seats in it: the profile's "Your roles" lists what the member holds either way.
    // No suggestions here: with no season there is no plan form to fill.
    if (!target) {
      const seats = await ownSeats(userId);
      return {
        season: null,
        window: null,
        plan: null,
        filed: null,
        heldSeats: withAgreed(seats, await throughOf(seats, termsReadable)),
        applications: [],
        questsThisMoon: { done: 0 },
        suggestions: null,
        cardWords: await latestCardWords(getPool(), userId),
        moonLoad: await loadOut(userId, at),
      };
    }
    const pool = getPool();
    const tz = seasonState().timezone || "UTC";
    const seasonId = target.season.id;
    const [versions, seats, apps, roles, consented] = await Promise.all([
      planVersions(pool, userId, seasonId),
      ownSeats(userId),
      applicationsInSeason(pool, seasonId, userId),
      listOrgRoles(pool),
      (async () => {
        const moon = thisMoon(at);
        return consentedBetween(pool, moon.from, moon.to);
      })(),
    ]);
    const names = new Map(roles.map((r) => [r.id, r.name]));
    const nameOf = (id: string) => names.get(id) ?? id;
    const through = await throughOf(seats, termsReadable);
    const { newest, filed } = latestOf(versions);
    // Card words carry across seasons until the member writes this season's.
    const cardWords = newest ? newest.cardWords : await latestCardWords(pool, userId);
    return {
      season: seasonOut(target),
      window: planWindowPayload(target, at),
      plan: newest
        ? {
            version: newest.version,
            aim: newest.aim,
            servesGoal: newest.servesGoal,
            servesGoals: newest.servesGoals,
            seasonalGoals: newest.seasonalGoals,
            commitments: newest.commitments ?? {},
            handingBack: newest.handingBack,
            savedOn: civilDateKey(newest.createdAt, tz),
          }
        : null,
      filed: filed ? { version: filed.version, filedOn: filed.filedAt ? civilDateKey(filed.filedAt, tz) : null } : null,
      changedSinceFiling: changedSinceFiling(newest, filed),
      sent: apps.some(sent),
      heldSeats: withAgreed(seats, through),
      applications: apps.filter((a) => a.status !== "withdrawn").map((a) => appOut(a, nameOf)),
      questsThisMoon: { done: consented.get(userId) ?? 0 },
      // Suggestions for Your part. The page shows them; nothing is saved until the member saves.
      suggestions: suggestionsFor({ held: seats, applications: apps, heldThrough: through, roles, termsReadable }),
      cardWords,
      moonLoad: await loadOut(userId, at),
    };
  }

  app.get("/api/season-plans/mine", async (req, res) => {
    const user = await yours(req, res);
    if (!user) return;
    // Applying for a seat opens at the member rung (`terms.read`); a guest is told so up front (red team U5).
    const mayApply = await readsTerms(user);
    res.json({ ...(await mineOut(String(user.id), mayApply)), mayApply });
  });

  app.put("/api/season-plans/mine", async (req, res) => {
    const user = await yours(req, res);
    if (!user) return;
    const userId = String(user.id);
    if (await overLimit(`season-plan:${userId}`, SAVES_PER_WINDOW, SAVE_WINDOW_MS)) {
      return res.status(429).json({ error: "too_many_saves", message: "That is a lot of saves in a few minutes. Wait a little and try again." });
    }
    const target = targetAt(now());
    if (!target) {
      return res.status(409).json({ error: "no_season", message: "There is no season to plan yet. Planning opens one moon before the next season starts." });
    }
    const goals = (target.season.goals ?? []).map((g) => String(g?.text ?? "").trim()).filter(Boolean);
    const parsed = parsePlanInput(req.body, { goals });
    if (!parsed.ok) return res.status(400).json({ error: parsed.error, field: parsed.field });
    const held = new Set((await heldSeats()).get(userId)?.map((s) => s.id) ?? []);
    const stray = parsed.plan.handingBack.find((id) => !held.has(id));
    if (stray) return refuse(res, 400, "season.onlyHandBackRoleHold", "You can only hand back a role you hold.", undefined, { field: "handingBack", seatId: stray });
    const pool = getPool();
    const versions = await planVersions(pool, userId, target.season.id);
    const newest = versions.length ? versions[versions.length - 1] : null;
    // A group the body leaves out keeps what the newest version holds.
    const carried = newest ? null : await latestCardWords(pool, userId);
    await insertPlanVersion(pool, userId, target.season.id, planToStore(parsed.plan, newest, carried));
    res.json(await mineOut(userId, await readsTerms(user)));
  });

  /*
   * THE CARD'S OWN EDITOR SAVES HERE. Only the groups it names: goals served
   * and how each helps, seasonal goals, card words. Every other part of the
   * plan carries from the newest version, so a card save never clears the aim,
   * the commitments or a seat handed back. It is still a new version, by the
   * same insert rule as every save. A change to card words alone leaves a
   * filed plan filed (`changedSinceFiling`).
   */
  app.put("/api/season-plans/mine/card", async (req, res) => {
    const user = await yours(req, res);
    if (!user) return;
    const userId = String(user.id);
    if (await overLimit(`season-plan:${userId}`, SAVES_PER_WINDOW, SAVE_WINDOW_MS)) {
      return res.status(429).json({ error: "too_many_saves", message: "That is a lot of saves in a few minutes. Wait a little and try again." });
    }
    const b = (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
    const stray = Object.keys(b).find((k) => !(CARD_GROUPS as readonly string[]).includes(k));
    if (stray) return refuse(res, 400, "season.cardSavesGoalsServedSeasonal", "The card saves goals served, seasonal goals and card words. The rest is saved on Your season.", undefined, { field: stray });
    if (!CARD_GROUPS.some((k) => b[k] !== undefined)) return refuse(res, 400, "season.nothingSave", "Nothing to save.", undefined, { field: "body" });
    const target = targetAt(now());
    if (!target) {
      return res.status(409).json({ error: "no_season", message: "There is no season to plan yet. Planning opens one moon before the next season starts." });
    }
    const goals = (target.season.goals ?? []).map((g) => String(g?.text ?? "").trim()).filter(Boolean);
    const served = parseServesGoals(b.servesGoals, goals);
    if (!served.ok) return res.status(400).json({ error: served.error, field: served.field });
    const seasonal = parseSeasonalGoals(b.seasonalGoals);
    if (!seasonal.ok) return res.status(400).json({ error: seasonal.error, field: seasonal.field });
    const words = parseCardWords(b.cardWords);
    if (!words.ok) return res.status(400).json({ error: words.error, field: words.field });

    const pool = getPool();
    const versions = await planVersions(pool, userId, target.season.id);
    const newest = versions.length ? versions[versions.length - 1] : null;
    const servesGoals = served.value !== undefined ? served.value : newest?.servesGoals.length ? newest.servesGoals : null;
    const plan = planToStore(
      {
        aim: newest?.aim ?? null,
        servesGoal: servesGoals?.[0]?.goal ?? null,
        servesGoals,
        commitments: newest?.commitments ?? {},
        handingBack: newest?.handingBack ?? [],
        ...(seasonal.value !== undefined ? { seasonalGoals: seasonal.value } : {}),
        ...(words.value !== undefined ? { cardWords: words.value } : {}),
      },
      newest,
      newest ? null : await latestCardWords(pool, userId),
    );
    await insertPlanVersion(pool, userId, target.season.id, plan);
    res.json(await mineOut(userId, await readsTerms(user)));
  });

  /*
   * THIS MOON'S LOAD, the member's own read from Healthy (1) to Heavy (5).
   * Owner only: the row is always the signed-in member's, and nothing in the
   * body can name anybody else. One row per member per moon on the village
   * clock; a second read the same moon replaces the first. No season is
   * needed: a moon has a load whether or not a season is being planned.
   */
  app.put("/api/season-plans/mine/load", async (req, res) => {
    const user = await yours(req, res);
    if (!user) return;
    const userId = String(user.id);
    if (await overLimit(`moon-load:${userId}`, LOADS_PER_WINDOW, SAVE_WINDOW_MS)) {
      return res.status(429).json({ error: "too_many_saves", message: "Wait a little and try again." });
    }
    const parsed = parseMoonLoad((req.body ?? {}).level);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error, field: parsed.field });
    const at = now();
    const l = await setMoonLoad(getPool(), userId, moonId(at), parsed.value);
    res.json({ moonLoad: { cycleId: l.cycleId, level: l.level } });
  });

  app.post("/api/season-plans/mine/file", async (req, res) => {
    const user = await yours(req, res);
    if (!user) return;
    const userId = String(user.id);
    if (await overLimit(`season-plan:${userId}`, SAVES_PER_WINDOW, SAVE_WINDOW_MS)) {
      return res.status(429).json({ error: "too_many_saves", message: "Wait a little and try again." });
    }
    const target = targetAt(now());
    if (!target) {
      return res.status(409).json({ error: "no_season", message: "There is no season to plan yet. Planning opens one moon before the next season starts." });
    }
    const pool = getPool();
    const versions = await planVersions(pool, userId, target.season.id);
    const newest = versions.length ? versions[versions.length - 1] : null;
    const refusal = fileRefusal(newest);
    if (refusal) return res.status(409).json({ error: "not_ready", message: refusal });
    if (newest && !newest.filedAt) await fileNewestVersion(pool, userId, target.season.id);
    res.json(await mineOut(userId, await readsTerms(user)));
  });
}
