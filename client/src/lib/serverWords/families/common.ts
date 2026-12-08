/**
 * The words of the "common" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "common.accountCouldNotFound": msg({ message: "Your account could not be found.", context: "server message: several places" }),
  "common.askedRedeemManyTimesToday": msg({ message: "You have asked to redeem many times today. Try again tomorrow.", context: "server message: several places" }),
  "common.badSignature": msg({ message: "bad signature", context: "server message: several places" }),
  "common.bodyRequired": msg({ message: "Body required", context: "server message: several places" }),
  "common.cardPaymentsNotSetUp": msg({ message: "Card payments are not set up yet", context: "server message: several places" }),
  "common.choosePictureFirst": msg({ message: "Choose a picture first.", context: "server message: several places" }),
  "common.fileKeptItsMetadataThrough": msg({ message: "That file kept its metadata through the re-encode, so it was not stored.", context: "server message: several places" }),
  "common.groupNotFound": msg({ message: "Group not found", context: "server message: several places" }),
  "common.lotChangesOneHourTry": msg({ message: "That is a lot of changes for one hour. Try again a little later.", context: "server message: several places" }),
  "common.lotSavesOneHourTry": msg({ message: "That is a lot of saves for one hour. Try again a little later.", context: "server message: several places" }),
  "common.missingFile": msg({ message: "Missing file", context: "server message: several places" }),
  "common.nameRequired": msg({ message: "A name is required", context: "server message: several places" }),
  "common.noOpenReportId": msg({ message: "No open report with that id", context: "server message: several places" }),
  "common.noSuchBudget": msg({ message: "No such budget", context: "server message: several places" }),
  "common.noSuchMember": msg({ message: "no such member", context: "server message: several places" }),
  "common.noSuchRole": msg({ message: "No such role.", context: "server message: several places" }),
  "common.notFound": msg({ message: "Not found", context: "server message: several places" }),
  "common.redemptionJustBeenDecidedSomebody": msg({ message: "This redemption has just been decided by somebody else", context: "server message: several places" }),
  "common.roleNotFound": msg({ message: "Role not found", context: "server message: several places" }),
  "common.saySomething": msg({ message: "Say something", context: "server message: several places" }),
  "common.statusMustResolvedDismissed": msg({ message: "status must be resolved or dismissed", context: "server message: several places" }),
  "common.suggestionsOpenAlreadyOnceSome": msg({ message: "You have {OPEN_PROPOSALS_PER_MEMBER} suggestions open already. Once some are adopted or declined you can add more.", context: "server message: several places" }),
  "common.thereNoApplicationId": msg({ message: "There is no application by that id.", context: "server message: several places" }),
  "common.thereNoMemberName": msg({ message: "There is no member by that name.", context: "server message: several places" }),
  "common.theseWordsChangedSincePage": msg({ message: "These words changed since this page was opened. Reload it to see them, then make your change again.", context: "server message: several places" }),
  "common.townListMissingBuild": msg({ message: "The town list is missing from this build.", context: "server message: several places" }),
  "common.tryAgainLittleWhile": msg({ message: "Try again in a little while.", context: "server message: several places" }),
  "common.unknownToken": msg({ message: "unknown token \"{tokenSlug}\"", context: "server message: several places" }),
  "common.userNotFound": msg({ message: "User not found", context: "server message: several places" }),
};
