/**
 * The words of the "token" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "token.alreadyExistsTokenHistoryMust": msg({ message: "\"{cleanSlug}\" already exists. Token history must never be silently re-denominated", context: "server message: token" }),
  "token.displayNameRequired": msg({ message: "A display name is required", context: "server message: token" }),
  "token.expiryPolicyUnknown": msg({ message: "That is not a way a token can expire here", context: "server message: token edit" }),
  "token.readOnlyHyphaMirrorIts": msg({ message: "{slug} is a read-only Hypha mirror. Its name is a fact about Base, not a setting", context: "server message: token edit" }),
  "token.sayWhatContributedCashOther": msg({ message: "Say what was contributed: \"cash\" or \"other\". Nothing was minted", context: "server message: token" }),
  "token.sendNameDescriptionActiveFlag": msg({ message: "Send a name, a description, an active flag, a sending flag, or any of them", context: "server message: token edit" }),
  "token.slugCharactersLowercaseLettersNumbers": msg({ message: "Slug is 2-31 characters: lowercase letters, numbers, dashes", context: "server message: token" }),
};
