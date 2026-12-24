/**
 * THE QUEST LOG (B+, the lead's pick, 8 Dec 2026): what waits on you, drawn once. It was "Follow-ups, one list"
 * (Direction D); the rows still come from followUpRows.ts, which says what each read gives and why. This file reads,
 * draws and ticks.
 *
 *   Asked of you   what other members asked of you. The first is drawn large, with Open it, Done and Not mine.
 *   Your tasks     your tasks and your roles' tasks, each with its tick.
 *   You wait on    what you asked of members and of roles.
 *
 * The This week drawer sits on the card's edge (a bar at its foot on a phone, opening a sheet): the page hands it
 * its contents, so the log never reads the calendar itself.
 *
 * AN AGREEMENT THAT WAITS ON YOU leads the log and counts in its heading: a new holder whose role's terms waited to be
 * aligned with read "Nothing waits on you" here (the rehearsal, 22 Dec 2026).
 *
 * Four reads, in parallel, each one the profile already made for its own card: the task board (only with Live
 * Sessions on), the asks between members, the asks raised with a role, and the agreements you are a party to. A read that is CLOSED to this member (a
 * module off, a guest) is simply absent. A read that FAILED says so with a retry, because a short list would
 * otherwise claim nothing waits.
 *
 * A row's tick closes it in one call where one call can: a task (`taskDoneUrl`, the server reads the version) or an
 * ask of you (the ask's `done`, or `not-mine` to hand it back). The tick sprouts, the profile is told
 * (`announceProfileChange`) and every card that reads the same things reads again.
 */
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { ArrowRight, CalendarDays, Check, ChevronLeft, ChevronUp, Feather, Sprout, X } from "lucide-react";
import { gameFetch } from "@/lib/gameApi";
import { announceProfileChange, onProfileRefresh } from "@/lib/profileRefresh";
import { EYEBROW, HINT, LINK } from "@/components/journey/look";
import { TASKS_MINE_URL, taskDateWords, taskDoneUrl, type TaskBoardPayload } from "@shared/sessionTasks";
import { ASKS_URL, type AsksPayload } from "@shared/memberAsks";
import { RAISED_ASKS_API, readRaisedAsks, type RaisedAsk } from "@shared/priorities";
import { readerToday } from "@/components/profile/TasksWaitingCard";
import { waitingOnYou } from "@/components/alignment/waitingOnYou";
import type { ServedAlignment } from "@/components/alignment/alignmentsApi";
import { followUpRows, type FollowRow } from "./followUpRows";
import { useMemberReads } from "@/lib/memberReads";

/** A read's outcome: the payload, closed to this member (null), or failed. */
type Read<T> = T | null | "failed";

async function read<T>(url: string, pick: (body: unknown) => T): Promise<Read<T>> {
  try {
    const res = await gameFetch(url, { cache: "no-store" });
    if (res.status === 401 || res.status === 403 || res.status === 404) return null;
    if (!res.ok) return "failed";
    return pick(await res.json());
  } catch {
    return "failed";
  }
}

/** The quest log's three parts, by where a row came from. */
export const LOG_PARTS = { asked: ["asked"], tasks: ["task", "seat"], waiting: ["yours", "role"] } as const;

/** The This week drawer's contents, handed in by the page. */
export interface WeekDrawer {
  /** How many things fall this week, for the drawer's badge. */
  count: number;
  /** The next of them, in a few words, for the phone's bar. Null with nothing this week. */
  next: string | null;
  body: ReactNode;
}

export interface FollowUpsProps {
  sessionsOn: boolean;
  /** A row that opens somewhere on this page: the page shows the part it lives in. */
  onGo?: (href: string) => void;
  /** The control beside the heading that opens the whole log (the page owns it). */
  action?: ReactNode;
  week?: WeekDrawer | null;
  /** What else waits that the log's three parts do not hold (consents, work to check, messages), drawn under them. */
  also?: ReactNode;
  /** The page names the reader's next step above the log. An empty log then says nothing ELSE waits, or it denies that step. */
  stepAbove?: boolean;
}

