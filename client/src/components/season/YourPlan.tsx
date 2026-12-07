/**
 * YOUR PLAN, the Your plan tab of `/season` (season plans RC1). It was the
 * page `/season-plans/mine` until the season fold (27 Nov 2026); the
 * commons drawing moved to the page's Season tab, and the two doors back to
 * the village's plans left, because those plans are one tab away.
 *
 * Each season every member says three things, in the order they are asked:
 *
 *   YOUR SEATS     each seat you hold: Carry on, Hand it back, or Not sure.
 *                  Carry on opens the member door (PR4's wizard) on that seat
 *                  for this season, so the village decides it as an ordinary
 *                  application. Hand it back is filed with your plan.
 *   NEW SEATS      Apply for a seat opens the same door with no seat picked.
 *   YOUR PART      your aim, a tick for each village goal you serve with a
 *                  "How it helps" line under each one ticked, one to three
 *                  seasonal goals of your own (SeasonGoalsFields.tsx), quests
 *                  a moon and up to three measures. Filed, never voted. With no quests
 *                  saved, Fewest and Most fill in from the member's seats
 *                  (shared/seasonPartSuggestions.ts), marked until saved and
 *                  never over a saved value. From your roles offers measures
 *                  from the seats' terms and what each seat answers for, each
 *                  added only by the member's own Add.
 *
 * Save keeps a new version. File my season stamps the newest one, and the
 * village page shows the version you filed. A plan filed after the window
 * closes is taken all the same.
 *
 * `?renew=<seat>` (the term warning's link) lights that seat up.
 */
import { useCallback, useRef, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Plus, Trash2 } from "lucide-react";
import { BreathingLoader } from "@/components/natural";
import ReadFailed from "./ReadFailed";
import { ApplicationChip, QuestPips } from "@/components/seasonPlans/PlanCard";
import RoleCarryOn from "@/components/seasonPlans/RoleCarryOn";
import {
  fetchMine,
  fileMine,
  saveMine,
  type MinePayload,
  type PlanBody,
} from "@/components/seasonPlans/seasonPlansApi";
import {
  SeasonalGoalsField,
  seasonalBody,
  ServedGoalsField,
  servedBody,
  servedRows,
  type SeasonalRow,
  type ServedRow,
} from "@/components/seasonPlans/SeasonGoalsFields";
import {
  AIM_MAX,
  applyHref,
  civilDayWords,
  PLAN_MEASURES_MAX,
} from "@shared/seasonPlans";
import {
  questHint,
  type MeasureSuggestion,
} from "@shared/seasonPartSuggestions";
import VoiceArea from "@/components/voice/VoiceArea";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CARD,
  CHIP,
  EYEBROW,
  FIELD,
  H2,
  HINT,
} from "@/components/journey/look";
import type { SeasonGoalView } from "@shared/seasonGoalsView";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import MicInput from "@/components/form/MicInput";

const measuresMax = PLAN_MEASURES_MAX;

