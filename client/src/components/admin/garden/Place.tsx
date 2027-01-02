/**
 * A PLACE AND ITS LANTERN. Each admin area is a place you can see: a painted
 * building on the Grounds, or a compact row on the Desk. Same component, one
 * `lens` prop.
 *
 * The lantern is lit when something waits there and dark when it is quiet.
 * A lit lantern says "Needs you", never a number (Rye's two-state lantern
 * ruling, 28 Nov 2026): how many wait is said in the strip and inside the
 * place, never on the map.
 * A part of the village that is not built yet stands under scaffolding.
 *
 * It is a link (`href`) or a button (`onOpen`), and its accessible name says
 * the whole of it: "The Hall, needs you".
 *
 * A REAL LANTERN IS NEVER MISTAKEN FOR A PAINTED ONE (the grounds behind the
 * places carry small painted lanterns, the founder, 28 Nov 2026: "We can keep
 * the lanterns"). Three things hold that, each with a test:
 *
 *   1. The real lantern lives on the place's own label: inside the plaque,
 *      with the name. It is never drawn on the land or on the building.
 *   2. It has exactly two states, lit and dark. A place under scaffolding has
 *      no lantern at all.
 *   3. Its state is said in words: lit is in the place's name ("needs you"),
 *      dark is in its description ("Nothing waiting."). A screen reader never
 *      has to see the light. Where the shell cannot read what waits
 *      (`lantern: "unknown"`) the lantern stays dark and the description says
 *      so ("What waits here is not known right now."), so a failed read never
 *      passes for a quiet place.
 *
 * A PLACE CLOSED TO YOU (Rye, 28 Nov 2026: the garden opens for people who
 * hold some powers, and a place they hold no power in is closed to them, "not
 * a silhouette, I still want every user to benefit from the beautiful village
 * look"). `closed` keeps the whole painting and dims it: its windows go dark
 * and its colour goes dull, and its plaque says "Closed to you" beside a small
 * drawn latch, on a dashed edge. So it reads as closed in grey-scale too, by
 * its light, its words, its mark and its edge, never by hue alone. It never
 * shows a lantern, and it is no link and no button: it goes nowhere.
 *
 * WHO HOLDS IT (`holders`; Rye, 28 Nov 2026: "name the roles (and the people
 * in parentheses next to the role name) over every building when we hover over
 * it or click on it in mobile so we can 1. see who's holding things but also
 * 2. see what gaps there"). One line on EVERY place, open or closed, naming
 * each role with its people in brackets, "Held by Treasurer (Rick).", or,
 * where only the founders or stewards hold it by default, the gap: "Held by
 * default: Steward (Rye). Nobody holds this place by name yet." The shell
 * hands in the roles and the people; the frame only says them.
 *
 * HOW THE LINE IS REACHED. On the map it is a plate standing on the place's own
 * plaque, over its painting, on hover and on keyboard focus: it covers no other
 * place, and it lets a press through, so the building still opens. Where the
 * places are rows (a phone, the Desk) there is room, so it is always there to
 * read and no tap is spent on it: a tap on an open place still opens it. A
 * closed place is focusable as a plain item (a group, in the tab order, never
 * a door), so a person on a keyboard sees its line too, and on the map a tap
 * shows it. The same line is part of the place's description, so a screen
 * reader hears it after the name with no extra step. Escape hides it again.
 *
 * `onAsk` adds a real button, "Ask to hold this", on a closed place only.
 *
 * THE QUICK ROW (the coordinator, for Rye, 28 Nov 2026: no task takes more
 * steps than on the old rail). Given `rooms`, an open place on the Grounds'
 * map shows its rooms as a row of links under its plaque, on hover and
 * on keyboard focus, so any room is one press from the map. Tab reaches the
 * place; the arrow keys walk its rooms (Home and End too); Enter opens one;
 * Escape puts focus back on the place and folds the row. A screen reader
 * hears the place, then "Rooms in <place>" as a list. Where the places are
 * rows (a phone) no row is drawn: a tap on the place, then a room, is the
 * old shell's two presses. A closed place never shows one.
 *
 * ONE LINE, ALWAYS (the coordinator, 28 Nov 2026: four rooms wrapped to two
 * lines and the second covered a neighbour). The row is as wide as its place
 * and never wraps: when the rooms do not fit, it shows the first few and a
 * last "More", which opens the place itself, where every room is. The fit is
 * measured in the browser as the row opens.
 */
