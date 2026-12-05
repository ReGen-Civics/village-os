/**
 * THE FIRE'S BOARD OF FIXES & FEATURES, as data (docs/FIX_DESK_SPEC.md section 7). Rye, 4 Dec 2026: "if not it waits
 * in a fixes and features queue in the fire in admin."
 *
 * One read, `GET /api/admin/feedback`, the same read the old Feedback tab made, turned into:
 *   - each report as a row the board draws (`readFixes`), every field the old tab showed kept;
 *   - its column (`columnOf`): Waiting on you, Being built, Live, Declined;
 *   - Waiting on you's order (`waitingOrder`): red first, then by how many people reported it, then the oldest;
 *   - the repeats drawn inside their root's card, never as cards of their own while the root is on the board;
 *   - the vitals above the board (`vitalsOf`) and, while the green lane holds, the tally of the last twenty a person
 *     decided (`greenTally`).
 *
 * Pure: no React, no I/O, no clock but the one handed in.
 */
import type { AcceptRefusal, FeedbackStatus, GuideAnswer, JudgeLane, NoteAuthor, ReporterVerdict, WorkState } from "@shared/fixDesk";
import { feedbackWaits } from "@shared/reviewInbox";
import type { StoredReportContext } from "@shared/fixDeskContext";
import { readWatchNote, type WatchNote } from "@shared/fixDeskWatch";

export const FIX_COLUMNS = ["waiting", "building", "live", "declined"] as const;
export type FixColumn = (typeof FIX_COLUMNS)[number];

export interface FixNote {
  id: string;
  authorKind: NoteAuthor;
  body: string;
  createdAt: string;
}

export interface FixRow {
  id: string;
  kind: string;
  title: string;
  detail: string;
  status: FeedbackStatus;
  createdAt: string;
  /** Who sent it, by name; null for a report sent without signing in. */
  submitterName: string | null;
  /** Whether a signed-in person sent it, so a notice or a question can reach them. */
  signed: boolean;
  pageUrl: string | null;
  hasPicture: boolean;
  relayedAt: string | null;
  lane: JudgeLane | null;
  /** Whether the judge has sorted it (`judged_at` is set). A report it never read has no lane of the judge's yet. */
  judged: boolean;
  judgeNote: string | null;
  workState: WorkState | null;
  workRef: string | null;
  workBrief: string | null;
  duplicateOf: string | null;
  acceptedHow: string | null;
  acceptedAt: string | null;
  /** When the fix went live on this village (markLive); null before the board kept it, and for what is not live. */
  liveAt: string | null;
  verdict: ReporterVerdict | null;
  reopenCount: number;
  /** How many reports repeat this one. */
  repeats: number;
  /** What the form told this person about their picture: that builders may see it. */
  pictureToBuilders: boolean;
  context: StoredReportContext | null;
  understood: string | null;
  answers: GuideAnswer[];
  notes: FixNote[];
  /**
   * The watch's warning (docs/FIX_DESK_SPEC.md 7c): the page's errors rose after the fix went live, with the page and both
   * counts. Null when there is none, or a person pressed Seen.
   */
  watch: WatchNote | null;
  /** Whether it waits on the desk by the review list's own rule (shared/reviewInbox.ts `feedbackWaits`). */
  waits: boolean;
}

export interface FixesRead {
  rows: FixRow[];
  /** Every report the table holds, of any status; null when the server did not say. */
  total: number | null;
  relayOn: boolean;
  relayDialOn: boolean;
  hubConfigured: boolean;
  /** The fix desk's two dials; null when the server is older than the board. */
  desk: { on: boolean; greenLane: "hold" | "auto" } | null;
}

const STATUSES: readonly FeedbackStatus[] = ["new", "seen", "planned", "done", "declined"];
const LANES: readonly JudgeLane[] = ["green", "yellow", "red"];
const STATES: readonly WorkState[] = ["queued", "claimed", "in_review", "live", "reopened", "gave_up"];
// Keyed by the union, so a kind added in shared/fixDesk.ts and missing here is a compile error (CLAUDE.md, the hand-kept map trap).
const AUTHOR_KNOWN: Record<NoteAuthor, true> = { reporter: true, desk: true, judge: true, builder: true, for_builder: true };
const AUTHORS = Object.keys(AUTHOR_KNOWN) as NoteAuthor[];

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const when = (v: unknown): string | null => (typeof v === "string" && v ? v : v instanceof Date ? v.toISOString() : null);
const oneOf = <T extends string>(all: readonly T[], v: unknown): T | null => (typeof v === "string" && (all as readonly string[]).includes(v) ? (v as T) : null);

