/**
 * The words of the "bootstrap" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "bootstrap.addressBelongsStandingExampleIdentity": msg({ message: "That address belongs to a standing example identity, which can never sign in.", context: "server message: bootstrap" }),
  "bootstrap.alreadyBootstrappedSharedPasswordNo": msg({ message: "Already bootstrapped. The shared password no longer authenticates.", context: "server message: bootstrap" }),
  "bootstrap.passwordEmailRequired": msg({ message: "password and email required", context: "server message: bootstrap" }),
};
