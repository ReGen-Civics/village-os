/**
 * THE TOWER'S ROW, handed to the garden's shell through its `rowsFor` slot (design/TOWER.md 2.2). Every other place
 * gets null, so the shell draws its generic row for it as before. Admin imports this small file; the row itself is
 * loaded with the Tower's own page, only in the garden.
 */
import { lazy, Suspense, type ReactNode } from "react";
import type { NavGroup } from "@/components/admin/adminNavGroups";
import { towerRoomsIn } from "./towerMount";

const TowerViews = lazy(() => import("./TowerPlace").then((m) => ({ default: m.TowerViews })));

type RowsFor = (place: string, at: { tab: string | null; onOpenTab: (tab: string) => void }) => ReactNode | null;

/** The `rowsFor` the garden is handed: the Tower's own row for the Tower, and nothing for any other place. */
export function towerRowsFor(groups: readonly NavGroup[]): RowsFor {
  return (place, at) =>
    place === "tower" ? (
      <Suspense fallback={null}>
        <TowerViews rooms={towerRoomsIn(groups)} tab={at.tab} onOpenTab={at.onOpenTab} />
      </Suspense>
    ) : null;
}
