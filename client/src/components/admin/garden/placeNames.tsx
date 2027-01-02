/**
 * EACH PERSON MAY RENAME THE PLACES FOR THEMSELVES (Rye, 27 Nov 2026), and
 * their names are kept in their own browser. Nothing here reaches the server.
 *
 * The name shown for a place is the person's own, then the village's (when it
 * has set one), then the platform's from the GARDEN_PLACES table.
 */
import { useEffect, useId, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import { useGardenSettings } from "./Garden";
import { personalKey, recall, remember, subscribe } from "./gardenMemory";
import { GARDEN_PLACES, GARDEN_PLACE_KEYS, PLACE_NAME_MAX, tidyPlaceName, type GardenPlaceKey } from "./places";

export const GARDEN_NAMES_KEY = "garden.placeNames";

type OwnNames = Partial<Record<GardenPlaceKey, string>>;

/** A person's own names, read from what the browser kept. Anything that is not a known place with a real name is dropped. */
export function readOwnPlaceNames(raw: string | null): OwnNames {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out: OwnNames = {};
  for (const key of GARDEN_PLACE_KEYS) {
    const value = (parsed as Record<string, unknown>)[key];
    const name = typeof value === "string" ? tidyPlaceName(value) : "";
    if (name) out[key] = name;
  }
  return out;
}

export interface PlaceNames {
  /** The name to show: the person's own, then the village's, then the platform's. */
  nameOf: (place: GardenPlaceKey) => string;
  /** The name without the person's own: what "use the village's name again" goes back to. */
  villageNameOf: (place: GardenPlaceKey) => string;
  /** Whether this person has their own name for the place. */
  isRenamed: (place: GardenPlaceKey) => boolean;
  /** Keep this person's own name. An empty name, or the village's own, clears it. */
  rename: (place: GardenPlaceKey, name: string) => void;
  /** Use the village's name again. */
  reset: (place: GardenPlaceKey) => void;
}

/** Every place's name for the person looking, and the way to change one. Every caller on the page stays in step. */
export function usePlaceNames(): PlaceNames {
  const { i18n } = useLingui();
  const { personKey, villageNames } = useGardenSettings();
  const key = personalKey(GARDEN_NAMES_KEY, personKey);
  const kept = useSyncExternalStore(
    subscribe,
    () => recall(key),
    () => null,
  );
  const own = useMemo(() => readOwnPlaceNames(kept), [kept]);

  const villageNameOf = (place: GardenPlaceKey) => tidyPlaceName(villageNames?.[place] ?? "") || i18n._(GARDEN_PLACES[place].name);
  const keep = (next: OwnNames) => remember(key, Object.keys(next).length > 0 ? JSON.stringify(next) : null);

  return {
    nameOf: (place) => own[place] ?? villageNameOf(place),
    villageNameOf,
    isRenamed: (place) => own[place] !== undefined,
    rename: (place, name) => {
      const tidy = tidyPlaceName(name);
      const next = { ...readOwnPlaceNames(recall(key)) };
      if (tidy && tidy !== villageNameOf(place)) next[place] = tidy;
      else delete next[place];
      keep(next);
    },
    reset: (place) => {
      const next = { ...readOwnPlaceNames(recall(key)) };
      delete next[place];
      keep(next);
    },
  };
}

export interface RenamePlaceProps {
  /** The place being renamed. */
  place: GardenPlaceKey;
  className?: string;
}

export function RenamePlace({ place, className = "" }: RenamePlaceProps) {
  const names = usePlaceNames();
  const fieldId = useId();
  const hintId = useId();
  const shown = names.nameOf(place);
  const villageName = names.villageNameOf(place);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    names.rename(place, draft);
  };

  return (
    <form onSubmit={save} className={`flex flex-col gap-2 ${className}`.trim()}>
      <label htmlFor={fieldId} className={LABEL}>
        <Trans context="garden, rename a place">Your name for {villageName}</Trans>
      </label>
      <input id={fieldId} type="text" value={draft} maxLength={PLACE_NAME_MAX} autoComplete="off" aria-describedby={hintId} onChange={(e) => setDraft(e.target.value)} className={`${FIELD} min-h-11`} />
      <p id={hintId} className={HINT}>
        <Trans context="garden, rename a place">Only you see this name. It is kept in this browser.</Trans>
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={BTN_PRIMARY}>
          <Trans context="garden, rename a place">Keep this name</Trans>
        </button>
        {names.isRenamed(place) ? (
          <button type="button" onClick={() => names.reset(place)} className={BTN_SECONDARY}>
            <Trans context="garden, rename a place">Use the village's name again</Trans>
          </button>
        ) : null}
      </div>
    </form>
  );
}

/**
 * A PERSON'S OWN NAMES FOR THE BUILDINGS (Rye, 27 Nov 2026: "allowed to be editable for each user to create their own
 * names that are saved in their own browser"). One fold, which the garden puts in the You menu (AdminGardenShell.tsx), so it
 * is in the same spot on a phone and on a computer and in every place: pick a building, give it a name, keep it.
 *
 * THE BUILDING'S REAL NAME IS NEVER LOST. The list here names every building as the village does, with the person's own
 * name after it; the place itself says it under its own title; and Find answers to both. `here` is the place the person is
 * in, which the list starts on.
 */
export function BuildingNames({ here }: { here: GardenPlaceKey | null }) {
  const { t } = useLingui();
  const names = usePlaceNames();
  const pickId = useId();
  const [place, setPlace] = useState<GardenPlaceKey>(here ?? GARDEN_PLACE_KEYS[0]);
  return (
    <details className="border-t border-border py-1" data-building-names="">
      <summary className="flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-card-foreground hover:bg-muted">
        <Trans context="admin garden, the You menu's fold where a person names the buildings for themselves">Your names for the buildings</Trans>
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3 pt-1">
        <div className="flex flex-col gap-1">
          <label htmlFor={pickId} className={LABEL}><Trans context="admin garden, naming a building: which one">Building</Trans></label>
          <select id={pickId} value={place} onChange={(e) => setPlace(e.target.value as GardenPlaceKey)} className={FIELD}>
            {GARDEN_PLACE_KEYS.map((k) => {
              const real = names.villageNameOf(k);
              const own = names.nameOf(k);
              return <option key={k} value={k}>{names.isRenamed(k) ? t({ message: `${real}: yours is ${own}`, context: "admin garden, naming a building: one the person has named, its real name first" }) : real}</option>;
            })}
          </select>
        </div>
        <RenamePlace key={place} place={place} />
      </div>
    </details>
  );
}