import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, gardenSpriteUrl } from "@shared/gardenArt";
import type { GardenLens } from "./lens";
import { usePlaceNames } from "./placeNames";
import { GARDEN_PLACES, type GardenPlaceKey } from "./places";
import { useGardenWords } from "./speaking";
import "./gardenScope.css";
import "./garden.css";

/** The letters a plaque on the wide map holds on one line at the full size (garden.css, its 13rem): "The Sun Watchtower" is 18. */
export const ONE_LINE_LETTERS = 19;

/** Who holds a place, as the shell knows it. Every word here is the shell's: the frame never invents a name. */
export interface GardenHolders {
  /** Each role that holds the place, with the people seated in it. A role with nobody in it is said alone. `byDefault`: a founding role that looks after what no role holds by name yet. */
  roles: ReadonlyArray<{ role: string; people: readonly string[]; byDefault?: boolean }>;
  /** True where the place is held only by default (the founders or the stewards), and nobody holds it by name yet. */
  byDefaultOnly: boolean;
}

/** The drawn latch beside "Closed to you": the closed place's mark where an open one has its lantern. */
function Latch() {
  return (
    <svg className="gd-latch" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
      <path d="M3.75 5.5V4a2.25 2.25 0 0 1 4.5 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="2.25" y="5.25" width="7.5" height="5.5" rx="1.25" fill="currentColor" />
    </svg>
  );
}

export interface LanternProps {
  /** Lit: something waits here. Dark: it is quiet. */
  lit: boolean;
  /** Words for a lantern that stands alone (a legend). Without them it is decoration beside words that already say it. */
  label?: string;
  className?: string;
}

export function Lantern({ lit, label, className = "" }: LanternProps) {
  return <span className={`gd-lantern ${className}`.trim()} data-lit={lit ? "true" : "false"} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />;
}

/** The lantern's state as the shell reads it (shared/gardenLanterns.ts `lanternOf`): the same three words. */
export type PlaceLantern = "lit" | "dark" | "unknown";

export interface PlaceProps {
  /** Which of the ten places. */
  place: GardenPlaceKey;
  /** The name to show. Left out, it is the person's own name for the place, then the village's, then the platform's. */
  name?: string;
  /** "grounds": the painted building over its plaque. "desk": a compact row. */
  lens?: GardenLens;
  /** The lantern, as the shell reads it. Given, it wins over `waiting`. */
  lantern?: PlaceLantern;
  /** How many things wait here, where the shell has no `lantern`: above zero lights it. The number is never drawn. */
  waiting?: number;
  /** One line in the caller's own words. Left out, the place says what it holds. */
  note?: string;
  /** Not built yet: the building under scaffolding, and no lantern. */
  scaffolding?: boolean;
  /** Where the place leads. Given, the place is a link. */
  href?: string;
  /** What opening the place does. Given without `href`, the place is a button. */
  onOpen?: () => void;
  /** The place the person is in now. */
  current?: boolean;
  /** Closed to this person: the painting stays, dimmed, with no lantern, and it is no link and no button. `href`, `onOpen` and `waiting` are then not used. */
  closed?: boolean;
  /** Who holds the place: one line, over the painting on hover and on focus, and always there where the places are rows. Left out (not read, or not this person's to read), nothing is said. */
  holders?: GardenHolders;
  /** Given on a closed place, it carries a real button, "Ask to hold this". Not drawn on an open place. */
  onAsk?: () => void;
  /** The rooms inside the place, for its quick row on the Grounds' map: on hover and on keyboard focus, each room one press away. Not drawn on a closed place, on the Desk, or where the places are rows. */
  rooms?: ReadonlyArray<GardenRoom>;
  className?: string;
}

