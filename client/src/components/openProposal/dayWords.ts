/**
 * A day said as a long date in the reader's language: "23 December 2026". A served day (YYYY-MM-DD, or the first ten
 * characters of a stored time) is the same day wherever it is read. A `moment` falls on the reader's own day.
 */
import { useLingui } from "@lingui/react/macro";

export function useDayWords(): (on: string, moment?: boolean) => string {
  const { i18n } = useLingui();
  return (on, moment) => {
    // Noon where the reader is, said where the reader is: a served day never slips to the one before or after.
    const at = new Date(moment ? on : `${on.slice(0, 10)}T12:00:00`);
    return Number.isNaN(at.getTime()) ? on : i18n.date(at, { day: "numeric", month: "long", year: "numeric" });
  };
}
