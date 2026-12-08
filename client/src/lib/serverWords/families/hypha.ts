/**
 * The words of the "hypha" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "hypha.bindOne": msg({ message: "Bind one of: {known}", context: "server message: hypha" }),
  "hypha.contractDidNotAnswerName": msg({ message: "That contract did not answer with a name, a symbol and a decimals figure, so nothing was stored. Check the address and that the Base endpoint is reachable.", context: "server message: hypha" }),
  "hypha.notBaseContractAddress": msg({ message: "That is not a Base contract address", context: "server message: hypha" }),
  "hypha.nothingBoundSlug": msg({ message: "Nothing is bound to that slug", context: "server message: hypha" }),
  "hypha.outcomeAlreadyAnsweredThereNo": msg({ message: "That outcome is already answered, or there is no such delivery", context: "server message: hypha" }),
  "hypha.sayWhatOutcomeTurnedOut": msg({ message: "Say what this outcome turned out to be. An orphan closed with no words is one nobody can audit", context: "server message: hypha" }),
  "hypha.setFounderBaseAccountAddress": msg({ message: "Set the founder Base account address first. The field is at the top of this panel.", context: "server message: hypha" }),
};
