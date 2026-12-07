/**
 * WHEN A FIX MAKES THINGS WORSE (docs/FIX_DESK_SPEC.md section 7c). Rye, 4 Dec 2026, answering the spec writer's list
 * ("a warning when a fix makes errors rise" among them): "4. yes go with all of them."
 *
 * The `fix-desk-watch` job (server/lib/fixDeskWatch.ts) compares the crashes people's browsers recorded on a fix's page in
 * the two days after it went live with the two days before. This file is what the job and the Fire's card share: the
 * rule that says the errors rose, and the small note the job keeps in `feedback_items.watch_note`.
 *
 * THE NOTE IS DATA, NEVER A SENTENCE. The job stores the page and the two numbers as a short JSON string, and the card
 * composes the sentence in the reader's language (client/src/components/admin/fire/FixWatch.tsx). The fix desk keeps no
 * server-written sentence that a translation can reach, so a sentence stored here would be English for everybody.
 *
 * Pure: no I/O, no clock.
 */

/** How far back a fix that went live is watched. */
export const WATCH_DAYS = 7;
/** The window on each side of `live_at`. */
export const WATCH_HOURS = 48;
/** The least rise that counts: at least this many more errors, and at least double. */
export const WATCH_RISE_MIN = 3;

/** The errors rose: at least WATCH_RISE_MIN more than before AND at least double, so 0 before and 3 after counts. */
export function watchRose(before: number, after: number): boolean {
  return after >= before + WATCH_RISE_MIN && after >= 2 * before;
}

/** What the job keeps on the report: the page it compared, and the two counts. */
export interface WatchNote {
  v: 1;
  page: string;
  before: number;
  after: number;
}

/** The stored form of a note. */
export function watchNoteText(n: Omit<WatchNote, "v">): string {
  return JSON.stringify({ v: 1, page: n.page, before: n.before, after: n.after });
}

const count = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/** A stored note read back, or null when the column holds nothing usable. Never throws. */
export function readWatchNote(raw: unknown): WatchNote | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const before = count(o?.before);
    const after = count(o?.after);
    if (!o || o.v !== 1 || typeof o.page !== "string" || !o.page.startsWith("/") || before === null || after === null) return null;
    return { v: 1, page: o.page.slice(0, 200), before, after };
  } catch {
    return null;
  }
}
