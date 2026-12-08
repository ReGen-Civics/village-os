/**
 * The words of the "counter" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "counter.decidedItsTermsClosed": msg({ message: "This is decided, so its terms are closed.", context: "server message: counter offer" }),
  "counter.nothingChangedThereNothingSave": msg({ message: "Nothing changed, so there is nothing to save.", context: "server message: counter offer" }),
  "counter.offerChangedWhileEditingRead": msg({ message: "The offer changed while you were editing. Read it again and save once more.", context: "server message: counter offer" }),
  "counter.thereNothingHere": msg({ message: "There is nothing here.", context: "server message: counter offer" }),
  "counter.thereNothingHereAnswer": msg({ message: "There is nothing here to answer.", context: "server message: counter offer" }),
};
