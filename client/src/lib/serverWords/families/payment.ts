/**
 * The words of the "payment" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "payment.exceedsPerOrderLimitPayments": msg({ message: "That exceeds the per-order limit (payments.purchase_limit_per_order_usd)", context: "server message: payments" }),
  "payment.purchasingPausedAccountPendingPayment": msg({ message: "Purchasing is paused on your account pending a payment review. Talk to the stewards", context: "server message: payments" }),
  "payment.settleFailedRetry": msg({ message: "settle failed; will retry", context: "server message: payments" }),
  "payment.signatureVerificationFailed": msg({ message: "signature verification failed", context: "server message: payments" }),
  "payment.unparseableEvent": msg({ message: "unparseable event", context: "server message: payments" }),
  "payment.webhookSigningSecretNotConfigured": msg({ message: "webhook signing secret is not configured", context: "server message: payments" }),
  "payment.wouldExceedAnnualPurchaseLimit": msg({ message: "That would exceed your annual purchase limit (payments.purchase_limit_annual_usd)", context: "server message: payments" }),
  "payment.wouldExceedDayPurchaseLimit": msg({ message: "That would exceed your 30-day purchase limit (payments.purchase_limit_30d_usd)", context: "server message: payments" }),
};
