/**
 * The words of the "onboarding" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "onboarding.checkNotOpenYet": msg({ message: "That check-in is not open yet.", context: "server message: onboarding" }),
  "onboarding.filedCheckAlready": msg({ message: "You filed that check-in already.", context: "server message: onboarding" }),
  "onboarding.slowDownLittleTryAgain": msg({ message: "Slow down a little and try again.", context: "server message: onboarding" }),
  "onboarding.stepBelongsSomeoneElse": msg({ message: "That step belongs to someone else.", context: "server message: onboarding" }),
};
