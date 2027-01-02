/**
 * The words of the "governance" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "governance.advisoryVoteStillRunningLet": msg({ message: "You have an advisory vote still running. Let the village answer that one first", context: "server message: governance" }),
  "governance.agreementCouldNotRecordedIts": msg({ message: "The agreement could not be recorded and its vote has been called off. Nothing was changed. Try again, and tell an administrator if it happens twice.", context: "server message: governance agreements" }),
  "governance.alreadyAgreementBeforeVillageLet": msg({ message: "You already have an agreement before the village. Let that vote close, or withdraw it from its decision page, and then put this one forward.", context: "server message: governance agreements" }),
  "governance.alreadyCarriesOneThereNothing": msg({ message: "{value} already carries this one. There is nothing for the village to decide here.", context: "server message: governance" }),
  "governance.alreadyHoldsOneThereNothing": msg({ message: "{value} already holds this one. There is nothing for the village to decide here.", context: "server message: governance" }),
  "governance.alreadyHowVillageWeighsVote": msg({ message: "That is already how this village weighs a vote.", context: "server message: governance mode" }),
  "governance.askQuestionFullSentenceWhole": msg({ message: "Ask the question in a full sentence. The whole village reads this one line", context: "server message: governance" }),
  "governance.askingVillageAboutHeldOutcome": msg({ message: "Asking the village about a held outcome is for members on the roll", context: "server message: governance" }),
  "governance.buildCouldNotRecordWhat": msg({ message: "This build could not record what the role would be called, so the vote was called off. Nothing was asked of the village. Try again.", context: "server message: governance" }),
  "governance.callingOffVoteWhoeverOpened": msg({ message: "Calling off a vote is for whoever opened it, a proposal.decide holder, or an admin", context: "server message: governance" }),
  "governance.changingHowVoteWeighedVillages": msg({ message: "Changing how a vote is weighed is the village's own act. Opening one takes somebody who holds proposal.open as a member of this village, and your only path to it today is your administrator account.", context: "server message: governance mode" }),
  "governance.closingBallotItsProposerProposal": msg({ message: "Closing this ballot is for its proposer, a proposal.decide holder, or an admin", context: "server message: governance" }),
  "governance.dryRunNeedsLeastOne": msg({ message: "A dry run needs at least one change to read", context: "server message: governance landing" }),
  "governance.giveRoleNameVillageRecognise": msg({ message: "Give the role a name the village will recognise it by.", context: "server message: governance" }),
  "governance.nameNoLettersNumbersThere": msg({ message: "That name has no letters or numbers in it, so there is nothing to call the role.", context: "server message: governance" }),
  "governance.namePowerPlatformKnowsAbout": msg({ message: "Name a power this platform knows about.", context: "server message: governance" }),
  "governance.noMember": msg({ message: "No member {value}", context: "server message: governance weights" }),
  "governance.noSuchDecision": msg({ message: "No such decision", context: "server message: governance vetoes" }),
  "governance.nobodyIdSitsRoleThere": msg({ message: "Nobody by that id sits in that role, so there is no role to take back.", context: "server message: governance" }),
  "governance.nothingChange": msg({ message: "Nothing to change", context: "server message: governance weights" }),
  "governance.nothingProductAsksAnyMore": msg({ message: "Nothing in the product asks for \"{capability}\" any more.", context: "server message: governance" }),
  "governance.nothingProductAsksYetThere": msg({ message: "Nothing in the product asks for \"{capability}\" yet, so there is no power here to hand anybody. Handing over a key that gates nothing would be a ceremony about a door that is not there.", context: "server message: governance" }),
  "governance.nothingProductAsksYetThereNoPower": msg({ message: "Nothing in the product asks for \"{capability}\" yet, so there is no power here to give anybody.", context: "server message: governance" }),
  "governance.objectionLinkedAnotherVoteMoment": msg({ message: "That objection was linked to another vote a moment ago. Open this one again without naming it", context: "server message: governance" }),
  "governance.onePlatformSExampleRoles": msg({ message: "That is one of the platform's example roles, not one of this village's. Declare a role of your own to hold this.", context: "server message: governance" }),
  "governance.openingVoteWholeVillageProposal": msg({ message: "Opening a vote for the whole village is for a proposal.open holder", context: "server message: governance" }),
  "governance.platformAssignsWeightTheseWays": msg({ message: "This platform assigns weight in these ways: {choices}. Name one of them.", context: "server message: governance mode" }),
  "governance.powerRoleBothNamedWithout": msg({ message: "A power and a role are both named without an @ in them.", context: "server message: governance" }),
  "governance.proposalCarriesMostChangesVillage": msg({ message: "A proposal carries at most {cap} changes in this village", context: "server message: governance landing" }),
  "governance.puttingAgreementWholeVillageTakes": msg({ message: "Putting an agreement to the whole village takes the power to open votes, and your account does not hold it yet. A member who holds that power can carry this agreement to the village for you.", context: "server message: governance agreements" }),
  "governance.roleHeldAccountVillageNo": msg({ message: "That role is held by an account this village no longer has, so there is nobody for the village to vote about. An administrator can clear the role.", context: "server message: governance" }),
  "governance.roleSNameTooLong": msg({ message: "That role's name is too long for the record to hold beside the power. Shorten the role id first.", context: "server message: governance" }),
  "governance.rulingObjectionsTakesProposalDecide": msg({ message: "Ruling objections takes proposal.decide standing. You can withdraw your own", context: "server message: governance" }),
  "governance.sayWhatRoleWholeRoll": msg({ message: "Say what this role is for. The whole roll reads this before voting, and it becomes the role's own description.", context: "server message: governance" }),
  "governance.sayWhatVillageDecidingWhy": msg({ message: "Say what the village is deciding and why now. The whole roll reads this before voting.", context: "server message: governance" }),
  "governance.sayWhatVillageHandingBack": msg({ message: "Say what the village is handing back and why now. The whole roll reads this before voting.", context: "server message: governance" }),
  "governance.sayWhyLeastFortyCharacters": msg({ message: "Say why, in at least forty characters. This changes how every vote in the village is counted, and the village reads the reason before it answers.", context: "server message: governance mode" }),
  "governance.sayWhyRoleRightOne": msg({ message: "Say why this role is the right one for it. The whole roll reads this before voting.", context: "server message: governance" }),
  "governance.sayWhyVillageReadyOne": msg({ message: "Say why the village is ready for this one. The whole roll reads it before voting, and somebody quotes it years later.", context: "server message: governance" }),
  "governance.takingProposalVoteItsProposer": msg({ message: "Taking a proposal to the vote is for its proposer or a proposal.open holder", context: "server message: governance" }),
  "governance.thereNoRoleNameHold": msg({ message: "There is no role by that name to hold it.", context: "server message: governance" }),
  "governance.villageAlreadyDecidingWherePower": msg({ message: "The village is already deciding where this power lives. Let that one finish first.", context: "server message: governance" }),
  "governance.villageAlreadyRoleName": msg({ message: "This village already has a role by that name.", context: "server message: governance" }),
  "governance.villageDecidesMechanicsHyphaUse": msg({ message: "This village decides its rules on Hypha, so take this there. A constitutional change, and a proposal to decide here again with no other change in it, are voted here", context: "server message: governance" }),
  "governance.villageNotHoldingOneThere": msg({ message: "This village is not holding that one, so there is nothing to hand back.", context: "server message: governance" }),
  "governance.villageStartedItsGameWhat": msg({ message: "The village started its Game, so what a member's vote weighs is the village's to decide. Raise it as a proposal.", context: "server message: governance weights" }),
  "governance.votingPeriodStillRunningBefore": msg({ message: "The voting period is still running. Before it ends, only a proposal.decide holder or an admin may close", context: "server message: governance" }),
  "governance.weighingVoteTokenMeansNaming": msg({ message: "Weighing a vote by a token means naming the token. Say which one.", context: "server message: governance mode" }),
};
