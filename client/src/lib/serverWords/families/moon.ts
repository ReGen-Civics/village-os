/**
 * The words of the "moon" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "moon.giveMonthYyyyMm": msg({ message: "Give the month as YYYY-MM.", context: "server message: moon review" }),
  "moon.mostCharacters": msg({ message: "At most {CONTRIBUTION_MAX} characters.", context: "server message: moon renewal" }),
  "moon.roleNotOpenCarryingYet": msg({ message: "This role is not open for carrying on yet.", context: "server message: moon renewal" }),
  "moon.sayWhatContributeNextMoon": msg({ message: "Say what you will contribute next moon.", context: "server message: moon renewal" }),
  "moon.tooManySavesOnceTry": msg({ message: "Too many saves at once. Try again in a while.", context: "server message: moon review settings" }),
  "moon.tooManyTriesTryAgain": msg({ message: "Too many tries. Try again in a while.", context: "server message: moon review settings" }),
};
