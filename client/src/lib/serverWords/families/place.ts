/**
 * The words of the "place" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "place.addedPhotographsTodayVillageS": msg({ message: "You have added {mine} photographs today, and the village's daily limit is {perDay}.", context: "server message: places" }),
  "place.addingPhotographOpensMemberStage": msg({ message: "Adding a photograph opens at the member stage, or with a role or badge that grants it", context: "server message: places" }),
  "place.choosingPlaceSLeadPhotograph": msg({ message: "Choosing a place's lead photograph needs the capability to curate them", context: "server message: places" }),
  "place.closingReportNeedsCapabilityCurate": msg({ message: "Closing a report needs the capability to curate the village's photographs", context: "server message: places" }),
  "place.didNotSaveTryAgain": msg({ message: "That did not save. Try again in a moment.", context: "server message: places" }),
  "place.hidingPhotographNeedsCapabilityCurate": msg({ message: "Hiding a photograph needs the capability to curate the village's photographs", context: "server message: places" }),
  "place.lotSeedLoadsOneHour": msg({ message: "That is a lot of seed loads for one hour. Try again a little later.", context: "server message: place registry" }),
  "place.noLivePhotographHereId": msg({ message: "No live photograph here with that id", context: "server message: places" }),
  "place.noSuchPlace": msg({ message: "No such place.", context: "server message: place registry" }),
  "place.notPlaceListCarry": msg({ message: "That is not a place in the list to carry on from.", context: "server message: places" }),
  "place.notPlaceMap": msg({ message: "That is not a place on this map", context: "server message: places" }),
  "place.pictureKeptItsMetadataThrough": msg({ message: "That picture kept its metadata through the re-encode, so it was not stored.", context: "server message: places" }),
  "place.placeHoldsPhotographsVillageS": msg({ message: "This place holds {held} photographs, and the village's limit is {perPlace}.", context: "server message: places" }),
  "place.readingQueueNeedsCapabilityCurate": msg({ message: "Reading this queue needs the capability to curate the village's photographs", context: "server message: places" }),
  "place.restoringPhotographNeedsCapabilityCurate": msg({ message: "Restoring a photograph needs the capability to curate the village's photographs", context: "server message: places" }),
  "place.seedLargerThanRegistryReads": msg({ message: "That seed is larger than the registry reads.", context: "server message: place registry" }),
  "place.seedNotLoaded": msg({ message: "The seed was not loaded.", context: "server message: place registry" }),
  "place.takingDownSomeoneElseS": msg({ message: "Taking down someone else's photograph needs the capability to curate them", context: "server message: places" }),
};
