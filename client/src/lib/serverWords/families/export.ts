/**
 * The words of the "export" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "export.askingVillageExportMemberWho": msg({ message: "Asking the village for an export is for a member who holds proposal.open", context: "server message: export votes" }),
  "export.doNotHoldStewardRole": msg({ message: "You do not hold the steward role now, so this export cannot be delivered. It stays unused.", context: "server message: export votes" }),
  "export.exportAlreadyDeliveredOnceVote": msg({ message: "This export was already delivered, once, as the vote allowed. Another copy needs another vote.", context: "server message: export votes" }),
  "export.exportAlreadyRunningInstanceTry": msg({ message: "An export is already running on this instance. Try again in a few minutes.", context: "server message: export votes" }),
  "export.exportStewardVillageNamedOnly": msg({ message: "This export is for the steward the village named, and only them.", context: "server message: export votes" }),
  "export.villageNotAuthorisedExportDecision": msg({ message: "The village has not authorised an export on this decision.", context: "server message: export votes" }),
};
