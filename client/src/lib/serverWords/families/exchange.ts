/**
 * The words of the "exchange" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "exchange.buyingOpensMemberStage": msg({ message: "Buying opens at the member stage", context: "server message: exchange" }),
  "exchange.buyingOpensStage": msg({ message: "Buying {slug} opens at the {minStageToBuy} stage", context: "server message: exchange" }),
  "exchange.howMany": msg({ message: "How many?", context: "server message: exchange" }),
  "exchange.issuedHyphaCannotStockedHere": msg({ message: "{slug} is issued on Hypha and cannot be stocked here", context: "server message: exchange" }),
  "exchange.mintingDisabledLedgerAdminMint": msg({ message: "Minting is disabled (ledger.admin_mint_cycle_cap is 0)", context: "server message: exchange" }),
  "exchange.moveBoundPerChangeExchange": msg({ message: "That is a {movePct}% move; the bound is {maxPct}% per change (exchange.price_change_max_pct). Step there in bounded changes, each with its note.", context: "server message: exchange" }),
  "exchange.noPricePostedYetStewards": msg({ message: "No price is posted yet. The stewards set prices first", context: "server message: exchange" }),
  "exchange.notListedPurchase": msg({ message: "\"{slug}\" is not listed for purchase", context: "server message: exchange" }),
  "exchange.noteRequiredEveryPriceChange": msg({ message: "A note is required. Every price change must explain itself", context: "server message: exchange" }),
  "exchange.onlyStockRightNowAsk": msg({ message: "Only {value} {slug} in stock right now. Ask the stewards to restock", context: "server message: exchange" }),
  "exchange.pairMustTwoTokenSlugs": msg({ message: "pair must be two token slugs, a:b", context: "server message: exchange" }),
  "exchange.positiveAmountRequired": msg({ message: "A positive amount is required", context: "server message: exchange" }),
  "exchange.priceMustPositiveAmountCents": msg({ message: "The price must be a positive amount in cents", context: "server message: exchange" }),
  "exchange.sayWhySafeResumeLeast": msg({ message: "Say why it is safe to resume, at least a sentence (20 characters)", context: "server message: exchange" }),
  "exchange.tokenNotListed": msg({ message: "That token is not listed", context: "server message: exchange" }),
};
