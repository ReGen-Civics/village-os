/**
 * The words of the "approval" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "approval.contentBlockSavedAdminPages": msg({ message: "content is the block as it is saved in Admin Pages (an object or a list).", context: "server message: approval inbox" }),
  "approval.lifecycleOffPreviewMembersPublic": msg({ message: "lifecycle is off, preview, members or public.", context: "server message: approval inbox" }),
  "approval.listingNotAvailableVillageYet": msg({ message: "Listing is not available in this village yet.", context: "server message: approval inbox" }),
  "approval.longerThanProposalCarry": msg({ message: "That is longer than a proposal can carry.", context: "server message: approval inbox" }),
  "approval.moneyAlwaysPersonsActModule": msg({ message: "Money is always a person's act. A module that sells tokens cannot be switched by a proposal.", context: "server message: approval inbox" }),
  "approval.namePagesContentBlockSection": msg({ message: "Name the Pages content block: section.", context: "server message: approval inbox" }),
  "approval.notRouteApprovalMayCall": msg({ message: "not a route an approval may call", context: "server message: approval inbox" }),
  "approval.oneCannotUndoneHereChange": msg({ message: "This one cannot be undone from here. Change it the way you would any other change.", context: "server message: approval inbox" }),
  "approval.onlyProposalPageWordsFiled": msg({ message: "Only a proposal for page words can be filed again on today's words.", context: "server message: approval inbox" }),
  "approval.sayListedTrueFalseSend": msg({ message: "Say listed: true or false, or send only: [role ids].", context: "server message: approval inbox" }),
  "approval.stateAlready": msg({ message: "That is the state it is already in.", context: "server message: approval inbox" }),
  "approval.targetVariableModuleOpenProposals": msg({ message: "target is variable, module or open_proposals_term.", context: "server message: approval inbox" }),
  "approval.termAlready": msg({ message: "That is the term it already has.", context: "server message: approval inbox" }),
  "approval.termSeasonMoon": msg({ message: "term is season or moon.", context: "server message: approval inbox" }),
  "approval.thereNoMapDraftTheirs": msg({ message: "There is no map draft of theirs to publish.", context: "server message: approval inbox" }),
  "approval.thereNoModuleIdSwitched": msg({ message: "There is no module by that id that can be switched.", context: "server message: approval inbox" }),
  "approval.thereNoPageContentBlock": msg({ message: "There is no page content block by that name.", context: "server message: approval inbox" }),
  "approval.thereNoRoleIdRead": msg({ message: "There is no role by that id. Read the chart with get_roles.", context: "server message: approval inbox" }),
  "approval.thereNoVillageSettingKey": msg({ message: "There is no village setting by that key.", context: "server message: approval inbox" }),
  "approval.thereNothingRunProposal": msg({ message: "There is nothing to run for this proposal.", context: "server message: approval inbox" }),
  "approval.thoseRolesNotHere": msg({ message: "Those roles are not here: {unknown}", context: "server message: approval inbox" }),
  "approval.todaysWordsAlreadySayWhat": msg({ message: "Today's words already say what this proposal asked for. Decline it: nothing is left to change.", context: "server message: approval inbox" }),
  "approval.valueAlready": msg({ message: "That is the value it already has.", context: "server message: approval inbox" }),
};
