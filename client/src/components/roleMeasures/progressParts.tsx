/**
 * HOW ROLES ARE GOING, its reading and its parts: drawn by the page (/admin/role-progress, pages/RoleProgress.tsx) and
 * by the Gate board's panel of the same name (gate/ProgressPanel.tsx; the lead, 2 Dec 2026: Role progress folds into
 * the board, with nothing lost). One copy, so the page a circle's lead reads and the panel an admin reads cannot drift.
 * WHO SEES WHAT is the server's (server/routes/roleMeasures.ts); nothing here names a person.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { BTN_SECONDARY, CARD, CARD_FEATURED, CHIP_SOFT, EYEBROW, H2, LINK, TILE } from "@/components/journey/look";
import type { MeasureRow, StageNowRow } from "@shared/roleMeasures";
import { TIMED_STAGES, type TimedStage } from "@shared/applicationStageTiming";
import { rowsFor, type ServedRow } from "./measuresView";
import { Chain, Chains, CircleRow, NUM, NoData, useReadings } from "./parts";

/** How often the measures are read again while they are in view. */
export const REFRESH_MS = 60_000;

/** The chosen season: BTN_SECONDARY's shape, held in a gold ring (a gold fill would read as earned). */
export const SEASON_ON =
  "jw-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 border-notice bg-notice/10 px-4 py-2 text-sm font-medium text-foreground disabled:opacity-50";

export interface Answer {
  rows: ServedRow[];
  totals: MeasureRow[];
  rightNow: Array<StageNowRow & { circleName: string | null }>;
  scope: "village" | "circles";
  at: string;
  /** The circle asked for is not one this reader leads: the answer is read without it. */
  outside: boolean;
  /** The circle asked for exists. False only when the server knows no circle by that id. */
  known: boolean;
}
export type Load = { phase: "loading" } | { phase: "refused" } | { phase: "failed"; message: string } | { phase: "ready"; answer: Answer };

/** A read the window's return asks for is skipped when one started this recently (focus and visibility both fire). */
export const READ_GAP_MS = 10_000;