function rowOf(x: unknown): FixRow | null {
  const f = obj(x);
  if (!f || f.id === undefined || f.id === null) return null;
  const notes = (Array.isArray(f.notes) ? f.notes : []).flatMap((n): FixNote[] => {
    const o = obj(n);
    const kind = oneOf(AUTHORS, o?.authorKind);
    return o && kind && typeof o.body === "string" ? [{ id: String(o.id ?? ""), authorKind: kind, body: o.body, createdAt: String(o.createdAt ?? "") }] : [];
  });
  const answers = (Array.isArray(f.answers) ? f.answers : []).flatMap((a): GuideAnswer[] => {
    const o = obj(a);
    return o && typeof o.q === "string" && typeof o.a === "string" ? [{ q: o.q, a: o.a }] : [];
  });
  const context = obj(f.context);
  return {
    id: String(f.id),
    kind: String(f.kind ?? "bug"),
    title: String(f.title ?? ""),
    detail: String(f.detail ?? ""),
    status: oneOf(STATUSES, f.status) ?? "new",
    createdAt: when(f.created_at) ?? "",
    submitterName: text(f.submitter_name),
    signed: f.submitted_by !== undefined && f.submitted_by !== null && f.submitted_by !== "",
    pageUrl: text(f.page_url),
    hasPicture: !!text(f.screenshot_file),
    relayedAt: when(f.relayed_at),
    lane: oneOf(LANES, f.judge_lane),
    judged: f.judged_at !== undefined && f.judged_at !== null && f.judged_at !== "",
    judgeNote: text(f.judge_note),
    workState: oneOf(STATES, f.work_state),
    workRef: text(f.work_ref),
    workBrief: typeof f.work_brief === "string" ? f.work_brief : null,
    duplicateOf: text(f.duplicate_of),
    acceptedHow: text(f.accepted_how),
    acceptedAt: when(f.accepted_at),
    liveAt: when(f.live_at),
    verdict: oneOf(["fixed", "not_fixed"] as const, f.reporter_verdict),
    reopenCount: Math.max(0, Math.floor(Number(f.reopen_count ?? 0)) || 0),
    repeats: Math.max(0, Math.floor(Number(f.repeats ?? 0)) || 0),
    pictureToBuilders: f.pictureToBuilders === true,
    context: context && typeof context.path === "string" ? (context as unknown as StoredReportContext) : null,
    understood: text(f.understood),
    answers,
    notes,
    watch: readWatchNote(f.watch_note),
    waits: feedbackWaits(f),
  };
}

/** The board's read, or null when the answer is not the feedback list (a failed read is never drawn as an empty board). */
export function readFixes(body: unknown): FixesRead | null {
  const b = obj(body);
  if (!b || !Array.isArray(b.items)) return null;
  const desk = obj(b.desk);
  const total = Number(obj(b.totals)?.all);
  return {
    rows: b.items.map(rowOf).filter((r): r is FixRow => !!r),
    total: Number.isFinite(total) ? total : null,
    relayOn: b.relayOn === true,
    relayDialOn: b.relayDialOn === true,
    hubConfigured: b.hubConfigured !== false,
    desk: desk ? { on: desk.on === true, greenLane: desk.greenLane === "auto" ? "auto" : "hold" } : null,
  };
}

/**
 * The column a report stands in. Waiting on you: what nobody has decided (`new`, `seen`) and what came back to the desk
 * (accepted, then reopened by its reporter or given up by a builder: spec 8.1, "the item returns to the Fire's Waiting
 * column"). Being built: the rest of what was accepted. Live: `done`, unless the watch says its page's errors rose since
 * (`watched`): then it waits on you too, until a person presses Seen. Declined: `declined`.
 */
export function columnOf(r: Pick<FixRow, "status" | "workState"> & { watch?: WatchNote | null }): FixColumn {
  if (r.status === "new" || r.status === "seen") return "waiting";
  if (r.status === "planned") return cameBack(r) ? "waiting" : "building";
  if (r.status === "done") return watched(r) ? "waiting" : "live";
  return "declined";
}

/**
 * A live fix whose page had more errors in people's browsers after it went live (the `fix-desk-watch` job,
 * docs/FIX_DESK_SPEC.md 7c), and nobody has pressed Seen: it needs a person, as a report that came back does.
 */
export function watched(r: Pick<FixRow, "status"> & { watch?: WatchNote | null }): boolean {
  return r.status === "done" && !!r.watch;
}

