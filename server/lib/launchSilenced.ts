/**
 * WHO ON AN OPEN LAUNCH VOTE'S ROLL CAN NO LONGER ANSWER (the coordinator's round 2 on train 150, the polish).
 *
 * A launch vote's roll is frozen when it opens. An account on it that is marked an agent's afterwards cannot vote
 * (castVote refuses it, AGENT_VOTE), so a three-founder launch can be left unable ever to carry while it reads as
 * running. Marking a founder an agent is refused since then (server/routes/agentAccounts.ts), so this is only ever
 * an account marked before that refusal; the card names it and says plainly whether the vote can still carry.
 *
 * Pure: the route hands it the frozen roll, the answers given and the agent accounts among them.
 */
export interface SilencedFacts {
  /** The ids on the frozen roll, in order. */
  roll: readonly string[];
  /** Every answer given so far, by id. */
  answers: ReadonlyMap<string, string>;
  /** The ids on the roll that are agent accounts now. */
  agents: ReadonlySet<string>;
  /** How many yeses carry the vote. */
  yesNeeded: number;
}

export interface Silenced {
  /** The ids on the roll whose answer cannot be given: agent accounts that have not answered. */
  silenced: string[];
  /** How many people on the roll can still answer. */
  canStillAnswer: number;
  /** Yeses given so far by people on the roll. */
  yesSoFar: number;
  /** Even if everybody who can still answer says yes, the vote does not reach its yeses. */
  cannotCarry: boolean;
}

export function launchSilenced(f: SilencedFacts): Silenced {
  const silenced = f.roll.filter((id) => f.agents.has(id) && !f.answers.has(id));
  const people = f.roll.filter((id) => !f.agents.has(id));
  const yesSoFar = people.filter((id) => f.answers.get(id) === "yes").length;
  const canStillAnswer = people.filter((id) => !f.answers.has(id)).length;
  return { silenced, canStillAnswer, yesSoFar, cannotCarry: yesSoFar + canStillAnswer < f.yesNeeded };
}