/** One room inside a place, as the shell passes it (`rowsFor(place)`). A link with `href`, otherwise a button with `onOpen`. */
export interface GardenRoom {
  /** Stable and unique within the place. */
  key: string;
  /** The room's name, in the shell's words. */
  label: string;
  href?: string;
  onOpen?: () => void;
}

export default function Place({ place, name, lens = "grounds", lantern, waiting = 0, note, scaffolding = false, href, onOpen, current = false, closed = false, holders, onAsk, rooms, className = "" }: PlaceProps) {
  const { t, i18n } = useLingui();
  const names = usePlaceNames();
  const words = useGardenWords();
  const detailId = useId();
  const lanternId = useId();
  const heldId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [missingArt, setMissingArt] = useState<string | null>(null);
  // What shows the holders line on a closed place: a pointer over it, focus inside it, or a tap. Escape hides it.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // THE QUICK ROW'S FIT: how many rooms stand on its one line. All of them until the browser says the line overflows.
  const roomCount = rooms?.length ?? 0;
  const [fit, setFit] = useState(roomCount);
  const [fitFor, setFitFor] = useState(roomCount);
  if (fitFor !== roomCount) {
    setFitFor(roomCount);
    setFit(roomCount);
  }
  const rowsOpen = !closed && lens === "grounds" && roomCount > 0 && !dismissed && (hovered || focused);
  useLayoutEffect(() => {
    if (!rowsOpen) {
      // Closed again: the next opening measures afresh, at whatever width the place has then.
      if (fit !== roomCount) setFit(roomCount);
      return;
    }
    const list = wrapRef.current?.querySelector<HTMLElement>(":scope > .gd-rooms");
    if (!list || list.clientWidth === 0) return;
    if (list.scrollWidth > list.clientWidth + 1 && fit > 0) setFit((n) => Math.max(0, n - 1));
  }, [rowsOpen, fit, roomCount]);

  if (closed) {
    const shownName = name ?? names.nameOf(place);
    const held = holders ? words.holders(holders) : "";
    // Shown with it, the way to ask: so a place with nobody to name still opens to the button.
    const open = (held !== "" || !!onAsk) && !dismissed && (hovered || focused || tapped);
    const src = gardenSpriteUrl(place, scaffolding);
    const width = GARDEN_SPRITE_WIDTHS[place][scaffolding ? "scaffold" : "built"];
    const onAskButton = (e: MouseEvent) => e.target instanceof Element && e.target.closest(".gd-ask") !== null;
    return (
      <div
        role="group"
        tabIndex={0}
        className={`gd-place gd-closed ${className}`.trim()}
        data-place={place}
        data-lens={lens}
        data-lit="false"
        data-closed="true"
        data-scaffolding={scaffolding ? "true" : "false"}
        data-open={open ? "true" : "false"}
        aria-label={t({ message: `${shownName}, closed to you`, context: "garden place closed to this person, its name read aloud" })}
        aria-describedby={held ? heldId : undefined}
        aria-current={current ? ("page" as const) : undefined}
        onMouseEnter={() => {
          setHovered(true);
          setDismissed(false);
        }}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => {
          setFocused(true);
          setDismissed(false);
        }}
        onBlur={(e: FocusEvent<HTMLDivElement>) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setFocused(false);
        }}
        onClick={(e: MouseEvent) => {
          if (onAskButton(e)) return;
          setDismissed(false);
          setTapped((was) => !was);
        }}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setTapped(false);
            setDismissed(true);
          }
        }}
      >
        {missingArt === src ? null : (
          <img className="gd-sprite" src={src} alt="" width={width} height={GARDEN_SPRITE_HEIGHT} loading="lazy" decoding="async" draggable={false} onError={() => setMissingArt(src)} />
        )}
        <span className="gd-plaque">
          <span className="gd-place-name font-display text-base" data-long={shownName.length > ONE_LINE_LETTERS ? "" : undefined}>{shownName}</span>
          <span className="gd-place-line text-xs">
            <Latch />
            <span>{words.closed}</span>
          </span>
          {/* On the map it is out of sight until the place is hovered, focused or tapped, and still the group's description. */}
          {held ? (
            <span id={heldId} className="gd-held text-xs">
              {held}
            </span>
          ) : null}
        </span>
        {onAsk ? (
          <button type="button" className="gd-ask inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-semibold" onClick={onAsk}>
            {words.askToHold}
          </button>
        ) : null}
      </div>
    );
  }

  const held = holders ? words.holders(holders) : "";
  const shown = name ?? names.nameOf(place);
  const state: PlaceLantern = lantern ?? (Number.isFinite(waiting) && Math.floor(waiting) > 0 ? "lit" : "dark");
  const lit = !scaffolding && state === "lit";
  const unknown = !scaffolding && state === "unknown";
  const detail = note ?? i18n._(GARDEN_PLACES[place].holds);
  const label = scaffolding
    ? t({ message: `${shown}, not built yet`, context: "garden place, its name read aloud" })
    : lit
      ? t({ message: `${shown}, needs you`, context: "garden place with something waiting, its name read aloud" })
      : shown;

  // A lantern that is there and not lit. Lit is already in the name ("needs you"); dark and unknown are said in the description.
  const dark = !scaffolding && !lit;

  // ON THE MAP THE PLAQUE SAYS ONE SHORT WORD (the overseer, 28 Nov 2026: nothing on a plaque is ever cut with dots).
  // A dark place shows its plaque word ("Words", "Money"); what it holds in full, or the shell's own line, is its
  // description, heard and never cut. The Desk has room for the whole line, and shows it.
  const onMap = lens === "grounds";
  const plaqueWord = i18n._(GARDEN_PLACES[place].short);
  // The second line is the detail when the first is taken by "Needs you" or the scaffolding: on the Desk only.
  const firstIsDetail = dark && !onMap;
  const showSecond = !dark && !onMap;

  const src = gardenSpriteUrl(place, scaffolding);
  const width = GARDEN_SPRITE_WIDTHS[place][scaffolding ? "scaffold" : "built"];

  const inner = (
    <>
      {missingArt === src ? null : (
        <img className="gd-sprite" src={src} alt="" width={width} height={GARDEN_SPRITE_HEIGHT} loading="lazy" decoding="async" draggable={false} onError={() => setMissingArt(src)} />
      )}
      <span className="gd-plaque">
        <span className="gd-place-name font-display text-base" data-long={shown.length > ONE_LINE_LETTERS ? "" : undefined}>{shown}</span>
        <span className="gd-place-line text-xs">
          {scaffolding ? null : <Lantern lit={lit} />}
          {scaffolding ? (
            <span className="gd-place-text">
              <Trans context="garden place">Not built yet</Trans>
            </span>
          ) : lit ? (
            <span className="gd-place-text">
              <Trans context="garden place, its lantern is lit">Needs you</Trans>
            </span>
          ) : onMap ? (
            <span className="gd-place-text" aria-hidden="true">
              {plaqueWord}
            </span>
          ) : (
            <span id={detailId} className="gd-place-text">
              {detail}
            </span>
          )}
        </span>
        {showSecond ? (
          <span id={detailId} className="block text-xs text-muted-foreground">
            {detail}
          </span>
        ) : firstIsDetail ? null : (
          // The plaque on the Grounds has room for one short line. What the place holds, in full, is still said: a screen
          // reader hears it as the place's description.
          <span id={detailId} className="sr-only">
            {detail}
          </span>
        )}
        {dark ? (
          // Hidden from sight and from the reading order, and still what the description points at: a dark lantern, in words.
          <span id={lanternId} hidden>
            {unknown ? (
              <Trans context="garden place, what waits there could not be read">What waits here is not known right now.</Trans>
            ) : (
              <Trans context="garden place, its lantern is dark">Nothing waiting.</Trans>
            )}
          </span>
        ) : null}
        {held ? (
          <span id={heldId} className="gd-held text-xs">
            {held}
          </span>
        ) : null}
      </span>
    </>
  );

  const shared = {
    className: `gd-place ${className}`.trim(),
    "data-place": place,
    "data-lens": lens,
    "data-lit": lit ? "true" : "false",
    "data-lantern": scaffolding ? undefined : state,
    "data-scaffolding": scaffolding ? "true" : "false",
    "aria-label": label,
    "aria-describedby": [detailId, dark ? lanternId : "", held ? heldId : ""].filter(Boolean).join(" "),
    "aria-current": current ? ("page" as const) : undefined,
  };

  const door = href ? (
    <Link href={href} {...shared}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} disabled={!onOpen} {...shared}>
      {inner}
    </button>
  );

  // THE QUICK ROW: only on the Grounds, only where the shell passes rooms. A closed place never reaches here.
  const quick = lens === "grounds" && rooms && rooms.length > 0 ? rooms : null;
  if (!quick) return door;

  const showRooms = rowsOpen;
  const roomsShown = quick.slice(0, fit);
  const more = roomsShown.length < quick.length;
  const doorOf = () => wrapRef.current?.querySelector<HTMLElement>(":scope > .gd-place") ?? null;
  const roomsOf = () => Array.from(wrapRef.current?.querySelectorAll<HTMLElement>(":scope > .gd-rooms .gd-room") ?? []);
  /** Move focus, and say whether it moved: where the row is not drawn (a phone), a room cannot take focus and the key does nothing. */
  const moveTo = (el: HTMLElement | null | undefined) => {
    if (!el) return false;
    el.focus();
    return document.activeElement === el;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = roomsOf();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const onDoor = document.activeElement === doorOf();
    if (!onDoor && at < 0) return;
    if (e.key === "Escape") {
      if (!showRooms) return;
      e.stopPropagation();
      setDismissed(true);
      if (!onDoor) doorOf()?.focus();
      return;
    }
    const forward = e.key === "ArrowRight" || e.key === "ArrowDown";
    const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
    let target: HTMLElement | null | undefined;
    if (e.key === "Home") target = items[0];
    else if (e.key === "End") target = items[items.length - 1];
    else if (forward) target = onDoor ? items[0] : items[(at + 1) % items.length];
    else if (back) target = onDoor ? items[items.length - 1] : at === 0 ? doorOf() : items[at - 1];
    else return;
    if (target) setDismissed(false);
    if (moveTo(target)) e.preventDefault();
  };

  return (
    <div
      ref={wrapRef}
      className="gd-place-wrap"
      data-rooms-open={showRooms ? "true" : "false"}
      data-dismissed={dismissed ? "true" : undefined}
      onMouseEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e: FocusEvent<HTMLDivElement>) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        setFocused(false);
        setDismissed(false);
      }}
      onKeyDown={onKeyDown}
    >
      {door}
      {/* After the place in reading order: a screen reader hears the place, then its rooms as a list. Each room is out of the
          tab order (Tab goes on to the next place); the arrow keys walk the row. */}
      <ul className="gd-rooms" aria-label={words.rooms(shown)}>
        {roomsShown.map((room) => (
          <li key={room.key}>
            {room.href ? (
              <Link href={room.href} className="gd-room" tabIndex={-1}>
                {room.label}
              </Link>
            ) : (
              <button type="button" className="gd-room" tabIndex={-1} onClick={room.onOpen} disabled={!room.onOpen}>
                {room.label}
              </button>
            )}
          </li>
        ))}
        {more ? (
          // The rooms that did not fit are inside the place: "More" is the place's own door.
          <li key="gd-more" data-room-more="">
            {href ? (
              <Link href={href} className="gd-room" tabIndex={-1} aria-label={words.moreRooms(shown)}>
                {words.more}
              </Link>
            ) : (
              <button type="button" className="gd-room" tabIndex={-1} onClick={onOpen} disabled={!onOpen} aria-label={words.moreRooms(shown)}>
                {words.more}
              </button>
            )}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
