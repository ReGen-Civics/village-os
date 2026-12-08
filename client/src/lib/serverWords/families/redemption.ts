/**
 * The words of the "redemption" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "redemption.askPositiveAmountsMostDecimal": msg({ message: "Ask for {name} in positive amounts with at most {places} decimal places.", context: "server message: redemption" }),
  "redemption.askWholePositiveAmounts": msg({ message: "Ask for {name} in whole positive amounts.", context: "server message: redemption" }),
  "redemption.holdWhatThereRedeem": msg({ message: "You hold {free} {value}, and that is what there is to redeem", context: "server message: redemption store" }),
  "redemption.nameTokenWouldLikeRedeem": msg({ message: "Name the token you would like to redeem.", context: "server message: redemption" }),
  "redemption.noSuchRedemption": msg({ message: "no such redemption", context: "server message: redemption store" }),
  "redemption.redemptionCannotGoBackWaiting": msg({ message: "a redemption cannot go back to waiting", context: "server message: redemption" }),
  "redemption.redemptionConfirmedTokensGone": msg({ message: "this redemption is confirmed and the tokens are gone", context: "server message: redemption" }),
  "redemption.redemptionNoLongerExists": msg({ message: "that redemption no longer exists", context: "server message: redemption ballot" }),
  "redemption.redemptionWrittenCouldNotRead": msg({ message: "the redemption was written and could not be read back", context: "server message: redemption store" }),
  "redemption.sayHowMuch": msg({ message: "Say how much.", context: "server message: redemption" }),
};