export default function FollowUps({ sessionsOn, onGo, action, week, also, stepAbove = false }: FollowUpsProps) {
  const { t } = useLingui();
  const base = useId();
  const [board, setBoard] = useState<Read<TaskBoardPayload>>(null);
  const [asks, setAsks] = useState<Read<AsksPayload>>(null);
  const [raised, setRaised] = useState<Read<RaisedAsk[]>>(null);
  const [aligns, setAligns] = useState<Read<ServedAlignment[]>>(null);
  const [loaded, setLoaded] = useState(false);
  const [ticking, setTicking] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [weekOpen, setWeekOpen] = useState(false);

  // The tensions a member raised: not asked of an account the village has not admitted (rehearsal finding 14).
  const member = useMemberReads();
  const load = useCallback(() => {
    let live = true;
    void Promise.all([
      sessionsOn ? read(TASKS_MINE_URL, (b) => b as TaskBoardPayload) : Promise.resolve(null),
      read(ASKS_URL, (b) => b as AsksPayload),
      member ? read(RAISED_ASKS_API, (b) => readRaisedAsks((b as { asks?: unknown })?.asks)) : Promise.resolve(null),
      read("/api/profile/alignments", (b) => waitingOnYou((b as { alignments?: ServedAlignment[] })?.alignments)),
    ]).then(([b, a, r, g]) => {
      if (!live) return;
      setBoard(b);
      setAsks(a);
      setRaised(r);
      setAligns(g);
      setTicked([]);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [sessionsOn, member]);
  useEffect(() => load(), [load]);
  useEffect(() => onProfileRefresh(() => void load()), [load]);

  // A link to the week (/profile#my-week, from an email or another page) opens the drawer.
  useEffect(() => {
    const look = () => window.location.hash === "#my-week" && setWeekOpen(true);
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);

  // Escape closes the week's drawer, and its sheet on a phone.
  useEffect(() => {
    if (!weekOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setWeekOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [weekOpen]);

  if (!loaded) return null;

  const ok = <T,>(r: Read<T>): T | null => (r === "failed" ? null : r);
  const failed = [board, asks, raised, aligns].some((r) => r === "failed");
  const rows = followUpRows({ board: ok(board), asks: ok(asks), raised: ok(raised), today: readerToday() });
  const part = (k: keyof typeof LOG_PARTS) => rows.filter((r) => (LOG_PARTS[k] as readonly string[]).includes(r.source));
  const asked = part("asked");
  const tasks = part("tasks");
  const waiting = part("waiting");
  const toAlign = ok(aligns) ?? [];
  const mine = asked.length + tasks.length + toAlign.length;

  const act = async (row: FollowRow, what: "done" | "not-mine" = "done") => {
    if (!row.tick || ticking) return;
    setTicking(row.key);
    setError("");
    try {
      const url = row.tick.kind === "task" ? taskDoneUrl(row.tick.id) : `${ASKS_URL}/${encodeURIComponent(row.tick.id)}/${what}`;
      const res = await gameFetch(url, { method: "POST", body: "{}" });
      if (res.ok) {
        setTicked((k) => [...k, row.key]);
        announceProfileChange();
      } else {
        const body = await res.json().catch(() => ({}));
        setError(typeof body?.error === "string" && /\s/.test(body.error) ? body.error : t({ message: "That did not save. Try again.", context: "follow-ups: a tick that failed" }));
      }
    } catch {
      setError(t({ message: "That did not save. Try again.", context: "follow-ups: a tick that failed" }));
    } finally {
      setTicking(null);
    }
  };

  const when = (r: FollowRow) => (r.dueOn ? taskDateWords(r.dueOn, readerToday()) : "");
  const meta = (r: FollowRow) => {
    const parts: string[] = [];
    const by = when(r);
    if (r.source === "asked") parts.push(t({ message: `From ${r.with}`, context: "follow-ups: who asked" }));
    else if (r.source === "yours") parts.push(t({ message: `Waiting on ${r.with}`, context: "follow-ups: who you asked" }));
    else if (r.source === "role") parts.push(t({ message: `With ${r.with}`, context: "follow-ups: the role you asked" }));
    else parts.push(r.with);
    if (by) parts.push(r.source === "role" ? t({ message: `Around the week of ${by}`, context: "follow-ups: when a role expects to pick it up" }) : t({ message: `By ${by}`, context: "follow-ups: a date" }));
    return parts.join(" · ");
  };

  const link = (r: FollowRow, className: string, children: ReactNode) => {
    const external = /^https?:/i.test(r.href);
    return (
      <a
        href={r.href}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        onClick={r.href.startsWith("#") ? () => onGo?.(r.href) : undefined}
        className={className}
      >
        {children}
      </a>
    );
  };

  const stuck = (
    <span className="inline-flex items-center rounded-full border border-destructive/60 px-2.5 py-0.5 text-xs font-medium text-destructive">
      {t({ message: "Someone is stuck until it is done", context: "follow-ups: a blocking ask" })}
    </span>
  );

  /** One row, compact: the tick, the title, who and when. */
  const row = (r: FollowRow) => {
    const done = ticked.includes(r.key);
    return (
      <li key={r.key} data-follow-row={r.source} data-follow-done={done ? "" : undefined} className="flex min-h-14 items-center gap-3 border-b border-border/60 py-2 last:border-b-0">
        {r.tick ? (
          <button
            type="button"
            onClick={() => void act(r)}
            disabled={done || ticking !== null}
            aria-label={t({ message: `Mark done: ${r.title}`, context: "follow-ups: the tick, read aloud" })}
            aria-pressed={done}
            className={`jw-btn inline-flex size-11 shrink-0 items-center justify-center rounded-full border-2 ${done ? "border-notice bg-notice/15 text-notice" : "border-border text-transparent hover:border-notice"}`}
          >
            <Sprout className={`h-5 w-5 ${done ? "follow-sprout" : ""}`} aria-hidden="true" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          {link(r, `block break-words font-medium text-foreground underline-offset-4 hover:underline ${done ? "line-through opacity-60" : ""}`, r.title)}
          <span className="block text-sm text-muted-foreground">{meta(r)}</span>
          {r.blocking && r.source !== "asked" ? <span className="mt-1 block">{stuck}</span> : null}
        </div>
      </li>
    );
  };

  /** The first ask of you, drawn large, with its three doors. */
  const featured = (r: FollowRow) => {
    const done = ticked.includes(r.key);
    return (
      <div key={r.key} data-follow-row={r.source} data-follow-featured="" data-follow-done={done ? "" : undefined} className="rounded-2xl border border-border bg-muted/40 p-4 sm:p-5">
        <div className="flex gap-4">
          <span className="hidden size-11 shrink-0 items-center justify-center rounded-full border-2 border-dash-gold text-dash-gold-lit sm:inline-flex" aria-hidden="true">
            <Feather className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className={`m-0 break-words font-display text-xl leading-snug text-foreground sm:text-2xl ${done ? "line-through opacity-60" : ""}`}>{r.title}</p>
            <p className="m-0 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
              <span>{meta(r)}</span>
              {r.blocking ? stuck : null}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {link(
                r,
                "jw-btn inline-flex min-h-11 items-center gap-2 rounded-xl bg-dash-gold px-4 text-sm font-semibold text-dash-gold-ink",
                <>
                  {t({ message: "Open it", context: "quest log: the featured ask's door" })}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>,
              )}
              <button
                type="button"
                onClick={() => void act(r, "done")}
                disabled={done || ticking !== null}
                aria-pressed={done}
                className="jw-btn inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {t({ message: "Done", context: "quest log: mark the featured ask done" })}
              </button>
              <button
                type="button"
                onClick={() => void act(r, "not-mine")}
                disabled={done || ticking !== null}
                className="jw-btn inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60"
              >
                {t({ message: "Not mine", context: "quest log: hand the featured ask back" })}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const count = (n: number) => (
    <span className="inline-flex min-w-6 items-center justify-center rounded-full border border-border px-1.5 text-xs leading-5 text-foreground">{n}</span>
  );
  const partHead = (id: string, words: string, n: number) => (
    <h3 id={id} className="m-0 mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      {words} {count(n)}
    </h3>
  );
  const empty = (words: string, door: string, href: string) => (
    <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
      <p className="m-0">{words}</p>
      <a href={href} onClick={() => onGo?.(href)} className={`${LINK} mt-1 inline-flex min-h-11 items-center`}>
        {door}
      </a>
    </div>
  );

  const heading =
    mine === 0
      ? stepAbove
        ? t({ message: "Nothing else waits on you", context: "quest log: heading with nothing of yours, under the card that names the reader's next step" })
        : t({ message: "Nothing waits on you", context: "quest log: heading with nothing of yours" })
      : mine === 1
        ? t({ message: "One thing waits on you", context: "quest log: heading" })
        : t({ message: `${mine} things wait on you`, context: "quest log: heading" });

  const weekWords = t({ message: "This week", context: "quest log: the week drawer" });

  return (
    <section aria-labelledby={`${base}-h`} className="relative overflow-hidden rounded-2xl border border-dash-gold/50 bg-card shadow-sm" id="follow-ups" data-follow-ups="">
      <div className={`flex ${week ? "md:pr-14" : ""}`}>
        <div className="min-w-0 flex-1 p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className={`${EYEBROW} m-0 text-dash-gold-lit`}>{t({ message: "Quest log", context: "quest log: eyebrow" })}</p>
              <h2 id={`${base}-h`} className="m-0 mt-1 font-display text-[28px] leading-tight text-card-foreground sm:text-[32px]">
                {heading}
              </h2>
            </div>
            {action}
          </div>

          {toAlign.length ? (
            <div className="mt-5" data-follow-group="align" role="group" aria-labelledby={`${base}-align`}>
              {partHead(`${base}-align`, t({ message: "Your move", context: "profile, what waits on you" }), toAlign.length)}
              <ul className="m-0 list-none p-0">
                {toAlign.map((a) => {
                  const title = a.title;
                  return (
                    <li key={`${a.textId ?? a.title}-${a.version}`}>
                      <a href={a.href ?? "/season#aligned"} className={`${LINK} inline-flex min-h-11 items-center gap-2`}>
                        {t({ message: `Align with ${title}`, context: "profile, your move" })}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <div className="mt-5" data-follow-group="asked" aria-labelledby={`${base}-asked`} role="group">
            {partHead(`${base}-asked`, t({ message: "Asked of you", context: "quest log: a part" }), asked.length)}
            {asked.length ? (
              <>
                {featured(asked[0])}
                {asked.length > 1 ? <ul className="m-0 mt-2 list-none p-0">{asked.slice(1).map(row)}</ul> : null}
              </>
            ) : (
              <p className={`m-0 ${HINT}`}>{t({ message: "Nobody has asked anything of you.", context: "quest log: nothing asked of you" })}</p>
            )}
          </div>

          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div data-follow-group="tasks" role="group" aria-labelledby={`${base}-tasks`}>
              {partHead(`${base}-tasks`, t({ message: "Your tasks", context: "quest log: a part" }), tasks.length)}
              {tasks.length ? (
                <ul className="m-0 list-none p-0">{tasks.map(row)}</ul>
              ) : (
                empty(t({ message: "Nothing on your list today, this week or later.", context: "quest log: no tasks" }), t({ message: "Add a task", context: "quest log: the door to the task board" }), "#my-tasks")
              )}
            </div>
            <div data-follow-group="waiting" role="group" aria-labelledby={`${base}-waiting`}>
              {partHead(`${base}-waiting`, t({ message: "You wait on", context: "quest log: a part" }), waiting.length)}
              {waiting.length ? (
                <ul className="m-0 list-none p-0">{waiting.map(row)}</ul>
              ) : (
                empty(t({ message: "You have not asked anyone for anything yet.", context: "quest log: nothing asked of others" }), t({ message: "Ask someone", context: "quest log: the door to asking" }), "#waiting")
              )}
            </div>
          </div>

          {also ? <div className="mt-6 empty:hidden">{also}</div> : null}

          {failed ? (
            <p role="alert" className={`mt-4 ${HINT}`}>
              {t({ message: "Some of your follow-ups did not load, so this list may be short.", context: "follow-ups: a read failed" })}{" "}
              <button type="button" onClick={() => void load()} className={`${LINK} inline-flex min-h-11 items-center`}>
                {t({ message: "Try again", context: "follow-ups: retry the reads" })}
              </button>
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        {/* THE WEEK ON A WIDE SCREEN: a drawer along the card's right edge. Open, it lies over the log's right side. Its words
            stand at the top of the rail: halfway down, the companions in the corner of a laptop's first screen covered them. */}
        {week ? (
          <>
            <button
              type="button"
              aria-expanded={weekOpen}
              aria-controls={`${base}-week`}
              onClick={() => setWeekOpen((v) => !v)}
              className="absolute inset-y-0 right-0 hidden w-14 flex-col items-center gap-3 border-l border-dash-gold/40 pt-6 text-dash-gold-lit hover:bg-muted/50 md:flex"
              data-week-tab=""
            >
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-widest [writing-mode:vertical-rl] rotate-180">{weekWords}</span>
              {week.count ? <span className="inline-flex size-6 items-center justify-center rounded-full bg-dash-gold text-xs font-semibold text-dash-gold-ink">{week.count}</span> : null}
              <ChevronLeft className={`h-4 w-4 transition-transform ${weekOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      {/* THE WEEK ON A PHONE: a bar along the card's foot, opening a sheet. */}
      {week ? (
        <button
          type="button"
          aria-expanded={weekOpen}
          aria-controls={`${base}-week`}
          onClick={() => setWeekOpen(true)}
          className="flex min-h-14 w-full items-center gap-3 border-t border-dash-gold/40 px-5 text-left md:hidden"
        >
          <CalendarDays className="h-5 w-5 shrink-0 text-dash-gold-lit" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">{weekWords}</span>
            <span className="block truncate text-sm text-foreground">{week.next ?? t({ message: "Nothing on the calendar", context: "quest log: the week bar with nothing this week" })}</span>
          </span>
          {week.count ? <span className="inline-flex size-6 items-center justify-center rounded-full bg-dash-gold text-xs font-semibold text-dash-gold-ink">{week.count}</span> : null}
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      ) : null}

      {week ? (
        <div
          id={`${base}-week`}
          role="region"
          aria-label={weekWords}
          hidden={!weekOpen}
          data-week-drawer=""
          className={`${weekOpen ? "flex" : "hidden"} flex-col gap-4 overflow-y-auto bg-card p-5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:max-h-[80vh] max-md:rounded-t-2xl max-md:border-t max-md:border-dash-gold/50 max-md:shadow-sm md:absolute md:inset-y-0 md:right-14 md:w-[min(460px,60%)] md:border-l md:border-dash-gold/40`}
        >
          <div className="flex items-center justify-between gap-3">
            <p className={`${EYEBROW} m-0 text-dash-gold-lit`}>{weekWords}</p>
            <button
              type="button"
              onClick={() => setWeekOpen(false)}
              aria-label={t({ message: "Close this week", context: "quest log: close the week drawer" })}
              className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {week.body}
        </div>
      ) : null}
    </section>
  );
}
