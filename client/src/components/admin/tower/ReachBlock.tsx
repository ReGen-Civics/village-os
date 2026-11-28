/**
 * THE LEDGER ABOVE THE PRESS (design/TOWER.md 2.4, stone 3): who it goes to by count and by name, who is left out,
 * what cannot be undone, and how long the check holds. Every number is the preview route's own answer; the page
 * counts nothing itself.
 */
import { TILE } from "@/components/journey/look";
import type { PreviewAnswer } from "@/components/admin/comms/lettersApi";
import type { TowerWords } from "./towerWords";

export default function ReachBlock({ preview, words }: { preview: PreviewAnswer; words: TowerWords }) {
  return (
    <div className={`${TILE} space-y-2`} data-tower-reach="">
      <p className="font-semibold text-foreground">{words.reach(preview.count, preview.names)}</p>
      {preview.leftOut > 0 && <p className="text-sm text-foreground">{words.leftOut(preview.leftOut)}</p>}
      {preview.note && <p className="text-sm text-foreground">{preview.note}</p>}
      <p className="text-sm text-foreground">{words.cannotUndo}</p>
      <p className="text-sm text-muted-foreground">{words.holds}</p>
    </div>
  );
}
