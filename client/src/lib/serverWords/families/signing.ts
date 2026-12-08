/**
 * The words of the "signing" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "signing.coSigningNewSigningKey": msg({ message: "Co-signing a new signing key is for an admin with their own login.", context: "server message: signing key cosign" }),
  "signing.decliningNewSigningKeyAdmin": msg({ message: "Declining a new signing key is for an admin with their own login.", context: "server message: signing key" }),
  "signing.noNewKeyWaitingCo": msg({ message: "No new key is waiting for a co-sign.", context: "server message: signing key" }),
  "signing.somebodyElseJustCoSigned": msg({ message: "Somebody else has just co-signed this. Reload to see the new key.", context: "server message: signing key" }),
  "signing.typeConfirmEveryVillageFollows": msg({ message: "Type \"{ROTATE_CONFIRM}\" to confirm. Every village that follows this one will pause on the new key and has to accept it by hand.", context: "server message: signing key" }),
};