/**
 * A report that came back to the desk after it was accepted: its reporter said "Not yet" (`planned`, `reopened`) or a
 * builder gave it up (`gave_up`, with the status back to `seen` as the orders lane leaves it, or still `planned`).
 * "Build it again" takes exactly these (server/repos/fixDesk.ts `CAME_BACK`).
 */
export function cameBack(r: Pick<FixRow, "status" | "workState">): boolean {
  return (r.status === "planned" && (r.workState === "reopened" || r.workState === "gave_up")) || (r.status === "seen" && r.workState === "gave_up");
}

const LANE_RANK: Record<JudgeLane, number> = { red: 0, yellow: 1, green: 2 };
const time = (iso: string): number => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
};

/** Waiting on you's order: red questions first, then by how many people reported it, then the oldest. */
export function waitingOrder(a: FixRow, b: FixRow): number {
  const red = Number(b.lane === "red") - Number(a.lane === "red");
  if (red) return red;
  const many = b.repeats - a.repeats;
  if (many) return many;
  return time(a.createdAt) - time(b.createdAt) || a.id.localeCompare(b.id);
}

/** Every other column: the newest first, as the old tab listed them. */
const newestFirst = (a: FixRow, b: FixRow): number => time(b.createdAt) - time(a.createdAt) || a.id.localeCompare(b.id);

export interface FixBoard {
  columns: Record<FixColumn, FixRow[]>;
  /** A root's repeats on the board, by root id: drawn inside the root's card. */
  repeatsOf: ReadonlyMap<string, FixRow[]>;
  /** Every report on the board by id, repeats included. */
  byId: ReadonlyMap<string, FixRow>;
}

/**
 * The board. A repeat whose root is on the board is drawn inside the root's card (its words, who sent it and its picture
 * kept there); a repeat whose root fell beyond the 300 the read sends stands as a card of its own, so nothing goes unseen.
 */
export function fixBoardOf(rows: readonly FixRow[]): FixBoard {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const repeatsOf = new Map<string, FixRow[]>();
  const columns: Record<FixColumn, FixRow[]> = { waiting: [], building: [], live: [], declined: [] };
  for (const r of rows) {
    if (r.duplicateOf && byId.has(r.duplicateOf)) {
      repeatsOf.set(r.duplicateOf, [...(repeatsOf.get(r.duplicateOf) ?? []), r]);
      continue;
    }
    columns[columnOf(r)].push(r);
  }
  columns.waiting.sort(waitingOrder);
  for (const c of ["building", "live", "declined"] as const) columns[c].sort(newestFirst);
  repeatsOf.forEach((list) => list.sort((a, b) => time(a.createdAt) - time(b.createdAt)));
  return { columns, repeatsOf, byId };
}

/** How many people reported the thing a card is about: its own reporter and each repeat. */
export const peopleOn = (r: Pick<FixRow, "repeats">): number => r.repeats + 1;

