/**
 * THE KIT'S VITAL TILE (the Admin Garden's 6D, D1 and D2; moved out of the Sun Watchtower and made general, so every
 * building's command centre draws the same tile in the same place).
 *
 * The rules it holds, whatever a building hands it:
 *   - EVERY TILE IS A DOOR. The whole tile is a link to the room behind it, already filtered to what it counted. A plain
 *     press opens it in place through `onOpen`; a new tab, a copied address or a middle press stays the browser's own.
 *   - IT SAYS HOW FRESH IT IS. `fresh` is the line under the words ("Read at 14:05").
 *   - WORDS BESIDE ANY GRAPHIC. The value and its line are always written out; a meter beside them is drawn in inline
 *     SVG and hidden from a screen reader, because the words already say it.
 *   - HONEST STATES. "unknown" and "refused" draw a dashed edge, and "unknown" offers Try again under the door (never
 *     inside it). The caller writes the words: "Not known", "Closed to you".
 *   - ON A PHONE, TWO ACROSS (`KitTiles`).
 *
 * It fetches nothing and takes its words as props (lingui at the call site). The look is kit.css's tokens and kitTile.css, so the
 * tile's own rules ship only with a page that draws one. No chart library, no icon, no Tailwind class.
 */
import type { MouseEvent, ReactNode } from "react";
import "./kit.css";
import "./kitTile.css";

export type KitTileState = "loading" | "unknown" | "refused" | "known";

export interface KitTileProps {
  /** A stable name for the tile, for tests and for the page that draws it (`data-vital`). */
  id: string;
  /** What it counts, short ("Money"). */
  name: ReactNode;
  /** The number or the state, written out. */
  value: ReactNode;
  /** One line under the value. */
  line?: ReactNode;
  state: KitTileState;
  /** The room's address, filtered to what the tile counted. */
  href: string;
  /** Open the room in place; left out, the link is the browser's own. */
  onOpen?: (href: string) => void;
  /** Where the door goes, in words ("Open the Store"). */
  where: ReactNode;
  /** How fresh the value is ("Read at 14:05"). Left out while it is still being read. */
  fresh?: ReactNode;
  /** A picture beside the words: a building's small painting, or a mark. Decorative: it carries no words. */
  picture?: ReactNode;
  /** A meter under the value, `value` of `max`, drawn in inline SVG. Its words are the tile's own value and line. */
  meter?: { value: number; max: number };
  /** Try again, for a tile whose read failed: its words and its act. */
  again?: { label: ReactNode; onAgain: () => void };
}

/** The meter's fill, from 0 to 1, for any pair of numbers: an unknown or empty maximum draws nothing filled. PURE. */
export function meterShare(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, value / max));
}

function Meter({ value, max }: { value: number; max: number }) {
  const w = Math.round(meterShare(value, max) * 100);
  return (
    <svg className="kit-tile-meter" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false" data-kit-meter={w}>
      <rect className="kit-tile-meter-track" x="0" y="0" width="100" height="6" rx="3" />
      {w > 0 ? <rect className="kit-tile-meter-fill" x="0" y="0" width={w} height="6" rx="3" /> : null}
    </svg>
  );
}

export function KitTile({ id, name, value, line, state, href, onOpen, where, fresh, picture, meter, again }: KitTileProps) {
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onOpen(href);
  };
  return (
    <li className="kit-tile" data-vital={id} data-state={state}>
      <a className="kit-tile-door" href={href} onClick={open} data-vital-door="">
        {picture ? <span className="kit-tile-picture">{picture}</span> : null}
        <span className="kit-tile-words">
          <span className="kit-tile-name">{name}</span>
          <span className="kit-tile-value" data-vital-value="">
            {value}
          </span>
          {state === "known" && meter ? <Meter value={meter.value} max={meter.max} /> : null}
          {line ? <span className="kit-tile-line">{line}</span> : null}
          {fresh && state !== "loading" ? (
            <span className="kit-tile-fresh" data-vital-fresh="">
              {fresh}
            </span>
          ) : null}
          <span className="kit-tile-where">{where}</span>
        </span>
      </a>
      {state === "unknown" && again ? (
        <button type="button" className="kit-tile-again" onClick={again.onAgain} data-vital-again={id}>
          {again.label}
        </button>
      ) : null}
    </li>
  );
}

/** The tiles' grid: two across on a phone, as many 15rem tiles as fit on a wider screen. A title names the group. */
export function KitTiles({ children, label, id }: { children: ReactNode; label?: ReactNode; id?: string }) {
  return (
    <section className="kit-tiles-group" aria-labelledby={label && id ? id : undefined} data-kit-tiles={id ?? ""}>
      {label ? (
        <h3 className="kit-tiles-label" id={id}>
          {label}
        </h3>
      ) : null}
      <ul className="kit-tiles">{children}</ul>
    </section>
  );
}
