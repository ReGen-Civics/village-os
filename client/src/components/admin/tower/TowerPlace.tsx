/**
 * THE TOWER, the garden's place for everything the village sends (design/TOWER.md). Drawn only in the garden, on
 * `/admin?tab=tower`, which the Tower's door opens (towerMount.ts). With the garden's switch off it is never drawn
 * and never fetched.
 *
 * ARRIVAL (2.3, 2.9). The connection line across the top of every Tower page. Then, from `lg` up, two columns: a rail
 * of about 18rem that stays in place (Needs you) and a reading column of at most 44rem (the desk, or Connection). On
 * a phone one column: the line, Needs you, then the page.
 *
 * PASS-2 (28 Nov): the work takes about two thirds of a desktop screen, from the left. The right third is left empty
 * of the Tower's own content: the shared side panel (Find anything and Scarlet) goes there, built by the frame lane.
 *
 * The eight rooms (Calendar and the seven comms tabs) stay today's pages, whole, and open inside the Tower as they did.
 */
import type { OverviewPayload } from "@/components/admin/comms/commsSettingsApi";
import ConnectionLine from "./ConnectionLine";
import ConnectionPage from "./ConnectionPage";
import NeedsYou from "./NeedsYou";
import { blockOfRead } from "./deskBlock";
import { towerNeeds } from "./towerNeeds";
import { mailAroundThePress, useLettersRead, useMailSettingsRead, useRead } from "./towerReads";
import { TOWER_TAB } from "./towerMount";
import { openTowerView, useTowerView } from "./towerView";
import { useTowerWords } from "./towerWords";
import WriteDesk from "./WriteDesk";

export { default as TowerViews } from "./TowerViews";

export interface TowerPlaceProps {
  password: string;
  /** Opens one of Admin's tabs: a room, or another place's page. */
  onOpenTab: (tab: string) => void;
}

export default function TowerPlace({ password, onOpenTab }: TowerPlaceProps) {
  const words = useTowerWords();
  const view = useTowerView();
  const [letters, reloadLetters] = useLettersRead(password);
  const [settings, reloadSettings, applySettings] = useMailSettingsRead(password);
  const [overview, reloadOverview] = useRead<OverviewPayload>("/admin/comms/overview", password);
  const readBlock = letters.phase === "failed" ? blockOfRead(letters.status) : null;
  const openConnection = () => openTowerView("connection", () => onOpenTab(TOWER_TAB));
  const settingsBody = settings.phase === "ready" ? settings.body : null;

  // Needs you is claimed only from what was read. Mail settings failing is "not known"; the Overview's read is
  // there only while comms is on (404 when it is off), and its absence then claims nothing.
  const overviewBody = overview.phase === "ready" ? overview.body : null;
  const overviewUnknown = overview.phase === "failed" && overview.status !== 404;
  const needs =
    settings.phase === "failed" || overviewUnknown ? null : settings.phase === "loading" || overview.phase === "loading" ? [] : towerNeeds(settingsBody, overviewBody, Math.floor(Date.now() / 1000));

  const afterSend = () => {
    reloadLetters();
    reloadOverview();
  };

  return (
    <div className="w-full space-y-6 lg:max-w-[66%]" data-tower-place={view}>
      <ConnectionLine
        password={password}
        words={words}
        data={settingsBody}
        failed={settings.phase === "failed"}
        apply={applySettings}
        reload={reloadSettings}
        onOpenConnection={openConnection}
      />
      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-4">
          <NeedsYou rows={needs} words={words} onOpenTab={onOpenTab} onOpenConnection={openConnection} />
        </aside>
        <div className="min-w-0">
          {view === "connection" ? (
            settingsBody ? (
              <ConnectionPage password={password} words={words} data={settingsBody} apply={applySettings} onOpenTab={onOpenTab} />
            ) : settings.phase === "failed" ? (
              <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">{words.lineFailed}</p>
            ) : (
              <p className="text-sm text-muted-foreground" role="status">{words.loading}</p>
            )
          ) : (
            <>
              {letters.phase === "failed" && !readBlock && (
                <p role="alert" className="mb-4 rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">{words.failed}</p>
              )}
              <WriteDesk
                password={password}
                words={words}
                letters={letters.phase === "ready" ? letters.body : null}
                onSent={afterSend}
                readBlock={readBlock}
                mail={mailAroundThePress(settings, words.rehearsalAdmins)}
                onOpenTab={onOpenTab}
                onOpenConnection={openConnection}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
