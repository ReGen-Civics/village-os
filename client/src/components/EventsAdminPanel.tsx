import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ATTENDANCE_MODES,
  CALENDAR_LAYERS,
  EVENT_STATUSES,
  describeRecurrence,
  type AttendanceMode,
  type CalendarLayer,
  type EventStatus,
  isNthWeek,
  nthWeekdayRulesFor,
  type CalendarItem,
  type Recurrence,
} from "@shared/gatherings";
import { civilParts, zonedTimeToUtc } from "@shared/lunar";
import { zoneNote } from "@/components/calendar/calendarTime";
import GatheringEmailSettings from "@/components/comms/GatheringEmailSettings";
import HostRecapPanel, { hostToolsFor } from "@/components/comms/HostRecapPanel";
import TimePollEditor from "@/components/admin/comms/TimePollEditor";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { ChevronDown } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, TICK } from "@/components/journey/look";

/**
 * Admin, The Game, Calendar: the village calendar's own surface (0059,
 * grown in 0085).
 *
 * The module shipped API-only, which by this repo's own standard is half
 * built: a founder needed curl to put a harvest festival on the calendar.
 * This is the surface that makes it a feature. Since 0085 it also names the
 * thirteen moons and attaches external calendars by address.
 *
 * Self-contained like MapSkinPanel and LookPanel, for the same reason:
 * Admin.tsx is a large file other workstreams edit, so the mount is one line.
 *
 * Admin tabs in this app are NOT filtered by module lifecycle (the nav is a
 * flat list; the API 404s instead). So the off state is handled here, in
 * words, rather than by hiding the tab and leaving a founder wondering where
 * the calendar went.
 */

const EMPTY = {
  title: "",
  description: "",
  startsAt: "",
  endsAt: "",
  locationText: "",
  structureKeys: "",
  capacity: "",
  status: "draft",
  attendanceMode: "offline",
  onlineUrl: "",
  kind: "gathering",
  layer: "village",
  allDay: false,
  repeat: "none",
  link: "",
  // 0092: what a place costs. Blank or zero is free, which is every gathering
  // until a host decides otherwise.
  seatPrice: "",
  seatToken: "",
};
type Form = typeof EMPTY;

/** A repeating gathering's own row, which its evenings are read from: what an edit opens with. */
type SeriesBase = Pick<CalendarItem, "title" | "startsAt" | "endsAt" | "status">;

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

interface MonthName { index: number; name: string; isExample: boolean }
interface ExternalCalendar {
  id: string; name: string; layer: string; colour: string | null; urlHost: string; urlLast4: string;
  lastPolledAt: string | null; lastStatus: string; lastError: string | null; importedCount: number;
}

/** 0088: a slot as the admin surface reads it, names always included. */
interface AdminSlot {
  id: string; kind: string; label: string; needed: number; note: string | null;
  takenCount: number; names?: Array<{ userId: string; name: string | null; note: string | null }>;
}

const SLOT_KIND_CHOICES = ["dish", "ride", "childcare", "setup", "other"] as const;
const WEEKDAY_CHOICES: MessageDescriptor[] = [
  msg({ message: "Sunday", context: "weekly brief, the evening picker" }),
  msg({ message: "Monday", context: "weekly brief, the evening picker" }),
  msg({ message: "Tuesday", context: "weekly brief, the evening picker" }),
  msg({ message: "Wednesday", context: "weekly brief, the evening picker" }),
  msg({ message: "Thursday", context: "weekly brief, the evening picker" }),
  msg({ message: "Friday", context: "weekly brief, the evening picker" }),
  msg({ message: "Saturday", context: "weekly brief, the evening picker" }),
];
const EMPTY_SLOT = { kind: "dish", label: "", needed: "1", note: "" };

