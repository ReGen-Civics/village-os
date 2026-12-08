/**
 * The words of the "consequence" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "consequence.giveLeastOneQuestionSteward": msg({ message: "Give at least one question a steward answers before asking someone to leave.", context: "server message: consequence vote" }),
  "consequence.nameCircleItsIdLeave": msg({ message: "Name a circle by its id, or leave it empty.", context: "server message: consequence vote" }),
  "consequence.sayWhichPartExitPolicy": msg({ message: "Say which part of the exit policy this changes.", context: "server message: consequence vote" }),
};
