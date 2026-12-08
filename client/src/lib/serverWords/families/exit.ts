/**
 * The words of the "exit" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "exit.accountAlreadyClosedDepartureCannot": msg({ message: "This account is already closed, so the departure cannot be undone. Finish the deletion from the review queue (/review).", context: "server message: exit" }),
  "exit.memberSAccountBeingDeleted": msg({ message: "This member's account is being deleted right now. Try again in a few minutes.", context: "server message: exit" }),
  "exit.noOpenExitId": msg({ message: "No open exit with that id", context: "server message: exit" }),
  "exit.noSuchExit": msg({ message: "No such exit", context: "server message: exits" }),
  "exit.theyAlreadyLeftVillageFormer": msg({ message: "They already left the village and are a former member, so there is no departure to open. Admitting them again is the only way back.", context: "server message: exit" }),
};
