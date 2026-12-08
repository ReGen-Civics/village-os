/**
 * THE VOTE'S REFUSALS THAT HAVE A CODE (phase 2a of the no-hard-coded-English effort; server/lib/refuse.ts).
 *
 * `castVote` (server/lib/ballots.ts) answers `{ ok: false, error }` and its tests hold that exact shape, so
 * the code is not added there. The route asks this table instead: an `error` it knows goes out with its code,
 * and one it does not (a ballot "already closed" names a status word, which needs a code of its own first)
 * goes out as it always did. The English is written once here, and the gate reads it from here.
 */
import { refusalWords, type RefusalWords } from "./refuse";

const VOTE_REFUSALS: readonly RefusalWords[] = [
  refusalWords("ballot.vote.choice", "A vote is yes, no, or abstain"),
  refusalWords("ballot.vote.noBallot", "No such ballot"),
  refusalWords("ballot.vote.ended", "The voting period has ended. Votes are locked until a human closes the ballot"),
  refusalWords("ballot.vote.consentReason", "A no in consent mode is an objection, and an objection carries its reasoning. Say why"),
  refusalWords("ballot.vote.outsideElectorate", "You are outside this ballot's electorate, so this vote is not open to you"),
  refusalWords("ballot.vote.warning", "A warning on your account is holding voting back at the moment, so you were not on the roll when this vote opened"),
  refusalWords("ballot.vote.notOnRoll", "You are not on this ballot's roll. Voting is not open to your account at the moment, so you were not on the roll when this vote opened"),
  refusalWords("ballot.vote.rollFrozen", "You are not on this ballot's roll. It froze when this vote opened and you were not on it then. A vote opened from now on takes the roll as it stands at that moment"),
];

/** The refusal `castVote` returned, with its code when this table knows the sentence. */
export function voteRefusal(error: string): { error: string; code?: string } {
  const known = VOTE_REFUSALS.find((w) => w.error === error);
  return known ? { error, code: known.code } : { error };
}
