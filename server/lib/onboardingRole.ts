/**
 * THE ROLE THAT WELCOMES PEOPLE (Rye, 29 Nov 2026). The village names one role
 * in `org.onboarding_role`, and the people holding it take an applicant through
 * the whole process: "this role would need to be able to see these applicants,
 * that's the whole point ... This role also has full ability to move roles
 * through the process, send replies, edit the cards, and accept or deny
 * applicants." Earlier the same day, for the read alone: "Yes, let them".
 *
 * ONE PREDICATE, in two shapes:
 *
 *   onboardingPeople(db)            the live holders of the role who are PEOPLE:
 *                                   `liveHoldersOfRole` minus every account
 *                                   marked an agent's (`users.is_agent = 1`).
 *   welcomesPeople(req, db, user)   the same for one request, which also refuses
 *                                   a call through the connector or an agent
 *                                   token (`cameThroughAnAgent`), the way
 *                                   `voiceViewerOf` refuses one.
 *
 * Agents never DECIDE or ACT: an agent account seated in the role gets none of
 * this through the role, and every write stays a person's (ALWAYS_A_PERSON).
 * A holder's own agent may READ what the holder may read when the holder asks
 * it (Rye, 29 Nov 2026: "Agents can read applications if their role tells them
 * to and has the power (for example me asking my agents to)"), so the deciders'
 * rule and the reads count the holder through the connector; `welcomesPeople`
 * still refuses a connector call on the doors it guards.
 *
 * THE ROLE THAT DECIDES BESIDE IT (Rye, 29 Nov 2026: "Community building
 * steward", asked who the community lead role is among the people who decide
 * applicants before the village is handed the placing power). The village
 * names it in `org.community_role`; the platform names no village's chart, so
 * it is empty by default. Its live holders who are PEOPLE (the same filter)
 * join the welcoming role's people where an application is DECIDED, and only
 * there: `applicantDeciderPeople` is the union, and the decide rules
 * (`withOnboardingPeople` over it), the stage moves (`applicationDeciders`) and
 * the substance a decider reads (which follows the decide rule) all read it.
 * The welcoming role's other doors (the desk's settings and links, letter
 * drafts, role cards, the first reply, start-now, and reading every
 * application even where a ballot decides it) stay with `org.onboarding_role`
 * alone, through `onboardingPeople` and `welcomesPeople`.
 *
 * WHAT IT IS NOT. It grants no capability and is not `org.seat`. That power also
 * seats anyone in any role with no application, ends seatings and decides seat
 * claims and renewals, none of which the ruling reaches; so the people here are
 * ADDED to the deciders of an application (`applicationDeciders`,
 * `withOnboardingPeople`) and to nothing else. When the village holds
 * `org.seat`, or nobody holds it live, an application goes by ballot, and the
 * role does not take that vote from the village (`withOnboardingPeople`).
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import { isVillageHeld, type Capability } from "../../shared/capabilities";
import { whoMayPutHandToVillage, type HandOpenerRule } from "../../shared/powerHands";
import { liveHoldersOfRole, roleNamesById } from "../repos/applicationReview";
import { agentIdsAmong } from "../repos/users";
import { cameThroughAnAgent } from "./adminUncapped";
import { villageHeldCapabilities } from "./capabilityHolding";
import { stringVar } from "./variables";

type Db = Pool | PoolConnection;

/** The variable naming the role that welcomes people. */
export const ONBOARDING_ROLE_VARIABLE = "org.onboarding_role";

/** The role the village names to welcome people, or "" when it names none. */
export function onboardingRoleId(): string {
  return stringVar(ONBOARDING_ROLE_VARIABLE).trim();
}

/** The people holding the onboarding role now: never an example, a documented holder, or an agent's account. */
export async function onboardingPeople(db: Db): Promise<string[]> {
  return peopleHolding(db, onboardingRoleId());
}

/** The variable naming the role that decides applicants beside the welcoming role (Rye, 29 Nov 2026). */
export const COMMUNITY_ROLE_VARIABLE = "org.community_role";

/** The role the village names to decide applicants beside the welcoming role, or "" when it names none. */
export function communityRoleId(): string {
  return stringVar(COMMUNITY_ROLE_VARIABLE).trim();
}

/** The live holders of one role who are PEOPLE: never an example, a documented holder, or an agent's account. */
async function peopleHolding(db: Db, roleId: string): Promise<string[]> {
  if (!roleId) return [];
  const holders = await liveHoldersOfRole(db, roleId);
  if (holders.length === 0) return [];
  const agents = await agentIdsAmong(db, holders);
  return holders.filter((id) => !agents.has(id));
}

/** The people holding the community role now, by the same people-only filter as the welcoming role. */
export async function communityPeople(db: Db): Promise<string[]> {
  return peopleHolding(db, communityRoleId());
}

/**
 * THE PEOPLE WHO DECIDE AN APPLICATION BESIDE THE PLACING POWER: the welcoming role's people and the community role's,
 * once each. The one union every decide rule and stage move reads; never the welcoming role's other doors.
 */
export async function applicantDeciderPeople(db: Db): Promise<string[]> {
  const [welcome, community] = await Promise.all([onboardingPeople(db), communityPeople(db)]);
  return Array.from(new Set([...welcome, ...community]));
}

