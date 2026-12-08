/**
 * The words of the "character" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "character.candidateNoLongerWaiting": msg({ message: "That candidate is no longer waiting.", context: "server message: character portraits" }),
  "character.picturesCannotProcessedDeploymentRight": msg({ message: "Pictures cannot be processed on this deployment right now.", context: "server message: character portraits" }),
  "character.thereNoPicturePathShow": msg({ message: "There is no picture on that path to show yet.", context: "server message: character portraits" }),
  "character.thereNothingPathTakeBack": msg({ message: "There is nothing on that path to take back.", context: "server message: character portraits" }),
  "character.thereNothingWaitingDecide": msg({ message: "There is nothing waiting for you to decide on.", context: "server message: character portraits" }),
};
