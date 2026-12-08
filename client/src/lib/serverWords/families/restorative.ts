/**
 * The words of the "restorative" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "restorative.intakeRoleNoHoldersRight": msg({ message: "The intake role has no holders right now. Write to the stewards directly", context: "server message: restorative intake" }),
  "restorative.messageCouldNotDeliveredJust": msg({ message: "Your message could not be delivered just now, so nobody has it yet. Try again in a moment, or write to the stewards directly", context: "server message: restorative intake" }),
  "restorative.noIntakeContactRoleConfigured": msg({ message: "No intake contact role is configured yet. Write to the stewards directly", context: "server message: restorative intake" }),
  "restorative.onlyPersonHoldingIntakeRole": msg({ message: "You are the only person holding the intake role right now, so nobody else would read this. Write to the stewards directly", context: "server message: restorative intake" }),
  "restorative.sayWhatHappenedOwnWords": msg({ message: "Say what happened, in your own words", context: "server message: restorative intake" }),
  "restorative.threeIntakesDayStewardsAlready": msg({ message: "Three intakes a day. The stewards are already listening", context: "server message: restorative intake" }),
};
