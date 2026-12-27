/**
 * `GET /api/admin/launch/preflight`: every condition for opening the launch
 * vote, with its proof, and what changes when it carries. READ-ONLY.
 *
 * The card is `launchPreflight` (server/lib/launchPreflight.ts) and the list
 * of changes is `launchCarryChanges` (server/lib/launchCarryChanges.ts). Both
 * are pure. This file is the reading, and each fact comes from where the
 * launch page and the propose route already read it:
 *
 *   the stones          `launchStatus`, the launch page's own read
 *   governance          the lifecycle the propose route checks
 *   the roll, the slate, the season, the selection
 *                       `carryFacts`, the read the carry list is built from
 *   the open vote       `openBallotFor` and `voteCount`
 *   who can be named    `catalystRoster`, the list the proposer picks from
 *   who chose the hand-over
 *                       `readLaunchSelection`
 *
 * It writes nothing, takes no lock and opens no ballot. `?lang=es` answers in
 * Spanish. Whoever `isAdmin` lets read the launch page may read it.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { LAUNCH_SUBJECT_REF, VILLAGE_LAUNCH } from "../../shared/ballotSubjects";
import { openBallotFor, voteCount } from "../lib/ballots";
import type { LaunchStatus } from "../lib/launch";
import { carryLangFrom, launchCarryChanges, type CarryFacts } from "../lib/launchCarryChanges";
import { readLaunchSelection } from "../lib/launchHandover";
import { launchPreflight, villageDay, type PreflightFacts } from "../lib/launchPreflight";
import { askedByAnAgent } from "../lib/launchProposal";
import type { Person } from "../lib/launchCarryChanges";
import { catalystRoster } from "../repos/users";
import { register as registerRoad, type RoadPersonDeps } from "./road";

export type PreflightDeps = Pick<AppDeps, "isAdmin" | "getPool"> & {
  /** The facts the carry list is built from (`carryFacts`, server/routes/launchCarryChanges.ts). */
  carryFacts(): Promise<CarryFacts>;
  /** The launch checklist as the launch page reads it. */
  launchStatus(): Promise<LaunchStatus>;
  /** Governance is on for members: the lifecycle the propose route checks. */
  governanceOn(): boolean;
  /** The founders who may open the vote today: `launchRoll("founders").founders`, people present here. */
  openers(): Promise<Person[]>;
  /** The village's clock (`seasonState().timezone`), the one the propose notice reads. */
  timezone(): string;
};


/**
 * Every fact the card is built from. Reads only.
 *
 * A caller that has already read the launch rows hands them in (`given`), so
 * one answer never holds two readings of the same row (server/routes/road.ts).
 */
export async function preflightFacts(deps: PreflightDeps, given?: LaunchStatus): Promise<PreflightFacts> {
  const pool = deps.getPool();
  const [carry, status, open, roster, selection, openers] = await Promise.all([
    deps.carryFacts(),
    given ?? deps.launchStatus(),
    openBallotFor(pool, VILLAGE_LAUNCH, LAUNCH_SUBJECT_REF),
    catalystRoster(pool),
    readLaunchSelection(pool),
    deps.openers(),
  ]);
  const zone = deps.timezone();
  const dayOf = (v: unknown) => villageDay(v, zone);
  // The propose route names a steward only from the founders on the vote's roll (`launchSlateProblem`).
  const onTheRoll = new Set(carry.roll.onIt.map((p) => p.id));
  return {
    carry,
    openStones: status.items
      .filter((i) => i.severity === "blocking" && i.state !== "ok" && i.carriedByVote !== true)
      .map((i) => ({ id: i.id, title: i.title, fixAt: i.fixAt })),
    carriedOpen: status.carriedOpen.map((c) => c.title),
    governanceOn: deps.governanceOn(),
    voteOpen: open ? { answered: await voteCount(pool, open.id), onTheRoll: Number(open.electorateCount ?? 0), closesOn: dayOf(open.closesAt) } : null,
    candidates: roster.filter((r) => onTheRoll.has(r.id)).map((r) => ({ id: r.id, name: carry.nameOf(r.id) })),
    openers,
    timeZone: zone,
    handoverChosen: selection.chosenAt ? { by: selection.chosenBy ? carry.nameOf(selection.chosenBy) : "", on: dayOf(selection.chosenAt) } : null,
  };
}

export function register(app: Express, deps: PreflightDeps & RoadPersonDeps): void {
  // The road to launch as one list shares every one of these deps, so it is registered from here.
  registerRoad(app, deps);
  app.get("/api/admin/launch/preflight", async (req, res) => {
    if (!(await deps.isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const lang = carryLangFrom(req.query.lang);
    const facts = await preflightFacts(deps);
    // The same list as `GET /api/admin/launch/carry-changes`, and to an agent as that route gives it: with no amount.
    const forAnAgent = await askedByAnAgent(req, deps.getPool());
    res.json({ ...launchPreflight(facts, lang), changes: launchCarryChanges({ ...facts.carry, forAnAgent }, lang) });
  });
}
