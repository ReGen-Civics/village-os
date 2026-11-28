/**
 * THE TOWER'S ONE ROW (design/TOWER.md, "Settled since the first round": Rooms), drawn by the shell in place of its
 * generic row through its `rowsFor` slot, with the kit's rooms row (KitRooms): the Tower's own pages first, then
 * today's tabs folded behind "More rooms" at the end of the one line. A room whose module is off is not drawn, because
 * the rooms are the menu's own rows for this person.
 *
 * Automatic and Record join the first part of the row when their slices land.
 */
import type { NavItem } from "@/components/admin/adminNavGroups";
import { KitRooms, type KitRoom } from "@/components/kit/KitRooms";
import { TOWER_TAB } from "./towerMount";
import { openTowerView, useTowerView, type TowerView } from "./towerView";
import { useTowerWords } from "./towerWords";

export interface TowerViewsProps {
  /** The Tower's rooms this person's menu shows, in the menu's order. */
  rooms: readonly NavItem[];
  /** The open tab. */
  tab: string | null;
  onOpenTab: (tab: string) => void;
}

const OWN = "own:";

export default function TowerViews({ rooms, tab, onOpenTab }: TowerViewsProps) {
  const words = useTowerWords();
  const view = useTowerView();
  const own: Array<{ view: TowerView; label: string; href: string }> = [
    { view: "desk", label: words.viewDesk, href: `/admin?tab=${TOWER_TAB}` },
    { view: "week", label: words.viewWeek, href: `/admin?tab=${TOWER_TAB}&view=week` },
    { view: "connection", label: words.viewConnection, href: `/admin?tab=${TOWER_TAB}&view=connection` },
  ];
  const row: KitRoom[] = [
    ...own.map((o) => ({ key: `${OWN}${o.view}`, label: o.label, href: o.href, redrawn: true })),
    ...rooms.map((r) => ({ key: r.key, label: r.label, href: `/admin?tab=${encodeURIComponent(r.key)}`, redrawn: false })),
  ];
  const current = tab === TOWER_TAB ? `${OWN}${view}` : (tab ?? "");
  return (
    <KitRooms
      label={words.pagesLabel}
      rooms={row}
      current={current}
      onOpen={(room) => {
        if (room.key.startsWith(OWN)) openTowerView(room.key.slice(OWN.length) as TowerView, () => onOpenTab(TOWER_TAB));
        else onOpenTab(room.key);
      }}
    />
  );
}
