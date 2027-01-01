/**
 * One gathering's email settings (the comms build spec 5.7): when its
 * reminders go, whether guests may say yes, and who hosts it.
 *
 * Mounted twice: in the Calendar panel of Admin, where the admin's own token is
 * handed in and the panel already knows the reader runs events, and on each
 * gathering of the calendar page, where it asks once per page whether the
 * signed-in member may manage gatherings and draws nothing for anybody who
 * may not. Closed until opened, so a calendar of thirty gatherings costs one
 * request, not thirty.
 *
 * The rules live in shared/comms/gatheringSettings.ts and the server checks
 * every one again; this file only draws them.
 */
import { useEffect, useState } from "react";
import { authToken } from "@/lib/gameApi";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { changedKeys } from "@/lib/unsavedChanges";
import {
  REMINDER_CHOICES,
  reminderLabel,
  sortedReminders,
  type GatheringEmailSettingsView,
  type GuestSetting,
  type ReminderSetting,
} from "@shared/comms/gatheringSettings";
import { Trans, useLingui } from "@lingui/react/macro";

/** The token to send: the admin's when the panel hands one in, else the signed-in member's. */
const authHeaders = (token?: string): Record<string, string> => {
  const t = token ?? authToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

/** One question per page load, shared by every gathering on it. */
let accessAsked: Promise<boolean> | null = null;
function mayManage(): Promise<boolean> {
  if (!authToken()) return Promise.resolve(false);
  accessAsked ??= fetch("/api/events/comms-access", { headers: authHeaders() })
    .then((r) => (r.ok ? r.json() : { manage: false }))
    .then((d) => d?.manage === true)
    .catch(() => false);
  return accessAsked;
}

type Mode = ReminderSetting["mode"];

export default function GatheringEmailSettings({ eventId, token, manages }: { eventId: string; token?: string; manages?: boolean }) {
  const { t } = useLingui();
  const [allowed, setAllowed] = useState<boolean>(manages === true);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<GatheringEmailSettingsView | null>(null);
  const [mode, setMode] = useState<Mode>("default");
  const [minutes, setMinutes] = useState<number[]>([]);
  const [guests, setGuests] = useState<GuestSetting>("default");
  const [host, setHost] = useState<string>("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (manages !== undefined) return;
    let live = true;
    void mayManage().then((m) => { if (live) setAllowed(m); });
    return () => { live = false; };
  }, [manages]);

  /** Show what the server holds. After a save (`saved`), what was changed while it ran stays as it is. */
  const take = (v: GatheringEmailSettingsView, saved = false) => {
    const fill = <T,>(set: (next: T | ((now: T) => T)) => void, sent: T, stored: T) => set(saved ? keepTyped(sent, stored) : () => stored);
    setView(v);
    fill(setMode, mode, v.reminders.mode);
    fill(setMinutes, minutes, v.reminders.mode === "custom" ? v.reminders.minutes : v.effective.reminderMinutes);
    fill(setGuests, guests, v.guests);
    fill(setHost, host, v.hostUserId ?? "");
  };

  useEffect(() => {
    if (!open || view) return;
    let live = true;
    fetch(`/api/events/${encodeURIComponent(eventId)}/comms`, { headers: authHeaders(token) })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (r.ok && d?.settings) take(d.settings);
        else setNote({ ok: false, text: d?.error ?? t({ message: "These settings didn't load. Close and open them to try again.", context: "gathering email settings, shown when the read failed" }) });
      })
      .catch(() => { if (live) setNote({ ok: false, text: t({ message: "These settings didn't load. Close and open them to try again.", context: "gathering email settings, shown when the read failed" }) }); });
    return () => { live = false; };
  }, [open, view, eventId, token]);

  if (!allowed) return null;

  const toggleMinute = (m: number) =>
    setMinutes((list) => (list.includes(m) ? list.filter((x) => x !== m) : sortedReminders([...list, m])));

  /** What the server holds now, in the same shape as the form, so the bar counts by value. */
  const held = view
    ? {
        mode: view.reminders.mode,
        minutes: view.reminders.mode === "custom" ? view.reminders.minutes : view.effective.reminderMinutes,
        guests: view.guests,
        host: view.hostUserId ?? "",
      }
    : null;
  const formNow = { mode, minutes: mode === "custom" ? minutes : held?.minutes ?? [], guests, host };
  const changed = held ? changedKeys<Record<string, unknown>>(held, formNow).length : 0;

  const save = async (): Promise<SaveResult> => {
    setNote(null);
    if (mode === "custom" && minutes.length === 0) return { ok: false, reason: t({ message: "Pick at least one reminder time, or choose another option.", context: "gathering email settings, own times with none picked" }) };
    const reminders: ReminderSetting = mode === "custom" ? { mode, minutes } : { mode };
    try {
      const r = await fetch(`/api/events/${encodeURIComponent(eventId)}/comms`, {
        method: "PUT",
        headers: { ...authHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({ reminders, guests, hostUserId: host || null }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.settings) {
        take(d.settings, true);
        return { ok: true };
      }
      return { ok: false, reason: d?.error ?? t({ message: "That didn't save. Try again.", context: "gathering email settings, a save was refused" }) };
    } catch {
      return { ok: false, reason: t({ message: "That didn't save. Try again.", context: "gathering email settings, a save was refused" }) };
    }
  };

  const villageTimes = view?.village.reminderMinutes.length ? view.village.reminderMinutes.map(reminderLabel).join(", ") : t({ message: "none", context: "gathering email settings, village reminder times when the village sets none" });
  // A time saved before (or from the village dial) stays on the list even when the picker would not offer it.
  const choices = sortedReminders([...REMINDER_CHOICES, ...minutes]);

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-border bg-card text-foreground hover:bg-muted"
      >
        {open ? t({ message: "Hide email settings", context: "gathering email settings, toggle button when open" }) : t({ message: "Email settings", context: "gathering email settings, toggle button when closed" })}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border border-border bg-card p-3 space-y-4 text-sm text-foreground">
          {!view && !note && <p className="text-muted-foreground"><Trans context="GatheringEmailSettings, p">Loading...</Trans></p>}
          {view && (
            <>
              <fieldset>
                <legend className="font-medium"><Trans context="GatheringEmailSettings, legend">Reminders</Trans></legend>
                <div className="mt-1 space-y-1">
                  <label className="flex items-center gap-2">
                    <input type="radio" name={`rem-${eventId}`} checked={mode === "default"} onChange={() => setMode("default")} />
                    <span><Trans context="GatheringEmailSettings, span">Village times: {villageTimes}</Trans></span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name={`rem-${eventId}`} checked={mode === "custom"} onChange={() => setMode("custom")} />
                    <span><Trans context="GatheringEmailSettings, span">Own times</Trans></span>
                  </label>
                  {mode === "custom" && (
                    <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
                      {choices.map((m) => (
                        <label key={m} className="flex items-center gap-1.5">
                          <input type="checkbox" checked={minutes.includes(m)} onChange={() => toggleMinute(m)} />
                          <span>{reminderLabel(m)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <label className="flex items-center gap-2">
                    <input type="radio" name={`rem-${eventId}`} checked={mode === "off"} onChange={() => setMode("off")} />
                    <span><Trans context="GatheringEmailSettings, span">No reminders</Trans></span>
                  </label>
                </div>
              </fieldset>
              <div>
                <label className="block font-medium" htmlFor={`guests-${eventId}`}><Trans context="GatheringEmailSettings, label">Guests without an account</Trans></label>
                <select
                  id={`guests-${eventId}`}
                  value={guests}
                  onChange={(e) => setGuests(e.target.value as GuestSetting)}
                  className="mt-1 rounded-lg border border-border bg-background px-2 py-1.5"
                >
                  <option value="default">{view.village.guests ? t({ message: "Village setting (on)", context: "gathering email settings, guests choice that follows the village when it is on" }) : t({ message: "Village setting (off)", context: "gathering email settings, guests choice that follows the village when it is off" })}</option>
                  <option value="on">{t({ message: "On", context: "gathering email settings, guests choice that turns guests on" })}</option>
                  <option value="off">{t({ message: "Off", context: "gathering email settings, guests choice that turns guests off" })}</option>
                </select>
                <p className="mt-0.5 text-xs text-muted-foreground"><Trans context="GatheringEmailSettings, p">Guests can say yes to a free public gathering and confirm by email.</Trans></p>
              </div>
              <div>
                <label className="block font-medium" htmlFor={`host-${eventId}`}><Trans context="GatheringEmailSettings, label">Host</Trans></label>
                <select
                  id={`host-${eventId}`}
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  className="mt-1 rounded-lg border border-border bg-background px-2 py-1.5"
                >
                  <option value="">{t({ message: "Whoever made it", context: "gathering email settings, host choice that leaves the maker as host" })}</option>
                  {view.hostChoices.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <p className="mt-0.5 text-xs text-muted-foreground"><Trans context="GatheringEmailSettings, p">The host is asked for the recap after it ends.</Trans></p>
              </div>
              <SaveBar count={changed} onSave={save} onDiscard={() => view && take(view)} what="the gathering email settings" />
            </>
          )}
          {note && (
            <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-teal-deep" : "text-red-700"}>{note.text}</p>
          )}
        </div>
      )}
    </div>
  );
}
