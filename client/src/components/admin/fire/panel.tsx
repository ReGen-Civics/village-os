/**
 * WHAT THE FIRE HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Fire opens:
 *
 *   View   Today (place.ts): what needs this person now, from the one read the plaques read (fireList.ts)
 *
 * No Rail: the design's rail held Find and the launch line, and PASS-2 moved Find into the shell's one side panel.
 * No Dock: Today's one main act is the Next card's door, drawn in the work.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { FireFrame } from "./frame";
import TodayView from "./TodayView";

export function View({ onOpenTab }: PlaceViewProps) {
  return (
    <FireFrame>
      <TodayView onOpenTab={onOpenTab} />
    </FireFrame>
  );
}
