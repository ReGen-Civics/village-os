/**
 * The words of the "pay" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "pay.lotLinksOneHourTry": msg({ message: "That is a lot of links in one hour. Try again in a little while.", context: "server message: pay" }),
  "pay.lotSearchingTryAgainLittle": msg({ message: "That is a lot of searching. Try again in a little while, or ask for their link.", context: "server message: pay" }),
};