/** The open reports another may be linked to ("Same as..."): roots that still wait or are being built, never itself. */
export function sameAsChoices(rows: readonly FixRow[], self: FixRow): FixRow[] {
  return rows
    .filter((r) => r.id !== self.id && !r.duplicateOf && (r.status === "new" || r.status === "seen" || r.status === "planned"))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export interface FixVitals {
  waiting: number;
  building: number;
  /** Every fix live now. */
  live: number;
  /** Of those, the ones that went live in the last 30 days (`LIVE_DAYS`). A fix from before the board kept the day is not among them. */
  liveRecent: number;
  /** The reporters' word on live fixes: each reporter of a live root, its repeats included. */
  fixed: number;
  notFixed: number;
  /** Live fixes whose reporters have not said yet. */
  unsaid: number;
}

/** The window the Live vital counts: the last 30 days, named so in its words (no moon: the board knows no village clock). */
export const LIVE_DAYS = 30;

/**
 * The vitals above the board, counted on the cards the board draws (a repeat is counted once, inside its root). A live fix
 * the watch flagged waits on you (`watched`) and is still live: it counts in both.
 */
export function vitalsOf(board: FixBoard, now: number = Date.now()): FixVitals {
  const since = now - LIVE_DAYS * 86_400_000;
  let fixed = 0;
  let notFixed = 0;
  let unsaid = 0;
  const live = [...board.columns.live, ...board.columns.waiting.filter(watched)];
  for (const root of live) {
    for (const r of [root, ...(board.repeatsOf.get(root.id) ?? [])]) {
      if (r.verdict === "fixed") fixed++;
      else if (r.verdict === "not_fixed") notFixed++;
      else unsaid++;
    }
  }
  const liveRecent = live.filter((r) => r.liveAt !== null && Date.parse(r.liveAt) >= since).length;
  return { waiting: board.columns.waiting.length, building: board.columns.building.length, live: live.length, liveRecent, fixed, notFixed, unsaid };
}

export interface GreenTally {
  /** How many decisions the tally reads: the last twenty a person made, or fewer when there are fewer. */
  decided: number;
  /** Of those, how many the judge had called green. */
  green: number;
  /** Of the green ones, how many a person accepted. */
  greenAccepted: number;
}

/** The evidence for turning the green lane to auto (spec 7): of the last twenty reports a person decided, how many green ones they accepted. */
export const TALLY_OF = 20;

/**
 * A person decided a report when they accepted it at the desk (`accepted_how: person`) or declined it. A decline keeps no
 * time of its own, so the newest decisions are read by when each was accepted, and a decline by when it was reported:
 * the order is close, and only reports in the read (the newest 300) are counted. Only judged reports count: a report the
 * judge never read says nothing about the judge's calls.
 */
export function greenTally(rows: readonly FixRow[]): GreenTally {
  const decided = rows
    .filter((r) => r.lane !== null && ((r.acceptedHow === "person" && r.acceptedAt) || r.status === "declined"))
    .sort((a, b) => time(b.acceptedAt ?? b.createdAt) - time(a.acceptedAt ?? a.createdAt))
    .slice(0, TALLY_OF);
  const green = decided.filter((r) => r.lane === "green");
  return { decided: decided.length, green: green.length, greenAccepted: green.filter((r) => r.acceptedHow === "person").length };
}

/**
 * The lanes a person may set on this card (the server's rules): a non-founder may keep red or raise to it, never lower
 * it; and on a report the judge has not sorted yet, only a founder sets a lane at all (the security review, 4 Dec 2026).
 */
export function laneChoice(current: JudgeLane | null, to: JudgeLane, founder: boolean, judged = true): "ok" | "founder-only" | "unsorted" {
  if (!judged && !founder) return "unsorted";
  return current === "red" && to !== "red" && !founder ? "founder-only" : "ok";
}

/**
 * The card's first act for this reader. A report that came back takes "Build it again" in place of Accept, and only
 * while the fix desk is on (off, nothing would build). A red one only for a founder; a repeat never (its root is).
 */
export function acceptOpen(
  r: Pick<FixRow, "lane" | "duplicateOf" | "status" | "workState"> & { kind?: string },
  founder: boolean,
  deskOn = true,
): "ok" | "felt" | "again" | "again-desk-off" | "founder-only" | "unsorted" | "unsorted-again" | "repeat" | "not-waiting" {
  if (r.duplicateOf) return "repeat";
  // How something felt is never built: while it waits, Accept is acknowledging it; once accepted there is nothing to build again.
  if (r.kind === "feedback") return r.status === "new" || r.status === "seen" ? "felt" : "not-waiting";
  if (cameBack(r)) {
    if (!deskOn) return "again-desk-off";
    if (r.lane === "red" && !founder) return "founder-only";
    return !r.lane && !founder ? "unsorted-again" : "again";
  }
  if (r.status !== "new" && r.status !== "seen") return "not-waiting";
  if (r.lane === "red" && !founder) return "founder-only";
  // A report the judge has not sorted, while the desk is on, would become a work order that never met the red rule:
  // only a founder accepts it now (server/lib/fixDesk.ts, `not_sorted`). With the desk off it is plain triage.
  if (deskOn && !r.lane && !founder) return "unsorted";
  return "ok";
}

/** The reasons an acceptance is refused, as the server names them (shared/fixDesk.ts), and the two the door adds. */
export type AcceptAnswerReason = AcceptRefusal | "agent_account" | "rate" | "not_back" | "desk_off" | "no_person" | "not_sorted" | "connector" | "how_it_felt" | "no_warning";

/** The page a report came from, as a link inside this village only: a path, or null. Never another site's address. */
export function pageLink(r: Pick<FixRow, "pageUrl" | "context">): string | null {
  const path = r.context?.path;
  if (path && path.startsWith("/") && !path.startsWith("//")) return path;
  if (!r.pageUrl) return null;
  try {
    const u = new URL(r.pageUrl, "http://x.invalid");
    if (r.pageUrl.startsWith("/") && !r.pageUrl.startsWith("//")) return `${u.pathname}${u.search}`;
    return typeof window !== "undefined" && u.origin === window.location.origin ? `${u.pathname}${u.search}` : null;
  } catch {
    return null;
  }
}
