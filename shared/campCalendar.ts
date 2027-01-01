/** A guest's days, on their way into their own calendar: a file every calendar opens, and a page of Google Calendar with the days filled in. */
import { addDays, type Day } from "./camp";

/**
 * What an entry says: the camp's name and its page, and no place. A calendar may be shared, and Google reads what stands
 * in its link, while a camp's place may hold an address or a door code. A guest reads the place on the page.
 */
export interface CampEntry {
  title: string;
  /** The camp's page, never a guest's private link. */
  url: string;
}

const date = (d: Day) => d.replace(/-/g, "");

/** Days in a row held together, so five days in a row are one entry. */
export function daysTogether(days: readonly Day[]): Day[][] {
  const runs: Day[][] = [];
  for (const d of days) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[last.length - 1], 1) === d) last.push(d);
    else runs.push([d]);
  }
  return runs;
}

/** Google Calendar with one run of days filled in. Nothing is sent until the guest presses it, and they save it there. */
export function googleLink(c: CampEntry, run: readonly Day[]): string {
  const q = new URLSearchParams({ action: "TEMPLATE", text: c.title, dates: `${date(run[0])}/${date(addDays(run[run.length - 1], 1))}`, details: c.url });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** The chosen days as a file any calendar opens: one entry for each run of days, whole days, with the camp's page in it. */
export function calendarFile(c: CampEntry & { days: readonly Day[] }, made = new Date()): string {
  const text = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\s+/g, " ").trim();
  const stamp = made.toISOString().replace(/[-:]|\.\d+/g, "");
  const entry = (r: Day[]) => ["BEGIN:VEVENT", `UID:camp-${r[0]}@${new URL(c.url).host}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${date(r[0])}`, `DTEND;VALUE=DATE:${date(addDays(r[r.length - 1], 1))}`, `SUMMARY:${text(c.title)}`, `URL:${c.url}`, `DESCRIPTION:${c.url}`, "END:VEVENT"];
  // A calendar file's line is held to 75 bytes; a longer one goes on after a line break and a space.
  const fold = (l: string) => (new TextEncoder().encode(l).length > 75 ? Array.from(l).reduce((out, c, i) => out + (i && i % 18 === 0 ? "\r\n " : "") + c, "") : l);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//camp//EN", ...daysTogether(c.days).flatMap(entry), "END:VCALENDAR", ""].map(fold).join("\r\n");
}
