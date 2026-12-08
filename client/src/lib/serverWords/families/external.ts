/**
 * The words of the "external" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "external.addressMustFullUrl": msg({ message: "The address must be a full URL", context: "server message: external calendars" }),
  "external.addressTooLong": msg({ message: "That address is too long", context: "server message: external calendars" }),
  "external.calendarAddressesHttpsOnly": msg({ message: "Calendar addresses are https only", context: "server message: external calendars" }),
  "external.giveCalendarName": msg({ message: "Give the calendar a name", context: "server message: external calendars" }),
  "external.noSuchCalendar": msg({ message: "no such calendar", context: "server message: external calendars" }),
};
