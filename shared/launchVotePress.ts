/**
 * WHAT THE NEXT PRESS ON THE LAUNCH VOTE DOES, for the sentence a founder reads before they press.
 *
 * The launch vote carries the moment enough of its roll have said yes with no "no" standing (`carriesAtOnce`,
 * shared/ballotSubjects.ts), in the same request as the vote that met it. So one press can start the Game, and it is not
 * always a yes: with the yeses in and one "no" holding the vote, changing that "no" to abstain starts it too.
 *
 * It reads the ballot's own frozen numbers through `atOnceEvaluation`, the function the close runs, and decides nothing:
 * shared/launchVotePress.test.ts holds it to `evaluateBallot` for every answer on small rolls. Null for any other ballot.
 */
import { atOnceEvaluation } from "./ballotSubjects";
import type { VoteChoice } from "./governanceEngine";

export interface LaunchVotePress {
  /** How many have said yes, and how many must. */
  yes: number;
  needed: number;
  /**
   * `yes`: this reader's yes starts the Game. `lift`: only their own no holds it, and yes or abstain starts it.
   * `held`: somebody else's no holds it. `short`: more yeses are needed first.
   */
  next: "yes" | "lift" | "held" | "short";
}

export function launchVotePress(ballot: {
  subjectType: string;
  quorumPct: number;
  electorateCount: number;
  /** Every seat on this roll is frozen at one, so a tally is a count of people. */
  tallies: { yesW: number; noW: number };
  /** This reader's own answer, or null: not given, or given for them by the person they follow, which never counts here. */
  mine: VoteChoice | null;
}): LaunchVotePress | null {
  const rule = atOnceEvaluation(ballot.subjectType, ballot);
  if (!rule) return null;
  const yes = Math.round(ballot.tallies.yesW);
  const needed = rule.minYesHeads;
  const othersYes = yes - (ballot.mine === "yes" ? 1 : 0);
  const othersNo = Math.round(ballot.tallies.noW) - (ballot.mine === "no" ? 1 : 0);
  if (othersNo > 0) return { yes, needed, next: "held" };
  if (ballot.mine === "no" && othersYes >= needed) return { yes, needed, next: "lift" };
  return { yes, needed, next: othersYes + 1 >= needed ? "yes" : "short" };
}
