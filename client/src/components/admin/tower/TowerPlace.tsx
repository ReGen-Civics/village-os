/**
 * THE TOWER, the garden's place for everything the village sends (design/TOWER.md). Drawn only in the garden, on
 * `/admin?tab=tower`, which the Tower's door opens (towerMount.ts). With the garden's switch off it is never drawn
 * and never fetched.
 *
 * Its first page is the desk: write to the village, see who it reaches, send. The eight rooms (Calendar and the seven
 * comms tabs) stay today's pages, whole, and open inside the Tower as they did.
 */
import { blockOfRead } from "./deskBlock";
import { mailAroundThePress, useLettersRead, useMailSettingsRead } from "./towerReads";
import { useTowerWords } from "./towerWords";
import WriteDesk from "./WriteDesk";

export interface TowerPlaceProps {
  password: string;
  /** Opens one of Admin's tabs: a room, or another place's page. */
  onOpenTab: (tab: string) => void;
}

export default function TowerPlace({ password, onOpenTab }: TowerPlaceProps) {
  const words = useTowerWords();
  const [letters, reloadLetters] = useLettersRead(password);
  const [settings] = useMailSettingsRead(password);
  const readBlock = letters.phase === "failed" ? blockOfRead(letters.status) : null;
  return (
    <div className="mx-auto w-full max-w-[44rem] space-y-6" data-tower-place="">
      {letters.phase === "failed" && !readBlock && (
        <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">{words.failed}</p>
      )}
      <WriteDesk
        password={password}
        words={words}
        letters={letters.phase === "ready" ? letters.body : null}
        onSent={reloadLetters}
        readBlock={readBlock}
        mail={mailAroundThePress(settings, words.rehearsalAdmins)}
        onOpenTab={onOpenTab}
      />
    </div>
  );
}
