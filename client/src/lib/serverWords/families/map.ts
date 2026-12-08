/**
 * The words of the "map" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "map.chooseMasterplanFileUpload": msg({ message: "Choose the masterplan file to upload.", context: "server message: map masterplan" }),
  "map.contactRelaySwitchedOff": msg({ message: "The contact relay is switched off", context: "server message: map" }),
  "map.couldNotReadNotKept": msg({ message: "\"{originalName}\" could not be read, so it was not kept.", context: "server message: map masterplan" }),
  "map.fileKeptItsMetadataThrough": msg({ message: "That file kept its metadata through the re-encode, so it was not kept.", context: "server message: map masterplan" }),
  "map.fileOverMbExportPlan": msg({ message: "That file is over {value} MB. Export the plan at a smaller size and upload it again.", context: "server message: map masterplan" }),
  "map.forbidden": msg({ message: "Forbidden", context: "server message: map scene" }),
  "map.kindIdRequired": msg({ message: "kind and id are required", context: "server message: map" }),
  "map.liveMapChangedWhileWorking": msg({ message: "The live map changed while you were working. Your draft is safe. Take a look at what moved, then publish again.", context: "server message: map scene" }),
  "map.masterplanKeptPeopleWhoDraw": msg({ message: "The masterplan is kept for the people who draw the map.", context: "server message: map masterplan" }),
  "map.memberChosenNotContactedThrough": msg({ message: "This member has chosen not to be contacted through the map", context: "server message: map" }),
  "map.notPdfPictureNotKept": msg({ message: "\"{originalName}\" is not a PDF or a picture, so it was not kept. Upload one of: {MASTERPLAN_TYPES}.", context: "server message: map masterplan" }),
  "map.notVersionNumber": msg({ message: "That is not a version number.", context: "server message: map scene" }),
  "map.picturesCannotProcessedServerRight": msg({ message: "Pictures cannot be processed on this server right now, so the plan was not kept. A PDF of the plan works.", context: "server message: map masterplan" }),
  "map.publishedChangeLiveMapWhile": msg({ message: "{name} published a change to the live map while you were working. Your draft is safe. Take a look at what moved, then publish again.", context: "server message: map scene" }),
  "map.publishingMapCartographerSWork": msg({ message: "Publishing the map is a cartographer's work. Your draft is safe and still yours.", context: "server message: map scene" }),
  "map.puttingEarlierMapBackCartographer": msg({ message: "Putting an earlier map back is a cartographer's work.", context: "server message: map scene" }),
  "map.reachingPeopleThroughRelayOpens": msg({ message: "Reaching people through the relay opens at the member stage", context: "server message: map" }),
  "map.recipientMessageRequired": msg({ message: "A recipient and a message are required", context: "server message: map" }),
  "map.s": msg({ message: "That's you", context: "server message: map" }),
  "map.sceneNotValidJson": msg({ message: "That scene is not valid JSON.", context: "server message: map scene" }),
  "map.sendChipsList": msg({ message: "Send the chips as a list.", context: "server message: map chips" }),
  "map.sendSceneJsonTextStored": msg({ message: "Send the scene as JSON text, so it can be stored exactly as the map wrote it.", context: "server message: map scene" }),
  "map.sessionkeyRequired": msg({ message: "sessionKey required", context: "server message: map" }),
  "map.shapingMapCartographerSWork": msg({ message: "Shaping the map is a cartographer's work.", context: "server message: map scene" }),
  "map.theirDayFullTryOne": msg({ message: "Their day is full. Try one of the circle's open quests instead", context: "server message: map" }),
  "map.thereNoVersionPutBack": msg({ message: "There is no version {version} to put back.", context: "server message: map scene" }),
  "map.uploadCouldNotReadTry": msg({ message: "That upload could not be read. Try the file again.", context: "server message: map masterplan" }),
  "map.veReachedTodaySLimit": msg({ message: "You've reached today's limit of {dailyCap} introductions", context: "server message: map" }),
};
