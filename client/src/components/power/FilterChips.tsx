/**
 * Filters as chips (0083, spec 7): open seats, my seats, expiring soon, one
 * circle, one person. A filter DIMS the rest of the map to 20% instead of
 * hiding it, and the crumb bar names what is on. Tapping any avatar applies
 * the person filter; the person chip here is how it reads and clears.
 */
import type { Filters, PowerCircle } from "./types";
import { Trans, useLingui } from "@lingui/react/macro";

function Chip({
  on,
  label,
  onToggle,
}: {
  on: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={`inline-flex min-h-11 items-center text-xs px-3 py-1 rounded-full border transition-colors ${
        on
          ? "bg-notice text-background border-notice"
          : "bg-card text-muted-foreground border-border hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

export default function FilterChips({
  filters,
  onChange,
  circles,
  signedIn,
  personName,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  circles: PowerCircle[];
  signedIn: boolean;
  /** The display name behind the person filter, for the chip's words. */
  personName?: string | null;
}) {
  const { t } = useLingui();
  return (
    <div className="flex items-center gap-1.5 flex-wrap" data-power-filters role="group" aria-label={t({ message: "Filters", context: "FilterChips, aria-label" })}>
      <Chip on={filters.open} label={t({ message: "Open roles", context: "FilterChips, label" })} onToggle={() => onChange({ ...filters, open: !filters.open })} />
      {signedIn && <Chip on={filters.mine} label={t({ message: "My roles", context: "FilterChips, label" })} onToggle={() => onChange({ ...filters, mine: !filters.mine })} />}
      <Chip on={filters.expiring} label={t({ message: "Ending soon", context: "FilterChips, label" })} onToggle={() => onChange({ ...filters, expiring: !filters.expiring })} />
      <label className="text-xs text-muted-foreground flex items-center gap-1">
        <span className="sr-only"><Trans context="FilterChips, span">One circle</Trans></span>
        <select
          value={filters.circle ?? ""}
          onChange={(e) => onChange({ ...filters, circle: e.target.value || null })}
          className={`min-h-11 text-xs border rounded-full px-3 py-1 bg-background max-w-40 ${filters.circle ? "border-notice text-notice font-medium" : "border-border text-foreground"}`}
        >
          <option value=""><Trans context="FilterChips, circle select option">Any circle</Trans></option>
          {circles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {filters.person && (
        <Chip
          on
          label={personName ? t({ message: `Held by ${personName} ×`, context: "filter chip, shows who the roles are held by" }) : t({ message: "Held by one person ×", context: "filter chip, shows the roles held by one person" })}
          onToggle={() => onChange({ ...filters, person: null })}
        />
      )}
    </div>
  );
}
