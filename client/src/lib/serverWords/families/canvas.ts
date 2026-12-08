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
  "canvas.canvasMoonAlreadyCalendarS": msg({ message: "The canvas moon is already on the calendar's list.", context: "server message: canvas revisit" }),
  "canvas.documentCouldNotSharedJust": msg({ message: "That document could not be shared just now. Nothing changed.", context: "server message: canvas frames" }),
  "canvas.documentNoLongerItsOwner": msg({ message: "That document is no longer in its owner's notebook, so there is nothing to share. Decline this with a note.", context: "server message: canvas frames" }),
  "canvas.memberSSuggestionMarkedTheirs": msg({ message: "A member's suggestion is marked as theirs. Only an administrator marks one as drafted or imported.", context: "server message: canvas frames" }),
  "canvas.nextNewMoonCouldNot": msg({ message: "The next new moon could not be worked out, so nothing was offered.", context: "server message: canvas revisit" }),
  "canvas.notOneTwelveCanvasBlocks": msg({ message: "That is not one of the twelve canvas blocks.", context: "server message: canvas frames" }),
  "canvas.readingWrittenCouldNotRead": msg({ message: "The reading was written and could not be read back.", context: "server message: canvas" }),
  "canvas.rowCouldNotWritten": msg({ message: "The row could not be written.", context: "server message: canvas frames" }),
  "canvas.saySentenceWhyDeclinedNote": msg({ message: "Say in a sentence why this is declined. The note is public, like the suggestion.", context: "server message: canvas frames" }),
  "canvas.suggestionDecidedSomebodyElseSame": msg({ message: "This suggestion was decided by somebody else at the same moment.", context: "server message: canvas frames" }),
  "canvas.suggestionWrittenCouldNotRead": msg({ message: "The suggestion was written and could not be read back.", context: "server message: canvas frames" }),
  "canvas.thereNoMatrixRowNumber": msg({ message: "There is no matrix row by that number.", context: "server message: canvas frames" }),
  "canvas.thereNoSuggestionNumber": msg({ message: "There is no suggestion by that number.", context: "server message: canvas frames" }),
  "canvas.villageDecidesVoteNobodyDeclines": msg({ message: "The village decides this by vote, so nobody declines it alone. The member who suggested it can withdraw it.", context: "server message: canvas frames" }),
};
