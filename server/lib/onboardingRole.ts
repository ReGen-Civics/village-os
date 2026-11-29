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
 * WHAT IT IS NOT. It grants no capability and is not `org.seat`. That power also
 * seats anyone in any role with no application, ends seatings and decides seat
 * claims and renewals, none of which the ruling reaches; so the people here are
 * ADDED to the deciders of an application (`applicationDeciders`,
 * `withOnboardingPeople`) and to nothing else. When the village holds
 * `org.seat`, or nobody holds it live, an application goes by ballot, and the
 * role does not take that vote from the village (`withOnboardingPeople`).
 */
import type { Pool, PoolConnection } from "mysql2/promise";
import type { HandOpenerRule } from "../../shared/powerHands";
import { liveHoldersOfRole, roleNamesById } from "../repos/applicationReview";
import { agentIdsAmong } from "../repos/users";
import { cameThroughAnAgent } from "./adminUncapped";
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
  const roleId = onboardingRoleId();
  if (!roleId) return [];
  const holders = await liveHoldersOfRole(db, roleId);
  if (holders.length === 0) return [];
  const agents = await agentIdsAmong(db, holders);
  return holders.filter((id) => !agents.has(id));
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

/** The power that places people in roles, which an application's deciders hold. */
const SEAT_POWER = "org.seat";

/**
 * WHO TAKES AN APPLICATION THROUGH ITS STEPS: the live holders of `org.seat`
 * and the people holding the onboarding role. For an application's own acts
 * only (shortlist, references, the final conversation, the scorecards, the
 * conversations' notes); never `liveHoldersOf("org.seat")` itself.
 */
export async function applicationDeciders(deps: { getPool(): Pool; liveHoldersOf(capability: string): Promise<string[]> }): Promise<string[]> {
  const [seat, people] = await Promise.all([deps.liveHoldersOf(SEAT_POWER), onboardingPeople(deps.getPool())]);
  return Array.from(new Set([...seat, ...people]));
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
 * welcoming role and holds no `org.seat`: the role, never the person, as
 * `org.seat@<role>` does for a holder of the power. Null when they hold the power.
 */
export async function welcomingAuthority(db: Db, actorId: string, seatHolders: readonly string[]): Promise<{ authority: string; roleName: string | null } | null> {
  if (seatHolders.includes(actorId) || !(await isOnboardingPerson(db, actorId))) return null;
  const roleId = onboardingRoleId();
  return { authority: `${ONBOARDING_ROLE_VARIABLE}@${roleId}`.slice(0, 64), roleName: (await roleNamesById(db, [roleId])).get(roleId) ?? null };
}
