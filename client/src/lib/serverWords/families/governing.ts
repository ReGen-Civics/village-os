/**
 * The words of the "governing" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "governing.changingWhatVillageVillagesOwn": msg({ message: "Changing what this village is for is the village's own act. Opening one takes somebody who holds proposal.open as a member of this village, and your only path to it today is your administrator account.", context: "server message: governing purpose" }),
  "governing.voteCouldNotRecordedBeen": msg({ message: "The vote could not be recorded and has been called off. Nothing was changed. Try again, and tell an administrator if it happens twice.", context: "server message: governing purpose" }),
  "governing.whatStatementAlreadySays": msg({ message: "That is what the statement already says.", context: "server message: governing purpose" }),
};
