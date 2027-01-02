/** The gathering form's time boxes and repeat list (EventsAdminPanel.tsx): what they show, and what they send. */
import { describeRecurrence, isNthWeek, nthWeekdayRulesFor, type Recurrence } from "@shared/gatherings";
import { civilParts, zonedTimeToUtc } from "@shared/lunar";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";

/** The rhythms a founder can pick from a list; anything finer is the API's. */
const REPEATS: Array<{ value: string; label: MessageDescriptor }> = [
  { value: "none", label: msg({ message: "Does not repeat", context: "gathering form, repeat choice" }) },
  { value: "weekly", label: msg({ message: "Every week, on the start's weekday", context: "gathering form, repeat choice" }) },
  { value: "monthly", label: msg({ message: "Every month, on the start's day", context: "gathering form, repeat choice" }) },
  { value: "lunar:new_moon", label: msg({ message: "Every new moon", context: "gathering form, repeat choice" }) },
  { value: "lunar:full_moon", label: msg({ message: "Every full moon", context: "gathering form, repeat choice" }) },
  { value: "lunar:cycle_close", label: msg({ message: "Every cycle close", context: "gathering form, repeat choice" }) },
  { value: "solar:either", label: msg({ message: "Every solstice and equinox", context: "gathering form, repeat choice" }) },
];

/** The fixed choices with their labels said in the reader's language. Called when drawn, so a language switch redraws. */
const repeatList = (): Array<{ value: string; label: string }> => REPEATS.map((r) => ({ value: r.value, label: i18n._(r.label) }));

/** The civil date a `datetime-local` value names, as typed: no instant, so no zone can shift it. */
function typedDate(startsAtLocal: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startsAtLocal);
  return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : null;
}

/**
 * The repeat choices for the start the organiser picked. The month-by-weekday
 * ones are worked out from that date, the way a desk calendar offers them: a
 * start on Friday 6 November offers "the first Friday", a start on the 27th
 * can offer both "the fourth" and "the last". Picking one keeps the start on a
 * day the rule produces.
 */
export function repeatChoicesFor(startsAtLocal: string): Array<{ value: string; label: string }> {
  const d = typedDate(startsAtLocal);
  const fixed = repeatList();
  if (!d) return fixed;
  const nth = nthWeekdayRulesFor(d.year, d.month, d.day).map((r) => ({
    value: `monthly-nth:${r.nth}:${r.weekday}`,
    label: describeRecurrence({ freq: "monthly", byNthWeekday: r }) ?? "",
  }));
  const at = fixed.findIndex((r) => r.value === "monthly") + 1;
  return [...fixed.slice(0, at), ...nth, ...fixed.slice(at)];
}

export function repeatToRecurrence(repeat: string, startsAtLocal: string): Recurrence | null {
  if (repeat === "none" || !repeat) return null;
  const start = new Date(startsAtLocal);
  if (repeat === "weekly") return { freq: "weekly", byWeekday: [Number.isNaN(start.getTime()) ? 1 : start.getDay()] };
  if (repeat === "monthly") return { freq: "monthly", byMonthDay: Number.isNaN(start.getTime()) ? 1 : start.getDate() };
  if (repeat.startsWith("monthly-nth:")) {
    const [, nthRaw, weekdayRaw] = repeat.split(":");
    const nth = Number(nthRaw);
    const weekday = Number(weekdayRaw);
    if (!isNthWeek(nth) || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;
    return { freq: "monthly", byNthWeekday: { nth, weekday } };
  }
  const [freq, on] = repeat.split(":");
  if (freq === "lunar" && (on === "new_moon" || on === "full_moon" || on === "cycle_close")) return { freq: "lunar", on };
  if (freq === "solar" && (on === "solstice" || on === "equinox" || on === "either")) return { freq: "solar", on };
  return null;
}

/**
 * The repeat rule an edit sends, or undefined when the rhythm is as it was
 * loaded. A series carries more than this form shows (its interval, its last
 * day, evenings moved or called off), and a start that moves to another day
 * keeps all of it. A new rhythm keeps only the last day.
 */
export function editedRecurrence(
  saved: Recurrence | null,
  was: { repeat: string; startsAt: string },
  now: { repeat: string; startsAt: string },
): Recurrence | null | undefined {
  const sameRhythm = was.repeat === now.repeat;
  if (sameRhythm && was.startsAt.slice(0, 10) === now.startsAt.slice(0, 10)) return undefined;
  const rule = repeatToRecurrence(now.repeat, now.startsAt);
  if (!rule || !saved) return rule;
  // A series on several weekdays whose start moved between them keeps them all.
  if (rule.freq === "weekly" && saved.freq === "weekly" && saved.byWeekday.includes(rule.byWeekday[0])) return undefined;
  return (sameRhythm ? { ...saved, ...rule } : { ...rule, ...(saved.until ? { until: saved.until } : {}) }) as Recurrence;
}

export function recurrenceToRepeat(r: Recurrence | null | undefined): string {
  if (!r) return "none";
  if (r.freq === "weekly") return "weekly";
  if (r.freq === "monthly") return "byNthWeekday" in r ? `monthly-nth:${r.byNthWeekday.nth}:${r.byNthWeekday.weekday}` : "monthly";
  return `${r.freq}:${r.on}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * What a `datetime-local` box shows for an instant: its date and clock in the
 * village's zone, the one the page names. Without a zone, this browser's.
 */
export function toBox(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const c = timeZone
    ? civilParts(d, timeZone)
    : { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() };
  return `${c.year}-${pad2(c.month)}-${pad2(c.day)}T${pad2(c.hour)}:${pad2(c.minute)}`;
}

/** The instant a box names, its date and clock read in the village's zone. */
export function fromBox(value: string, timeZone: string): string {
  const d = typedDate(value);
  const clock = /T(\d{2}):(\d{2})/.exec(value);
  if (!timeZone || !d || !clock) return new Date(value).toISOString();
  return zonedTimeToUtc(d.year, d.month, d.day, Number(clock[1]), Number(clock[2]), timeZone).toISOString();
}
