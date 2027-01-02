/**
 * WHAT THE DESK SHOWS IN PLACE OF THE PRESS when the press cannot work (design/TOWER.md 2.4): one sentence that says
 * why, and the way forward as doors. Every door opens an existing page; nothing here writes.
 */
import { BTN_SECONDARY, TILE } from "@/components/journey/look";
import type { DeskBlock } from "./deskBlock";
import type { TowerWords } from "./towerWords";

export interface DeskBlockedProps {
  block: DeskBlock;
  words: TowerWords;
  /** The names of the people who run the village's email, when the read knows them. */
  holders: readonly string[];
  /** Opens one of Admin's tabs. */
  onOpenTab: (tab: string) => void;
  /** Opens the Tower's own Connection, or the Mail settings room where the Tower has none. Null: the sentence alone. */
  onOpenConnection: (() => void) | null;
  /** Puts the cursor back on the choice of who it goes to. */
  onChooseAgain: () => void;
  /** Switches the desk to "at a time" and opens the time field. */
  onScheduleInstead: () => void;
}

export default function DeskBlocked({ block, words, holders, onOpenTab, onOpenConnection, onChooseAgain, onScheduleInstead }: DeskBlockedProps) {
  const doors = "flex flex-wrap gap-2";
  return (
    <div className={`${TILE} space-y-3`} data-tower-blocked={block.kind} role="status">
      {block.kind === "nobody" && (
        <>
          <p className="font-semibold text-foreground" data-tower-reach="">{words.nobody}</p>
          <p className="text-sm text-foreground">{words.howTheySayYes}</p>
          <div className={doors}>
            <a href="/profile/settings" className={BTN_SECONDARY}>{words.seeWhatMembersSee}</a>
            <button type="button" onClick={onChooseAgain} className={BTN_SECONDARY}>{words.chooseAnother}</button>
          </div>
        </>
      )}
      {block.kind === "not-connected" && (
        <>
          <p className="font-semibold text-foreground">{words.notConnected}</p>
          {onOpenConnection && (
            <div className={doors}>
              <button type="button" onClick={onOpenConnection} className={BTN_SECONDARY}>{words.openConnection}</button>
            </div>
          )}
        </>
      )}
      {block.kind === "limit" && (
        <>
          <p className="font-semibold text-foreground">{block.sentence}</p>
          <div className={doors}>
            <button type="button" onClick={onScheduleInstead} className={BTN_SECONDARY}>{words.scheduleInstead}</button>
          </div>
        </>
      )}
      {block.kind === "refused" && (
        <>
          <p className="font-semibold text-foreground">{words.refused(holders)}</p>
          <div className={doors}>
            <button type="button" onClick={() => onOpenTab("game-roles")} className={BTN_SECONDARY}>{words.powerGroups}</button>
          </div>
        </>
      )}
      {block.kind === "comms-off" && (
        <>
          <p className="font-semibold text-foreground">{words.commsOff}</p>
          <div className={doors}>
            <a href="/modules" className={BTN_SECONDARY}>{words.moduleLibrary}</a>
            <button type="button" onClick={() => onOpenTab("comms-settings")} className={BTN_SECONDARY}>{words.mailSettings}</button>
          </div>
        </>
      )}
    </div>
  );
}
