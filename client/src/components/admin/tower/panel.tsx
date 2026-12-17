/**
 * WHAT THE TOWER HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Tower opens:
 *
 *   View   draws one of the Tower's own pages (place.ts names them): the desk, This week, Connection
 *   Rail   Needs you, on the work's left (design/TOWER.md 2.7)
 *
 * The Tower has no `Dock` of its own: the desk's one main act puts itself in the kit's thumb dock (`useKitDock`).
 * Today `frame.tsx` hands the Rail to the kit's page skeleton itself; when the shell mounts the skeleton, that import
 * goes and the shell reads `Rail` from here.
 */
import { useCallback } from "react";
import { authToken } from "@/lib/gameApi";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import type { OverviewPayload, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import NeedsYou from "./NeedsYou";
import TowerPlace from "./TowerPlace";
import { towerView } from "./place";
import { towerNeeds } from "@shared/towerNeeds";
import { useRead } from "./towerReads";
import { useTowerWords } from "./towerWords";

/** One of the Tower's own pages. */
export function View({ view, token, onOpenTab, onOpenView, params, mayOpen }: PlaceViewProps) {
  return <TowerPlace password={token} view={towerView(view)} params={params} onOpenTab={onOpenTab} onOpenView={onOpenView} connection={mayOpen ? mayOpen("connection") : true} />;
}

export interface RailProps {
  onOpenTab?: (tab: string) => void;
  onOpenView?: (view: string) => void;
  /** Whether this viewer may open Connection. False (a member who runs the mail, not an admin): no door to it. */
  connection?: boolean;
}

/** Open an address inside Admin, through Admin's own back-and-forward handling (it asks first over unsaved edits). */
function openAdminAddress(search: string): void {
  window.history.pushState({}, "", `/admin${search}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** The Tower's rail: Needs you, only what needs a person. It reads as the signed-in person, through the same routes. */
export function Rail({ onOpenTab, onOpenView, connection = true }: RailProps = {}) {
  const words = useTowerWords();
  const token = authToken() ?? "";
  const [settings] = useRead<SettingsPayload>("/admin/comms/settings", token);
  const [overview] = useRead<OverviewPayload>("/admin/comms/overview", token);
  const open = useCallback((tab: string) => (onOpenTab ? onOpenTab(tab) : openAdminAddress(`?tab=${encodeURIComponent(tab)}`)), [onOpenTab]);
  const openConnection = useCallback(() => (onOpenView ? onOpenView("connection") : openAdminAddress("?place=tower&view=connection")), [onOpenView]);
  // Claimed only from what was read: a failed read is "not known"; the Overview answers 404 while comms is off.
  const unknown = settings.phase === "failed" || (overview.phase === "failed" && overview.status !== 404);
  const loading = settings.phase === "loading" || overview.phase === "loading";
  const rows = unknown
    ? null
    : loading
      ? ("loading" as const)
      : towerNeeds(settings.phase === "ready" ? settings.body : null, overview.phase === "ready" ? overview.body : null, Math.floor(Date.now() / 1000));
  return <NeedsYou rows={rows} words={words} onOpenTab={open} onOpenConnection={connection ? openConnection : null} />;
}
