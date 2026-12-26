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
  "launch.contributionsLocked": msg({ message: "The launch vote carries this list as it stands, so it cannot change while the vote is open. To stop it, vote no: one no holds the launch, and the list opens again when the vote ends. While nobody else has voted, you can call the vote off instead.", context: "server message: launch contributions" }),
  "launch.contributionsMovedAtOpen": msg({ message: "The list of contributions changed while the vote was opening, so no vote opened. Read the list and open the vote again.", context: "server message: launch contributions" }),
  "launch.contributionsStalled": msg({ message: "The launch vote has carried and is waiting, because applying decisions automatically is turned off. Turn it on in Admin. The stewards then have at least three days to stop it, and after that it takes effect.", context: "server message: launch contributions" }),
  "launch.contributionsStillLanding": msg({ message: "The launch vote has carried and is still taking effect. Wait a few minutes.", context: "server message: launch contributions" }),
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
