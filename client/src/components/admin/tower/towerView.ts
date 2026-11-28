/**
 * WHICH OF THE TOWER'S OWN PAGES IS OPEN: `?tab=tower&view=<page>`, so a link lands on it and back and forward walk it.
 * The desk is the Tower with no view named. The rooms are today's tabs and are opened by their own keys.
 */
import { useEffect, useState } from "react";

export const TOWER_VIEWS = ["desk", "week", "connection"] as const;
export type TowerView = (typeof TOWER_VIEWS)[number];

/** Said on `window` when the Tower's page changes without a navigation, so every reader answers again at once. */
const VIEW_EVENT = "tower-view";

export function viewFrom(search: string): TowerView {
  const v = new URLSearchParams(search).get("view");
  return (TOWER_VIEWS as readonly string[]).includes(v ?? "") ? (v as TowerView) : "desk";
}

export function useTowerView(): TowerView {
  const [view, setView] = useState<TowerView>(() => viewFrom(window.location.search));
  useEffect(() => {
    const sync = () => setView(viewFrom(window.location.search));
    window.addEventListener("popstate", sync);
    window.addEventListener(VIEW_EVENT, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(VIEW_EVENT, sync);
    };
  }, []);
  return view;
}

/**
 * Open one of the Tower's pages. `openTower` is Admin's own way to open the Tower's tab (it asks first when a page has
 * unsaved edits); the view is then written into the same address.
 */
export function openTowerView(view: TowerView, openTower: () => void): void {
  openTower();
  const p = new URLSearchParams(window.location.search);
  if (p.get("tab") !== "tower") return; // Admin kept the page: a person chose to stay with unsaved edits.
  if (view === "desk") p.delete("view");
  else p.set("view", view);
  const next = `${window.location.pathname}?${p.toString()}`;
  if (next !== `${window.location.pathname}${window.location.search}`) window.history.pushState({}, "", next);
  window.dispatchEvent(new Event(VIEW_EVENT));
}
