/**
 * The words of the "calendar" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "calendar.bookingCouldNotRecordedRetry": msg({ message: "The booking could not be recorded. Retry it.", context: "server message: calendar bookings" }),
  "calendar.deliveryNotJson": msg({ message: "That delivery is not JSON.", context: "server message: calendar bookings" }),
  "calendar.notBookingRescheduleCancellation": msg({ message: "That is not a booking, a reschedule or a cancellation.", context: "server message: calendar bookings" }),
  "calendar.tooManyBookingsOnceRetry": msg({ message: "Too many bookings at once. Retry shortly.", context: "server message: calendar bookings" }),
  "calendar.villageNotConnectedItsBooking": msg({ message: "This village has not connected its booking calendar yet.", context: "server message: calendar bookings" }),
};
