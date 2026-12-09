/**
 * The words of the "my" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "my.devicesDateDoesNotMatch": msg({ message: "This device's date does not match the day. Check its clock and try again.", context: "server message: my card" }),
  "my.findLinesFirstCardReads": msg({ message: "Find your lines first, and the card reads them.", context: "server message: my card" }),
  "my.guideNotConnectedVillageCard": msg({ message: "The guide is not connected on this village, so the card reads in plain words.", context: "server message: my card" }),
  "my.guidesConnectionChangedReadNew": msg({ message: "The guide's connection changed. Read the new line and try again.", context: "server message: my card" }),
  "my.lotCardsOneHourTry": msg({ message: "That is a lot of cards for one hour. Try again a little later.", context: "server message: my card" }),
  "my.skyDidNotReadTry": msg({ message: "The sky did not read. Try again.", context: "server message: my card" }),
};
