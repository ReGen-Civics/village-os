/**
 * THE GROUND BEHIND THE GARDEN (the founder, 28 Nov 2026: "Let users pick
 * forest, valley, or terraced hills and also a beachside").
 *
 * Four painted grounds ship with the platform (shared/gardenArt.ts). Each
 * person picks the one behind their own garden, and the pick is kept in their
 * own browser, the way their lens and their place names are. Nothing here
 * reaches the server, and nobody else's screen changes.
 *
 * A village's own land art comes first where it has some: the Grounds then
 * draw that and no picker, because there is nothing to pick. Forest is the
 * ground for a person who has not picked, and for a kept value that is no
 * ground.
 *
 * ONLY THE PICKED GROUND IS EVER FETCHED. The picker is four names and no
 * pictures, so the other three paintings are never asked for.
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react/macro";
import { GARDEN_GROUND_KEYS, readGardenGround, type GardenGroundKey } from "@shared/gardenArt";
import { useGardenSettings } from "./Garden";
import { personalKey, recall, remember, subscribe } from "./gardenMemory";
import { useGardenWords } from "./speaking";
import "./garden.css";

/** Where a person's pick is kept in their browser. */
export const GARDEN_GROUND_PICK_KEY = "garden.ground";

/** Each ground's name on the picker. Keyed by the union, so a ground added without a name does not compile. */
const GROUND_NAMES: Record<GardenGroundKey, MessageDescriptor> = {
  forest: msg({ message: "Forest", context: "garden ground" }),
  valley: msg({ message: "Valley", context: "garden ground" }),
  hills: msg({ message: "Terraced hills", context: "garden ground" }),
  beach: msg({ message: "Beachside", context: "garden ground" }),
};

export interface GardenGroundState {
  /** The ground behind this person's garden. Forest until they pick. */
  ground: GardenGroundKey;
  setGround: (ground: GardenGroundKey) => void;
}

/** The ground this person picked for their own screen, and the way to change it. Every caller on the page stays in step. */
export function useGardenGround(): GardenGroundState {
  const { personKey } = useGardenSettings();
  const key = personalKey(GARDEN_GROUND_PICK_KEY, personKey);
  const kept = useSyncExternalStore(
    subscribe,
    () => recall(key),
    () => null,
  );
  const setGround = useCallback((ground: GardenGroundKey) => remember(key, ground), [key]);
  return { ground: readGardenGround(kept), setGround };
}

export interface GroundPickerProps {
  /** The ground showing now. */
  ground: GardenGroundKey;
  /** Called with the ground a person picks. */
  onChange: (ground: GardenGroundKey) => void;
  className?: string;
}

const GROUND_BUTTON = "jw-btn inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-semibold";

/**
 * The four grounds by name, with the one showing marked. Its line says what it does and whose screen it changes, in
 * the person's own speaking setting. The Grounds draw it above the land; where the places are rows, or the village
 * has land art of its own, the Grounds leave it out.
 */
export function GroundPicker({ ground, onChange, className = "" }: GroundPickerProps) {
  const { t, i18n } = useLingui();
  const words = useGardenWords();
  const lineId = useId();
  return (
    <div className={`gd-ground-picker ${className}`.trim()}>
      <p id={lineId} className="m-0 text-xs text-muted-foreground">
        {words.groundPicker}
      </p>
      <div role="group" aria-label={t({ message: "The ground behind your garden", context: "garden ground picker" })} aria-describedby={lineId} className="gd-lens flex w-fit max-w-full flex-wrap gap-1 rounded-xl p-1">
        {GARDEN_GROUND_KEYS.map((key) => (
          <button key={key} type="button" aria-pressed={ground === key} onClick={() => onChange(key)} className={GROUND_BUTTON}>
            {i18n._(GROUND_NAMES[key])}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * SCENERY (Rye, 28 Nov 2026: "this can just say 'scenery' as a single small button with a menu opening for choices...
 * Let's focus on what matters here."). The map's one control for the ground behind it: a small button, and a real
 * menu of the four grounds with the chosen one marked. A preference gets the smallest control that works, so the
 * space goes to the places and what needs the reader.
 *
 * The menu: the arrow keys walk it (Home and End too), Enter or Space picks and closes, Escape closes and puts focus
 * back on the button, Tab closes it, and a press outside closes it. Each choice is a `menuitemradio`, so the chosen
 * one is said as checked as well as drawn.
 */
export function SceneryMenu({ ground, onChange, className = "" }: GroundPickerProps) {
  const { t, i18n } = useLingui();
  const words = useGardenWords();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const menuId = useId();
  const lineId = useId();
  const chosen = Math.max(0, GARDEN_GROUND_KEYS.indexOf(ground));
  const label = t({ message: "Scenery", context: "garden ground picker, its one small button" });

  // Open: the active choice takes focus, and a press outside the button and the menu closes it.
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]')[active]?.focus();
  }, [open, active]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const at = e.target;
      if (at instanceof Node && (menu.current?.contains(at) || button.current?.contains(at))) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const openAt = (i: number) => {
    setActive(i);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openAt(chosen);
    }
  };
  const onMenuKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const last = GARDEN_GROUND_KEYS.length - 1;
    if (e.key === "ArrowDown") setActive((i) => (i >= last ? 0 : i + 1));
    else if (e.key === "ArrowUp") setActive((i) => (i <= 0 ? last : i - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div className={`gd-ground-picker gd-scenery ${className}`.trim()}>
      <span id={lineId} className="sr-only">
        {words.groundPicker}
      </span>
      <button
        ref={button}
        type="button"
        className="gd-scenery-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-describedby={lineId}
        onClick={() => (open ? setOpen(false) : openAt(chosen))}
        onKeyDown={onButtonKey}
      >
        {label}
      </button>
      {open ? (
        <ul ref={menu} id={menuId} role="menu" aria-label={label} className="gd-scenery-menu" onKeyDown={onMenuKey}>
          {GARDEN_GROUND_KEYS.map((key, i) => (
            <li key={key} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={ground === key}
                tabIndex={i === active ? 0 : -1}
                className="gd-scenery-item"
                onFocus={() => setActive(i)}
                onClick={() => {
                  onChange(key);
                  close();
                }}
              >
                {i18n._(GROUND_NAMES[key])}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