export const MY_SEASON_WORDS = {
  noSeason: msg({ message: "There is no season to plan yet.", context: "season, your plan tab: no season" }),
  noSeasonLine: msg({ message: "Planning opens one moon before the next season starts. You will get a notice.", context: "season, your plan tab: no season line" }),
  open: (closes: string) => {
    const day = civilDayWords(closes);
    return msg({ message: `Open until ${day}.`, context: "season, your plan tab: the planning window is open, until a day" });
  },
  before: (opens: string) => {
    const day = civilDayWords(opens);
    return msg({ message: `Opens on ${day}.`, context: "season, your plan tab: the planning window is not open yet, opens on a day" });
  },
  closed: msg({ message: "The window has closed. You can still file.", context: "season, your plan tab: closed" }),
  rolesHeading: msg({ message: "Your roles", context: "season, your plan tab: roles heading" }),
  noRoles: msg({ message: "You hold no roles yet.", context: "season, your plan tab: no roles" }),
  carryOn: msg({ message: "Carry on", context: "season, your plan tab: carry on" }),
  handBack: msg({ message: "Hand it back", context: "season, your plan tab: hand back" }),
  notSure: msg({ message: "Not sure", context: "season, your plan tab: not sure" }),
  handingBackLine: msg({ message: "You hand this role back when the season turns.", context: "season, your plan tab: handing back line" }),
  carryingOn: msg({ message: "You asked to carry on", context: "season, your plan tab: carrying on" }),
  heldThrough: msg({ message: "You hold it through your application", context: "season, your plan tab: held through" }),
  applyMembersOnly: msg({ message: "Proposing for a role opens at the member rung. Once you reach it, you can make a proposal here.", context: "season, your plan tab: apply members only" }),
  applyHeading: msg({ message: "Make a proposal for a role", context: "season, your plan tab: apply heading" }),
  applyLine: msg({ message: "Ask the village for any role on the chart. You pick up to three in one proposal.", context: "season, your plan tab: apply line" }),
  apply: msg({ message: "Make a proposal for a role", context: "season, your plan tab: apply" }),
  applicationsHeading: msg({ message: "Your proposals this season", context: "season, your plan tab: applications heading" }),
  partHeading: msg({ message: "Your part", context: "season, your plan tab: part heading" }),
  partLine: msg({ message: "What you will do this season. You file it. Nobody votes on it.", context: "season, your plan tab: part line" }),
  aim: msg({ message: "Your aim", context: "season, your plan tab: aim" }),
  aimHelp: msg({ message: "What will be true at the end of the season because of you.", context: "season, your plan tab: aim help" }),
  quests: msg({ message: "Quests a moon", context: "season, your plan tab: quests" }),
  fewest: msg({ message: "Fewest", context: "season, your plan tab: fewest" }),
  most: msg({ message: "Most", context: "season, your plan tab: most" }),
  thisMoon: msg({ message: "Done this moon", context: "season, your plan tab: this moon" }),
  measures: msg({ message: "How you measure your work", context: "season, your plan tab: measures" }),
  measure: msg({ message: "Measure", context: "season, your plan tab: measure" }),
  target: msg({ message: "Target", context: "season, your plan tab: target" }),
  addMeasure: msg({ message: "Add a measure", context: "season, your plan tab: add measure" }),
  removeMeasure: msg({ message: "Remove this measure", context: "season, your plan tab: remove measure" }),
  suggested: msg({ message: "Suggested. Saved when you save.", context: "season, your plan tab: suggested" }),
  fromRoles: msg({ message: "From your roles", context: "season, your plan tab: from roles" }),
  fromRolesLine: msg({ message: "Add one, then set your own target.", context: "season, your plan tab: from roles line" }),
  pickUpTo: msg({ message: `Pick up to ${measuresMax}.`, context: "season, your plan tab: pick up to" }),
  add: msg({ message: "Add", context: "season, your plan tab: add" }),
  added: msg({ message: "Added", context: "season, your plan tab: added" }),
  addNamed: (measure: string) => msg({ message: `Add ${measure}`, context: "season, your plan tab: add named" }),
  fromTerms: msg({ message: "From its terms", context: "season, your plan tab: from terms" }),
  fromAnswersFor: msg({ message: "What it answers for", context: "season, your plan tab: from answers for" }),
  termsTarget: (target: string) => msg({ message: `Aims for ${target}.`, context: "season, your plan tab: terms target" }),
  noRoleMeasures: msg({ message: "Your roles do not list what they answer for yet.", context: "season, your plan tab: no role measures" }),
  applyForMeasures: msg({ message: "Make a proposal for a role to see measures from its role.", context: "season, your plan tab: apply for measures" }),
  save: msg({ message: "Save", context: "season, your plan tab: save" }),
  file: msg({ message: "File my season", context: "season, your plan tab: file" }),
  saved: msg({ message: "Saved.", context: "season, your plan tab: saved" }),
  filedNow: msg({ message: "Filed. The village can read your season.", context: "season, your plan tab: filed now" }),
  filedOn: (on: string) => {
    const day = civilDayWords(on);
    return msg({ message: `Filed on ${day}.`, context: "season, your plan tab: the plan was filed, on a day" });
  },
  changed: msg({ message: "You have changes that are not filed yet.", context: "season, your plan tab: changed" }),
  notFiled: msg({ message: "Not filed yet.", context: "season, your plan tab: not filed" }),
  commonsEyebrow: msg({ message: "What we tend together", context: "season, your plan tab: commons eyebrow" }),
  commonsHeading: msg({ message: "The commons", context: "season, your plan tab: commons heading" }),
} as const;

