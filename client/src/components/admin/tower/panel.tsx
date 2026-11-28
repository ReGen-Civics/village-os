/**
 * WHAT THE TOWER HANDS THE SHELL (RELEASE-1, the hand-over the garden lane proposed): its `Rail`, read lazily by place
 * key. Today `frame.tsx` imports it; when the shell mounts the page skeleton itself, that import is deleted and nothing
 * else changes. So the rail needs nothing handed in: it reads as the person who is signed in, through the same routes
 * the Tower's page reads, and opens a page by Admin's own address, the way the browser's back button does.
 *
 * The Tower has no `Dock` of its own: the desk's one main act puts itself in the kit's thumb dock (`useKitDock`).
 */
import { useCallback } from "react";
import { authToken } from "@/lib/gameApi";
import type { OverviewPayload, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import NeedsYou from "./NeedsYou";
import { towerNeeds } from "./towerNeeds";
import { useRead } from "./towerReads";
import { useTowerWords } from "./towerWords";

/** Open an Admin tab by its address, through Admin's own back-and-forward handling (it asks first over unsaved edits). */
export function openAdminAddress(search: string): void {
  window.history.pushState({}, "", `/admin${search}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** The Tower's rail: Needs you, only what needs a person (design/TOWER.md 2.7). */
export function Rail() {
  const words = useTowerWords();
  const token = authToken() ?? "";
  const [settings] = useRead<SettingsPayload>("/admin/comms/settings", token);
  const [overview] = useRead<OverviewPayload>("/admin/comms/overview", token);
  const open = useCallback((tab: string) => openAdminAddress(`?tab=${encodeURIComponent(tab)}`), []);
  const openConnection = useCallback(() => openAdminAddress("?tab=tower&view=connection"), []);
  // Claimed only from what was read: a failed read is "not known"; the Overview answers 404 while comms is off.
  const unknown = settings.phase === "failed" || (overview.phase === "failed" && overview.status !== 404);
  const loading = settings.phase === "loading" || overview.phase === "loading";
  const rows = unknown
    ? null
    : loading
      ? ("loading" as const)
      : towerNeeds(settings.phase === "ready" ? settings.body : null, overview.phase === "ready" ? overview.body : null, Math.floor(Date.now() / 1000));
  return <NeedsYou rows={rows} words={words} onOpenTab={open} onOpenConnection={openConnection} />;
}
