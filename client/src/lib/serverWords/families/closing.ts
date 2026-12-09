/**
 * The words of the "closing" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "closing.beforeGameStartsExitPolicys": msg({ message: "Before the Game starts, the exit policy's writers adopt what closing means. Once it starts, a change goes to the village as a vote.", context: "server message: closing policy" }),
  "closing.changingWhatClosingMeansVillages": msg({ message: "Changing what closing means is the village's own act. Opening the vote takes somebody who holds proposal.open as a member of this village, and your only path to it today is your administrator account.", context: "server message: closing policy" }),
  "closing.whatClosingSectionAlreadySays": msg({ message: "That is what the closing section already says.", context: "server message: closing policy" }),
};
