/**
 * The words of the "search" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "search.guideRestedTodaySearchStill": msg({ message: "The guide has rested for today. The search still works on its own.", context: "server message: search" }),
  "search.searchRestingMomentTryAgain": msg({ message: "Search is resting for a moment. Try again shortly.", context: "server message: search" }),
  "search.thatsLotAskingOneHour": msg({ message: "That's a lot of asking for one hour. The search still works; ask again in a little while.", context: "server message: search" }),
  "search.typeWhatLookingFirst": msg({ message: "Type what you are looking for first.", context: "server message: search" }),
};