/** Whether this account is one of the people holding the onboarding role now. */
export async function isOnboardingPerson(db: Db, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  return (await onboardingPeople(db)).includes(String(userId));
}

/**
 * The per-request check: a person holding the onboarding role, asking for
 * themself. Refused through the connector or an agent token, whatever the
 * account holds.
 */
export async function welcomesPeople(req: unknown, db: Db, user: { id?: unknown } | null | undefined): Promise<boolean> {
  if (cameThroughAnAgent(req)) return false;
  const id = user?.id != null ? String(user.id) : null;
  return isOnboardingPerson(db, id);
}

/**
 * The same holder, for a READ door alone: the holder's own agent through the
 * connector reads what the holder reads (Rye, 29 Nov 2026: "Agents can read
 * applications if their role tells them to and has the power (for example me
 * asking my agents to)"). An agent ACCOUNT seated in the role still counts for
 * nothing (`onboardingPeople`). Every write keeps `welcomesPeople`, which
 * refuses the connector (ALWAYS_A_PERSON).
 */
export async function welcomesPeopleToRead(db: Db, user: { id?: unknown } | null | undefined): Promise<boolean> {
  const id = user?.id != null ? String(user.id) : null;
  return isOnboardingPerson(db, id);
}

/** The power that places people in roles, which an application's deciders hold. */
const SEAT_POWER = "org.seat";

/**
 * WHO TAKES AN APPLICATION THROUGH ITS STEPS: the live holders of `org.seat`
 * and the people who decide beside them (`applicantDeciderPeople`: the
 * welcoming role and the community role). For an application's own acts
 * only (shortlist, references, the final conversation, the scorecards, the
 * conversations' notes); never `liveHoldersOf("org.seat")` itself.
 *
 * The community role decides "before the village is handed the placing power" (Rye, 29 Nov 2026), so its people
 * count here only where they count in the decide rule (`peopleDecide`): once the village holds `org.seat` they
 * move no stage. The welcoming role's people are left as they were.
 */
export async function applicationDeciders(deps: { getPool(): Pool; liveHoldersOf(capability: string): Promise<string[]> }): Promise<string[]> {
  const pool = deps.getPool();
  const [seat, welcome, community, held] = await Promise.all([deps.liveHoldersOf(SEAT_POWER), onboardingPeople(pool), communityPeople(pool), villageHeldCapabilities(pool)]);
  const rule = whoMayPutHandToVillage(isVillageHeld(SEAT_POWER as Capability, held), seat);
  return Array.from(new Set([...seat, ...welcome, ...(peopleDecide(rule) ? community : [])]));
}

/**
 * Whether the people beside the placing power decide under this rule: the same reading `withOnboardingPeople`
 * makes. A role holds the power live, or nobody holds it before any hand-off: yes. The village holds it (its
 * ballot), or a scaffolding carries it: no.
 */
export function peopleDecide(rule: HandOpenerRule): boolean {
  return rule.who === "live-holders" || (rule.who === "any-member" && rule.because === "nobody-holds-it");
}

/**
 * WHO DECIDES AN APPLICATION: the raised-hand rule over `org.seat`, with the
 * onboarding people added beside its live holders. Only when a role holds the
 * power and somebody sits in it: when the village holds it, or nobody holds it
 * live, the rule is a ballot and stays exactly as it was (a question for Rye,
 * not this file's to answer).
 */
export function withOnboardingPeople(rule: HandOpenerRule, people: readonly string[]): HandOpenerRule {
  if (people.length === 0) return rule;
  if (rule.who === "live-holders") return { ...rule, holders: Array.from(new Set([...rule.holders, ...people])) };
  // Nobody holds the placing power live, and the village has not been handed it: the welcoming role decides (Rye,
  // 29 Nov 2026: "Yes! Absolutely my operations role ... get to"). The village's own ballot ("village-holds-it") and the
  // scaffolding are left as they are.
  if (rule.who === "any-member" && rule.because === "nobody-holds-it") return { who: "live-holders", because: "a-role-holds-it", holders: Array.from(new Set(people)) };
  return rule;
}

/**
 * The authority an adoption records when the adopter decided through the
 * welcoming role or the community role and holds no `org.seat`: the role, never
 * the person, as `org.seat@<role>` does for a holder of the power. The welcoming
 * role is named first when somebody holds both. Null when they hold the power.
 */
export async function deciderAuthority(db: Db, actorId: string, seatHolders: readonly string[]): Promise<{ authority: string; roleName: string | null } | null> {
  if (seatHolders.includes(actorId)) return null;
  const through = (await isOnboardingPerson(db, actorId))
    ? { variable: ONBOARDING_ROLE_VARIABLE, roleId: onboardingRoleId() }
    : (await communityPeople(db)).includes(actorId)
      ? { variable: COMMUNITY_ROLE_VARIABLE, roleId: communityRoleId() }
      : null;
  if (!through) return null;
  return { authority: `${through.variable}@${through.roleId}`.slice(0, 64), roleName: (await roleNamesById(db, [through.roleId])).get(through.roleId) ?? null };
}
