/**
 * The words of the "webhook" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "webhook.bodyNotJson": msg({ message: "that body is not JSON", context: "server message: webhook" }),
  "webhook.idTitleRequired": msg({ message: "id and title required", context: "server message: webhook" }),
  "webhook.markerCarryingGmAgreementidRequired": msg({ message: "a marker carrying [gm:…] or an agreementId is required", context: "server message: webhook" }),
  "webhook.noClaimNamed": msg({ message: "no claim named", context: "server message: webhook" }),
  "webhook.notVerdictVillageUnderstands": msg({ message: "that is not a verdict this village understands", context: "server message: webhook" }),
  "webhook.outcomePassedFailedRequired": msg({ message: "outcome passed|failed is required", context: "server message: webhook" }),
  "webhook.tooManyDeliveriesRetryShortly": msg({ message: "too many deliveries; retry shortly", context: "server message: webhook" }),
  "webhook.tooManyWebhookDeliveriesRetry": msg({ message: "too many webhook deliveries; retry shortly", context: "server message: webhook" }),
  "webhook.villageNoClaimReceiverConfigured": msg({ message: "this village has no claim receiver configured", context: "server message: webhook" }),
};
