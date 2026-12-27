/**
 * A DAY AND A MOMENT THE WAY A PERSON SAYS THEM (23 Dec 2026): "today at 11:57", "on 23 December at 11:57", in the reader's own
 * language and clock, never "23/12/2026, 11:57:41". The year is said only when it is another one.
 */
import { useLingui } from "@lingui/react/macro";
import { displayLocale } from "@/lib/displayLocale";

const dayWords = (d: Date, timeZone?: string) =>
  new Intl.DateTimeFormat(displayLocale(), { day: "numeric", month: "long", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }), timeZone }).format(d);

export function useWhenWords() {
  const { t } = useLingui();
  return {
    /** A served day (`2026-12-23`): "23 December". */
    day: (civil: string): string => {
      const d = new Date(`${civil.slice(0, 10)}T12:00:00Z`);
      return Number.isNaN(d.getTime()) ? civil : dayWords(d, "UTC");
    },
    /** When something happened, to sit inside a sentence: "today at 11:57", or "on 23 December at 11:57". */
    moment: (iso: string): string => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      // The 24-hour clock in every language: a clock that writes "4:50 p. m." ends a sentence with two full stops.
      const time = new Intl.DateTimeFormat(displayLocale(), { hour: "numeric", minute: "2-digit", hourCycle: "h23" }).format(d);
      if (d.toDateString() === new Date().toDateString()) {
        return t({ message: `today at ${time}`, context: "a moment inside a sentence: something that happened today" });
      }
      const day = dayWords(d);
      return t({ message: `on ${day} at ${time}`, context: "a moment inside a sentence: something that happened on an earlier day" });
    },
  };
}
