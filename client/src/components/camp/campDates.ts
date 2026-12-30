/** The camp's days and hours as a reader's own language writes them. A camp day is a civil date, so it is read as UTC. */
import { t } from "@lingui/core/macro";
import { addDays, clock, type CampBlock, type Day } from "@shared/camp";
import { displayLocale } from "@/lib/displayLocale";

const show = (day: Day, o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(displayLocale(), { timeZone: "UTC", ...o }).format(new Date(`${day}T00:00:00Z`));

/** "Tuesday 26 January" */
export const longDay = (d: Day): string => show(d, { weekday: "long", day: "numeric", month: "long" });
/** "Tuesday" */
export const weekday = (d: Day): string => show(d, { weekday: "long" });
/** A day at the start of a line: Spanish writes its days small, and a line starts large. */
export const lead = (words: string): string => words.charAt(0).toLocaleUpperCase(displayLocale()) + words.slice(1);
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
  return new Intl.ListFormat(displayLocale()).format(days.map(weekday));
}

/** "09:00", as a time field wants it. */
export const field = (min: number): string => clock(min).padStart(5, "0");

/** The village's own day and minute now, for the "happening now" line. */
export function villageNow(timezone: string, at = new Date()): { day: Day; min: number } {
  let now = at.toISOString().slice(0, 16);
  try {
    // Sweden writes a time as "2027-01-25 14:05", which is the shape a day and a minute are read from.
    now = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone || "UTC", dateStyle: "short", timeStyle: "short" }).format(at);
  } catch {
    /* A zone this browser does not know: the hour in UTC. */
  }
  return { day: now.slice(0, 10), min: Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16)) };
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

/**
 * The first phone number in the hosts' own words, as they wrote it: its country in front, then groups of digits. It ends
 * where the number does, so hours written after it ("8 to 5", "08:00", "10am", "(24 h)", a new line) never join it and send a guest's
 * words to somebody else. Empty when there is none, or when what is there is too short or too long to be one number.
 * Whoever draws a button with it shows it, so a host sees at once if it is wrong.
 */
export function phoneIn(words: string): string {
  const found = /\+\d{1,3}[ \u00a0-]?(?:\(\d{1,4}\)[ \u00a0-]?)?\d+(?:[ \u00a0.-]\d{2,}(?![\d:a-z]))*(?!\d)/i.exec(words.replace(/[ \u00a0]?\(0\)[ \u00a0]?/g, " "))?.[0] ?? "";
  const digits = found.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15 ? found : "";
}

/** The chosen days as a file any calendar opens: one entry for each run of days, whole days, with the camp's page in it. */
export function calendarFile(c: { title: string; place: string; url: string; days: readonly Day[] }, made = new Date()): string {
  const text = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\s+/g, " ").trim();
  const stamp = made.toISOString().replace(/[-:]|\.\d+/g, "");
  const runs: Day[][] = [];
  for (const d of c.days) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[last.length - 1], 1) === d) last.push(d);
    else runs.push([d]);
  }
  const date = (d: Day) => d.replace(/-/g, "");
  const entry = (r: Day[]) => ["BEGIN:VEVENT", `UID:camp-${r[0]}@${new URL(c.url).host}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${date(r[0])}`, `DTEND;VALUE=DATE:${date(addDays(r[r.length - 1], 1))}`, `SUMMARY:${text(c.title)}`, ...(c.place ? [`LOCATION:${text(c.place)}`] : []), `URL:${c.url}`, `DESCRIPTION:${c.url}`, "END:VEVENT"];
  // A calendar file's line is held to 75 bytes; a longer one goes on after a line break and a space.
  const fold = (l: string) => (new TextEncoder().encode(l).length > 75 ? Array.from(l).reduce((out, c, i) => out + (i && i % 18 === 0 ? "\r\n " : "") + c, "") : l);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//camp//EN", ...runs.flatMap(entry), "END:VCALENDAR", ""].map(fold).join("\r\n");
}
