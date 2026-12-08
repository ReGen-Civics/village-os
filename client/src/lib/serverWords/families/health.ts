/**
 * The words of the "health" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "health.entryCannotSupersedeItself": msg({ message: "An entry cannot supersede itself", context: "server message: health" }),
  "health.noSuchEntryAlreadyRetracted": msg({ message: "No such entry, or it was already retracted", context: "server message: health" }),
  "health.positiveValueRequired": msg({ message: "A positive value is required", context: "server message: health" }),
  "health.replacementEntryDoesNotExist": msg({ message: "The replacement entry does not exist", context: "server message: health" }),
  "health.sayWhyReadingBeingWithdrawn": msg({ message: "Say why this reading is being withdrawn. A correction without a reason is just a deletion", context: "server message: health" }),
  "health.unknownRegenMetricPickOne": msg({ message: "Unknown regen metric. Pick one of: {map}", context: "server message: health" }),
};
