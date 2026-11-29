/**
 * THIS WEEK AS ONE LIST (design/TOWER.md 2.5): what goes out by itself in the next 7 days, soonest first, from the
 * existing reads only. Scheduled letters and queued emails come from the Overview's `upcoming`; the weekly brief from
 * its own settings read. Recaps and the post office's own lines are not here yet. Pure.
 */
import type { OverviewPayload } from "@/components/admin/comms/commsSettingsApi";

export interface BriefSettings {
  enabled: boolean;
  /** 0 is Sunday. */
  day: number;
  hour: number;
}

export type WeekRow =
  | { kind: "letter"; id: string; subject: string; at: number; count: number }
  | { kind: "email"; id: string; subject: string; at: number | null; type: string }
  | { kind: "brief"; at: number | null; brief: BriefSettings };

/** The next moment the brief goes, in epoch seconds by this browser's clock, or null when it is off. */
export function nextBrief(brief: BriefSettings, nowMs: number): number | null {
  if (!brief.enabled) return null;
  const d = new Date(nowMs);
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), brief.hour, 0, 0, 0);
  const ahead = (brief.day - d.getDay() + 7) % 7;
  at.setDate(at.getDate() + ahead);
  if (at.getTime() <= nowMs) at.setDate(at.getDate() + 7);
  return Math.floor(at.getTime() / 1000);
}

/**
 * The rows, soonest first. An email with no time of its own goes "as soon as the post office runs", so first. A letter
 * or email past the window is left out; the brief is always listed, on or off, because its switch belongs here.
 */
export function weekRows(overview: Pick<OverviewPayload, "upcoming"> | null, brief: BriefSettings | null, nowMs: number): WeekRow[] {
  const end = nowMs / 1000 + 7 * 86_400;
  const rows: WeekRow[] = [];
  for (const l of overview?.upcoming?.letters ?? []) if (l.scheduledFor <= end) rows.push({ kind: "letter", id: l.id, subject: l.subject, at: l.scheduledFor, count: l.recipientCount });
  for (const m of overview?.upcoming?.next ?? []) if (m.at === null || m.at <= end) rows.push({ kind: "email", id: m.id, subject: m.subject, at: m.at, type: m.kind });
  const key = (r: WeekRow) => (r.at === null ? (r.kind === "brief" ? Number.MAX_SAFE_INTEGER : -1) : r.at);
  rows.sort((a, b) => key(a) - key(b));
  if (brief) {
    const at = nextBrief(brief, nowMs);
    const row: WeekRow = { kind: "brief", at, brief };
    const i = at === null ? rows.length : rows.findIndex((r) => key(r) > at);
    rows.splice(i === -1 ? rows.length : i, 0, row);
  }
  return rows;
}
