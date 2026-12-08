/**
 * The words of the "upload" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "upload.openListFirstRemovalOnly": msg({ message: "Open the list first. Removal only ever happens against a list somebody has looked at.", context: "server message: upload" }),
  "upload.sizeNotOffered": msg({ message: "That size is not offered", context: "server message: upload" }),
  "upload.uploadsVolumeCouldNotRead": msg({ message: "The uploads volume could not be read just now.", context: "server message: upload" }),
  "upload.volumeChangedSinceLookedNothing": msg({ message: "The volume changed since you looked, so nothing was removed. Here is what is on it now.", context: "server message: upload" }),
};
