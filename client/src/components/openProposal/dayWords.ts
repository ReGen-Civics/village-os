/**
 * A day said as a long date in the reader's language: "23 December 2026". Two hands use it: a served day (YYYY-MM-DD),
 * which is the same day wherever it is read, and a moment, which falls on the reader's own day.
 */
import { useLingui } from "@lingui/react/macro";

const LONG = { day: "numeric", month: "long", year: "numeric" } as const;

/** A served day (YYYY-MM-DD) said in the reader's language, as a long date. */
export function useDayWords(): (day: string) => string {
  const { i18n } = useLingui();
  return (day: string) => {
    const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
    return Number.isNaN(d.getTime()) ? day : i18n.date(d, { ...LONG, timeZone: "UTC" });
  };
}

/** The day a moment (ISO) falls on where the reader is, said the same way. */
export function useDayOf(): (moment: string) => string {
  const { i18n } = useLingui();
  return (moment: string) => {
    const d = new Date(moment);
    return Number.isNaN(d.getTime()) ? "" : i18n.date(d, LONG);
  };
}
