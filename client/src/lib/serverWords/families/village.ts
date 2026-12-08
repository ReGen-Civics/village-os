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
  "village.askedModelLotDraftsToday": msg({ message: "You have asked the model for a lot of drafts today. The words-only draft still works, and the model is back tomorrow.", context: "server message: village documents" }),
  "village.askedShareDocumentAlreadyVillages": msg({ message: "You asked to share this document already. The village's pen has not decided yet.", context: "server message: village documents" }),
  "village.briefsPrivateSectionsPeopleLegal": msg({ message: "The brief's private sections (people, legal, land and constraints) stay with the administrators until a power_grant vote gives brief.private to a role. After the Game starts, whoever holds it reads and writes them, and nobody else.", context: "server message: village brain admin" }),
  "village.chooseLeastOneBlockFile": msg({ message: "Choose at least one block to file a suggestion for.", context: "server message: village documents" }),
  "village.documentAlreadySharedVillage": msg({ message: "This document is already shared with the village.", context: "server message: village documents" }),
  "village.documentCouldNotSavedNothing": msg({ message: "The document could not be saved. Nothing was stored.", context: "server message: village documents" }),
  "village.documentMarkdownPlainTextPasted": msg({ message: "A document is Markdown, plain text or pasted text, or a PDF or Word file.", context: "server message: village documents" }),
  "village.documentSavedCouldNotRead": msg({ message: "The document was saved and could not be read back.", context: "server message: village documents" }),
  "village.documentTextReadPage": msg({ message: "This document is text. Read it on the page.", context: "server message: village documents" }),
  "village.documentWaitingVillagesDecisionOnce": msg({ message: "This document is waiting on the village's decision. Once the village adopts it, anyone can draft canvas words from it.", context: "server message: village documents" }),
  "village.draftExpiredNotYoursDraft": msg({ message: "That draft has expired or is not yours. Draft it again.", context: "server message: village documents" }),
  "village.exportAlreadyRunningInstance": msg({ message: "An export is already running on this instance.", context: "server message: village export" }),
  "village.exportFailed": msg({ message: "export failed", context: "server message: village export" }),
  "village.fileUpMb": msg({ message: "A file can be up to 8 MB.", context: "server message: village documents" }),
  "village.keepDocumentsAlreadyDeleteOne": msg({ message: "You keep 100 documents already. Delete one to add another.", context: "server message: village documents" }),
  "village.keepNoteCharacters": msg({ message: "Keep the note to 2000 characters.", context: "server message: village documents" }),
  "village.listKeepsUpResourcesLet": msg({ message: "A list keeps up to {PICKS_PER_LIST} resources. Let one go to keep another.", context: "server message: village documents" }),
  "village.lotDocumentsHourTryAgain": msg({ message: "That is a lot of documents in an hour. Try again in a little while.", context: "server message: village documents" }),
  "village.lotExportsHourLastOne": msg({ message: "That is a lot of exports in an hour. The last one you saved is still good.", context: "server message: village documents" }),
  "village.lotModelDraftsOneHour": msg({ message: "That is a lot of model drafts for one hour. The words-only draft still works, and the model is back in a little while.", context: "server message: village documents" }),
  "village.newSigningKeySealedUnder": msg({ message: "A new signing key is sealed under {VILLAGE_SECRETS_ENV}, and this deployment has no usable one. {villageSecretsKeyProblem}", context: "server message: village export" }),
  "village.newSigningKeyWrittenCould": msg({ message: "the new signing key was written and could not be read back", context: "server message: village export" }),
  "village.noBriefSectionCalled": msg({ message: "no brief section called {section}", context: "server message: village brain admin" }),
  "village.noModelConnectedHereWords": msg({ message: "No model is connected here, so the words-only draft is the one there is. It sends nothing anywhere.", context: "server message: village documents" }),
  "village.notResourceCanvasResources": msg({ message: "That is not a resource from the canvas resources.", context: "server message: village documents" }),
  "village.onlyMemberWhoAddedDocument": msg({ message: "Only the member who added a document can do that.", context: "server message: village documents" }),
  "village.onlyMemberWhoAddedDocumentSendModel": msg({ message: "Only the member who added a document can send it to a model. The words-only draft works on any document the village shares.", context: "server message: village documents" }),
  "village.pdfWordFileKeptNo": msg({ message: "A PDF or Word file is kept as it is and has no text here to draft from. Paste its words as a text document to draft from them.", context: "server message: village documents" }),
  "village.pdfWordFilesComeMb": msg({ message: "Your PDF and Word files can come to 40 MB together, and this one would go past that. Delete one to make room.", context: "server message: village documents" }),
  "village.pickFileAdd": msg({ message: "Pick a file to add.", context: "server message: village documents" }),
  "village.sayWhichBlockCanvasDocument": msg({ message: "Say which block of the canvas this document speaks to.", context: "server message: village documents" }),
  "village.sayYesWhereTextGoes": msg({ message: "Say yes to where the text goes first.", context: "server message: village documents" }),
  "village.sectionNeedsSomething": msg({ message: "A section needs something in it", context: "server message: village brain admin" }),
  "village.sectionTooLongKeep": msg({ message: "That section is too long to keep", context: "server message: village brain admin" }),
  "village.thereNoDocumentNumberRead": msg({ message: "There is no document by that number that you can read.", context: "server message: village documents" }),
  "village.thereNothingWrittenThereYet": msg({ message: "There is nothing written there yet", context: "server message: village brain admin" }),
  "village.villagesOwnPicksKeptWhoever": msg({ message: "The village's own picks are kept by whoever holds the village's story. You can keep a list of your own.", context: "server message: village documents" }),
  "village.writingVillageBriefWhoeverHolds": msg({ message: "Writing the village brief is for whoever holds the village's story (story.tell). You can suggest words on the canvas.", context: "server message: village brain admin" }),
};
