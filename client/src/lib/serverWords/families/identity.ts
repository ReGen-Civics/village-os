/**
 * The words of the "identity" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "identity.accountNoPasswordVillageNo": msg({ message: "Your account has no password, and this village has no other way to confirm it is you. Set a password with Forgot password on the sign-in page, then come back.", context: "server message: identity confirm" }),
  "identity.passwordNeedsSettingAgainBefore": msg({ message: "Your password needs setting again before you can confirm this. Use Forgot password on the sign-in page, then come back.", context: "server message: identity confirm" }),
};
