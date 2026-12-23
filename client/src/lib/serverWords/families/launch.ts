/**
 * The words of the "launch" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "launch.askingVillageStartItsGame": msg({ message: "Asking the village to start its Game is a founder's act", context: "server message: launch" }),
  "launch.checkedLiveServerCannotHand": msg({ message: "\"{title}\" is checked live by the server, so it cannot be hand-confirmed", context: "server message: launch" }),
  "launch.contributionsAllGiven": msg({ message: "All of it has been given already, so there is nothing to send.", context: "server message: launch contributions" }),
  "launch.contributionsAlreadyListed": msg({ message: "That person already has a line in this token. Change that line.", context: "server message: launch contributions" }),
  "launch.contributionsAmount": msg({ message: "Give an amount above zero.", context: "server message: launch contributions" }),
  "launch.contributionsCarried": msg({ message: "The launch vote has carried. A correction is an ordinary mint request now.", context: "server message: launch contributions" }),
  "launch.contributionsChanged": msg({ message: "Somebody else changed the list. Read it again before you save.", context: "server message: launch contributions" }),
  "launch.contributionsExampleToken": msg({ message: "That is an example token.", context: "server message: launch contributions" }),
  "launch.contributionsFoundersOnly": msg({ message: "Only a founder keeps this list.", context: "server message: launch contributions" }),
  "launch.contributionsGiven": msg({ message: "What was already given cannot be below zero.", context: "server message: launch contributions" }),
  "launch.contributionsKind": msg({ message: "Say cash or other.", context: "server message: launch contributions" }),
  "launch.contributionsListNotEmpty": msg({ message: "The list has lines on it. Take them off first.", context: "server message: launch contributions" }),
  "launch.contributionsLocked": msg({ message: "The launch vote carries this list as it stands, so it cannot change while the vote is open. To stop it, vote no: one no holds the launch, and the list opens again when the vote ends. While nobody else has voted, you can call the vote off instead.", context: "server message: launch contributions" }),
  "launch.contributionsNotOurToken": msg({ message: "This village does not issue that token itself.", context: "server message: launch contributions" }),
  "launch.contributionsReason": msg({ message: "Say why, in one line.", context: "server message: launch contributions" }),
  "launch.contributionsReasonLong": msg({ message: "That reason is too long.", context: "server message: launch contributions" }),
  "launch.contributionsSheetEmpty": msg({ message: "The sheet has no rows.", context: "server message: launch contributions" }),
  "launch.contributionsSheetLong": msg({ message: "The sheet has too many rows.", context: "server message: launch contributions" }),
  "launch.contributionsThanksToken": msg({ message: "Thanks are only ever sent by one person to another, so they cannot be on this list.", context: "server message: launch contributions" }),
  "launch.contributionsTooFine": msg({ message: "That amount is finer than this token goes.", context: "server message: launch contributions" }),
  "launch.contributionsTooLarge": msg({ message: "That amount is too large.", context: "server message: launch contributions" }),
  "launch.contributionsTooMany": msg({ message: "Too many changes at once. Try again in a few minutes.", context: "server message: launch contributions" }),
  "launch.contributionsUnknownToken": msg({ message: "There is no token by that name.", context: "server message: launch contributions" }),
  "launch.contributionsNoSuchMember": msg({ message: "No member matches that name.", context: "server message: launch contributions" }),
  "launch.contributionsSeveralMembers": msg({ message: "More than one member matches. Use their handle or email.", context: "server message: launch contributions" }),
  "launch.contributionsTwiceInSheet": msg({ message: "This person and token appear twice in the sheet.", context: "server message: launch contributions" }),
  "launch.contributionsMovedAtOpen": msg({ message: "The list of contributions changed while the vote was opening, so no vote opened. Read the list and open the vote again.", context: "server message: launch contributions" }),
  "launch.contributionsStillLanding": msg({ message: "The launch vote has carried and is still taking effect. Wait a few minutes.", context: "server message: launch contributions" }),
  "launch.contributionsEquityUnwritten": msg({ message: "Say what this token is a share of first: Admin, Tokens, the meaning beside it.", context: "server message: launch contributions" }),
  "launch.contributionsMemberLeft": msg({ message: "That person has left the village.", context: "server message: launch contributions" }),
  "launch.contributionsUnreadable": msg({ message: "Write the amount with digits and at most two decimals, like 1250 or 1250,50.", context: "server message: launch contributions" }),
  "launch.contributionsWhichKind": msg({ message: "This person has a cash line and another line in this token. Say which: cash or other.", context: "server message: launch contributions" }),
  "launch.doneDecliningNotOneAnswers": msg({ message: "\"{title}\" has to be done, so declining it is not one of the answers", context: "server message: launch" }),
  "launch.itemsJourneyStillBlockLaunch": msg({ message: "{length} item(s) on the journey still block the launch vote.", context: "server message: launch" }),
  "launch.launchProposalNameMostFounding": msg({ message: "A launch proposal can name at most {MAX_SLATE} founding stewards.", context: "server message: launch proposal" }),
  "launch.listFoundingStewardsListMembers": msg({ message: "The list of founding stewards has to be a list of members.", context: "server message: launch proposal" }),
  "launch.oneMemberListTwiceEach": msg({ message: "One member is on the list twice. Each founding steward is named once.", context: "server message: launch proposal" }),
  "launch.unknownRequirement": msg({ message: "unknown requirement \"{reqId}\"", context: "server message: launch" }),
  "launch.villageAlreadyLaunchedLaunchChecklist": msg({ message: "This village has already launched, so the launch checklist is a record now and its answers no longer change.", context: "server message: launch" }),
  "launch.villageAlreadyStartedItsGame": msg({ message: "This village has already started its Game.", context: "server message: launch" }),
  "launch.villageAlreadyVoting": msg({ message: "The village is already voting on this.", context: "server message: launch" }),
  "launch.villageDecidesHyphaThereNo": msg({ message: "This village decides on Hypha, and there is no chain leg for a village starting its own Game", context: "server message: launch" }),
};