interface Measure {
  measure: string;
  target: string;
}

const inputClass = `${FIELD} min-h-11 text-base`;
/** A value the page filled in and the member has not saved: dashed and gold, so it reads as a suggestion. */
const suggestedInputClass = inputClass.replace(
  "border-border bg-background",
  "border-dashed border-notice bg-notice/10"
);

/** The same measure in other words of case and spacing. */
const measureKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Suggestions by seat, in the order the server ranked them. */
function bySeat(
  list: readonly MeasureSuggestion[]
): Array<{ seatId: string; seat: string; items: MeasureSuggestion[] }> {
  const groups: Array<{
    seatId: string;
    seat: string;
    items: MeasureSuggestion[];
  }> = [];
  for (const m of list) {
    let g = groups.find(x => x.seatId === m.seatId);
    if (!g) {
      g = { seatId: m.seatId, seat: m.seat, items: [] };
      groups.push(g);
    }
    g.items.push(m);
  }
  return groups;
}

/**
 * FROM YOUR ROLES: measures the member's seats suggest, by seat, each with an
 * Add button. Nothing is added for them, and Add stops at the plan's limit.
 */
function RoleMeasures(props: {
  suggestions: readonly MeasureSuggestion[];
  hasSeats: boolean;
  applyLink: string | null;
  measures: readonly Measure[];
  onAdd: (s: MeasureSuggestion) => void;
}) {
  const { suggestions, hasSeats, applyLink, measures, onAdd } = props;
  const taken = new Set(
    measures.map(m => measureKey(m.measure)).filter(Boolean)
  );
  const room =
    measures.some(m => !m.measure.trim()) ||
    measures.length < PLAN_MEASURES_MAX;
  return (
    <section
      aria-labelledby="ms-roles"
      className="mt-4 rounded-xl border border-border bg-muted p-4"
      data-testid="role-measures"
    >
      <h3 id="ms-roles" className="text-sm font-semibold text-foreground">
        {i18n._(MY_SEASON_WORDS.fromRoles)}
      </h3>
      {!hasSeats ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {i18n._(MY_SEASON_WORDS.applyForMeasures)}{" "}
          {applyLink && (
            <Link
              href={applyLink}
              className="font-semibold text-notice underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {i18n._(MY_SEASON_WORDS.apply)}
            </Link>
          )}
        </p>
      ) : suggestions.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {i18n._(MY_SEASON_WORDS.noRoleMeasures)}
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {i18n._(MY_SEASON_WORDS.fromRolesLine)}{" "}
            <span className={room ? "" : "font-semibold text-foreground"}>
              {i18n._(MY_SEASON_WORDS.pickUpTo)}
            </span>
          </p>
          {bySeat(suggestions).map(g => (
            <div key={g.seatId} className="mt-3">
              <h4 className="text-sm font-bold text-foreground">{g.seat}</h4>
              <ul className="mt-1 space-y-2">
                {g.items.map(s => {
                  const added = taken.has(measureKey(s.measure));
                  return (
                    <li
                      key={`${s.from}:${s.measure}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">
                          {s.measure}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {s.from === "terms"
                            ? i18n._(MY_SEASON_WORDS.fromTerms)
                            : i18n._(MY_SEASON_WORDS.fromAnswersFor)}
                          {s.target
                            ? `. ${i18n._(MY_SEASON_WORDS.termsTarget(s.target))}`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAdd(s)}
                        disabled={added || !room}
                        aria-label={
                          added
                            ? `${i18n._(MY_SEASON_WORDS.added)}: ${s.measure}`
                            : i18n._(MY_SEASON_WORDS.addNamed(s.measure))
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-notice/70 px-3 text-sm font-semibold text-notice hover:bg-notice/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:border-border disabled:text-muted-foreground disabled:hover:bg-transparent"
                      >
                        {added ? (
                          i18n._(MY_SEASON_WORDS.added)
                        ) : (
                          <>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            {i18n._(MY_SEASON_WORDS.add)}
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

/**
 * THE COMMONS FOR THE SEASON BEING PLANNED: its goals as the drawing takes
 * them. Only the live season knows which goals the village has reached, so a
 * goal is marked reached only when the season planned here IS the live one;
 * a season still to come is all seeds.
 */
export function commonsFor(
  season: { id: string; goals: readonly string[] } | null,
  live: {
    current: {
      id: string;
      goals: ReadonlyArray<{ text: string; done: boolean; id?: unknown }>;
    } | null;
  } | null
): SeasonGoalView[] {
  if (!season) return [];
  const current =
    live?.current && live.current.id === season.id ? live.current : null;
  return season.goals
    .map(text => text.trim())
    .filter(Boolean)
    .map((text, i) => {
      const same = current?.goals.find(g => g.text.trim() === text);
      const goalId =
        typeof same?.id === "string" && same.id.trim() ? same.id.trim() : null;
      return { id: `${i}:${text}`, text, done: !!same?.done, goalId };
    });
}

/** What the page's trail reads off this tab: whether a plan is filed, and whether it changed since. */
export interface PlanStatus {
  state: "loading" | "error" | "no-season" | "ready";
  filed: boolean;
  changed: boolean;
  window: "before" | "open" | "closed" | null;
  seasonName: string | null;
  seasonId: string | null;
  goals: readonly string[];
}

export default function YourPlan({
  onStatus,
}: {
  onStatus?: (s: PlanStatus) => void;
}) {
  const { t } = useLingui();
  const [renew] = useState(
    () => new URLSearchParams(window.location.search).get("renew") ?? ""
  );
  const [data, setData] = useState<MinePayload | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  const [aim, setAim] = useState("");
  const [served, setServed] = useState<ServedRow[]>([]);
  const [seasonal, setSeasonal] = useState<SeasonalRow[]>([]);
  const [fewest, setFewest] = useState("");
  const [most, setMost] = useState("");
  const [measures, setMeasures] = useState<Measure[]>([]);
  const [handingBack, setHandingBack] = useState<string[]>([]);
  /** True while Fewest and Most hold the seats' suggestion and nothing the member saved. */
  const [questsSuggested, setQuestsSuggested] = useState(false);

  const adopt = useCallback((d: MinePayload) => {
    setData(d);
    const p = d.plan;
    setAim(p?.aim ?? "");
    // A plan saved before the player card holds only `servesGoal`.
    setServed(
      servedRows(
        d.season?.goals ?? [],
        p?.servesGoals ??
          (p?.servesGoal ? [{ goal: p.servesGoal, howItHelps: null }] : [])
      )
    );
    setSeasonal(
      (p?.seasonalGoals ?? []).map(g => ({
        title: g.title,
        doneWhen: g.doneWhen ?? "",
      }))
    );
    const savedQuests = p?.commitments?.quests;
    const hasSaved =
      savedQuests?.perMoonMin != null || savedQuests?.perMoonMax != null;
    // A saved value is never overwritten. With none, the seats' suggestion fills in, marked until saved.
    const fill = hasSaved ? null : (d.suggestions?.quests ?? null);
    const min = hasSaved ? savedQuests?.perMoonMin : fill?.min;
    const max = hasSaved ? savedQuests?.perMoonMax : fill?.max;
    setFewest(min != null ? String(min) : "");
    setMost(max != null ? String(max) : "");
    setQuestsSuggested(!!fill && (fill.min != null || fill.max != null));
    setMeasures(
      (p?.commitments?.scoreboard?.measures ?? []).map(m => ({
        measure: m.measure,
        target: m.target ?? "",
      }))
    );
    setHandingBack(p?.handingBack ?? []);
  }, []);

  const load = useCallback(async () => {
    const answer = await fetchMine();
    if (answer.ok) {
      adopt(answer.data);
      setState("ready");
    } else {
      setError(answer.error);
      setState("error");
    }
  }, [adopt]);

  useEffect(() => {
    void load();
  }, [load]);

  // On a phone, File and Save stick above the tab bar. The page's scroll padding keeps a focused field clear of that
  // strip, so the browser brings the field into view above it, never under it (QA round 2).
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !window.matchMedia?.("(max-width: 639px)").matches
    )
      return;
    const html = document.documentElement;
    const before = html.style.scrollPaddingBottom;
    html.style.scrollPaddingBottom = "calc(var(--tabbar-h, 0px) + 72px)";
    return () => {
      html.style.scrollPaddingBottom = before;
    };
  }, []);

  // A field that takes focus while partly under that strip comes clear of it: the nearest scroll that shows it,
  // which the scroll padding above measures from the top of the strip (QA round 3).
  const plan = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = plan.current;
    if (
      !el ||
      typeof window === "undefined" ||
      !window.matchMedia?.("(max-width: 639px)").matches
    )
      return;
    const clear = (e: FocusEvent) =>
      (e.target as Element | null)?.scrollIntoView?.({ block: "nearest" });
    el.addEventListener("focusin", clear);
    return () => el.removeEventListener("focusin", clear);
  }, [state]);

  useEffect(() => {
    if (!onStatus) return;
    const season = data?.season ?? null;
    onStatus({
      state: state === "ready" ? (season ? "ready" : "no-season") : state,
      filed: !!data?.filed?.filedOn,
      changed: !!data?.changedSinceFiling,
      window: data?.window?.state ?? null,
      seasonName: season?.name ?? null,
      seasonId: season?.id ?? null,
      goals: season?.goals ?? [],
    });
  }, [onStatus, state, data]);

  // ?renew= lights its role; the page lands on it once the page has settled (pages/Season.tsx, land.ts).

  const body = useMemo((): PlanBody => {
    const n = (v: string) => (v.trim() === "" ? undefined : Number(v));
    const min = n(fewest);
    const max = n(most);
    const kept = measures.filter(m => m.measure.trim());
    const servesGoals = servedBody(served);
    return {
      aim: aim.trim(),
      servesGoal: servesGoals[0]?.goal ?? null,
      servesGoals,
      seasonalGoals: seasonalBody(seasonal),
      commitments: {
        ...(min !== undefined || max !== undefined
          ? {
              quests: {
                ...(min !== undefined ? { perMoonMin: min } : {}),
                ...(max !== undefined ? { perMoonMax: max } : {}),
                doneWhenRequired: true as const,
              },
            }
          : {}),
        ...(kept.length
          ? {
              scoreboard: {
                measures: kept.map(m => ({
                  measure: m.measure.trim(),
                  ...(m.target.trim() ? { target: m.target.trim() } : {}),
                })),
              },
            }
          : {}),
      },
      handingBack,
    };
  }, [aim, served, seasonal, fewest, most, measures, handingBack]);

  const save = async (andFile: boolean) => {
    setBusy(true);
    setSaid(null);
    const saved = await saveMine(body);
    if (!saved.ok) {
      setSaid({ ok: false, text: saved.error });
      setBusy(false);
      return;
    }
    if (!andFile) {
      adopt(saved.data);
      setSaid({ ok: true, text: i18n._(MY_SEASON_WORDS.saved) });
      setBusy(false);
      return;
    }
    const filed = await fileMine();
    if (filed.ok) {
      adopt(filed.data);
      setSaid({ ok: true, text: i18n._(MY_SEASON_WORDS.filedNow) });
    } else {
      adopt(saved.data);
      setSaid({ ok: false, text: filed.error });
    }
    setBusy(false);
  };

  const season = data?.season ?? null;
  const w = data?.window ?? null;
  const appsBySeat = new Map<string, MinePayload["applications"][number]>();
  for (const a of data?.applications ?? [])
    for (const s of a.seats) if (!appsBySeat.has(s.id)) appsBySeat.set(s.id, a);

  if (state === "loading") {
    return (
      <div className="flex justify-center py-16">
        <BreathingLoader
          label={t({
            message: "Reading your season",
            context: "MySeason, label",
          })}
        />
      </div>
    );
  }
  if (state === "error") {
    return <ReadFailed message={error} onRetry={() => void load()} />;
  }
  if (!season || !data) {
    return (
      <div className={CARD}>
        <h2 className={H2}>{i18n._(MY_SEASON_WORDS.noSeason)}</h2>
        <p className={`${HINT} mt-2`}>{i18n._(MY_SEASON_WORDS.noSeasonLine)}</p>
      </div>
    );
  }

  return (
    <div ref={plan} className="space-y-5">
      <header className={CARD}>
        {/* The season this plan is for, said once here: a window often plans the NEXT season, not the one in the hero. */}
        <p className={EYEBROW}>
          <Trans context="season page">Your plan</Trans>
        </p>
        <h2 className={`${H2} mt-1`}>{season.name}</h2>
        {w && (
          <p className="mt-2 text-muted-foreground">
            {w.state === "open"
              ? i18n._(MY_SEASON_WORDS.open(w.closesOn))
              : w.state === "before"
                ? i18n._(MY_SEASON_WORDS.before(w.opensOn))
                : i18n._(MY_SEASON_WORDS.closed)}
          </p>
        )}
        <p
          className={`mt-2 text-sm font-semibold ${data.filed?.filedOn && !data.changedSinceFiling ? "text-open" : "text-notice"}`}
          role="status"
        >
          {data.filed?.filedOn
            ? i18n._(MY_SEASON_WORDS.filedOn(data.filed.filedOn))
            : i18n._(MY_SEASON_WORDS.notFiled)}
          {data.changedSinceFiling ? ` ${i18n._(MY_SEASON_WORDS.changed)}` : ""}
        </p>
      </header>

      <RoleCarryOn />

      <section aria-labelledby="ms-seats" className={CARD}>
        <p className={EYEBROW}>
          <Trans context="season page">Held this season</Trans>
        </p>
        <h2 id="ms-seats" className={`${H2} mt-1`}>
          {i18n._(MY_SEASON_WORDS.rolesHeading)}
        </h2>
        {data.heldSeats.length === 0 ? (
          <p className="mt-2 text-muted-foreground">
            {i18n._(MY_SEASON_WORDS.noRoles)}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {data.heldSeats.map(seat => {
              const app = appsBySeat.get(seat.id);
              const back = handingBack.includes(seat.id);
              const lit = renew === seat.id;
              return (
                <li
                  key={seat.id}
                  id={`seat-${seat.id}`}
                  className={`scroll-mt-40 rounded-xl border bg-muted p-4 ${lit ? "border-notice ring-2 ring-notice/30" : "border-border"}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold text-foreground">
                      {seat.name}
                      {/* The term warning's ?renew= names this role: a gold chip says so in both modes (the weathered
                          frame in light mode hides the ring). */}
                      {lit && (
                        <span className={CHIP} data-renew-chip="">
                          <Trans context="season page">Renew this role</Trans>
                        </span>
                      )}
                    </p>
                    {seat.termEndsOn && (
                      <p className="text-sm text-muted-foreground">
                        <Trans context="MySeason, p">
                          Term until {civilDayWords(seat.termEndsOn)}
                        </Trans>
                      </p>
                    )}
                  </div>
                  {app ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-sm text-muted-foreground">
                        {seat.heldThrough === app.id
                          ? i18n._(MY_SEASON_WORDS.heldThrough)
                          : i18n._(MY_SEASON_WORDS.carryingOn)}
                        :
                      </span>
                      <ApplicationChip app={app} />
                    </div>
                  ) : (
                    <div
                      className="mt-3 flex flex-wrap gap-2"
                      role="group"
                      aria-label={t({
                        message: `What happens to ${seat.name}`,
                        context: "season page",
                      })}
                    >
                      <Link
                        href={applyHref({
                          seasonId: season.id,
                          renew: seat.id,
                          supersedes: seat.heldThrough,
                        })}
                        className={BTN_PRIMARY}
                      >
                        {i18n._(MY_SEASON_WORDS.carryOn)}
                      </Link>
                      <button
                        type="button"
                        aria-pressed={back}
                        onClick={() =>
                          setHandingBack(list =>
                            list.includes(seat.id) ? list : [...list, seat.id]
                          )
                        }
                        className={`inline-flex min-h-[44px] items-center rounded-lg border px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${back ? "border-notice bg-notice/10 text-notice" : "border-border text-foreground hover:bg-muted"}`}
                      >
                        {i18n._(MY_SEASON_WORDS.handBack)}
                      </button>
                      <button
                        type="button"
                        aria-pressed={!back}
                        onClick={() =>
                          setHandingBack(list =>
                            list.filter(id => id !== seat.id)
                          )
                        }
                        className={`inline-flex min-h-[44px] items-center rounded-lg border px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${!back ? "border-foreground/40 bg-muted text-foreground" : "border-border text-foreground hover:bg-muted"}`}
                      >
                        {i18n._(MY_SEASON_WORDS.notSure)}
                      </button>
                    </div>
                  )}
                  {back && !app && (
                    <p className="mt-2 text-sm text-notice">
                      {i18n._(MY_SEASON_WORDS.handingBackLine)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="ms-apply" className={CARD}>
        <h2 id="ms-apply" className={H2}>
          {i18n._(MY_SEASON_WORDS.applyHeading)}
        </h2>
        {data.mayApply === false ? (
          // A guest is told before the wizard, never at its Review step (red team U5).
          <p className="mt-1 text-muted-foreground">
            {i18n._(MY_SEASON_WORDS.applyMembersOnly)}
          </p>
        ) : (
          <>
            <p className="mt-1 text-muted-foreground">
              {i18n._(MY_SEASON_WORDS.applyLine)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={applyHref({ seasonId: season.id })}
                className={BTN_PRIMARY}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {i18n._(MY_SEASON_WORDS.apply)}
              </Link>
            </div>
          </>
        )}
        {/* "Propose a role" waits for the role-proposal kind (PR7): the wizard has no such kind yet (red team U11). */}
        {data.applications.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-foreground">
              {i18n._(MY_SEASON_WORDS.applicationsHeading)}
            </h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {data.applications.map(a => (
                <li key={a.id}>
                  <ApplicationChip app={a} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section aria-labelledby="ms-part" className={CARD}>
        <h2 id="ms-part" className={H2}>
          {i18n._(MY_SEASON_WORDS.partHeading)}
        </h2>
        <p className="mt-1 text-muted-foreground">{i18n._(MY_SEASON_WORDS.partLine)}</p>
        <div className="mt-4 space-y-5">
          <div>
            <label
              htmlFor="ms-aim"
              className="block text-sm font-semibold text-foreground"
            >
              {i18n._(MY_SEASON_WORDS.aim)}
            </label>
            <p id="ms-aim-help" className="text-sm text-muted-foreground">
              {i18n._(MY_SEASON_WORDS.aimHelp)}
            </p>
            <VoiceArea
              value={aim}
              onValue={setAim}
              talk={{
                label: i18n._(MY_SEASON_WORDS.aim),
                purpose: i18n._(MY_SEASON_WORDS.aimHelp),
              }}
            >
              <textarea
                id="ms-aim"
                aria-describedby="ms-aim-help"
                rows={4}
                maxLength={AIM_MAX}
                value={aim}
                onChange={e => setAim(e.target.value)}
                className={`mt-1 ${inputClass}`}
              />
            </VoiceArea>
            <p className="text-right text-xs text-muted-foreground">
              {aim.length} / {AIM_MAX}
            </p>
          </div>

          <ServedGoalsField rows={served} onChange={setServed} />
          <SeasonalGoalsField rows={seasonal} onChange={setSeasonal} />

          <fieldset
            aria-describedby={questsSuggested ? "ms-quests-hint" : undefined}
          >
            <legend className="text-sm font-semibold text-foreground">
              {i18n._(MY_SEASON_WORDS.quests)}
            </legend>
            <div className="mt-1 grid max-w-xs grid-cols-2 gap-3">
              <label className="text-sm text-muted-foreground">
                {i18n._(MY_SEASON_WORDS.fewest)}
                <input
                  type="number"
                  min={1}
                  max={12}
                  inputMode="numeric"
                  value={fewest}
                  onChange={e => setFewest(e.target.value)}
                  className={`mt-1 ${questsSuggested ? suggestedInputClass : inputClass}`}
                />
              </label>
              <label className="text-sm text-muted-foreground">
                {i18n._(MY_SEASON_WORDS.most)}
                <input
                  type="number"
                  min={1}
                  max={12}
                  inputMode="numeric"
                  value={most}
                  onChange={e => setMost(e.target.value)}
                  className={`mt-1 ${questsSuggested ? suggestedInputClass : inputClass}`}
                />
              </label>
            </div>
            {questsSuggested && data.suggestions && (
              <div
                id="ms-quests-hint"
                data-testid="quests-suggested"
                className="mt-2 text-sm text-muted-foreground"
              >
                <p>{questHint(data.suggestions.quests)}</p>
                <p className="mt-1 inline-flex items-center rounded-full border border-dashed border-notice bg-notice/10 px-2.5 py-0.5 text-xs font-semibold text-notice">
                  {i18n._(MY_SEASON_WORDS.suggested)}
                </p>
              </div>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {i18n._(MY_SEASON_WORDS.thisMoon)}:{" "}
              <QuestPips
                done={data.questsThisMoon.done}
                min={fewest ? Number(fewest) : null}
                max={most ? Number(most) : null}
              />
            </p>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold text-foreground">
              {i18n._(MY_SEASON_WORDS.measures)}
            </legend>
            <ul className="mt-2 space-y-3">
              {measures.map((m, i) => (
                <li key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <label className="text-sm text-muted-foreground">
                    {i18n._(MY_SEASON_WORDS.measure)}
                    <MicInput
                      type="text"
                      maxLength={120}
                      value={m.measure}
                      onChange={e =>
                        setMeasures(list =>
                          list.map((x, xi) =>
                            xi === i ? { ...x, measure: e.target.value } : x
                          )
                        )
                      }
                      className={`mt-1 ${inputClass}`}
                    />
                  </label>
                  <label className="text-sm text-muted-foreground">
                    {i18n._(MY_SEASON_WORDS.target)}
                    <MicInput
                      type="text"
                      maxLength={120}
                      value={m.target}
                      onChange={e =>
                        setMeasures(list =>
                          list.map((x, xi) =>
                            xi === i ? { ...x, target: e.target.value } : x
                          )
                        )
                      }
                      className={`mt-1 ${inputClass}`}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setMeasures(list => list.filter((_, xi) => xi !== i))
                    }
                    aria-label={i18n._(MY_SEASON_WORDS.removeMeasure)}
                    className="inline-flex min-h-[44px] items-center justify-center self-end rounded-lg px-3 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {measures.length < PLAN_MEASURES_MAX && (
              <button
                type="button"
                onClick={() =>
                  setMeasures(list => [...list, { measure: "", target: "" }])
                }
                className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-notice hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {i18n._(MY_SEASON_WORDS.addMeasure)}
              </button>
            )}
            <RoleMeasures
              suggestions={data.suggestions?.measures ?? []}
              hasSeats={
                data.heldSeats.length > 0 || data.applications.length > 0
              }
              applyLink={
                data.mayApply === false
                  ? null
                  : applyHref({ seasonId: season.id })
              }
              measures={measures}
              onAdd={s =>
                setMeasures(list => {
                  if (
                    list.some(
                      x => measureKey(x.measure) === measureKey(s.measure)
                    )
                  )
                    return list;
                  // The target is the member's to set.
                  const empty = list.findIndex(x => !x.measure.trim());
                  if (empty >= 0)
                    return list.map((x, xi) =>
                      xi === empty ? { ...x, measure: s.measure } : x
                    );
                  return list.length < PLAN_MEASURES_MAX
                    ? [...list, { measure: s.measure, target: "" }]
                    : list;
                })
              }
            />
          </fieldset>
        </div>
      </section>

      {/* On a phone the act stays in thumb reach: one thin strip just above the site's tab bar, File wide and Save
          beside it, so it never covers the field being typed. On a wide screen it is the panel that closes the plan. */}
      <div
        className="z-20 flex items-center gap-2 border-t border-border bg-card p-2 max-sm:sticky max-sm:bottom-[var(--tabbar-h,0px)] max-sm:-mx-4 sm:rounded-2xl sm:border sm:p-6 sm:shadow-sm"
        data-plan-actions=""
      >
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(true)}
          className={`${BTN_PRIMARY} flex-1`}
        >
          {i18n._(MY_SEASON_WORDS.file)}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(false)}
          className={BTN_SECONDARY}
        >
          {i18n._(MY_SEASON_WORDS.save)}
        </button>
      </div>
      {said && (
        <p
          role={said.ok ? "status" : "alert"}
          className={`text-sm font-medium ${said.ok ? "text-open" : "text-destructive"}`}
        >
          {said.text}
        </p>
      )}
    </div>
  );
}
