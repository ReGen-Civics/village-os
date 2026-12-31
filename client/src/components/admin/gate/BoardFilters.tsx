/**
 * THE BOARD'S FILTERS, A REVIEWER'S OWN CHOICE (the lead, 30 Nov 2026: "let's also think of many different filters we can
 * add", and "The platform never filters, ranks or hides anyone on them by itself"). The rule is shared/gateFilters.ts:
 * every filter starts off, each one only hides cards, and the order stays people's votes. The board then says how many
 * cards it shows of how many.
 *
 * ONE FILTER BUTTON (the coordinator, 23 Dec 2026). Four of them stood in rows above the cards (the lead, 30 Nov 2026) and,
 * on a phone, pushed every person off the screen. All of them are behind one press now, beside the two views; the button
 * says how many are on, and while any is, a line under it says what is shown, with one press that clears them all.
 */
import "./gate.css";
import { useId, useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { TrackStage } from "@shared/applicantOnboarding";
import { WAITING_DAYS } from "@shared/gateCards";
import { ARRIVED_CHOICES, EXPERIENCE_BANDS, filtersOn, LOCATION_CHOICES, STEP_CHOICES, WOULD_LIVE_CHOICES, type ArrivedChoice, type ExperienceBand, type GateFilters, type LocationChoice, type WouldLive } from "@shared/gateFilters";

export interface BoardFiltersProps {
  filters: GateFilters;
  setFilter: <K extends keyof GateFilters>(k: K, v: GateFilters[K] | "") => void;
  clear: () => void;
  stageWords: Record<TrackStage, string>;
  circles: readonly string[];
  languages: readonly string[];
  /** The three answers the applicant lane adds; drawn only once any proposal carries them. */
  askedPlace: boolean;
  /** How many cards the filters leave, of how many. */
  shown: number;
  total: number;
  /** The roles anyone proposed for, and the one chosen (null for every role). */
  roles: readonly string[];
  role: string | null;
  setRole: (role: string | null) => void;
  /** The waiting filter (U12): null for every card, or the days a card has waited on this reader. */
  waiting: number | null;
  setWaiting: (days: number | null) => void;
  /** The two views, which the button stands beside. */
  children: ReactNode;
}

export default function BoardFilters({ filters, setFilter, clear, stageWords, circles, languages, askedPlace, shown, total, roles, role, setRole, waiting, setWaiting, children }: BoardFiltersProps) {
  const { t, i18n } = useLingui();
  const [open, setOpen] = useState(false);
  const id = useId();
  const on = filtersOn(filters) + (role !== null ? 1 : 0) + (waiting !== null ? 1 : 0);
  const languageName = (code: string): string => {
    try {
      return new Intl.DisplayNames([i18n.locale || "en"], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const arrivedWords: Record<ArrivedChoice, string> = {
    week: t({ message: "This week", context: "admin gate board filters, arrived" }),
    "older-14": t({ message: "Older than 14 days", context: "admin gate board filters, arrived" }),
    "older-30": t({ message: "Older than 30 days", context: "admin gate board filters, arrived" }),
    "older-60": t({ message: "Older than 60 days", context: "admin gate board filters, arrived" }),
  };
  const locationWords: Record<LocationChoice, string> = {
    nearby: t({ message: "Lives nearby", context: "admin gate board filters, where the applicant lives" }),
    moving: t({ message: "Planning to move nearby", context: "admin gate board filters, where the applicant lives" }),
    not_nearby: t({ message: "Doesn't plan to live nearby", context: "admin gate board filters, where the applicant lives" }),
  };
  const experienceWords: Record<ExperienceBand, string> = {
    "0-2": t({ message: "0 to 2 years", context: "admin gate board filters, years of experience" }),
    "3-5": t({ message: "3 to 5 years", context: "admin gate board filters, years of experience" }),
    "6-10": t({ message: "6 to 10 years", context: "admin gate board filters, years of experience" }),
    "10+": t({ message: "More than 10 years", context: "admin gate board filters, years of experience" }),
  };
  const wouldLiveWords: Record<WouldLive, string> = {
    yes: t({ message: "Yes", context: "admin gate board filters, would live here" }),
    later: t({ message: "Maybe later", context: "admin gate board filters, would live here" }),
    no: t({ message: "No", context: "admin gate board filters, would live here" }),
  };
  const any = t({ message: "Any", context: "admin gate board filters, a filter's off choice" });

  /** One filter: its name over its choices, the first of them "off". */
  const pick = (name: ReactNode, off: string, value: string | number | null | undefined, choose: (v: string) => void, choices: ReadonlyArray<readonly [string | number, string]>, hook: string) => (
    <label className="gate-field">
      <span>{name}</span>
      <select className="gate-input" value={value ?? ""} onChange={(e) => choose(e.target.value)} {...{ [hook]: "" }}>
        <option value="">{off}</option>
        {choices.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
      </select>
    </label>
  );
  const tick = (name: ReactNode, checked: boolean | undefined, choose: (v: true | "") => void, hook: string) => (
    <label className="gate-check">
      <input type="checkbox" checked={!!checked} onChange={(e) => choose(e.target.checked ? true : "")} {...{ [hook]: "" }} />
      <span>{name}</span>
    </label>
  );

  return (
    <div className="gate-filter-block">
      <div className="gate-board-views">
        {children}
        <button type="button" className="gate-retry" aria-expanded={open} aria-controls={id} data-on={on ? "" : undefined} onClick={() => setOpen(!open)} data-gate-filters-toggle="">
          {on ? t({ message: `Filter (${on})`, context: "admin gate board, the one button that opens the filters, while some are on" }) : t({ message: "Filter", context: "admin gate board, the one button that opens the filters" })}
        </button>
      </div>
      <div id={id} className="gate-band" role="group" aria-label={t({ message: "Filters", context: "admin gate board, the row of filter chips" })} hidden={!open} data-gate-filters="">
        <div className="gate-filter-grid">
          {pick(<Trans context="admin gate board, the filter by how long a card has waited on the reader">Waits on me</Trans>, t({ message: "Every card", context: "admin gate board, the waiting filter's all choice" }), waiting, (v) => setWaiting(v ? Number(v) : null), WAITING_DAYS.map((d) => [d, t({ message: `For more than ${d} days`, context: "admin gate board, the waiting filter: cards whose next act is the reader's and whose last step is older than this" })] as const), "data-gate-waiting-filter")}
          {roles.length > 1 ? pick(<Trans context="admin gate board, the filter by role">Role</Trans>, t({ message: "Every role", context: "admin gate board, the filter's all choice" }), role, (v) => setRole(v || null), roles.map((r) => [r, r] as const), "data-gate-filter") : null}
          {pick(<Trans context="admin gate board filters">Step</Trans>, any, filters.step, (v) => setFilter("step", v as TrackStage | ""), STEP_CHOICES.map((x) => [x, stageWords[x]] as const), "data-gate-filter-step")}
          {circles.length > 1 ? pick(<Trans context="admin gate board filters">Circle</Trans>, any, filters.circle, (v) => setFilter("circle", v), circles.map((c) => [c, c] as const), "data-gate-filter-circle") : null}
          {pick(<Trans context="admin gate board filters">Arrived</Trans>, any, filters.arrived, (v) => setFilter("arrived", v as ArrivedChoice | ""), ARRIVED_CHOICES.map((x) => [x, arrivedWords[x]] as const), "data-gate-filter-arrived")}
          {languages.length > 1 ? pick(<Trans context="admin gate board filters">Language</Trans>, any, filters.language, (v) => setFilter("language", v), languages.map((l) => [l, languageName(l)] as const), "data-gate-filter-language") : null}
          {pick(<Trans context="admin gate board filters">References</Trans>, any, filters.referencesGiven, (v) => setFilter("referencesGiven", v as "yes" | "no" | ""), [["yes", t({ message: "Given", context: "admin gate board filters, references" })], ["no", t({ message: "Not yet", context: "admin gate board filters, references" })]], "data-gate-filter-references")}
          {pick(<Trans context="admin gate board filters">Conversation</Trans>, any, filters.booked, (v) => setFilter("booked", v as "yes" | "no" | ""), [["yes", t({ message: "Booked", context: "admin gate board filters, a conversation booked" })], ["no", t({ message: "Not booked", context: "admin gate board filters, a conversation booked" })]], "data-gate-filter-booked")}
          {askedPlace ? (
            <>
              {pick(<Trans context="admin gate board filters">Where they live</Trans>, any, filters.location, (v) => setFilter("location", v as LocationChoice | ""), LOCATION_CHOICES.map((x) => [x, locationWords[x]] as const), "data-gate-filter-location")}
              {pick(<Trans context="admin gate board filters">Experience</Trans>, any, filters.experience, (v) => setFilter("experience", v as ExperienceBand | ""), EXPERIENCE_BANDS.map((x) => [x, experienceWords[x]] as const), "data-gate-filter-experience")}
              {pick(<Trans context="admin gate board filters">Would live here</Trans>, any, filters.wouldLive, (v) => setFilter("wouldLive", v as WouldLive | ""), WOULD_LIVE_CHOICES.map((x) => [x, wouldLiveWords[x]] as const), "data-gate-filter-would-live")}
            </>
          ) : null}
          {tick(<Trans context="admin gate board filters">Not yet voted by me</Trans>, filters.notVotedByMe, (v) => setFilter("notVotedByMe", v), "data-gate-filter-not-voted")}
          {tick(<Trans context="admin gate board filters">Has comments</Trans>, filters.hasComments, (v) => setFilter("hasComments", v), "data-gate-filter-comments")}
          {tick(<Trans context="admin gate board filters">Has a voice recording</Trans>, filters.hasVoice, (v) => setFilter("hasVoice", v), "data-gate-filter-voice")}
        </div>
        <p className="gate-card-line">
          <Trans context="admin gate board filters, what a filter does and never does">Each filter only hides cards, and only while you choose it. The order stays people's votes. Nothing here ranks or scores anyone.</Trans>
        </p>
      </div>
      {on ? (
        <p className="gate-note" data-gate-filters-shown={shown}>
          {t({ message: `Showing ${shown} of ${total} cards, by the filters you chose. The order is still people's votes.`, context: "admin gate board, said while the reviewer's filters are on" })}{" "}
          <button type="button" className="gate-retry" onClick={clear} data-gate-filters-clear="">
            <Trans context="admin gate board filters, turn every filter off">Clear the filters</Trans>
          </button>
        </p>
      ) : null}
    </div>
  );
}
