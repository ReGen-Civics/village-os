/**
 * THE BOARD'S FILTERS, A REVIEWER'S OWN CHOICE (the lead, 30 Nov 2026: "let's also think of many different filters we can
 * add", and "The platform never filters, ranks or hides anyone on them by itself"). The rule is shared/gateFilters.ts:
 * every filter starts off, each one only hides cards, and the order stays people's votes. The board then says how many
 * cards it shows of how many.
 *
 * THE CHIP ROW (the lead, 30 Nov 2026, item 5): the four most used, Waits on me, Location, Role and Step, stand in a row
 * above the cards; everything else is behind "More filters", folded until the reviewer opens it.
 */
import "./gate.css";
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
  /** How many cards the filters leave, of how many; null while none is on. */
  shown: number | null;
  total: number;
  /** The role chip: the roles anyone proposed for, and the one chosen (null for every role). */
  roles: readonly string[];
  role: string | null;
  setRole: (role: string | null) => void;
  /** The waiting chip (U12): null for every card, or the days a card has waited on this reader. */
  waiting: number | null;
  setWaiting: (days: number | null) => void;
}

export default function BoardFilters({ filters, setFilter, clear, stageWords, circles, languages, askedPlace, shown, total, roles, role, setRole, waiting, setWaiting }: BoardFiltersProps) {
  const { t, i18n } = useLingui();
  const on = filtersOn(filters);
  // How many of the folded filters are on: the chips show their own.
  const more = on - (filters.step ? 1 : 0) - (filters.location ? 1 : 0);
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

  return (
    <div className="gate-filter-block">
      <div className="gate-chips" role="group" aria-label={t({ message: "Filters", context: "admin gate board, the row of filter chips" })} data-gate-chips="">
        <label className="gate-filter gate-chip" data-on={waiting !== null ? "" : undefined}>
          <span><Trans context="admin gate board, the filter by how long a card has waited on the reader">Waits on me</Trans></span>
          <select value={waiting ?? ""} onChange={(e) => setWaiting(e.target.value ? Number(e.target.value) : null)} data-gate-waiting-filter="">
            <option value="">{t({ message: "Every card", context: "admin gate board, the waiting filter's all choice" })}</option>
            {WAITING_DAYS.map((d) => (
              <option key={d} value={d}>{t({ message: `For more than ${d} days`, context: "admin gate board, the waiting filter: cards whose next act is the reader's and whose last step is older than this" })}</option>
            ))}
          </select>
        </label>
        {askedPlace ? (
          <label className="gate-filter gate-chip" data-on={filters.location ? "" : undefined}>
            <span><Trans context="admin gate board filters">Where they live</Trans></span>
            <select value={filters.location ?? ""} onChange={(e) => setFilter("location", e.target.value as LocationChoice | "")} data-gate-filter-location="">
              <option value="">{any}</option>
              {LOCATION_CHOICES.map((l) => <option key={l} value={l}>{locationWords[l]}</option>)}
            </select>
          </label>
        ) : null}
        {roles.length > 1 ? (
          <label className="gate-filter gate-chip" data-on={role !== null ? "" : undefined}>
            <span><Trans context="admin gate board, the filter by role">Role</Trans></span>
            <select value={role ?? ""} onChange={(e) => setRole(e.target.value || null)} data-gate-filter="">
              <option value="">{t({ message: "Every role", context: "admin gate board, the filter's all choice" })}</option>
              {roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        ) : null}
        <label className="gate-filter gate-chip" data-on={filters.step ? "" : undefined}>
          <span><Trans context="admin gate board filters">Step</Trans></span>
          <select value={filters.step ?? ""} onChange={(e) => setFilter("step", e.target.value as TrackStage | "")} data-gate-filter-step="">
            <option value="">{any}</option>
            {STEP_CHOICES.map((s) => <option key={s} value={s}>{stageWords[s]}</option>)}
          </select>
        </label>
      </div>
      <details className="gate-filters" data-gate-filters="">
        <summary className="gate-open">
          {more > 0 ? t({ message: `More filters (${more} on)`, context: "admin gate board, the folded filters' summary while some are on" }) : t({ message: "More filters", context: "admin gate board, the folded filters' summary" })}
        </summary>
        <p className="gate-small">
          <Trans context="admin gate board filters, what a filter does and never does">Each filter only hides cards, and only while you choose it. The order stays people's votes. Nothing here ranks or scores anyone.</Trans>
        </p>
        <div className="gate-filter-grid">
          {circles.length > 1 ? (
            <label className="gate-filter">
              <span><Trans context="admin gate board filters">Circle</Trans></span>
              <select value={filters.circle ?? ""} onChange={(e) => setFilter("circle", e.target.value)} data-gate-filter-circle="">
                <option value="">{any}</option>
                {circles.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          ) : null}
          <label className="gate-filter">
            <span><Trans context="admin gate board filters">Arrived</Trans></span>
            <select value={filters.arrived ?? ""} onChange={(e) => setFilter("arrived", e.target.value as ArrivedChoice | "")} data-gate-filter-arrived="">
              <option value="">{any}</option>
              {ARRIVED_CHOICES.map((a) => <option key={a} value={a}>{arrivedWords[a]}</option>)}
            </select>
          </label>
          {languages.length > 1 ? (
            <label className="gate-filter">
              <span><Trans context="admin gate board filters">Language</Trans></span>
              <select value={filters.language ?? ""} onChange={(e) => setFilter("language", e.target.value)} data-gate-filter-language="">
                <option value="">{any}</option>
                {languages.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
              </select>
            </label>
          ) : null}
          <label className="gate-filter">
            <span><Trans context="admin gate board filters">References</Trans></span>
            <select value={filters.referencesGiven ?? ""} onChange={(e) => setFilter("referencesGiven", e.target.value as "yes" | "no" | "")} data-gate-filter-references="">
              <option value="">{any}</option>
              <option value="yes">{t({ message: "Given", context: "admin gate board filters, references" })}</option>
              <option value="no">{t({ message: "Not yet", context: "admin gate board filters, references" })}</option>
            </select>
          </label>
          <label className="gate-filter">
            <span><Trans context="admin gate board filters">Conversation</Trans></span>
            <select value={filters.booked ?? ""} onChange={(e) => setFilter("booked", e.target.value as "yes" | "no" | "")} data-gate-filter-booked="">
              <option value="">{any}</option>
              <option value="yes">{t({ message: "Booked", context: "admin gate board filters, a conversation booked" })}</option>
              <option value="no">{t({ message: "Not booked", context: "admin gate board filters, a conversation booked" })}</option>
            </select>
          </label>
          {askedPlace ? (
            <>
              <label className="gate-filter">
                <span><Trans context="admin gate board filters">Experience</Trans></span>
                <select value={filters.experience ?? ""} onChange={(e) => setFilter("experience", e.target.value as ExperienceBand | "")} data-gate-filter-experience="">
                  <option value="">{any}</option>
                  {EXPERIENCE_BANDS.map((b) => <option key={b} value={b}>{experienceWords[b]}</option>)}
                </select>
              </label>
              <label className="gate-filter">
                <span><Trans context="admin gate board filters">Would live here</Trans></span>
                <select value={filters.wouldLive ?? ""} onChange={(e) => setFilter("wouldLive", e.target.value as WouldLive | "")} data-gate-filter-would-live="">
                  <option value="">{any}</option>
                  {WOULD_LIVE_CHOICES.map((w) => <option key={w} value={w}>{wouldLiveWords[w]}</option>)}
                </select>
              </label>
            </>
          ) : null}
          <label className="gate-filter gate-filter-tick">
            <input type="checkbox" checked={!!filters.notVotedByMe} onChange={(e) => setFilter("notVotedByMe", e.target.checked ? true : "")} data-gate-filter-not-voted="" />
            <span><Trans context="admin gate board filters">Not yet voted by me</Trans></span>
          </label>
          <label className="gate-filter gate-filter-tick">
            <input type="checkbox" checked={!!filters.hasComments} onChange={(e) => setFilter("hasComments", e.target.checked ? true : "")} data-gate-filter-comments="" />
            <span><Trans context="admin gate board filters">Has comments</Trans></span>
          </label>
          <label className="gate-filter gate-filter-tick">
            <input type="checkbox" checked={!!filters.hasVoice} onChange={(e) => setFilter("hasVoice", e.target.checked ? true : "")} data-gate-filter-voice="" />
            <span><Trans context="admin gate board filters">Has a voice recording</Trans></span>
          </label>
        </div>
      </details>
      {on ? (
        <p className="gate-small">
          <button type="button" className="gate-retry" onClick={clear} data-gate-filters-clear="">
            <Trans context="admin gate board filters, turn every filter off">Clear the filters</Trans>
          </button>
        </p>
      ) : null}
      {shown !== null ? (
        <p className="gate-note" data-gate-filters-shown={shown}>
          {t({ message: `Showing ${shown} of ${total} cards, by the filters you chose. The order is still people's votes.`, context: "admin gate board, said while the reviewer's filters are on" })}
        </p>
      ) : null}
    </div>
  );
}
