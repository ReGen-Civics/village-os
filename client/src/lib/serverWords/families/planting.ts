/**
 * The words of the "planting" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "planting.coSignMeansSomebodyElse": msg({ message: "A co-sign means somebody else. You asked for this key.", context: "server message: planting requests" }),
  "planting.coSigningKeyAdminTheir": msg({ message: "Co-signing a key is for an admin with their own login.", context: "server message: planting requests" }),
  "planting.decliningKeyAdminStewardFounder": msg({ message: "Declining a key is for an admin, or a steward or founder role holder.", context: "server message: planting requests" }),
  "planting.keyNoLongerOpenedHere": msg({ message: "This key can no longer be opened here, so nothing was saved. Save it again.", context: "server message: planting requests" }),
  "planting.noSuchKeyWaiting": msg({ message: "No such key is waiting.", context: "server message: planting requests" }),
  "planting.signOwnLoginDeclineKey": msg({ message: "Sign in with your own login to decline a key.", context: "server message: planting requests" }),
  "planting.somebodyElseJustDecidedKey": msg({ message: "Somebody else has just decided this key.", context: "server message: planting requests" }),
};