export default function EventsAdminPanel({ password }: { password: string }) {
  const { t } = useLingui();
  const [events, setEvents] = useState<CalendarItem[] | null>(null);
  const [timezone, setTimezone] = useState<string>("");
  const [moduleOff, setModuleOff] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  // Village Comms 5.10: a gathering with a time vote takes its time from the
  // vote, so the edit form leaves the time alone (see body()).
  const [editingVoted, setEditingVoted] = useState(false);
  const [seriesBases, setSeriesBases] = useState<Record<string, SeriesBase>>({});
  /** The form as the edit opened it, and the rule the gathering had: what is unchanged is not sent. */
  const [loaded, setLoaded] = useState<{ form: Form; recurrence: Recurrence | null } | null>(null);
  const [openPoll, setOpenPoll] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [openRsvps, setOpenRsvps] = useState<string | null>(null);
  const [rsvps, setRsvps] = useState<Record<string, any[]>>({});
  const [monthNames, setMonthNames] = useState<MonthName[] | null>(null);
  const [nameDrafts, setNameDrafts] = useState<Record<number, string>>({});
  const [calendars, setCalendars] = useState<ExternalCalendar[] | null>(null);
  const [calForm, setCalForm] = useState({ name: "", url: "", layer: "village", colour: "" });
  const [calBusy, setCalBusy] = useState<string | null>(null);
  // 0088: slots per gathering, and the weekly brief's settings.
  const [openSlots, setOpenSlots] = useState<string | null>(null);
  /** Village Comms (5.9): the recap composer, for a gathering that has begun. Keyed by evening. */
  const [openRecap, setOpenRecap] = useState<string | null>(null);
  const [slots, setSlots] = useState<Record<string, AdminSlot[]>>({});
  const [slotForm, setSlotForm] = useState(EMPTY_SLOT);
  const [brief, setBrief] = useState<{ enabled: boolean; day: number; hour: number } | null>(null);
  const [briefPreview, setBriefPreview] = useState<{ subject: string; html: string } | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);

  /** 0092: which tokens a seat fee may be posted in, from the server's own firewall. */
  const [payableTokens, setPayableTokens] = useState<Array<{ slug: string; name: string }>>([]);

  const auth = { Authorization: `Bearer ${password}` };

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/events", { headers: auth });
      // 404 is the module gate, not a missing route. Say which.
      if (res.status === 404) { setModuleOff(true); setEvents([]); return; }
      if (!res.ok) throw new Error();
      const data = await res.json();
      setModuleOff(false);
      setEvents(data.events ?? []);
      setTimezone(data.timezone ?? "");
      setSeriesBases(data.seriesBases ?? {});
      setPayableTokens(Array.isArray(data.payableTokens) ? data.payableTokens : []);
    } catch { toast.error(t({ message: "Could not load the calendar", context: "EventsAdminPanel, toast" })); setEvents([]); }
  }, [password]);

  const loadNames = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/events/month-names", { headers: auth });
      if (!res.ok) return;
      const d = await res.json();
      setMonthNames(d.monthNames ?? []);
    } catch { /* the section stays hidden */ }
  }, [password]);

  const loadCalendars = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/events/calendars", { headers: auth });
      if (!res.ok) return;
      const d = await res.json();
      setCalendars(d.calendars ?? []);
    } catch { /* the section stays hidden */ }
  }, [password]);

  const loadBrief = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/events/brief", { headers: auth });
      if (!res.ok) return;
      const d = await res.json();
      setBrief(d.config ?? { enabled: true, day: 0, hour: 18 });
    } catch { /* the card stays hidden */ }
  }, [password]);

  useEffect(() => { load(); loadNames(); loadCalendars(); loadBrief(); }, [load, loadNames, loadCalendars, loadBrief]);

  // ── 0088: slots the crew declares ──────────────────────────────────────────

  const loadSlots = async (eventId: string) => {
    const res = await fetch(`/api/admin/events/${eventId}/slots`, { headers: auth });
    if (res.ok) { const d = await res.json(); setSlots((s) => ({ ...s, [eventId]: d.slots ?? [] })); }
  };

  const toggleSlots = async (g: CalendarItem) => {
    if (openSlots === g.id) { setOpenSlots(null); return; }
    setOpenSlots(g.id);
    setSlotForm(EMPTY_SLOT);
    if (!slots[g.id]) await loadSlots(g.id);
  };

  const addSlot = async (eventId: string) => {
    const res = await fetch(`/api/admin/events/${eventId}/slots`, {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ kind: slotForm.kind, label: slotForm.label.trim(), needed: Number(slotForm.needed) || 1, note: slotForm.note.trim() || null }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(d?.error ?? "That did not work"); return; }
    toast.success(t({ message: "Slot added", context: "EventsAdminPanel, toast" }));
    setSlotForm(EMPTY_SLOT);
    await loadSlots(eventId);
  };

  const removeSlot = async (eventId: string, slotId: string) => {
    const res = await fetch(`/api/admin/events/${eventId}/slots/${slotId}`, { method: "DELETE", headers: auth });
    if (res.ok) { toast.success(t({ message: "Slot removed", context: "EventsAdminPanel, toast" })); await loadSlots(eventId); } else toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" }));
  };

  // ── 0088: the weekly brief's evening ───────────────────────────────────────

  const saveBrief = async (next: { enabled: boolean; day: number; hour: number }) => {
    setBriefBusy(true);
    try {
      // setModuleConfig REPLACES the whole config, so carry everything else.
      const mods = await fetch("/api/admin/modules", { headers: auth });
      const all = mods.ok ? await mods.json() : { modules: [] };
      const events = (all.modules ?? []).find((m: any) => m.id === "events");
      const config = { ...(events?.config && typeof events.config === "object" ? events.config : {}), brief: next };
      const res = await fetch("/api/admin/modules/events/config", {
        method: "PUT", headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d?.error ?? "That did not work"); }
      else { toast.success(t({ message: "Weekly brief settings saved", context: "EventsAdminPanel, toast" })); setBrief(next); }
    } catch { toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" })); }
    setBriefBusy(false);
  };

  const previewBrief = async () => {
    setBriefBusy(true);
    try {
      const res = await fetch("/api/admin/events/brief", { headers: auth });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(d?.error ?? "That did not work");
      else setBriefPreview({ subject: d.subject, html: d.html });
    } catch { toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" })); }
    setBriefBusy(false);
  };

  const body = () => {
    const keys = form.structureKeys.split(",").map((s) => s.trim()).filter(Boolean);
    const all = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      // The boxes are village time; the server stores UTC. Converting here
      // keeps every other reader working in one timezone.
      startsAt: form.startsAt ? fromBox(form.startsAt, timezone) : "",
      endsAt: form.endsAt ? fromBox(form.endsAt, timezone) : null,
      locationText: form.locationText.trim() || null,
      structureKeys: keys,
      // Blank means uncapped. "" would be read as a number by a less careful
      // server, and 0 is a real cap meaning nobody.
      capacity: form.capacity === "" ? null : Number(form.capacity),
      // Both halves travel together. The server refuses one without the other
      // out loud, which is what a host needs to hear.
      seatPrice: form.seatPrice === "" ? 0 : Number(form.seatPrice),
      seatToken: form.seatToken || null,
      status: form.status,
      attendanceMode: form.attendanceMode,
      onlineUrl: form.onlineUrl.trim() || null,
      kind: form.kind,
      layer: form.layer,
      allDay: form.allDay,
      recurrence: repeatToRecurrence(form.repeat, form.startsAt),
      link: form.link.trim() || null,
    };
    if (!editingVoted) {
      if (!loaded) return all;
      // A time nobody touched stays as stored, and so does a series' rule.
      return {
        ...all,
        startsAt: form.startsAt === loaded.form.startsAt ? undefined : all.startsAt,
        endsAt: form.endsAt === loaded.form.endsAt ? undefined : all.endsAt,
        recurrence: editedRecurrence(loaded.recurrence, loaded.form, form),
      };
    }
    // The vote owns the time. Saving these would undo what the vote chose, and
    // for a series would drop the evenings the vote moved.
    const { startsAt: _s, endsAt: _e, recurrence: _r, allDay: _a, ...rest } = all;
    return rest;
  };

  const save = async () => {
    setSaving(true);
    try {
      const editingId = editing;
      const res = await fetch(
        editingId ? `/api/admin/events/${editingId}` : "/api/admin/events",
        {
          method: editingId ? "PUT" : "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify(body()),
        },
      );
      const data = await res.json().catch(() => ({}));
      // The server owns validation, so its message is the one worth showing.
      if (!res.ok) { toast.error(data?.error ?? "Save failed"); setSaving(false); return; }
      toast.success(editingId ? "Gathering updated" : "Gathering added");
      setForm(EMPTY); setEditing(null); setLoaded(null); setEditingVoted(false); load();
    } catch { toast.error(t({ message: "Save failed", context: "EventsAdminPanel, toast" })); }
    setSaving(false);
  };

  const edit = (g: CalendarItem) => {
    setEditing(g.id);
    setEditingVoted(Boolean(g.timePoll));
    // The card is one evening; the save is the whole series, so the form opens with the series' own row.
    const base = seriesBases[g.id] ?? g;
    const opened: Form = {
      title: base.title,
      description: g.description ?? "",
      startsAt: toBox(base.startsAt, timezone),
      endsAt: toBox(base.endsAt, timezone),
      locationText: g.locationText ?? "",
      structureKeys: g.structureKeys.join(", "),
      capacity: g.capacity === null ? "" : String(g.capacity),
      status: base.status,
      attendanceMode: g.attendanceMode,
      onlineUrl: g.onlineUrl ?? "",
      kind: g.kind === "festival" ? "festival" : "gathering",
      layer: g.layer ?? "village",
      allDay: Boolean(g.allDay),
      repeat: recurrenceToRepeat(g.recurrence),
      link: g.link ?? "",
      seatPrice: g.seatPrice ? String(g.seatPrice) : "",
      seatToken: g.seatToken ?? "",
    };
    setForm(opened);
    setLoaded({ form: opened, recurrence: g.recurrence });
  };

  const setStatus = async (g: CalendarItem, status: string) => {
    const res = await fetch(`/api/admin/events/${g.id}`, {
      method: "PUT", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) { toast.success(t({ message: `Marked ${status}`, context: "EventsAdminPanel, toast after a gathering's status changed" })); load(); } else toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" }));
  };

  const cancel = (g: CalendarItem) => {
    const gatheringTitle = g.title;
    const ask = g.recurrence
      ? t({ message: `Cancel every evening of "${gatheringTitle}", the whole series? Held seat fees go back, and everyone coming is told if gathering emails are on.`, context: "EventsAdminPanel, confirm before cancelling a repeating gathering" })
      : t({ message: `Cancel "${gatheringTitle}"? Held seat fees go back, and everyone coming is told if gathering emails are on.`, context: "EventsAdminPanel, confirm before cancelling a gathering" });
    if (window.confirm(ask)) void setStatus(g, "cancelled");
  };

  const remove = async (g: CalendarItem) => {
    const gatheringTitle = g.title;
    const ask = g.recurrence
      ? t({ message: `Delete every evening of "${gatheringTitle}", the whole series? Answers to it go too.`, context: "EventsAdminPanel, confirm before deleting a repeating gathering" })
      : t({ message: `Delete "${gatheringTitle}"? Answers to it go too.`, context: "EventsAdminPanel, confirm before deleting a gathering" });
    if (!window.confirm(ask)) return;
    const res = await fetch(`/api/admin/events/${g.id}`, { method: "DELETE", headers: auth });
    if (res.ok) { toast.success(t({ message: "Deleted", context: "EventsAdminPanel, toast" })); load(); } else toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" }));
  };

  const toggleRsvps = async (g: CalendarItem) => {
    if (openRsvps === g.id) { setOpenRsvps(null); return; }
    setOpenRsvps(g.id);
    if (rsvps[g.id]) return;
    const res = await fetch(`/api/admin/events/${g.id}/rsvps`, { headers: auth });
    if (res.ok) { const d = await res.json(); setRsvps((p) => ({ ...p, [g.id]: d.rsvps ?? [] })); }
  };

  const saveName = async (index: number) => {
    const name = nameDrafts[index] ?? "";
    const res = await fetch(`/api/admin/events/month-names/${index}`, {
      method: "PUT", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(d?.error ?? "That did not work"); return; }
    toast.success(d.monthName?.isExample ? `The year's moon ${index} is back to its example name` : `The year's moon ${index} named`);
    setNameDrafts((p) => { const n = { ...p }; delete n[index]; return n; });
    loadNames();
  };

  const addCalendar = async () => {
    setCalBusy("add");
    try {
      const res = await fetch("/api/admin/events/calendars", {
        method: "POST", headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ name: calForm.name.trim(), url: calForm.url.trim(), layer: calForm.layer, colour: calForm.colour.trim() || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d?.message || d?.error || "That did not work"); }
      else {
        toast.success(d.poll?.ok ? `Attached, ${d.poll.imported} item(s) imported` : `Attached, first fetch failed: ${d.poll?.error ?? "unknown"}`);
        setCalForm({ name: "", url: "", layer: "village", colour: "" });
        loadCalendars(); load();
      }
    } catch { toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" })); }
    setCalBusy(null);
  };

  const pollCalendar = async (c: ExternalCalendar) => {
    setCalBusy(c.id);
    try {
      const res = await fetch(`/api/admin/events/calendars/${c.id}/poll`, { method: "POST", headers: auth });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(d?.error ?? t({ message: "That did not work", context: "EventsAdminPanel, toast when the calendar fetch was refused" }));
      else toast[d.poll?.ok ? "success" : "error"](d.poll?.ok ? t({ message: `${d.poll.imported} item(s), ${d.poll.retired} retired`, context: "EventsAdminPanel, toast after a calendar fetch worked" }) : d.poll?.error ?? t({ message: "Fetch failed", context: "EventsAdminPanel, toast when the calendar fetch failed" }));
      loadCalendars(); load();
    } catch { toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" })); }
    setCalBusy(null);
  };

  const removeCalendar = async (c: ExternalCalendar) => {
    const calendarName = c.name;
    if (!window.confirm(t({ message: `Detach "${calendarName}"? Its imported items leave the calendar.`, context: "EventsAdminPanel, confirm before detaching an external calendar" }))) return;
    const res = await fetch(`/api/admin/events/calendars/${c.id}`, { method: "DELETE", headers: auth });
    if (res.ok) { toast.success(t({ message: "Detached", context: "EventsAdminPanel, toast" })); loadCalendars(); load(); } else toast.error(t({ message: "That did not work", context: "EventsAdminPanel, toast" }));
  };

  const input = "min-h-11 w-full text-sm border border-border bg-background text-foreground rounded-lg px-3 py-2";
  /*
   * THE CHOICES IN WORDS (admin phone pass, 7 Dec 2026): the selects showed their stored values ("draft", "offline").
   * Keyed by each union, so a value added in shared/gatherings.ts cannot draw an empty option.
   */
  const statusWords: Record<EventStatus, string> = {
    draft: t({ message: "Draft", context: "EventsAdminPanel, a gathering's status" }),
    scheduled: t({ message: "Scheduled", context: "EventsAdminPanel, a gathering's status" }),
    cancelled: t({ message: "Cancelled", context: "EventsAdminPanel, a gathering's status" }),
    postponed: t({ message: "Postponed", context: "EventsAdminPanel, a gathering's status" }),
  };
  const modeWords: Record<AttendanceMode, string> = {
    offline: t({ message: "In person", context: "EventsAdminPanel, how people attend" }),
    online: t({ message: "Online", context: "EventsAdminPanel, how people attend" }),
    mixed: t({ message: "In person and online", context: "EventsAdminPanel, how people attend" }),
  };
  const layerWords: Record<CalendarLayer, string> = {
    village: t({ message: "Village", context: "EventsAdminPanel, who sees a gathering" }),
    circle: t({ message: "Circle", context: "EventsAdminPanel, who sees a gathering" }),
    household: t({ message: "Household", context: "EventsAdminPanel, who sees a gathering" }),
    private: t({ message: "Private", context: "EventsAdminPanel, who sees a gathering" }),
    admin: t({ message: "Admin", context: "EventsAdminPanel, who sees a gathering" }),
    public: t({ message: "Public", context: "EventsAdminPanel, who sees a gathering" }),
  };
  const field = (label: string, key: keyof Form, type = "text", placeholder = "", hint = "") => (
    <div>
      <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor={`ev-${key}`}>{label}</label>
      <input id={`ev-${key}`} type={type} value={String(form[key])} placeholder={placeholder}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={input} />
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
  const villageTime = timezone && zoneNote(timezone);

  if (events === null) return <div className="text-center py-12 text-muted-foreground"><Trans context="EventsAdminPanel, div">Loading...</Trans></div>;

  const authored = events.filter((g) => g.kind === "gathering" || g.kind === "festival");
  // A saved weekday rhythm stays visible even after the start moves to a day
  // that would not offer it, so the select never shows a choice that is not stored.
  const offered = repeatChoicesFor(form.startsAt);
  const savedRule = repeatToRecurrence(form.repeat, form.startsAt);
  const repeatOptions = offered.some((r) => r.value === form.repeat) || !savedRule
    ? offered
    : [...offered, { value: form.repeat, label: describeRecurrence(savedRule) ?? form.repeat }];

  return (
    <div>
      <h2 id="integration-calendar" tabIndex={-1} className="text-xl font-bold text-foreground mb-1"><Trans context="EventsAdminPanel, h2">Calendar</Trans></h2>
      <p className="text-sm text-muted-foreground mb-5">
        <Trans context="EventsAdminPanel, p">The village calendar: gatherings you write here, the thirteen moons by name, and calendars you attach
        from elsewhere. Everything starts as a draft, so nothing reaches the calendar until you publish it.
        {timezone ? ` Times are village time, ${timezone.replace(/_/g, " ")}.` : ""}</Trans>
      </p>

      {moduleOff && (
        <p className="mb-5 text-sm text-foreground bg-notice/10 border border-notice/40 rounded-lg px-3 py-2">
          <Trans context="EventsAdminPanel, p">The Events module is off, so the calendar is not being served. Turn it on under
          Module Library and this page starts working.
        </Trans></p>
      )}

      {/* The long form waits behind its own name until asked for, and opens by itself to edit one (admin phone pass,
          7 Dec 2026: fifteen fields stood open above the calendar). */}
      <details key={editing ? `edit-${editing}` : "add"} open={!!editing} className="group border border-border rounded-xl p-5 mb-6" data-events-form="">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <h3 className="font-semibold text-foreground">
            {editing ? t({ message: "Edit gathering", context: "EventsAdminPanel, gathering form heading when editing" }) : t({ message: "Add a gathering", context: "EventsAdminPanel, gathering form heading when adding" })}
          </h3>
          <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-3">
        {editingVoted && (
          <p className="mb-4 text-sm text-foreground bg-notice/10 border border-notice/40 rounded-lg px-3 py-2">
            <Trans context="EventsAdminPanel, p">This gathering's time follows its vote, so saving here leaves the time as it is. Change the time from the vote.
          </Trans></p>
        )}
        {loaded?.recurrence && !editingVoted && (
          <p className="mb-4 text-sm text-foreground bg-notice/10 border border-notice/40 rounded-lg px-3 py-2">
            <Trans context="EventsAdminPanel, editing a repeating gathering">You are editing the whole series. Starts and Ends are its first evening.</Trans>
          </p>
        )}
        <div className="grid md:grid-cols-2 gap-4 mb-4">
          {field(t({ message: "Title", context: "EventsAdminPanel, gathering form, title box label" }), "title", "text", t({ message: "Harvest work party", context: "EventsAdminPanel, gathering form, title box example" }))}
          {field(t({ message: "Where (in words)", context: "EventsAdminPanel, gathering form, place box label" }), "locationText", "text", t({ message: "The greenhouse", context: "EventsAdminPanel, gathering form, place box example" }))}
          {field(t({ message: "Starts", context: "EventsAdminPanel, gathering form, start box label" }), "startsAt", "datetime-local", "", villageTime)}
          {field(t({ message: "Ends (optional)", context: "EventsAdminPanel, gathering form, end box label" }), "endsAt", "datetime-local", "", villageTime)}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-capacity">
              <Trans context="EventsAdminPanel, label">Capacity
            </Trans></label>
            <input id="ev-capacity" type="number" min={0} value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
              placeholder={t({ message: "blank = no limit", context: "EventsAdminPanel, placeholder" })} className={input} />
            {/* The distinction the whole capacity path turns on. */}
            <p className="text-xs text-muted-foreground mt-0.5"><Trans context="EventsAdminPanel, p">Blank means no limit. 0 means nobody.</Trans></p>
          </div>
          {/* 0092: a gathering that asks for credits. Held from the moment
              somebody takes a place, and returned in full on every way out:
              changing their answer, leaving the queue, or this gathering
              being cancelled or taken off the calendar. */}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-seat-price">
              <Trans context="EventsAdminPanel, label">Seat fee
            </Trans></label>
            <div className="flex gap-2">
              <input id="ev-seat-price" type="number" min={0} step={1} value={form.seatPrice}
                onChange={(e) => setForm({ ...form, seatPrice: e.target.value })}
                placeholder="0" className={input} />
              <select value={form.seatToken}
                onChange={(e) => setForm({ ...form, seatToken: e.target.value })}
                className={input}>
                <option value="">{t({ message: "Free", context: "EventsAdminPanel, gathering form, price picker option for no price" })}</option>
                {payableTokens.map((t) => (
                  <option key={t.slug} value={t.slug}>{t.name}</option>
                ))}
              </select>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              <Trans context="EventsAdminPanel, p">Held when somebody takes a place, returned whenever they give it up.
            </Trans></p>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-keys">
              <Trans context="EventsAdminPanel, label">Map structures
            </Trans></label>
            <input id="ev-keys" value={form.structureKeys}
              onChange={(e) => setForm({ ...form, structureKeys: e.target.value })}
              placeholder={t({ message: "greenhouse, commons", context: "EventsAdminPanel, placeholder" })} className={input} />
            <p className="text-xs text-muted-foreground mt-0.5">
              <Trans context="EventsAdminPanel, p">Comma separated. The map lights these buildings.
            </Trans></p>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-status"><Trans context="EventsAdminPanel, label">Status</Trans></label>
            <select id="ev-status" value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className={input}>
              {EVENT_STATUSES.map((s) => <option key={s} value={s}>{statusWords[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-mode"><Trans context="EventsAdminPanel, label">Attendance</Trans></label>
            <select id="ev-mode" value={form.attendanceMode}
              onChange={(e) => setForm({ ...form, attendanceMode: e.target.value })}
              className={input}>
              {ATTENDANCE_MODES.map((m) => <option key={m} value={m}>{modeWords[m]}</option>)}
            </select>
          </div>
          {form.attendanceMode !== "offline" && field(t({ message: "Online link", context: "EventsAdminPanel, gathering form, online link box label" }), "onlineUrl", "text", "https://")}
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-kind"><Trans context="EventsAdminPanel, label">Kind</Trans></label>
            <select id="ev-kind" value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value })}
              className={input}>
              <option value="gathering">{t({ message: "Gathering", context: "EventsAdminPanel, a gathering's kind" })}</option>
              <option value="festival">{t({ message: "Festival", context: "EventsAdminPanel, a gathering's kind" })}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-layer"><Trans context="EventsAdminPanel, label">Who sees it</Trans></label>
            <select id="ev-layer" value={form.layer}
              onChange={(e) => setForm({ ...form, layer: e.target.value })}
              className={input}>
              {CALENDAR_LAYERS.map((l) => <option key={l} value={l}>{layerWords[l]}</option>)}
            </select>
            <p className="text-xs text-muted-foreground mt-0.5"><Trans context="EventsAdminPanel, p">village and public: anyone past the module gate. circle, household: members. admin: founders.</Trans></p>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-repeat"><Trans context="EventsAdminPanel, label">Repeats</Trans></label>
            <select id="ev-repeat" value={form.repeat}
              onChange={(e) => setForm({ ...form, repeat: e.target.value })}
              className={input}>
              {repeatOptions.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground mt-0.5"><Trans context="EventsAdminPanel, p">A moon or sun rhythm lands on the village date of the sky event, at the start's time of day. A weekday of the month is offered from the start's date.</Trans></p>
          </div>
          {field(t({ message: "Link (optional)", context: "EventsAdminPanel, gathering form, link box label" }), "link", "text", t({ message: "https:// or /quests/...", context: "EventsAdminPanel, gathering form, link box example" }))}
          <label className="flex min-h-11 cursor-pointer items-center gap-3 md:pt-5" htmlFor="ev-allday">
            <input id="ev-allday" type="checkbox" className={TICK} checked={form.allDay}
              onChange={(e) => setForm({ ...form, allDay: e.target.checked })} />
            <span className="text-sm text-foreground"><Trans context="EventsAdminPanel, label">All day</Trans></span>
          </label>
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="ev-desc"><Trans context="EventsAdminPanel, label">Description</Trans></label>
          <textarea id="ev-desc" rows={3} value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} />
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button onClick={save} disabled={saving}
            className={BTN_PRIMARY}>
            {saving ? t({ message: "Saving...", context: "EventsAdminPanel, gathering form, save button while it works" }) : editing ? t({ message: "Save changes", context: "EventsAdminPanel, gathering form, save button when editing" }) : t({ message: "Add gathering", context: "EventsAdminPanel, gathering form, save button when adding" })}
          </button>
          {editing && (
            <button onClick={() => { setEditing(null); setLoaded(null); setEditingVoted(false); setForm(EMPTY); }}
              className={BTN_SECONDARY}><Trans context="EventsAdminPanel, button">Cancel</Trans></button>
          )}
        </div>
        </div>
      </details>

      {authored.length === 0 && !moduleOff && (
        <p className="text-sm text-muted-foreground py-6 text-center"><Trans context="EventsAdminPanel, p">Nothing on the calendar yet.</Trans></p>
      )}

      {/* 0088: members' requests for the public calendar wait here. */}
      {authored.some((g) => g.status === "draft" && g.layer === "public") && (
        <div className="border border-notice/40 bg-notice/10 rounded-xl p-4 mb-4">
          <h3 className="font-semibold text-foreground mb-1"><Trans context="EventsAdminPanel, h3">Approve for the public calendar</Trans></h3>
          <p className="text-xs text-foreground mb-2">
            <Trans context="EventsAdminPanel, p">Members asked for these on the public calendar. Publishing puts them in front of visitors and search
            engines; they stay drafts until you say yes.
          </Trans></p>
          <ul className="space-y-1.5">
            {authored.filter((g) => g.status === "draft" && g.layer === "public").map((g) => (
              <li key={`approve:${g.id}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-foreground">
                  {g.title}
                  <span className="text-xs text-muted-foreground"> {new Date(g.startsAt).toLocaleString(undefined, { timeZone: timezone || undefined })}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => setStatus(g, "scheduled")}
                    className="inline-flex min-h-11 items-center px-3 text-xs bg-notice text-background font-semibold rounded-lg"><Trans context="EventsAdminPanel, button">Approve</Trans></button>
                  <button onClick={() => remove(g)}
                    className="px-2.5 py-1 text-xs border border-red-200 text-red-700 rounded-lg"><Trans context="EventsAdminPanel, button">Delete</Trans></button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        {authored.map((g) => (
          <div key={`${g.id}:${g.occurrenceKey}`} className="border border-border rounded-xl p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="font-medium text-foreground">
                  {g.title}
                  <span className={`ml-2 text-xs px-1.5 py-0.5 rounded border align-middle ${
                    g.status === "scheduled" ? "text-open bg-open/10 border-open/40"
                    : g.status === "draft" ? "text-muted-foreground bg-muted border-border"
                    : "text-notice bg-notice/10 border-notice/40"}`}>{statusWords[g.status] ?? g.status}</span>
                  {g.recurrence && (
                    <span className="ml-2 text-xs px-1.5 py-0.5 rounded border align-middle text-muted-foreground bg-muted border-border">
                      {describeRecurrence(g.recurrence) ?? t({ message: "repeats", context: "events admin, tag on a recurring event whose rule has no plain words" })}{g.occurrenceKey ? `, ${g.occurrenceKey}` : ""}
                    </span>
                  )}
                  {g.layer !== "village" && (
                    <span className="ml-2 text-xs px-1.5 py-0.5 rounded border align-middle text-muted-foreground bg-muted border-border">{layerWords[g.layer as CalendarLayer] ?? g.layer}</span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {timezone ? new Date(g.startsAt).toLocaleString(undefined, { timeZone: timezone }) : new Date(g.startsAt).toLocaleString()}
                  {g.locationText ? ` · ${g.locationText}` : ""}
                  {g.structureKeys.length ? ` · ${g.structureKeys.join(", ")}` : ""}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {g.capacity === null
                    ? t({ message: `${g.goingCount} going, no limit`, context: "EventsAdminPanel, how many are going when there is no limit" })
                    : t({ message: `${g.goingCount} of ${g.capacity} going`, context: "EventsAdminPanel, how many are going out of the capacity" })}
                  {g.spotsLeft === 0 ? ` · ${t({ message: "full", context: "EventsAdminPanel, a gathering with no spots left" })}` : ""}
                </div>
                {g.recurrence && (
                  <div className="text-xs text-muted-foreground mt-0.5"><Trans context="EventsAdminPanel, on the card of one evening of a repeating gathering">Edit, Cancel and Delete act on the whole series.</Trans></div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button onClick={() => toggleRsvps(g)}
                  className="px-2.5 py-1 text-xs border border-border rounded-lg hover:bg-muted">
                  {openRsvps === g.id ? t({ message: "Hide answers", context: "EventsAdminPanel, button that hides a gathering's answers" }) : t({ message: "Answers", context: "EventsAdminPanel, button that shows a gathering's answers" })}
                </button>
                <button onClick={() => toggleSlots(g)}
                  className="px-2.5 py-1 text-xs border border-border rounded-lg hover:bg-muted">
                  {openSlots === g.id ? t({ message: "Hide slots", context: "EventsAdminPanel, button that hides a gathering's slots" }) : t({ message: "Slots", context: "EventsAdminPanel, button that shows a gathering's slots" })}
                </button>
                {hostToolsFor(g) && (
                  <button onClick={() => setOpenRecap(openRecap === `${g.id}:${g.occurrenceKey}` ? null : `${g.id}:${g.occurrenceKey}`)}
                    className="px-2.5 py-1 text-xs border border-border rounded-lg hover:bg-muted">
                    {openRecap === `${g.id}:${g.occurrenceKey}` ? t({ message: "Hide recap", context: "EventsAdminPanel, button that hides a gathering's recap" }) : t({ message: "Recap", context: "EventsAdminPanel, button that shows a gathering's recap" })}
                  </button>
                )}
                <button onClick={() => setOpenPoll(openPoll === `${g.id}:${g.occurrenceKey}` ? null : `${g.id}:${g.occurrenceKey}`)}
                  className="px-2.5 py-1 text-xs border border-border rounded-lg hover:bg-muted">
                  {openPoll === `${g.id}:${g.occurrenceKey}` ? t({ message: "Hide time vote", context: "EventsAdminPanel, button that hides a gathering's time vote" }) : g.timePoll ? t({ message: "Time vote", context: "EventsAdminPanel, button that shows a gathering's time vote" }) : t({ message: "Vote on the time", context: "EventsAdminPanel, button that starts a time vote on a gathering" })}
                </button>
                <button onClick={() => edit(g)}
                  className="inline-flex min-h-11 items-center px-3 text-xs border border-border rounded-lg hover:bg-muted"><Trans context="EventsAdminPanel, button">Edit</Trans></button>
                {g.status === "draft" && (
                  <button onClick={() => setStatus(g, "scheduled")}
                    className="inline-flex min-h-11 items-center px-3 text-xs bg-notice text-background font-semibold rounded-lg"><Trans context="EventsAdminPanel, button">Publish</Trans></button>
                )}
                {g.status === "scheduled" && (
                  <button onClick={() => cancel(g)}
                    className="inline-flex min-h-11 items-center px-3 text-xs border border-border text-foreground rounded-lg"><Trans context="EventsAdminPanel, button">Cancel</Trans></button>
                )}
                <button onClick={() => remove(g)}
                  className="px-2.5 py-1 text-xs border border-red-200 text-red-700 rounded-lg"><Trans context="EventsAdminPanel, button">Delete</Trans></button>
              </div>
            </div>

            {openRsvps === g.id && (
              <div className="mt-3 border-t border-border pt-3">
                {(rsvps[g.id] ?? []).length === 0 && (
                  <p className="text-xs text-muted-foreground"><Trans context="EventsAdminPanel, p">Nobody has answered yet.</Trans></p>
                )}
                <ul className="text-xs text-muted-foreground space-y-1">
                  {(rsvps[g.id] ?? []).map((r) => (
                    <li key={`${r.userId}:${r.occurrenceKey ?? ""}`} className="flex items-center justify-between gap-3">
                      {/* A deleted member's answer still counts toward the room,
                          so it stays listed with the tombstone spelled out. */}
                      {/* A guest (5.8) shows the name they gave, marked, and never an address. */}
                      <span>{r.name ?? (r.guest ? t({ message: "a guest", context: "events admin, RSVP list: a guest who gave no name" }) : t({ message: "a member who has since left", context: "events admin, RSVP list: the answer of a member whose account is gone" }))}{r.guest && r.name ? " " + t({ message: "(guest)", context: "events admin, RSVP list: marks a named guest" }) : ""}{r.occurrenceKey ? <span className="text-muted-foreground"> ({r.occurrenceKey})</span> : null}</span>
                      <span className="text-muted-foreground">{r.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {openRecap === `${g.id}:${g.occurrenceKey}` && <HostRecapPanel eventId={g.id} occurrenceKey={g.occurrenceKey} startOpen />}
            {/* Village Comms 5.10: the gathering's live time vote. */}
            {openPoll === `${g.id}:${g.occurrenceKey}` && (
              <TimePollEditor eventId={g.id} weekly={g.recurrence?.freq === "weekly"} password={password} onChanged={load} />
            )}

            {/* 0088: what this gathering asks people to bring or hold. */}
            {openSlots === g.id && (
              <div className="mt-3 border-t border-border pt-3">
                <p className="text-xs text-muted-foreground mb-2">
                  <Trans context="EventsAdminPanel, p">Slots the gathering asks for: a dish, a ride, childcare, setup crew. Members going can take
                  them; counts are public, names show to people going and to you.
                </Trans></p>
                {(slots[g.id] ?? []).length === 0 && (
                  <p className="text-xs text-muted-foreground mb-2"><Trans context="EventsAdminPanel, p">No slots declared yet.</Trans></p>
                )}
                <ul className="text-xs text-muted-foreground space-y-1 mb-3">
                  {(slots[g.id] ?? []).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate">
                        <span className="text-foreground">{s.label}</span>
                        <span className="text-muted-foreground"> <Trans context="EventsAdminPanel, span">({s.kind}, {s.takenCount} of {s.needed})</Trans></span>
                        {s.names && s.names.length > 0 && (
                          <span className="text-muted-foreground"> {s.names.map((n) => n.name ?? "a member who has since left").join(", ")}</span>
                        )}
                      </span>
                      <button onClick={() => removeSlot(g.id, s.id)}
                        className="px-2 py-0.5 text-xs border border-red-200 text-red-700 rounded-lg shrink-0"><Trans context="EventsAdminPanel, button">Remove</Trans></button>
                    </li>
                  ))}
                </ul>
                <div className="flex items-end gap-2 flex-wrap">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-0.5" htmlFor={`slot-kind-${g.id}`}><Trans context="EventsAdminPanel, label">Kind</Trans></label>
                    <select id={`slot-kind-${g.id}`} value={slotForm.kind}
                      onChange={(e) => setSlotForm({ ...slotForm, kind: e.target.value })}
                      className="text-xs border border-border rounded-lg px-2 py-1.5 bg-card">
                      {SLOT_KIND_CHOICES.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </div>
                  <div className="flex-1 min-w-[140px]">
                    <label className="block text-xs font-medium text-muted-foreground mb-0.5" htmlFor={`slot-label-${g.id}`}><Trans context="EventsAdminPanel, label">What is needed</Trans></label>
                    <input id={`slot-label-${g.id}`} value={slotForm.label}
                      onChange={(e) => setSlotForm({ ...slotForm, label: e.target.value })}
                      placeholder={t({ message: "A salad for twelve", context: "EventsAdminPanel, placeholder" })} className="w-full text-xs border border-border rounded-lg px-2 py-1.5" />
                  </div>
                  <div className="w-16">
                    <label className="block text-xs font-medium text-muted-foreground mb-0.5" htmlFor={`slot-needed-${g.id}`}><Trans context="EventsAdminPanel, label">How many</Trans></label>
                    <input id={`slot-needed-${g.id}`} type="number" min={1} value={slotForm.needed}
                      onChange={(e) => setSlotForm({ ...slotForm, needed: e.target.value })}
                      className="w-full text-xs border border-border rounded-lg px-2 py-1.5" />
                  </div>
                  <button onClick={() => addSlot(g.id)} disabled={!slotForm.label.trim()}
                    className="inline-flex min-h-11 items-center px-3 text-xs bg-notice text-background font-semibold rounded-lg disabled:opacity-50"><Trans context="EventsAdminPanel, button">Add slot</Trans></button>
                </div>
              </div>
            )}

            {/* Village Comms: this gathering's reminders, guests and host. */}
            {(g.kind === "gathering" || g.kind === "festival") && <GatheringEmailSettings eventId={g.id} token={password} manages />}
          </div>
        ))}
      </div>

      {/* ── 0088: the weekly brief's evening ─────────────────────────────── */}
      {brief && (
        <div className="border border-border rounded-xl p-5 mt-8">
          <h3 className="font-semibold text-foreground mb-1"><Trans context="EventsAdminPanel, h3">The weekly brief</Trans></h3>
          <p className="text-sm text-muted-foreground mb-4">
            <Trans context="EventsAdminPanel, p">Once a week, on the evening you pick here in village time, every member gets one digest: arrivals
            and departures, meals and gatherings, the moon and the season, open roles, new quests. Written by a
            template from the village's own records, no AI spend, and each member can turn theirs off.
          </Trans></p>
          <div className="flex items-end gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={brief.enabled}
                onChange={(e) => saveBrief({ ...brief, enabled: e.target.checked })} disabled={briefBusy} />
              <Trans context="EventsAdminPanel, label of the weekly brief switch">Send the weekly brief</Trans>
            </label>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-0.5" htmlFor="brief-day"><Trans context="EventsAdminPanel, label">Evening</Trans></label>
              <select id="brief-day" value={String(brief.day)} disabled={briefBusy}
                onChange={(e) => saveBrief({ ...brief, day: Number(e.target.value) })}
                className="text-xs border border-border rounded-lg px-2 py-1.5 bg-card">
                {WEEKDAY_CHOICES.map((w, i) => <option key={i} value={i}>{i18n._(w)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-0.5" htmlFor="brief-hour"><Trans context="EventsAdminPanel, label">From (village time)</Trans></label>
              <select id="brief-hour" value={String(brief.hour)} disabled={briefBusy}
                onChange={(e) => saveBrief({ ...brief, hour: Number(e.target.value) })}
                className="text-xs border border-border rounded-lg px-2 py-1.5 bg-card">
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
              </select>
            </div>
            <button onClick={previewBrief} disabled={briefBusy}
              className="px-3 py-1.5 text-xs border border-border rounded-lg hover:bg-muted disabled:opacity-50">
              {briefBusy ? t({ message: "Working...", context: "EventsAdminPanel, weekly brief preview button while it works" }) : t({ message: "Preview for me", context: "EventsAdminPanel, weekly brief preview button" })}
            </button>
          </div>
          <p className="text-xs text-muted-foreground mt-2"><Trans context="EventsAdminPanel, p">The preview renders this week's brief for you and sends nothing.</Trans></p>
          {briefPreview && (
            <div className="mt-4 border border-border rounded-lg p-4">
              <div className="font-medium text-foreground mb-2">{briefPreview.subject}</div>
              <div className="text-sm text-muted-foreground [&_h3]:font-semibold [&_h3]:mt-3 [&_h3]:mb-1 [&_ul]:pl-4 [&_li]:my-0.5"
                dangerouslySetInnerHTML={{ __html: briefPreview.html }} />
            </div>
          )}
        </div>
      )}

      {monthNames && (
        <div className="border border-border rounded-xl p-5 mt-8">
          <h3 className="font-semibold text-foreground mb-1"><Trans context="EventsAdminPanel, h3">The thirteen moons of the year, by name</Trans></h3>
          {/*
            THESE THIRTEEN ARE POSITIONS IN THE LUNAR YEAR, and they are the
            one place a number 1 to 13 still belongs. A name comes round every
            year, so it is keyed by where the moon sits in the year and cannot
            be keyed by the village count, which never repeats a number. Every
            member-facing surface now prints the village count instead, so this
            copy says "of the year" on every slot: the two numbers sit two
            clicks apart and nothing else tells them apart.
          */}
          <p className="text-sm text-muted-foreground mb-4">
            <Trans context="EventsAdminPanel, p">The year's first moon begins at the first new moon after the year anchor (Game Variables, Calendar). The
            names ship as almanac examples, which describe someone else's land: write the village's own word for each
            moon. Blank restores the example. The thirteenth is the extra moon some years hold. These are positions in
            the year and they come round again; the moon number members read on the calendar counts from this
            village's first moon and never resets.
          </Trans></p>
          <ul className="grid md:grid-cols-2 gap-2">
            {monthNames.map((m) => (
              <li key={m.index} className="flex flex-wrap items-center gap-2">
                <span className="w-28 text-xs text-muted-foreground shrink-0"><Trans context="EventsAdminPanel, span">Moon {m.index} of the year</Trans></span>
                <input
                  aria-label={t({ message: `Name of moon ${m.index} of the lunar year`, context: "EventsAdminPanel, aria-label of a moon name box" })}
                  value={nameDrafts[m.index] ?? m.name}
                  onChange={(e) => setNameDrafts((p) => ({ ...p, [m.index]: e.target.value }))}
                  className={`${input} ${m.isExample && nameDrafts[m.index] === undefined ? "text-muted-foreground italic" : ""}`}
                  maxLength={80}
                />
                {m.isExample && nameDrafts[m.index] === undefined && (
                  <span className="text-xs uppercase tracking-wide text-foreground bg-notice/10 border border-notice/40 rounded px-1.5 py-0.5 shrink-0 max-w-full"><Trans context="EventsAdminPanel, span">example</Trans></span>
                )}
                {nameDrafts[m.index] !== undefined && (
                  <button onClick={() => saveName(m.index)}
                    className="inline-flex min-h-11 items-center px-3 text-xs bg-notice text-background font-semibold rounded-lg shrink-0"><Trans context="EventsAdminPanel, button">Save</Trans></button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {calendars && (
        <div className="border border-border rounded-xl p-5 mt-8">
          <h3 className="font-semibold text-foreground mb-1"><Trans context="EventsAdminPanel, h3">Calendars from elsewhere</Trans></h3>
          <p className="text-sm text-muted-foreground mb-4">
            <Trans context="EventsAdminPanel, p">Paste a calendar's iCal address (Google Calendar's "secret address in iCal format", an Apple or Outlook
            published calendar, Luma, Meetup, any .ics) and its events join the village calendar as read-only items,
            refreshed every three hours. The address is kept in the secrets store and shown to nobody, this page
            included: only its host and last four characters appear here.
          </Trans></p>
          <div className="grid md:grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="xc-name"><Trans context="EventsAdminPanel, label">Name</Trans></label>
              <input id="xc-name" value={calForm.name} onChange={(e) => setCalForm({ ...calForm, name: e.target.value })} className={input} placeholder={t({ message: "Farm Google Calendar", context: "EventsAdminPanel, placeholder" })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="xc-url"><Trans context="EventsAdminPanel, label">iCal address (https)</Trans></label>
              <input id="xc-url" value={calForm.url} onChange={(e) => setCalForm({ ...calForm, url: e.target.value })} className={input} placeholder={t({ message: "https://calendar.google.com/calendar/ical/.../basic.ics", context: "EventsAdminPanel, placeholder" })} type="password" autoComplete="off" />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="xc-layer"><Trans context="EventsAdminPanel, label">Who sees it</Trans></label>
              <select id="xc-layer" value={calForm.layer} onChange={(e) => setCalForm({ ...calForm, layer: e.target.value })} className={input}>
                {CALENDAR_LAYERS.map((l) => <option key={l} value={l}>{layerWords[l]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1" htmlFor="xc-colour"><Trans context="EventsAdminPanel, label">Colour (optional)</Trans></label>
              <input id="xc-colour" value={calForm.colour} onChange={(e) => setCalForm({ ...calForm, colour: e.target.value })} className={input} placeholder={t({ message: "#0369a1", context: "EventsAdminPanel, placeholder" })} /* theme-ok: format hint text in an empty field, never applied as a rendered colour */ />
            </div>
          </div>
          <button onClick={addCalendar} disabled={calBusy === "add" || !calForm.name.trim() || !calForm.url.trim()}
            className={BTN_PRIMARY}>
            {calBusy === "add" ? t({ message: "Attaching...", context: "EventsAdminPanel, attach calendar button while it works" }) : t({ message: "Attach calendar", context: "EventsAdminPanel, attach calendar button" })}
          </button>

          {calendars.length > 0 && (
            <ul className="mt-5 space-y-2">
              {calendars.map((c) => (
                <li key={c.id} className="border border-border rounded-lg p-3 flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 text-sm">
                    <div className="font-medium text-foreground">
                      {c.name}
                      <span className="ml-2 text-xs px-1.5 py-0.5 rounded border align-middle text-muted-foreground bg-muted border-border">{c.layer}</span>
                      {c.colour && <span className="ml-2 inline-block h-3 w-3 rounded-full align-middle" style={{ background: c.colour }} aria-hidden="true" />}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      <Trans context="EventsAdminPanel, div">{c.urlHost} (ends {c.urlLast4}) · {c.importedCount} item(s)</Trans>
                      {" · "}{c.lastPolledAt ? <Trans context="EventsAdminPanel, when an external calendar was last fetched">fetched {new Date(c.lastPolledAt).toLocaleString()}</Trans> : <Trans context="EventsAdminPanel, an external calendar that was never fetched">never fetched</Trans>}
                    </div>
                    <div className={`text-xs mt-0.5 ${c.lastStatus === "failed" ? "text-red-700" : "text-muted-foreground"}`}>
                      {c.lastStatus === "failed" ? (c.lastError ? t({ message: `Last fetch failed: ${c.lastError}`, context: "EventsAdminPanel, status line of an external calendar whose last fetch failed, with the reason" }) : t({ message: "Last fetch failed: unknown", context: "EventsAdminPanel, status line of an external calendar whose last fetch failed, no reason given" })) : c.lastStatus === "ok" ? t({ message: "Last fetch ok", context: "EventsAdminPanel, status line of an external calendar whose last fetch worked" }) + (c.lastError ? `: ${c.lastError}` : "") : t({ message: "Waiting for the first fetch", context: "EventsAdminPanel, status line of an external calendar not yet fetched" })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => pollCalendar(c)} disabled={calBusy === c.id}
                      className="px-2.5 py-1 text-xs border border-border rounded-lg hover:bg-muted disabled:opacity-50">
                      {calBusy === c.id ? t({ message: "Fetching...", context: "EventsAdminPanel, fetch calendar button while it works" }) : t({ message: "Fetch now", context: "EventsAdminPanel, fetch calendar button" })}
                    </button>
                    <button onClick={() => removeCalendar(c)}
                      className="px-2.5 py-1 text-xs border border-red-200 text-red-700 rounded-lg"><Trans context="EventsAdminPanel, button">Detach</Trans></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
