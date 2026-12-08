/**
 * The words of the "carry" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "carry.changeNoPublishedStructureYet": msg({ message: "This change has no published structure yet.", context: "server message: carry across" }),
  "carry.nothingOldChartEmptyYet": msg({ message: "Nothing on the old chart is empty yet.", context: "server message: carry across" }),
  "carry.personAlreadySitsNewChart": msg({ message: "This person already sits on the new chart.", context: "server message: carry across" }),
  "carry.roleNotPartNewChart": msg({ message: "That role is not part of the new chart.", context: "server message: carry across" }),
  "carry.sayWhoMovesWhichRole": msg({ message: "Say who moves and to which role.", context: "server message: carry across" }),
  "carry.seatingAlreadyEnded": msg({ message: "That seating has already ended.", context: "server message: carry across" }),
  "carry.seatingChangedWhileBeingSaved": msg({ message: "That seating changed while this was being saved. Read the list again.", context: "server message: carry across" }),
  "carry.seatingNotChart": msg({ message: "That seating is not on the chart.", context: "server message: carry across" }),
  "carry.structureNotLiveYetPublish": msg({ message: "This structure is not live yet. Publish it first.", context: "server message: carry across" }),
};
