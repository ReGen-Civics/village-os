/**
 * The words of the "journey" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "journey.missingFields": msg({ message: "Missing fields", context: "server message: journey" }),
  "journey.missingInvalidFields": msg({ message: "Missing or invalid fields", context: "server message: journey" }),
  "journey.moreThanLinksTrimList": msg({ message: "That is more than 40 links. Trim the list first", context: "server message: journey" }),
  "journey.needsWebAddressStartingHttp": msg({ message: "\"{value}\" needs a web address starting http:// or https://", context: "server message: journey" }),
  "journey.sendResourcesArray": msg({ message: "Send a resources array", context: "server message: journey" }),
  "journey.sendTaskIdOneFour": msg({ message: "Send a task id and one of the four owners", context: "server message: journey" }),
  "journey.somebodySavedPlanAfterOpened": msg({ message: "Somebody saved the plan after you opened it. Reload the page to see their version, then make your change again.", context: "server message: journey" }),
};
