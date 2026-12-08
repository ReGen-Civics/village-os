/**
 * The words of the "saberra" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "saberra.couldNotReadBridge": msg({ message: "Could not read the bridge.", context: "server message: saberra" }),
  "saberra.couldNotReadConnection": msg({ message: "Could not read the connection.", context: "server message: saberra" }),
  "saberra.couldNotReadDifferences": msg({ message: "Could not read the differences.", context: "server message: saberra" }),
  "saberra.couldNotReadLinks": msg({ message: "Could not read the links.", context: "server message: saberra" }),
  "saberra.couldNotReadRanges": msg({ message: "Could not read the ranges.", context: "server message: saberra" }),
  "saberra.couldNotReadSyncLog": msg({ message: "Could not read the sync log.", context: "server message: saberra" }),
  "saberra.couldNotReadWhatService": msg({ message: "Could not read what the service holds.", context: "server message: saberra" }),
  "saberra.couldNotReadWhatWould": msg({ message: "Could not read what would be sent.", context: "server message: saberra" }),
  "saberra.couldNotRemoveLink": msg({ message: "Could not remove the link.", context: "server message: saberra" }),
  "saberra.couldNotUndoAnswer": msg({ message: "Could not undo the answer.", context: "server message: saberra" }),
  "saberra.couldNotWriteAnswer": msg({ message: "Could not write the answer.", context: "server message: saberra" }),
  "saberra.couldNotWriteLink": msg({ message: "Could not write the link.", context: "server message: saberra" }),
  "saberra.matchStoppedErrorVillageS": msg({ message: "The match stopped on an error in this village's server.", context: "server message: saberra" }),
  "saberra.needsFullScopeConnectionSera": msg({ message: "This needs a full-scope connection to Sera. Set SABERRA_PRIVACY_TOKEN on the server; the routine sync key cannot do it.", context: "server message: saberra privacy" }),
  "saberra.questFeedStoppedErrorVillage": msg({ message: "The quest feed stopped on an error in this village's server.", context: "server message: saberra" }),
  "saberra.sayWhatAnswerHow": msg({ message: "Say what to answer, and how.", context: "server message: saberra" }),
  "saberra.sayWhichAnswersUndo": msg({ message: "Say which answers to undo.", context: "server message: saberra" }),
  "saberra.sayWhichRoleCircleRead": msg({ message: "Say which role or circle to read.", context: "server message: saberra" }),
  "saberra.seraDidNotOpenSession": msg({ message: "Sera did not open a session for the privacy connection.", context: "server message: saberra privacy" }),
  "saberra.seraDoesNotOfferConnection": msg({ message: "Sera does not offer {tool} to this connection. {NEEDS_FULL_SCOPE}", context: "server message: saberra privacy" }),
  "saberra.serviceDidNotOpenSession": msg({ message: "The service did not open a session. Its address or the key may be wrong.", context: "server message: saberra sync" }),
  "saberra.syncAlreadyRunningItsReport": msg({ message: "A sync is already running. Its report appears under Sync now when it finishes.", context: "server message: saberra sync" }),
  "saberra.syncStoppedErrorVillageS": msg({ message: "The sync stopped on an error in this village's server.", context: "server message: saberra" }),
  "saberra.tooManyChecksMinute": msg({ message: "That is a lot of checks in a minute. Wait a moment and look again.", context: "server message: saberra" }),
  "saberra.villageNoHttpsAddressService": msg({ message: "This village has no https address for the service yet. Set it on the module before syncing.", context: "server message: saberra sync" }),
};
