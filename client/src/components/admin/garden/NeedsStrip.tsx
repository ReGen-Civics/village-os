/**
 * "NEEDS YOU": THE STRIP UNDER THE MAP (PASS-2, 28 Nov 2026; the overseer's ruling on building size). One row of three
 * compact cards, the first three things waiting on this person, each a door that opens that exact item: what it is,
 * who waits, and "Open" (the overseer, 28 Nov 2026: the door word is "Open" and nothing more). The title may take two
 * lines; a name and the door's word are never cut, and if they need room the strip grows. The strip's last control is "See everything waiting", which opens the Fire.
 * There is no "Open the next" here: each card is its own door, and "Open the next" belongs to the band (FIRE.md).
 *
 * One row and no more, so the map above keeps the height. On a narrow screen the cards stack under the heading.
 *
 * It takes its words and facts as props and fetches nothing: the shell hands in the items in the Fire's order
 * (lapses soonest, then oldest). A face or initials stand beside every person named (KitFace, from its own file).
 */
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { KitFace } from "@/components/kit/KitPieces";
import { BTN_SECONDARY } from "@/components/journey/look";
import { GARDEN_SPRITE_HEIGHT, GARDEN_SPRITE_WIDTHS, gardenSpriteUrl } from "@shared/gardenArt";
import { Lantern } from "./Place";
import type { GardenPlaceKey } from "./places";
import "./garden.css";

/** One thing waiting on this person, as the shell knows it. */
export interface NeedsItem {
  /** Stable and unique in the list. */
  key: string;
  /** The place it waits at: its painting stands small on the card. */
  place: GardenPlaceKey;
  /** What it is, in a few words ("Proposal: winter work days"). */
  what: string;
  /** Who waits on it. */
  who?: { name: string; src?: string };
  /** Since when, in the shell's words ("Since 21 Nov"). */
  since?: string;
  /** Where the card's door leads. Its word is always "Open"; what it opens is the card's title. */
  door: { href?: string; onOpen?: () => void };
}

export interface NeedsStripProps {
  /** Everything waiting, in the Fire's order. The first three are drawn. */
  items: readonly NeedsItem[];
  /** Where "See everything waiting" leads: the Fire. Left out, the control is not drawn. */
  seeAll?: { href?: string; onOpen?: () => void };
  /** The line when nothing waits, in the shell's words. Left out: "Nothing needs you." */
  quiet?: string;
  className?: string;
}

/** How many cards the strip draws: one row of three. */
export const NEEDS_STRIP_CARDS = 3;

function Card({ item }: { item: NeedsItem }) {
  const { t } = useLingui();
  const width = GARDEN_SPRITE_WIDTHS[item.place].built;
  const inner = (
    <>
      <img className="gd-need-art" src={gardenSpriteUrl(item.place)} alt="" width={width} height={GARDEN_SPRITE_HEIGHT} loading="lazy" decoding="async" draggable={false} />
      <span className="gd-need-what">{item.what}</span>
      <span className="gd-need-who">
        {item.who ? (
          <>
            <KitFace name={item.who.name} src={item.who.src} size={22} />
            <span className="gd-need-name">{item.who.name}</span>
          </>
        ) : null}
        {/* Since when: said with the card, and shown on hover. A compact card has room for what, who and the door. */}
        {item.since ? <span className="sr-only">{item.since}</span> : null}
      </span>
      <span className="gd-need-door">{t({ message: "Open", context: "garden needs strip, a card's door" })}</span>
    </>
  );
  return item.door.href ? (
    <Link href={item.door.href} className="gd-need" data-need={item.key} title={item.since}>
      {inner}
    </Link>
  ) : (
    <button type="button" className="gd-need" data-need={item.key} title={item.since} onClick={item.door.onOpen} disabled={!item.door.onOpen}>
      {inner}
    </button>
  );
}

export default function NeedsStrip({ items, seeAll, quiet, className = "" }: NeedsStripProps) {
  const { t } = useLingui();
  const shown = items.slice(0, NEEDS_STRIP_CARDS);
  const seeAllLabel = t({ message: "See everything waiting", context: "garden needs strip, the door to the Fire" });
  return (
    <section className={`gd-needs ${className}`.trim()} aria-labelledby="gd-needs-heading" data-needs={shown.length}>
      <div className="gd-needs-head">
        <h2 id="gd-needs-heading" className="gd-needs-title font-display">
          <Lantern lit={shown.length > 0} />
          <Trans context="garden needs strip, its heading">Needs you</Trans>
        </h2>
        {seeAll ? (
          seeAll.href ? (
            <Link href={seeAll.href} className={`${BTN_SECONDARY} gd-needs-all`}>
              {seeAllLabel}
            </Link>
          ) : (
            <button type="button" onClick={seeAll.onOpen} disabled={!seeAll.onOpen} className={`${BTN_SECONDARY} gd-needs-all`}>
              {seeAllLabel}
            </button>
          )
        ) : null}
      </div>
      {shown.length > 0 ? (
        <ol className="gd-needs-list">
          {shown.map((item) => (
            <li key={item.key}>
              <Card item={item} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="gd-needs-quiet">{quiet ?? t({ message: "Nothing needs you.", context: "garden needs strip, nothing waits" })}</p>
      )}
    </section>
  );
}
