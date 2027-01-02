/**
 * A ROLE PROPOSAL'S MINIMUM OF YESES, CHECKED WHENEVER THE ASKED GROUP OR THE MINIMUM MOVES (the lead, 8 Dec 2026,
 * finding 57: "a stored minimum of yeses is checked again whenever the asked group changes (the asked roles narrowed,
 * a holder leaves, or a change set sets it). Count only distinct live holders, never the proposer.").
 *
 * One function for both doors that write a dial: the dial write (server/lib/dialWrite.ts, `PUT
 * /api/admin/variables/:key`) and a change set's validation (server/lib/changeset.ts `validateElements`, before
 * anything is written). Each hands in the values it is about to leave behind; a dial it does not move is read as it
 * stands. The count is the distinct live holders of the consenting roles (or, with that dial blank, of every role in a
 * circle), and a round never asks its proposer, so the most every round can reach is `sureYeses` of it
 * (shared/proposalAskedRoles.ts).
 *
 * A holder leaving cannot be refused, so that case is surfaced on the proposal instead (server/lib/roleProposals.ts
 * `stuckRound` and `runStuckRounds`).
 */
import type { Pool } from "mysql2/promise";
import { ANCHOR_WORD, minYesesAboveAsked, minYesesWanted, roleIdsOf, ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_MIN_CONSENTS_KEY } from "../../shared/proposalAskedRoles";
import { refusalWords, type RefusalWords } from "./refuse";
import { anchorCircleIdOnly, holdersInAnyCircle, holdersOfRoles, rolesInCircle } from "../repos/askedHolders";
import { stringVar } from "./variables";

/**
 * The most people a role proposal's round can ask now, read the way `circleAsksFor` asks: the distinct live holders of
 * the consenting roles ("anchor" naming every role in the anchor circle), or, when the dial names none, of every role
 * seated in a circle. Read from server/repos/askedHolders.ts alone, so a change set's validation that asks it never
 * reaches the seat settings model (shared/seatSettings.boundary.test.ts).
 */
export async function peopleAskable(db: Pool, consentDial: string): Promise<{ count: number; byRole: boolean }> {
  const ids = roleIdsOf(consentDial);
  let roles = [...ids];
  if (ids.includes(ANCHOR_WORD)) {
    const anchor = await anchorCircleIdOnly(db);
    const inAnchor = anchor ? await rolesInCircle(db, anchor) : [];
    roles = [];
    for (const id of ids.flatMap((x) => (x === ANCHOR_WORD ? inAnchor : [x]))) if (!roles.includes(id)) roles.push(id);
  }
  if (roles.length) return { count: new Set((await holdersOfRoles(db, roles)).map((h) => h.userId)).size, byRole: true };
  return { count: (await holdersInAnyCircle(db)).length, byRole: false };
}

/** Why these dial values cannot stand together, or null. Reads the database only when a minimum is set. */
export async function askedGroupRefusal(pool: Pool, moving: Readonly<Record<string, string>>): Promise<{ key: string; words: RefusalWords } | null> {
  const movesMin = ROLE_PROPOSAL_MIN_CONSENTS_KEY in moving;
  const movesRoles = ROLE_PROPOSAL_CONSENT_ROLES_KEY in moving;
  if (!movesMin && !movesRoles) return null;
  const min = movesMin ? moving[ROLE_PROPOSAL_MIN_CONSENTS_KEY] : stringVar(ROLE_PROPOSAL_MIN_CONSENTS_KEY);
  if (minYesesWanted(min) === null) return null;
  const roles = movesRoles ? moving[ROLE_PROPOSAL_CONSENT_ROLES_KEY] : stringVar(ROLE_PROPOSAL_CONSENT_ROLES_KEY);
  const asked = await peopleAskable(pool, roles);
  const above = minYesesAboveAsked(min, asked.count, asked.byRole);
  if (!above) return null;
  const v = above.values;
  if (movesMin) {
    const words =
      above.kind === "rolesOne"
        ? refusalWords("dial.minYesesAboveAskedRolesOne", "Only 1 person holds the roles asked, so a round can never reach {value} yeses. Choose 1 or fewer, or ask more roles.", { value: v.value })
        : above.kind === "roles"
          ? refusalWords("dial.minYesesAboveAskedRoles", "{asked} people hold the roles asked, and nobody is asked about their own proposal, so a round one of them proposes can never reach {value} yeses. Choose {sure} or fewer, or ask more roles.", { asked: v.asked, value: v.value, sure: v.sure })
          : above.kind === "circleOne"
            ? refusalWords("dial.minYesesAboveCircleOne", "Only 1 person holds a role in the village's circles, so a round can never reach {value} yeses. Choose 1 or fewer, or give roles to more people.", { value: v.value })
            : refusalWords("dial.minYesesAboveCircle", "{asked} people hold roles in the village's circles, and nobody is asked about their own proposal, so a round one of them proposes can never reach {value} yeses. Choose {sure} or fewer, or give roles to more people.", { asked: v.asked, value: v.value, sure: v.sure });
    return { key: ROLE_PROPOSAL_MIN_CONSENTS_KEY, words };
  }
  const words =
    above.kind === "rolesOne"
      ? refusalWords("dial.askedRolesBelowMinYesOne", "These roles are held by only 1 person, so a round could never reach the {value} yeses the village sets. Lower the fewest yeses to 1 first, or name more roles.", { value: v.value })
      : above.kind === "roles"
        ? refusalWords("dial.askedRolesBelowMinYes", "These roles are held by {asked} people, and nobody is asked about their own proposal, so a round one of them proposes could never reach the {value} yeses the village sets. Lower the fewest yeses to {sure} first, or name more roles.", { asked: v.asked, value: v.value, sure: v.sure })
        : above.kind === "circleOne"
          ? refusalWords("dial.askedCircleBelowMinYesOne", "With no roles named, only 1 person holds a role in the village's circles, so a round could never reach the {value} yeses the village sets. Lower the fewest yeses to 1 first, or name the roles that consent.", { value: v.value })
          : refusalWords("dial.askedCircleBelowMinYes", "With no roles named, {asked} people hold roles in the village's circles, and nobody is asked about their own proposal, so a round one of them proposes could never reach the {value} yeses the village sets. Lower the fewest yeses to {sure} first, or name the roles that consent.", { asked: v.asked, value: v.value, sure: v.sure });
  return { key: ROLE_PROPOSAL_CONSENT_ROLES_KEY, words };
}
