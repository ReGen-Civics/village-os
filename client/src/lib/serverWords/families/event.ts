/**
 * The words of the "event" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "event.briefCouldNotPutTogether": msg({ message: "The brief could not be put together", context: "server message: event" }),
  "event.calendarFetchedEnoughHourScheduler": msg({ message: "That calendar was fetched enough this hour. The scheduler polls it every three hours.", context: "server message: event" }),
  "event.cannotTakeSlotsYet": msg({ message: "You cannot take slots yet", context: "server message: event" }),
  "event.checkNeedsNamedSteward": msg({ message: "A check-in needs a named steward", context: "server message: event" }),
  "event.enoughCalendarsOneDayTry": msg({ message: "Enough calendars for one day. Try again tomorrow.", context: "server message: event" }),
  "event.madeEnoughAddressesTodayTry": msg({ message: "You have made enough addresses today. Try again tomorrow.", context: "server message: event" }),
  "event.meetMeWindowsOpenOnce": msg({ message: "Meet-me windows open once you are part of the village", context: "server message: event" }),
  "event.monthIndexMust": msg({ message: "Month index must be 1 to 13", context: "server message: event" }),
  "event.monthNameCharactersMost": msg({ message: "A month name is 80 characters at most", context: "server message: event" }),
  "event.nameSlotDishRideTask": msg({ message: "Name the slot: a dish, a ride, a task", context: "server message: event" }),
  "event.nameWhoHere": msg({ message: "Name who was here", context: "server message: event" }),
  "event.oneAsksBalanceDoesNot": msg({ message: "This one asks for {asked} {name} and your balance does not cover it", context: "server message: event slots" }),
  "event.oneNewWindowHourPlenty": msg({ message: "One new window an hour is plenty. Try again soon", context: "server message: event" }),
  "event.pickLayerPrivateOwnCalendar": msg({ message: "Pick a layer: private for your own calendar, public to ask the crew", context: "server message: event" }),
  "event.postingCalendarOpensOncePart": msg({ message: "Posting to the calendar opens once you are part of the village", context: "server message: event" }),
  "event.tenCalendarPostsDayPlenty": msg({ message: "Ten calendar posts in a day is plenty. Try again tomorrow", context: "server message: event" }),
};
