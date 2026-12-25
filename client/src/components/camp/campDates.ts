/** The camp's days and hours as a reader's own language writes them. A camp day is a civil date, so it is read as UTC. */
import { t } from "@lingui/core/macro";
import { clock, type CampBlock, type Day } from "@shared/camp";
import { displayLocale } from "@/lib/displayLocale";

const show = (day: Day, o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(displayLocale(), { timeZone: "UTC", ...o }).format(new Date(`${day}T00:00:00Z`));

/** "Tuesday 26 January" */
export const longDay = (d: Day): string => show(d, { weekday: "long", day: "numeric", month: "long" });
/** "Tuesday" */
export const weekday = (d: Day): string => show(d, { weekday: "long" });
/** "Tue" */
export const shortWeekday = (d: Day): string => show(d, { weekday: "short" });
/** "26 Jan" */
export const shortDate = (d: Day): string => show(d, { day: "numeric", month: "short" });

/** "Monday 25 to Friday 29 January" said as two whole days, so it reads in any language. */
export function span(from: Day, to: Day, join: (a: string, b: string) => string): string {
  return from === to ? longDay(from) : join(longDay(from), longDay(to));
}

/** Days in a row as "Tue, Wed, Thu", in the reader's own list. */
export function dayList(days: readonly Day[]): string {
  return new Intl.ListFormat(displayLocale(), { style: "long", type: "conjunction" }).format(days.map(weekday));
}

/** "09:00", as a time field wants it. */
export const field = (min: number): string => clock(min).padStart(5, "0");

/** The village's own day and minute now, for the "happening now" line. */
export function villageNow(timezone: string, at = new Date()): { day: Day; min: number } {
  let parts: Record<string, string> = {};
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
  } catch {
    return { day: at.toISOString().slice(0, 10), min: at.getUTCHours() * 60 + at.getUTCMinutes() };
  }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, min: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** "9:00 to 12:00" */
export function blockTime(b: Pick<CampBlock, "start" | "end">): string {
  const from = clock(b.start);
  const to = clock(b.end);
  return t({ message: `${from} to ${to}`, context: "camp, a time on the schedule" });
}

/** Days in a row by their first and last: "Tuesday to Thursday", or "Tue to Thu". */
export function runName(r: { days: readonly Day[] }, name: (d: Day) => string): string {
  const a = name(r.days[0]);
  const b = name(r.days[r.days.length - 1]);
  return t({ message: `${a} to ${b}`, context: "camp desk, three days in a row" });
}
