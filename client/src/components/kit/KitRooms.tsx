/**
 * THE ROOMS ROW AND A PLACE'S SMALL PAINTING (PASS-2, 28 Nov 2026).
 *
 * - KitRooms: one line. The new views come first; the old rooms that have not been redrawn yet fold behind
 *   "More rooms" at the end of the row. The room you are in is marked, even when it is one of the folded ones.
 * - KitPlaceName: a place's own painting, small, beside its name, so a working page still belongs to the map. The
 *   painting is the garden's sprite (shared/gardenArt.ts gardenSpriteUrl).
 *
 * Words and facts as props. Nothing is fetched; the painting is a static file.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, gardenSpriteUrl, type GardenPlaceKey } from "@shared/gardenArt";
import "./kit.css";

export interface KitRoom {
  key: string;
  label: ReactNode;
  /** Where the room is. */
  href: string;
  /** Redrawn in the new look: these come first. The rest fold behind "More rooms". */
  redrawn: boolean;
}

export interface KitRoomsProps {
  /** The row's name, read aloud ("Rooms in the Store"). */
  label: string;
  rooms: KitRoom[];
  /** The room you are in. */
  current: string;
  /** Opens a room; left out, the link goes the browser's way. Return false from a click to let the browser follow it. */
  onOpen?: (room: KitRoom) => void;
  className?: string;
}


export function KitRooms({ label, rooms, current, onOpen, className = "" }: KitRoomsProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrap = useRef<HTMLElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  // Where the folded rooms open: under More rooms, kept inside the row's width.
  const [left, setLeft] = useState(0);
  const first = rooms.filter((r) => r.redrawn);
  const folded = rooms.filter((r) => !r.redrawn);
  const inFolded = folded.some((r) => r.key === current);

  // A press outside, or Escape, closes the folded rooms.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const link = (room: KitRoom) => (
    <a
      key={room.key}
      href={room.href}
      aria-current={room.key === current ? "page" : undefined}
      onClick={
        onOpen
          ? (e) => {
              e.preventDefault();
              setOpen(false);
              onOpen(room);
            }
          : undefined
      }
      className="kit-room"
    >
      {room.label}
    </a>
  );

  return (
    <nav ref={wrap} aria-label={label} data-kit-rooms="" className={`kit-rooms ${className}`}>
      <div className="kit-rooms-line">
        {first.map((room) => link(room))}
        {folded.length ? (
            <button
              type="button"
              ref={more}
              onClick={() => {
                const button = more.current;
                const row = wrap.current;
                if (button && row) {
                  const from = button.getBoundingClientRect().left - row.getBoundingClientRect().left;
                  setLeft(Math.max(0, Math.min(from, row.clientWidth - 192)));
                }
                setOpen((was) => !was);
              }}
              aria-expanded={open}
              aria-controls={menuId}
              data-kit-more-rooms=""
              data-holds-current={inFolded ? "" : undefined}
              className="kit-room"
            >
              {t({ message: "More rooms", context: "shared kit, the rooms row, the rooms not redrawn yet" })}
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
        ) : null}
      </div>
      {/* The folded rooms open under the row, outside its scroll, so they are never clipped. */}
      {open && folded.length ? (
        <div id={menuId} data-kit-more-rooms-list="" className="kit-rooms-folded" style={{ left }}>
          {folded.map((room) => link(room))}
        </div>
      ) : null}
    </nav>
  );
}

export interface KitPlaceNameProps {
  /** Which of the garden's places this is. */
  place: GardenPlaceKey;
  /** The place's name, as the page heads it. */
  name: ReactNode;
  /** A line under the name ("Prices, stock and the shop's door"). */
  line?: ReactNode;
  /** The painting while the place is not set up yet: its scaffolding. */
  scaffolding?: boolean;
  /** The painting's height in pixels (default 56). */
  size?: number;
  /** The heading level (default 1). */
  level?: 1 | 2;
  className?: string;
}

/** A place's name with its own painting small beside it. The painting is a picture of the name, so it is quiet. */
export function KitPlaceName({ place, name, line, scaffolding = false, size = 56, level = 1, className = "" }: KitPlaceNameProps) {
  const widths = GARDEN_SPRITE_WIDTHS[place];
  const width = Math.round(((scaffolding ? widths.scaffold : widths.built) / GARDEN_SPRITE_HEIGHT) * size);
  const Heading = `h${level}` as "h1" | "h2";
  return (
    <div data-kit-place-name={place} className={`kit-place-name ${className}`}>
      <img src={gardenSpriteUrl(place, scaffolding)} alt="" width={width} height={size} decoding="async" style={{ width, height: size }} />
      <div>
        <Heading className={level === 1 ? "kit-h1" : "kit-h2"}>{name}</Heading>
        {line ? <p className="kit-quiet">{line}</p> : null}
      </div>
    </div>
  );
}
