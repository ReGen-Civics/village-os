/**
 * The words of the "entrance" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "entrance.checkFailed": msg({ message: "We could not confirm you are a person. Try the check again.", context: "server message: entrance" }),
  "entrance.checkUnavailable": msg({ message: "The check that you are a person is not answering right now. Try again in a moment.", context: "server message: entrance" }),
  "entrance.codeRunOut": msg({ message: "That code has run out. Ask for a new one.", context: "server message: entrance" }),
  "entrance.codeTooManyTries": msg({ message: "Too many wrong tries for this code. Ask for a new one.", context: "server message: entrance" }),
  "entrance.codeTooSoon": msg({ message: "Give the first code a moment to arrive, then ask again.", context: "server message: entrance" }),
  "entrance.codeUsed": msg({ message: "That code has been used. Ask for a new one.", context: "server message: entrance" }),
  "entrance.codeWrong": msg({ message: "That code is not right. {left} more tries.", context: "server message: entrance" }),
  "entrance.codeWrongOneLeft": msg({ message: "That code is not right. One more try, then you will need a new one.", context: "server message: entrance" }),
  "entrance.domainTakesNoMail": msg({ message: "That email domain does not receive mail. Check the part after the @.", context: "server message: entrance" }),
  "entrance.enterFirst": msg({ message: "Enter the portal first.", context: "server message: entrance" }),
  "entrance.linkNotRight": msg({ message: "That link does not look right. Paste a web address or a handle such as @yourname.", context: "server message: entrance" }),
  "entrance.nameAddressForget": msg({ message: "Name the address to forget.", context: "server message: entrance" }),
  "entrance.nameNeeded": msg({ message: "Tell us your name.", context: "server message: entrance" }),
  "entrance.noMailNow": msg({ message: "We cannot send email right now. Try again later.", context: "server message: entrance" }),
  "entrance.throwawayInbox": msg({ message: "That looks like a throwaway inbox. Use an address you read, so we can reach you.", context: "server message: entrance" }),
  "entrance.tooFast": msg({ message: "That was quicker than a person types. Take a breath and press Enter again.", context: "server message: entrance" }),
  "entrance.tooManyCodes": msg({ message: "That is a lot of codes for one hour. Try again later.", context: "server message: entrance" }),
  "entrance.tooManyEntries": msg({ message: "Too many entries from this connection. Try again in an hour.", context: "server message: entrance" }),
  "entrance.whatsappNotRight": msg({ message: "That WhatsApp number does not look right. Digits, spaces and a leading + are fine.", context: "server message: entrance" }),
};
