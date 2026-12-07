/**
 * The calendar's month and weekday names in the reader's language.
 *
 * One home for the week view, the month view and the moon grid, so each name is one message. The context says
 * these are calendar names (the "May" of the year, never the verb). The views read them with `monthName` and
 * `weekdayName` inside render, so a language switch redraws them.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

const MONTHS = [
  msg({ message: "January", context: "calendar, month name" }),
  msg({ message: "February", context: "calendar, month name" }),
  msg({ message: "March", context: "calendar, month name" }),
  msg({ message: "April", context: "calendar, month name" }),
  msg({ message: "May", context: "calendar, month name" }),
  msg({ message: "June", context: "calendar, month name" }),
  msg({ message: "July", context: "calendar, month name" }),
  msg({ message: "August", context: "calendar, month name" }),
  msg({ message: "September", context: "calendar, month name" }),
  msg({ message: "October", context: "calendar, month name" }),
  msg({ message: "November", context: "calendar, month name" }),
  msg({ message: "December", context: "calendar, month name" }),
];

const WEEKDAYS = [
  msg({ message: "Sun", context: "calendar, short weekday name for Sunday" }),
  msg({ message: "Mon", context: "calendar, short weekday name for Monday" }),
  msg({ message: "Tue", context: "calendar, short weekday name for Tuesday" }),
  msg({ message: "Wed", context: "calendar, short weekday name for Wednesday" }),
  msg({ message: "Thu", context: "calendar, short weekday name for Thursday" }),
  msg({ message: "Fri", context: "calendar, short weekday name for Friday" }),
  msg({ message: "Sat", context: "calendar, short weekday name for Saturday" }),
];

/** The month's name, from a zero-based index (January is 0). */
export const monthName = (index: number): string => i18n._(MONTHS[index]);

/** The short weekday name, from a zero-based index (Sunday is 0). */
export const weekdayName = (index: number): string => i18n._(WEEKDAYS[index]);

/** All seven short weekday names, Sunday first. */
export const weekdayNames = (): string[] => WEEKDAYS.map((w) => i18n._(w));
