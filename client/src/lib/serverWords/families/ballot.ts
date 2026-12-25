/**
 * The words of the "ballot" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "ballot.agentAccountDoesNotVote": msg({ message: "An agent account does not vote. Votes are cast by the people of the village", context: "server message: ballots" }),
  "ballot.ballotAlreadyOpenOneDecision": msg({ message: "A ballot is already open on this. One decision, one ballot", context: "server message: ballots" }),
  "ballot.ballotClosed": msg({ message: "This ballot has closed", context: "server message: ballots" }),
  "ballot.callingOffVoteRecordsWhy": msg({ message: "Calling off a vote records why, in a human sentence. The reason is required", context: "server message: ballots" }),
  "ballot.closingBallotRecordsOutcomeHuman": msg({ message: "Closing a ballot records the outcome in a human sentence. The note is required", context: "server message: ballots" }),
  "ballot.electorateSTotalVotingWeight": msg({ message: "The electorate's total voting weight is zero, so no vote could ever count. Allocate weight before opening a ballot", context: "server message: ballots" }),
  "ballot.everyRulingCarriesItsReasoning": msg({ message: "Every ruling carries its reasoning. Say why", context: "server message: ballots" }),
  "ballot.leftVillageCannotCastVote": msg({ message: "You have left the village, so you cannot cast a vote here now. Any vote you cast before you left still stands", context: "server message: ballots" }),
  "ballot.leftVillageCannotFileObjection": msg({ message: "You have left the village, so you cannot file an objection here now. Any objection you filed before you left still stands", context: "server message: ballots" }),
  "ballot.memberSAlreadyVotedDiscarding": msg({ message: "{votes} member(s) have already voted on this. Discarding votes that are already cast takes a proposal.decide holder or an admin. Close it and record the outcome instead", context: "server message: ballots" }),
  "ballot.noLongerHoldFounderRole": msg({ message: "You no longer hold the founder role, so you cannot answer the village's launch vote. A yes you gave was taken off it when the role was stood down", context: "server message: ballots" }),
  "ballot.nobodyEligibleVoteBallotRefuses": msg({ message: "Nobody is eligible to vote on this, so the ballot refuses to open. Check who holds ballot.vote and, in custom mode, who holds weight", context: "server message: ballots" }),
  "ballot.noticeVoteNotCalledOff": msg({ message: "This vote can stop a steward's answer to their own offer, so nobody calls it off. It runs its whole time.", context: "server message: ballots" }),
  "ballot.noticeVoteRunsItsDays": msg({ message: "This vote can stop a steward's answer to their own offer, so it runs its whole time. Nobody closes it early.", context: "server message: ballots" }),
  "ballot.objectionAlreadyRuledDoesNot": msg({ message: "That objection is already ruled, or does not exist", context: "server message: ballots" }),
  "ballot.objectionItsReasoningSayWhat": msg({ message: "An objection is its reasoning. Say what consequence or risk you see", context: "server message: ballots" }),
  "ballot.objectionsBelongConsentBallotsVoting": msg({ message: "Objections belong to consent ballots. On a voting ballot, vote no and say why", context: "server message: ballots" }),
  "ballot.objectionsComeBallotSOwn": msg({ message: "Objections come from the ballot's own electorate", context: "server message: ballots" }),
  "ballot.otherPeopleVotedLaunchNo": msg({ message: "Other people have voted on the launch, so it can no longer be called off. It carries the moment enough of its roll have said yes with nobody saying no, and otherwise it runs its whole window.", context: "server message: ballots" }),
  "ballot.rulingIntegratedConcernWithdrawn": msg({ message: "A ruling is integrated, concern, or withdrawn", context: "server message: ballots" }),
  "ballot.someoneElseClosedBallotFirst": msg({ message: "Someone else closed this ballot first", context: "server message: ballots" }),
  "ballot.vote.choice": msg({ message: "A vote is yes, no, or abstain", context: "server message: voting" }),
  "ballot.vote.consentReason": msg({ message: "A no in consent mode is an objection, and an objection carries its reasoning. Say why", context: "server message: voting" }),
  "ballot.vote.ended": msg({ message: "The voting period has ended. Votes are locked until a human closes the ballot", context: "server message: voting" }),
  "ballot.vote.noBallot": msg({ message: "No such ballot", context: "server message: voting" }),
  "ballot.vote.notOnRoll": msg({ message: "You are not on this ballot's roll. Voting is not open to your account at the moment, so you were not on the roll when this vote opened", context: "server message: voting" }),
  "ballot.vote.outsideElectorate": msg({ message: "You are outside this ballot's electorate, so this vote is not open to you", context: "server message: voting" }),
  "ballot.vote.rollFrozen": msg({ message: "You are not on this ballot's roll. It froze when this vote opened and you were not on it then. A vote opened from now on takes the roll as it stands at that moment", context: "server message: voting" }),
  "ballot.vote.warning": msg({ message: "A warning on your account is holding voting back at the moment, so you were not on the roll when this vote opened", context: "server message: voting" }),
  "ballot.voteCarriesMomentEnoughPeople": msg({ message: "This vote carries the moment enough of the people on its roll have said yes and nobody on it has said no. Until then it stays open for its whole window: somebody who said no can still change their answer, and somebody who has not answered still can.", context: "server message: ballots" }),
  "ballot.votingPeriodStillRunningBefore": msg({ message: "The voting period is still running. Before it ends, only a proposal.decide holder or an admin may close a ballot", context: "server message: ballots" }),
};
