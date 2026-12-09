/**
 * The words of the "application" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "application.applicationNoCardShow": msg({ message: "This application has no card to show.", context: "server message: application card" }),
  "application.conversationNotOpenedYetOpens": msg({ message: "That conversation has not opened yet. It opens when the one before it is written up.", context: "server message: application review" }),
  "application.conversationsStartedTheyStayBooked": msg({ message: "The conversations have started, so they stay as booked.", context: "server message: application review" }),
  "application.nobodyScoresTheirOwnProposal": msg({ message: "Nobody scores their own proposal.", context: "server message: application review" }),
  "application.onlyHolderRoleConversationWrite": msg({ message: "Only a holder of the role this conversation is with can write this scorecard.", context: "server message: application review" }),
  "application.proposalBeenDecidedScoresNo": msg({ message: "That proposal has been decided, so scores can no longer be added.", context: "server message: application review" }),
  "application.scorecardAlready": msg({ message: "That scorecard is already in.", context: "server message: application review" }),
  "application.steppedOutOne": msg({ message: "You stepped out of this one.", context: "server message: application review" }),
};
