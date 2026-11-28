/**
 * THE TOWER, the garden's place for everything the village sends (design/TOWER.md). Drawn only in the garden, on
 * `/admin?tab=tower`, which the Tower's door opens (towerMount.ts). With the garden's switch off it is never drawn
 * and never fetched.
 *
 * Its first page is the desk: write to the village, see who it reaches, send. The eight rooms (Calendar and the seven
 * comms tabs) stay today's pages, whole, and open inside the Tower as they did.
 */
import { useTowerWords } from "./towerWords";
import WriteDesk from "./WriteDesk";

export interface TowerPlaceProps {
  password: string;
  /** Opens one of Admin's tabs: a room, or another place's page. */
  onOpenTab: (tab: string) => void;
}

export default function TowerPlace({ password }: TowerPlaceProps) {
  const words = useTowerWords();
  return (
    <div className="mx-auto w-full max-w-[44rem] space-y-6" data-tower-place="">
      <WriteDesk password={password} words={words} />
    </div>
  );
}
