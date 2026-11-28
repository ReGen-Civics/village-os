/**
 * THE TOWER, the garden's place for everything the village sends (design/TOWER.md). Its pages are the place's own
 * views (place.ts), drawn by the shell through panel.tsx at `/admin?place=tower&view=<view>`. With the garden's switch
 * off they are never drawn and never fetched.
 *
 * LAYOUT (Settled since the first round: the layout standard). Every Tower page stands in `TowerFrame` (frame.tsx),
 * the kit's page skeleton: the work in two thirds, with the rail (Needs you, from panel.tsx) on its left and the
 * reading column beside it; the right third is the shared side panel's, which the shell mounts. In the reading
 * column: the connection line, then the page (the desk, or Connection). On a phone one column, and the desk's main
 * act sits in the thumb dock.
 *
 * The eight rooms (Calendar and the seven comms tabs) stay today's pages, whole, and open inside the Tower as they did.
 */
import { useState } from "react";
import { fetchLetters } from "@/components/admin/comms/lettersApi";
import ConnectionLine from "./ConnectionLine";
import ConnectionPage from "./ConnectionPage";
import { blockOfRead } from "./deskBlock";
import { TowerFrame } from "./frame";
import { mailAroundThePress, useLettersRead, useMailSettingsRead } from "./towerReads";
import type { TowerView } from "./place";
import { useTowerWords } from "./towerWords";
import ThisWeek from "./ThisWeek";
import WriteDesk, { type WriteDeskProps } from "./WriteDesk";
import { audienceValue, DEFAULT_AUDIENCE } from "./deskAudience";

export interface TowerPlaceProps {
  password: string;
  /** The page to draw. */
  view: TowerView;
  /** Opens one of Admin's tabs: a room, or another place's page. */
  onOpenTab: (tab: string) => void;
  /** Opens another of the Tower's own pages. */
  onOpenView: (view: string) => void;
}

export default function TowerPlace({ password, view, onOpenTab, onOpenView }: TowerPlaceProps) {
  const words = useTowerWords();
  const [letters, reloadLetters] = useLettersRead(password);
  const [settings, reloadSettings, applySettings] = useMailSettingsRead(password);
  const readBlock = letters.phase === "failed" ? blockOfRead(letters.status) : null;
  const openConnection = () => onOpenView("connection");
  const settingsBody = settings.phase === "ready" ? settings.body : null;
  // A scheduled letter taken off the schedule to change (This week, Change it), opened on the desk with its words.
  const [changing, setChanging] = useState<NonNullable<WriteDeskProps["initial"]> | null>(null);
  const changeLetter = async (id: string) => {
    const a = await fetchLetters(password);
    reloadLetters();
    const l = a.ok ? a.body.letters.find((x) => x.id === id) : undefined;
    if (l) {
      setChanging({
        id: l.id,
        fields: { subject: l.subject, preheader: l.preheader ?? "", bodyMd: l.bodyMd },
        audience: l.audience ? audienceValue(l.audience) : DEFAULT_AUDIENCE,
        note: words.changing,
      });
    }
    onOpenView("desk");
  };
  const alert = "rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive";

  return (
    <TowerFrame>
      <div className="space-y-6" data-tower-place={view}>
        <ConnectionLine
          password={password}
          words={words}
          data={settingsBody}
          failed={settings.phase === "failed"}
          apply={applySettings}
          reload={reloadSettings}
          onOpenConnection={openConnection}
        />
        {view === "week" ? (
          <ThisWeek password={password} words={words} onOpenTab={onOpenTab} onChangeLetter={(id) => void changeLetter(id)} />
        ) : view === "connection" ? (
          settingsBody ? (
            <ConnectionPage password={password} words={words} data={settingsBody} apply={applySettings} onOpenTab={onOpenTab} />
          ) : settings.phase === "failed" ? (
            <p role="alert" className={alert}>{words.lineFailed}</p>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">{words.loading}</p>
          )
        ) : (
          <>
            {letters.phase === "failed" && !readBlock && <p role="alert" className={alert}>{words.failed}</p>}
            <WriteDesk
              key={changing?.id ?? "new"}
              initial={changing}
              password={password}
              words={words}
              letters={letters.phase === "ready" ? letters.body : null}
              onSent={() => {
                setChanging(null);
                reloadLetters();
              }}
              readBlock={readBlock}
              mail={mailAroundThePress(settings, words.rehearsalAdmins)}
              onOpenTab={onOpenTab}
              onOpenConnection={openConnection}
            />
          </>
        )}
      </div>
    </TowerFrame>
  );
}
