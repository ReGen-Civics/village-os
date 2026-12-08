/**
 * The words of the "product" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "product.alreadyConfirmed": msg({ message: "already confirmed", context: "server message: product" }),
  "product.amountNeedsConversationNotCheckout": msg({ message: "That amount needs a conversation, not a checkout. Write to the village", context: "server message: product" }),
  "product.buyingTokensOpensMemberStage": msg({ message: "Buying tokens opens at the member stage", context: "server message: product" }),
  "product.emailVillageReachAboutPayment": msg({ message: "An email so the village can reach you about this payment", context: "server message: product" }),
  "product.fixedPriceProductsNeedAmount": msg({ message: "Fixed-price products need an amount of at least 0.50", context: "server message: product" }),
  "product.hyphaGovernedNeverGrantedHere": msg({ message: "{tokenSlug} is Hypha-governed. It can never be granted here", context: "server message: product" }),
  "product.lotCheckoutsHereGiveHour": msg({ message: "A lot of checkouts from here. Give it an hour", context: "server message: product" }),
  "product.minimum": msg({ message: "The minimum for this is {value}", context: "server message: product" }),
  "product.name": msg({ message: "Name it", context: "server message: product" }),
  "product.noSuchProduct": msg({ message: "no such product", context: "server message: product" }),
  "product.noSuchPurchase": msg({ message: "no such purchase", context: "server message: product" }),
  "product.nothingChangeStructuralEditsMean": msg({ message: "nothing to change: structural edits mean a new product (receipts must stay true)", context: "server message: product" }),
  "product.productNotOfferedRightNow": msg({ message: "That product is not offered right now", context: "server message: product" }),
  "product.recurringProductsNeedStripeZeffy": msg({ message: "Recurring products need Stripe. Zeffy and manual paths have no subscription engine", context: "server message: product" }),
  "product.stripePurchasesSettleThroughSigned": msg({ message: "Stripe purchases settle through the signed webhook, never by hand", context: "server message: product" }),
  "product.tokenGrantsNeedVerifiedStripe": msg({ message: "Token grants need the verified Stripe path. A hand-reconciled grant is a hand-mint", context: "server message: product" }),
  "product.unknownProductKind": msg({ message: "unknown product kind", context: "server message: product" }),
  "product.villageOutStockPackAsk": msg({ message: "The village is out of stock on that pack. Ask the stewards to restock", context: "server message: product" }),
};
