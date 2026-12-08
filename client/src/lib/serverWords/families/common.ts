/**
 * The words of the "common" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "common.askedRedeemManyTimesToday": msg({ message: "You have asked to redeem many times today. Try again tomorrow.", context: "server message: several places" }),
  "common.cardPaymentsNotSetUp": msg({ message: "Card payments are not set up yet", context: "server message: several places" }),
  "common.noSuchMember": msg({ message: "no such member", context: "server message: several places" }),
  "common.notFound": msg({ message: "Not found", context: "server message: several places" }),
  "common.redemptionJustBeenDecidedSomebody": msg({ message: "This redemption has just been decided by somebody else", context: "server message: several places" }),
  "common.unknownToken": msg({ message: "unknown token \"{tokenSlug}\"", context: "server message: several places" }),
};
