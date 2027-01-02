/**
 * NEEDS YOU (design/TOWER.md 2.7): only what needs a person, one sentence and one door each. Empty, it says the Tower
 * is quiet. A read that failed is said, never shown as quiet.
 */
import { BTN_SECONDARY, EYEBROW, HINT, TILE } from "@/components/journey/look";
import { whenOf } from "@/components/admin/comms/commsSettingsApi";
import type { NeedRow } from "@shared/towerNeeds";
import { useKitRailCount } from "@/components/kit/KitPage";
import type { TowerWords } from "./towerWords";

export interface NeedsYouProps {
  /** The rows; null when a read failed ("not known"); "loading" while the reads are out. */
  rows: readonly NeedRow[] | null | "loading";
  words: TowerWords;
  onOpenTab: (tab: string) => void;
  /** Opens Connection. Null (a viewer who may not open it, shared/gardenOpensTo.ts): its rows say the sentence alone. */
  onOpenConnection: (() => void) | null;
}

export default function NeedsYou({ rows, words, onOpenTab, onOpenConnection }: NeedsYouProps) {
  // Folded on a phone, its button still says how many wait (KitPage, `railName`).
  useKitRailCount(Array.isArray(rows) ? rows.length : 0);
  const line = (r: NeedRow): { text: string; door: string; open: (() => void) | null } => {
    switch (r.kind) {
      case "not-connected":
        return { text: r.sends ? words.needStepsLeft(r.left) : words.needNotConnected(r.left), door: words.openConnection, open: onOpenConnection };
      case "test-failed":
        return { text: words.needTestFailed, door: words.openConnection, open: onOpenConnection };
      case "failed":
        return { text: words.needFailed(r.count), door: words.openSentMail, open: () => onOpenTab("comms-sent") };
      case "spam":
        return { text: words.needSpam(whenOf(r.at)), door: words.openPeople, open: () => onOpenTab("comms-people") };
      case "reports-off":
        return { text: words.needReports, door: words.openConnection, open: onOpenConnection };
    }
  };
  return (
    <section aria-labelledby="tower-needs" className="space-y-3" data-tower-needs={rows === null ? "unknown" : rows === "loading" ? "loading" : rows.length}>
      <h2 id="tower-needs" className={EYEBROW}>{words.needsHeading}</h2>
      {rows === "loading" ? (
        <p className={HINT} role="status">{words.loading}</p>
      ) : rows === null ? (
        <p className={HINT}>{words.needsUnknown}</p>
      ) : rows.length === 0 ? (
        <p className={HINT}>{words.needsNone}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const { text, door, open } = line(r);
            return (
              <li key={r.kind} className={`${TILE} space-y-2`}>
                <p className="text-sm text-foreground">{text}</p>
                {open && <button type="button" onClick={open} className={BTN_SECONDARY}>{door}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
