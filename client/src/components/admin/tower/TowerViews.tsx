/**
 * THE TOWER'S ONE ROW (design/TOWER.md 2.3, 2.9): its own pages first (the desk, Connection), a thin rule, then the
 * rooms, today's tabs, each opening whole as it does now. Drawn by the shell in place of its generic row through its
 * `rowsFor` slot. The pill you are on is gold edged. A room whose module is off is not drawn, because the rooms are
 * the menu's own rows for this person.
 *
 * ONE LINE (PASS-2, 28 Nov): the Tower's own pages first, then "More rooms", which opens today's tabs as a second
 * line under the row. The room that is open stays in view at the end of the first line. The same on a phone.
 * This week, Automatic and Record join the row when their slices land.
 */
import { useId, useState } from "react";
import type { NavItem } from "@/components/admin/adminNavGroups";
import { TOWER_TAB } from "./towerMount";
import { openTowerView, useTowerView, type TowerView } from "./towerView";
import { useTowerWords } from "./towerWords";
import "./tower.css";

const PILL = "inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium";
const pill = (here: boolean) => `${PILL} ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`;

export interface TowerViewsProps {
  /** The Tower's rooms this person's menu shows, in the menu's order. */
  rooms: readonly NavItem[];
  /** The open tab. */
  tab: string | null;
  onOpenTab: (tab: string) => void;
}

export default function TowerViews({ rooms, tab, onOpenTab }: TowerViewsProps) {
  const words = useTowerWords();
  const view = useTowerView();
  const [more, setMore] = useState(false);
  const moreId = useId();
  const onTower = tab === TOWER_TAB;
  const own: Array<{ view: TowerView; label: string }> = [
    { view: "desk", label: words.viewDesk },
    { view: "connection", label: words.viewConnection },
  ];
  const roomPill = (r: NavItem) => {
    const Icon = r.icon;
    const here = r.key === tab;
    return (
      <button key={r.key} type="button" data-admin-tab={r.key} aria-current={here ? "page" : undefined} onClick={() => onOpenTab(r.key)} className={pill(here)}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{r.label}</span>
      </button>
    );
  };
  return (
    <nav aria-label={words.pagesLabel} className="space-y-2" data-tower-views="">
      <div className="flex flex-wrap items-center gap-2">
        {own.map((o) => {
          const here = onTower && view === o.view;
          return (
            <button key={o.view} type="button" data-tower-view={o.view} aria-current={here ? "page" : undefined} onClick={() => openTowerView(o.view, () => onOpenTab(TOWER_TAB))} className={pill(here)}>
              {o.label}
            </button>
          );
        })}
        {rooms.length > 0 && (
          <>
            <span aria-hidden="true" className="tower-rule inline-block h-6 w-px bg-border" />
            {rooms.filter((r) => r.key === tab).map((r) => roomPill(r))}
            <button type="button" aria-expanded={more} aria-controls={moreId} onClick={() => setMore((m) => !m)} className={pill(false)}>
              {words.more}
            </button>
          </>
        )}
      </div>
      {more && (
        <div id={moreId} role="group" aria-label={words.roomsLabel} className="flex flex-wrap gap-2 rounded-xl border border-border bg-card p-3">
          {rooms.map((r) => roomPill(r))}
        </div>
      )}
    </nav>
  );
}
