/**
 * The words of the "canvas" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "canvas.adoptingCanvasWordsWhoeverHolds": msg({ message: "Adopting canvas words is for whoever holds the village's story. You can suggest words, and they adopt them.", context: "server message: canvas frames" }),
  "canvas.adoptingChangesOneVillagesDials": msg({ message: "Adopting this changes one of the village's dials, which is for whoever may turn them. You can suggest it, and they decide.", context: "server message: canvas frames" }),
  "canvas.calendarSwitchedOffVillageThere": msg({ message: "The calendar is switched off in this village, so there is nowhere to offer the gathering yet.", context: "server message: canvas revisit" }),
  "canvas.canvasMoonAlreadyCalendarS": msg({ message: "The canvas moon is already on the calendar's list.", context: "server message: canvas revisit" }),
  "canvas.canvassPublicLinesCouldNot": msg({ message: "The canvas's public lines could not be read just now.", context: "server message: canvas public" }),
  "canvas.documentCouldNotSharedJust": msg({ message: "That document could not be shared just now. Nothing changed.", context: "server message: canvas frames" }),
  "canvas.documentNoLongerItsOwner": msg({ message: "That document is no longer in its owner's notebook, so there is nothing to share. Decline this with a note.", context: "server message: canvas frames" }),
  "canvas.foundersAdoptBeforeGameStarts": msg({ message: "The founders adopt this before the Game starts. You can suggest it, and they decide.", context: "server message: canvas frames" }),
  "canvas.foundersWritePurposeStatementUntil": msg({ message: "The founders write the purpose statement until every power is handed to the village. You can suggest words for them to adopt, or put a new statement to a vote of the whole village at its highest bar.", context: "server message: canvas frames" }),
  "canvas.gameStartedCareDoorChanges": msg({ message: "The Game has started, so the care door changes only by a vote on the village's conflict agreement. A member who can open votes opens it from the agreement on the governance page, /governance#conflict-agreement. That vote carries the whole agreement, so this suggestion cannot go to it as it stands.", context: "server message: canvas frames" }),
  "canvas.gameStartedFiledProposalName": msg({ message: "The Game has started, so this is filed as a proposal in the name of the member who suggested it, and only they can file it. You can suggest your own version.", context: "server message: canvas frames" }),
  "canvas.gameStartedWhatClosingVillage": msg({ message: "The Game has started, so what closing the village means changes only by a closing policy vote at the structural tier. A member who can open votes opens it from the exit policy page, /exit-policy, with these words.", context: "server message: canvas frames" }),
  "canvas.loadingRemovingSeasonWhoeverHolds": msg({ message: "Loading or removing the season is for whoever holds the village's story. You can read the season and every week in it.", context: "server message: canvas season" }),
  "canvas.matrixRowSuggestedPowerBlock": msg({ message: "{CONSEQUENCE_VOTE} A matrix row is suggested on the Power block.", context: "server message: canvas frames" }),
  "canvas.memberSSuggestionMarkedTheirs": msg({ message: "A member's suggestion is marked as theirs. Only an administrator marks one as drafted or imported.", context: "server message: canvas frames" }),
  "canvas.nextNewMoonCouldNot": msg({ message: "The next new moon could not be worked out, so nothing was offered.", context: "server message: canvas revisit" }),
  "canvas.notOneTwelveCanvasBlocks": msg({ message: "That is not one of the twelve canvas blocks.", context: "server message: canvas frames" }),
  "canvas.offeringGatheringWhoeverManagesVillages": msg({ message: "Offering a gathering is for whoever manages the village's calendar.", context: "server message: canvas revisit" }),
  "canvas.ownSuggestionWithdrawInstead": msg({ message: "This is your own suggestion, so withdraw it instead.", context: "server message: canvas frames" }),
  "canvas.readingWrittenCouldNotRead": msg({ message: "The reading was written and could not be read back.", context: "server message: canvas" }),
  "canvas.recordingCanvasReadingWhoeverHolds": msg({ message: "Recording a canvas reading is for whoever holds the village's story. You can read every block and its history.", context: "server message: canvas" }),
  "canvas.rowCouldNotWritten": msg({ message: "The row could not be written.", context: "server message: canvas frames" }),
  "canvas.saySentenceWhyDeclinedNote": msg({ message: "Say in a sentence why this is declined. The note is public, like the suggestion.", context: "server message: canvas frames" }),
  "canvas.saySentenceWhySetAside": msg({ message: "Say in a sentence why this is set aside. The note is public, like the suggestion.", context: "server message: canvas frames" }),
  "canvas.sectionStaysAdministratorsUntilPower": msg({ message: "This section stays with the administrators until a power_grant vote gives brief.private to a role, and then it is for whoever holds that. You can suggest words, and they decide.", context: "server message: canvas frames" }),
  "canvas.settingSuggestionAsideWhoeverHolds": msg({ message: "Setting a suggestion aside is for whoever holds the village's story. You can say what you think of it in your own suggestion.", context: "server message: canvas frames" }),
  "canvas.somebodyDecidingSuggestionRightNow": msg({ message: "Somebody is deciding this suggestion right now. Look again in a moment.", context: "server message: canvas frames" }),
  "canvas.suggestionDecidedSomebodyElseSame": msg({ message: "This suggestion was decided by somebody else at the same moment.", context: "server message: canvas frames" }),
  "canvas.suggestionWrittenCouldNotRead": msg({ message: "The suggestion was written and could not be read back.", context: "server message: canvas frames" }),
  "canvas.thereNoMatrixRowNumber": msg({ message: "There is no matrix row by that number.", context: "server message: canvas frames" }),
  "canvas.thereNoSuggestionNumber": msg({ message: "There is no suggestion by that number.", context: "server message: canvas frames" }),
  "canvas.villageDecidesVoteNobodyDeclines": msg({ message: "The village decides this by vote, so nobody declines it alone. The member who suggested it can withdraw it.", context: "server message: canvas frames" }),
  "canvas.writingCanvassPublicLinesWhoever": msg({ message: "Writing the canvas's public lines is for whoever holds the village's story. You can read every line.", context: "server message: canvas public" }),
};
