/**
 * The words of the "open" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "open.chooseOneServicesListed": msg({ message: "Choose one of the services listed.", context: "server message: open proposals" }),
  "open.proposalsNextSeasonMoon": msg({ message: "Proposals are for next season or this moon.", context: "server message: open proposals" }),
  "open.sayWhetherPublicLink": msg({ message: "Say whether the public link is on.", context: "server message: open proposals" }),
  "open.sayWhoLinkTellLinks": msg({ message: "Say who the link is for, so you can tell your links apart.", context: "server message: open proposals" }),
  "open.thereNoLinkIdStill": msg({ message: "There is no link by that id that is still on.", context: "server message: open proposals" }),
};
