/**
 * The words of the "share" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "share.shareCardCouldNotMade": msg({ message: "The share card could not be made just now. Try again shortly.", context: "server message: share card" }),
  "share.tooManyShareCardRequests": msg({ message: "Too many share card requests. Try again shortly.", context: "server message: share card" }),
  "share.villageNoSharePictureIts": msg({ message: "This village has no share picture on its own uploads.", context: "server message: share card" }),
};
