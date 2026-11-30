/**
 * WHAT A READER READS WHEN THE TOWER REFUSES THEM: who may read the page, in the sentence the desk already gives
 * (words.refused), and the one door the desk gives with it, Power groups, where the power is asked for. A refusal is not
 * a failure to load, so it is a status and not an alert, and it has no retry. The door is drawn where the page can open a tab.
 */
import { BTN_SECONDARY } from "@/components/journey/look";
import type { TowerWords } from "./towerWords";

export default function TowerRefused({ words, onOpenTab }: { words: TowerWords; onOpenTab?: (tab: string) => void }) {
  return (
    <div className="space-y-2" role="status" data-tower-refused="">
      <p className="text-sm text-muted-foreground">{words.refused([])}</p>
      {onOpenTab && (
        <button type="button" onClick={() => onOpenTab("game-roles")} className={BTN_SECONDARY}>
          {words.powerGroups}
        </button>
      )}
    </div>
  );
}