/** Read the measures, and again every minute while the page is in view and whenever it comes back into focus. */
export function useRoleProgress(circle: string | null, enabled: boolean) {
  const { t } = useLingui();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const lastStart = useRef(0);
  const read = useCallback(async () => {
    lastStart.current = Date.now();
    try {
      let outside = false;
      let r = await gameFetch(circle ? `/api/role-measures?circle=${encodeURIComponent(circle)}` : "/api/role-measures");
      // A circle this reader does not lead: read what they may see instead, and say so, never "not for you".
      if (circle && r.status === 403) {
        outside = true;
        r = await gameFetch("/api/role-measures");
      }
      const body = await r.json().catch(() => ({}));
      if (r.status === 401 || r.status === 403) return setLoad({ phase: "refused" });
      // The server's own words when it gave some (a 429 says to slow down), ours otherwise.
      if (!r.ok) return setLoad((was) => (was.phase === "ready" ? was : { phase: "failed", message: typeof body?.error === "string" && body.error ? body.error : t({ message: "Could not read the measures.", context: "role measures, failed" }) }));
      setLoad({
        phase: "ready",
        answer: {
          rows: Array.isArray(body?.rows) ? body.rows : [],
          totals: Array.isArray(body?.totals) ? body.totals : [],
          rightNow: Array.isArray(body?.rightNow) ? body.rightNow : [],
          scope: body?.scope === "village" ? "village" : "circles",
          at: typeof body?.at === "string" ? body.at : new Date().toISOString(),
          outside,
          known: body?.circle?.known !== false,
        },
      });
    } catch {
      setLoad((was) => (was.phase === "ready" ? was : { phase: "failed", message: t({ message: "Could not read the measures.", context: "role measures, failed" }) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circle]);

  useEffect(() => {
    if (!enabled) return;
    setLoad({ phase: "loading" });
    void read();
    const visible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
    const tick = setInterval(() => visible() && void read(), REFRESH_MS);
    const back = () => visible() && Date.now() - lastStart.current >= READ_GAP_MS && void read();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(tick);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [read, enabled]);
  return { load, read };
}

/** The stage names, said the same way the applicant's track says them. */
export function useStageNames(): Record<TimedStage, string> {
  const { t } = useLingui();
  return {
    review: t({ message: "Our review", context: "role progress, a stage" }),
    references: t({ message: "References and proposal", context: "role progress, a stage" }),
    final_interview: t({ message: "Final conversation", context: "role progress, a stage" }),
    agreement: t({ message: "Agreement", context: "role progress, a stage" }),
  };
}

/** The review queue that lists these applications by name: proposals from outside, members' applications, or both. */
export function reviewHrefFor(open: number, member: number): string {
  if (open > 0 && member === 0) return "/admin/review?kind=open";
  if (member > 0 && open === 0) return "/admin/review?kind=application";
  return "/admin/review";
}

/**
 * Right now: each stage's count today, in the track's order (review to agreement), with how long the oldest has
 * waited, the stage holding the longest wait marked. An admin's counts are doors to the review queue that lists
 * them; a circle's lead gets a door only to members' applications, the queue a lead can read.
 */
/** The tile of the stage holding the longest wait: the standard tile, with a gold ring round it. */
const OLDEST_TILE = `${TILE} ring-2 ring-notice/70`;

export function RightNow({ rows, admin }: { rows: ReadonlyArray<StageNowRow>; admin: boolean }) {
  const { t } = useLingui();
  const names = useStageNames();
  const { time } = useReadings();
  const stages = TIMED_STAGES.map((stage) => {
    const here = rows.filter((r) => r.stage === stage);
    const oldest = here.reduce((m, r) => Math.max(m, r.oldestHours), 0);
    const waited = time(oldest) ?? "";
    return {
      stage,
      count: here.reduce((n, r) => n + r.count, 0),
      open: here.reduce((n, r) => n + r.open, 0),
      member: here.reduce((n, r) => n + r.member, 0),
      oldest,
      waitedLine: t({ message: `The oldest has waited ${waited}`, context: "role progress, how long the oldest at a stage has waited" }),
    };
  });
  const longest = Math.max(0, ...stages.filter((s) => s.count > 0).map((s) => s.oldest));
  const doorFor = (s: (typeof stages)[number]): string | null => (admin ? reviewHrefFor(s.open, s.member) : s.member > 0 ? "/admin/review?kind=application" : null);
  return (
    <section className={CARD_FEATURED} aria-labelledby="progress-now" data-testid="progress-right-now">
      <p className={EYEBROW}>{t({ message: "Today", context: "role progress, eyebrow" })}</p>
      <h2 id="progress-now" className={`${H2} mt-1`}>
        {t({ message: "Right now", context: "role progress, applications at each stage today" })}
      </h2>
      <ol className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stages.map((s) => {
          const oldestHere = s.count > 0 && s.oldest === longest;
          const door = s.count > 0 ? doorFor(s) : null;
          return (
            <li key={s.stage} className={oldestHere ? OLDEST_TILE : TILE} data-stage={s.stage} data-oldest={oldestHere ? "" : undefined}>
              <p className="text-sm text-muted-foreground">{names[s.stage]}</p>
              <p className={`font-display text-3xl leading-tight text-foreground ${NUM}`}>{s.count}</p>
              {s.count > 0 ? (
                <>
                  <p className="text-sm text-muted-foreground">{s.waitedLine}</p>
                  {oldestHere ? <span className={`${CHIP_SOFT} mt-1`}>{t({ message: "Longest wait", context: "role progress, the stage holding the longest wait" })}</span> : null}
                  {door ? (
                    <Link href={door} className={`${LINK} mt-1 flex min-h-11 items-center text-sm`}>
                      {t({ message: "See them in Review", context: "role progress, door to the review queue" })}
                    </Link>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t({ message: "Nobody waiting here", context: "role progress, an empty stage" })}</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

interface Tile {
  label: string;
  value: string | null;
  sub?: string;
}

/** A group of key measures: an eyebrow and tiles, each a numeral with what it was measured on. */
function Tiles({ title, tiles, hidden = false }: { title: string; tiles: readonly Tile[]; hidden?: boolean }) {
  return (
    <div className={hidden ? "hidden lg:block" : undefined} data-group-shown={hidden ? undefined : ""}>
      <h3>
        <span className={`font-body ${EYEBROW}`}>{title}</span>
      </h3>
      <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map((x) => (
          <li key={x.label} className={TILE}>
            <p className="text-sm text-muted-foreground">{x.label}</p>
            <div className="mt-1">{x.value === null ? <NoData /> : <p className={`font-display text-2xl leading-tight text-foreground ${NUM}`}>{x.value}</p>}</div>
            {x.sub && x.value !== null ? <p className="text-xs text-muted-foreground">{x.sub}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The key measures of the season and circle picked. */
export function KeyMeasures({ row, season }: { row: MeasureRow; season: string }) {
  const { t } = useLingui();
  const { share, timed } = useReadings();
  const o = row.outcomes;
  // On a phone one group at a time, picked by the tabs (the profile's phone-tab pattern); from lg all three show.
  const [group, setGroup] = useState(0);
  const groups = [
    t({ message: "Moving through", context: "role progress, a group of measures" }),
    t({ message: "How applications end", context: "role progress, a group of measures" }),
    t({ message: "After adoption", context: "role progress, a group of measures" }),
  ];
  return (
    <section className={CARD} aria-labelledby="progress-key" data-testid="progress-key-measures">
      <p className={EYEBROW}>{season}</p>
      <h2 id="progress-key" className={`${H2} mt-1`}>
        {t({ message: "Key measures", context: "role progress, the measures section" })}
      </h2>
      <div role="group" aria-label={t({ message: "Which measures", context: "role progress, the phone tabs" })} className="mt-4 flex flex-wrap gap-2 lg:hidden">
        {groups.map((g, i) => (
          <button key={g} type="button" aria-pressed={group === i} onClick={() => setGroup(i)} className={group === i ? SEASON_ON : BTN_SECONDARY}>
            {g}
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-6">
        <Tiles
          hidden={group !== 0}
          title={groups[0]}
          tiles={[
            { label: t({ message: "Applications", context: "role progress, a measure" }), value: String(row.applications.count) },
            { label: t({ message: "First reply", context: "role measures, applying chain" }), ...timed(row.applications.medianHoursToReply) },
            { label: t({ message: "Conversations booked", context: "role progress, a measure" }), ...share(row.conversations.booked) },
            { label: t({ message: "Calls written up (of those booked)", context: "role progress, a measure" }), ...share(row.conversations.held) },
            { label: t({ message: "References followed up", context: "role progress, a measure" }), ...timed(row.references.medianHoursToFollowUp) },
            { label: t({ message: "Final conversations adopted", context: "role progress, a measure" }), ...share(o.offer) },
            { label: t({ message: "Agreements countered first", context: "role progress, a measure" }), ...share(o.countered) },
          ]}
        />
        <Tiles
          hidden={group !== 1}
          title={groups[1]}
          tiles={[
            { label: t({ message: "Withdrawn", context: "role progress, a measure" }), ...share(o.withdrawn) },
            { label: t({ message: "Declined", context: "role progress, a measure" }), ...share(o.declined) },
            { label: t({ message: "Closed after 90 quiet days", context: "role progress, a measure" }), ...share(o.closed) },
          ]}
        />
        <Tiles
          hidden={group !== 2}
          title={groups[2]}
          tiles={[
            { label: t({ message: "Adoption to start", context: "role progress, a measure" }), ...timed(row.start.medianHoursToStart) },
            { label: t({ message: "Path done by day 30", context: "role measures, holding chain" }), ...share(row.holders.pathCompleteBy30) },
            { label: t({ message: "Still in the role at day 30", context: "role progress, a measure" }), ...share(row.holders.stillInRoleAt30) },
            { label: t({ message: "Still in the role at day 90", context: "role measures, holding chain" }), ...share(row.holders.stillInRoleAt90) },
          ]}
        />
      </div>
    </section>
  );
}

/** Days at each stage: four stones, each the median length of the stage over the applications that finished it. */
export function StageDays({ row }: { row: MeasureRow }) {
  const { t } = useLingui();
  const names = useStageNames();
  const { timed } = useReadings();
  return (
    <section className={CARD} aria-labelledby="progress-stages">
      <p className={EYEBROW}>{t({ message: "Median time at each stage", context: "role progress, eyebrow" })}</p>
      <h2 id="progress-stages" className={`${H2} mt-1`}>
        {t({ message: "Time at each stage", context: "role progress, the stage timing section" })}
      </h2>
      <div className="mt-5">
        <Chain title={t({ message: "From review to agreement", context: "role progress, the stage chain" })} steps={TIMED_STAGES.map((s) => ({ label: names[s], ...timed(row.stages[s]) }))} />
      </div>
    </section>
  );
}

/**
 * Each circle in the season picked, opening to its two chains; one circle alone draws its chains at once. `onPick`
 * filters whatever draws this to one circle, and `null` shows every circle again.
 */
export function EachCircle({ answer, season, circle, onPick }: { answer: Answer; season: string | null; circle: string | null; onPick: (circleId: string | null) => void }) {
  const { t } = useLingui();
  const list = rowsFor(answer.rows, season, circle ?? undefined);
  if (!list.length) return null;
  const village = answer.scope === "village";
  const alone = !!circle || (!village && list.length === 1);
  return (
    <section className={CARD} aria-labelledby="progress-circles">
      <p className={EYEBROW}>{t({ message: "Circle by circle", context: "role progress, eyebrow" })}</p>
      <h2 id="progress-circles" className={`${H2} mt-1`}>
        {alone ? (list[0].circleName ?? circle) : t({ message: "Each circle", context: "role progress, the circles section" })}
      </h2>
      {alone ? (
        <Chains row={list[0]} />
      ) : (
        <ul className="mt-5 grid gap-3" data-testid="measures-circles">
          {list.map((r) => (
            <CircleRow key={r.circleId ?? "none"} row={r} onPick={onPick} />
          ))}
        </ul>
      )}
      {circle ? (
        <p className="mt-4">
          <button type="button" onClick={() => onPick(null)} className={`${LINK} inline-flex min-h-11 items-center`}>
            {village ? t({ message: "Show every circle", context: "role progress, clear the circle filter" }) : t({ message: "Show every circle you lead", context: "role progress, clear the circle filter" })}
          </button>
        </p>
      ) : null}
    </section>
  );
}
