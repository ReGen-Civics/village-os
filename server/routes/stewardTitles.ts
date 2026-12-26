/**
 * MAKING A STEWARD, WITH THE POWERS THEY HOLD FROM THAT MOMENT
 * (docs/POWER_SOURCES.md 2.4; the lead, 28 Nov 2026, Q21 approved).
 *
 *   GET  /api/governance/stewards   every live steward, and the powers each holds by the title
 *   POST /api/governance/stewards   { userId, capabilities?, reason?, confirm: true }
 *
 * WHO. Before the Game starts, a founder (account role `founder`, never an
 * agent). After it starts, nobody here: a new steward is made by a village
 * vote, the `role_seat` ballot on the Steward seat, whose close gives the title
 * beside the seat. Never an admin alone, because the title brings the money
 * powers.
 *
 * WHAT. `capabilities` left out gives every power a steward may hold
 * (`stewardScopeAllowed`: the hand-on powers, less the veto and anything the
 * village holds). Named, it is exactly that list. The answer says which.
 *
 * RECORDED. One transaction writes the title, its powers and one history row
 * per power (`power_events`), with who chose and why, and the village's record
 * gets an audit line.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { villageHeldCapabilities } from "../lib/capabilityHolding";
import { recordEvent } from "../lib/events";
import { isExampleUser } from "../lib/examples";
import { findPerson } from "../lib/foundPerson";
import { founderPowerStands } from "../lib/gameStart";
import { STEWARD_ROLE_ID } from "../lib/stewardship";
import { STEWARD_TITLE_WORDS, makeSteward, stewardScopeAllowed, stewardsByTitle } from "../lib/stewardTitle";
import { isAgentAccount } from "../repos/agentAccounts";
import { refuse } from "../lib/refuse";

/** The path, for callers and tests; the registrations below spell it out, because the route readers read literals. */
export const STEWARDS_PATH = "/api/governance/stewards";

export const STEWARD_DOOR_WORDS = {
  notFounder: "Before the Game starts, a founder makes a new steward.",
  afterStart:
    "Since the Game started, a new steward is made by a village vote: open a role_seat ballot on the Steward role, and the steward holds every power from the moment it carries.",
  unconfirmed: "Confirm it. From then on this person holds every power named here until they pass it on, or somebody takes the title away.",
  noSuchPerson: "There is nobody here with that id.",
  example: "A standing example cannot be made a steward.",
  tooMany: "That is a lot of stewards at once. Wait a few minutes and try again.",
} as const;

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "overLimit" | "members">;

export function register(app: Express, deps: Deps): void {
  app.get("/api/governance/stewards", async (req, res) => {
    const user = await deps.authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const pool = deps.getPool();
    const stewards = await stewardsByTitle(pool);
    res.json({
      stewards: stewards.map((t) => ({ userId: t.userId, since: t.givenAt, byVote: !!t.givenByBallotId, capabilities: t.capabilities })),
      allowed: stewardScopeAllowed(await villageHeldCapabilities(pool)),
    });
  });

  app.post("/api/governance/stewards", async (req, res) => {
    const user = await deps.authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const actorId = String(user.id);
    if (await deps.overLimit(`steward-title:${actorId}`, 10, 10 * 60 * 1000)) return refuse(res, 429, "steward.lotStewardsOnceWaitFew", STEWARD_DOOR_WORDS.tooMany);
    const pool = deps.getPool();
    // Who may act first, so somebody who may not learns nothing about the rest of the request.
    if (!(await founderPowerStands(pool))) {
      return refuse(res, 409, "steward.sinceGameStartedNewSteward", STEWARD_DOOR_WORDS.afterStart, undefined, { ballots: ["role_seat"], roleId: STEWARD_ROLE_ID });
    }
    if (user.role !== "founder" || (await isAgentAccount(pool, actorId))) return refuse(res, 403, "steward.beforeGameStartsFounderMakes", STEWARD_DOOR_WORDS.notFounder);
    const person = await findPerson(deps.members, req.body?.userId);
    if (!person) return refuse(res, 404, "steward.thereNobodyHereId", STEWARD_DOOR_WORDS.noSuchPerson);
    const userId = String(person.id);
    if (isExampleUser(person)) return refuse(res, 409, "steward.standingExampleCannotMadeSteward", STEWARD_DOOR_WORDS.example);
    if (req.body?.confirm !== true) return refuse(res, 400, "steward.confirmThenPersonHoldsEvery", STEWARD_DOOR_WORDS.unconfirmed);
    const made = await makeSteward(pool, {
      userId,
      capabilities: req.body?.capabilities,
      givenBy: actorId,
      reason: typeof req.body?.reason === "string" ? req.body.reason : null,
      villageHeld: await villageHeldCapabilities(pool),
    });
    if (!made.ok) return res.status(made.status).json({ error: made.error, code: made.code });
    void recordEvent(pool, {
      kind: "audit",
      text: `title:steward-given:${userId}:${made.capabilities.length}`,
      actorUserId: actorId,
      entityType: "user",
      entityRef: userId,
      audience: "admin",
    });
    res.json({ success: true, titleId: made.titleId, capabilities: made.capabilities });
  });
}

export { STEWARD_TITLE_WORDS };
