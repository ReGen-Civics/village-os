/**
 * The words of the "village" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "village.chooseLeastOneBlockFile": msg({ message: "Choose at least one block to file a suggestion for.", context: "server message: village documents" }),
  "village.documentCouldNotSavedNothing": msg({ message: "The document could not be saved. Nothing was stored.", context: "server message: village documents" }),
  "village.documentSavedCouldNotRead": msg({ message: "The document was saved and could not be read back.", context: "server message: village documents" }),
  "village.documentTextReadPage": msg({ message: "This document is text. Read it on the page.", context: "server message: village documents" }),
  "village.draftExpiredNotYoursDraft": msg({ message: "That draft has expired or is not yours. Draft it again.", context: "server message: village documents" }),
  "village.exportAlreadyRunningInstance": msg({ message: "An export is already running on this instance.", context: "server message: village export" }),
  "village.exportFailed": msg({ message: "export failed", context: "server message: village export" }),
  "village.keepNoteCharacters": msg({ message: "Keep the note to 2000 characters.", context: "server message: village documents" }),
  "village.listKeepsUpResourcesLet": msg({ message: "A list keeps up to {PICKS_PER_LIST} resources. Let one go to keep another.", context: "server message: village documents" }),
  "village.lotDocumentsHourTryAgain": msg({ message: "That is a lot of documents in an hour. Try again in a little while.", context: "server message: village documents" }),
  "village.lotExportsHourLastOne": msg({ message: "That is a lot of exports in an hour. The last one you saved is still good.", context: "server message: village documents" }),
  "village.newSigningKeyWrittenCould": msg({ message: "the new signing key was written and could not be read back", context: "server message: village export" }),
  "village.noBriefSectionCalled": msg({ message: "no brief section called {section}", context: "server message: village brain admin" }),
  "village.notResourceCanvasResources": msg({ message: "That is not a resource from the canvas resources.", context: "server message: village documents" }),
  "village.pickFileAdd": msg({ message: "Pick a file to add.", context: "server message: village documents" }),
  "village.sayWhichBlockCanvasDocument": msg({ message: "Say which block of the canvas this document speaks to.", context: "server message: village documents" }),
  "village.sayYesWhereTextGoes": msg({ message: "Say yes to where the text goes first.", context: "server message: village documents" }),
  "village.sectionNeedsSomething": msg({ message: "A section needs something in it", context: "server message: village brain admin" }),
  "village.sectionTooLongKeep": msg({ message: "That section is too long to keep", context: "server message: village brain admin" }),
  "village.thereNothingWrittenThereYet": msg({ message: "There is nothing written there yet", context: "server message: village brain admin" }),
};
