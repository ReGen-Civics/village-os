/**
 * TWO LENSES, WITH A TOGGLE (Rye, 27 Nov 2026): the Grounds, where the map is
 * the dashboard, and the Desk, a dense working view. A person's last choice is
 * kept in their own browser; with none, every screen opens on the Grounds. A
 * phone draws them as a list of the painted places (garden.css), so nobody's
 * first sight of the garden is the Desk, which is still being rebuilt.
 */
import { useCallback, useSyncExternalStore } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { useGardenSettings } from "./Garden";
import { personalKey, recall, remember, subscribe } from "./gardenMemory";
import "./garden.css";

export type GardenLens = "grounds" | "desk";

export const GARDEN_LENS_KEY = "garden.lens";

const isLens = (v: unknown): v is GardenLens => v === "grounds" || v === "desk";

/** The lens for a person who has not chosen. */
export const DEFAULT_GARDEN_LENS: GardenLens = "grounds";

export interface GardenLensState {
  lens: GardenLens;
  setLens: (lens: GardenLens) => void;
}

/** The lens this person sees the garden through, and the way to change it. Every caller on the page stays in step. */
export function useGardenLens(): GardenLensState {
  const { personKey } = useGardenSettings();
  const key = personalKey(GARDEN_LENS_KEY, personKey);
  const kept = useSyncExternalStore(
    subscribe,
    () => recall(key),
    () => null,
  );
  const setLens = useCallback((lens: GardenLens) => remember(key, lens), [key]);
  return { lens: isLens(kept) ? kept : DEFAULT_GARDEN_LENS, setLens };
}

export interface LensToggleProps {
  /** The lens showing now. */
  lens: GardenLens;
  /** Called with the lens a person picks. */
  onChange: (lens: GardenLens) => void;
  className?: string;
}

const LENS_BUTTON = "jw-btn inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold";

export function LensToggle({ lens, onChange, className = "" }: LensToggleProps) {
  const { t } = useLingui();
  return (
    // Below the map's width (`lg`, 1024px) the Grounds draw as rows, so the two lenses
    // are the same list and the toggle steps back. The person's choice is kept for when they are on a wide screen.
    <div role="group" aria-label={t({ message: "How you see the garden", context: "garden lens toggle" })} className={`gd-lens hidden w-fit gap-1 rounded-xl p-1 lg:flex ${className}`.trim()}>
      <button type="button" aria-pressed={lens === "grounds"} onClick={() => onChange("grounds")} className={LENS_BUTTON}>
        <Trans context="garden lens">The Grounds</Trans>
      </button>
      <button type="button" aria-pressed={lens === "desk"} onClick={() => onChange("desk")} className={LENS_BUTTON}>
        <Trans context="garden lens">The Desk</Trans>
      </button>
    </div>
  );
}
