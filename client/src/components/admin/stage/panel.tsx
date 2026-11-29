/**
 * THE STAGE'S PAGES, loaded only when the Stage opens (gardenMount/placeKit.ts reads this file lazily, by place key).
 *
 * `View` draws one of the views place.ts declares. Every view sits in the Stage's one frame (frame.tsx) and starts
 * with the story line, so what visitors see is never more than a glance away (design STAGE.md 2.3). Nothing here
 * ever draws the not-found page (2.8, the founder's rule of 28 Nov: never a 404, a plain line that says so, and the
 * switch).
 *
 * With the village's garden dial off this file is never fetched.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import StageFrame from "./frame";
import StorySwitch from "./StorySwitch";
import { useStorySwitches } from "./useStorySwitches";
import { useInvestorGate } from "./useInvestorGate";
import FaceView from "./FaceView";
import BoardView from "./BoardView";
import VisitorView from "./VisitorView";
import InvestorsView from "./InvestorsView";
import { brochurePathServed } from "@shared/brochure";
import { useStageWords } from "./stageWords";

export function View({ view, token, onOpenTab }: PlaceViewProps) {
  const words = useStageWords();
  const switches = useStorySwitches(token, words.story.fallback);
  const gate = useInvestorGate(token);
  return (
    <StageFrame>
      <StorySwitch words={words} switches={switches} gate={gate} />
      <div className="flex min-w-0 flex-col gap-4" data-stage-view-open={view}>
        {view === "board" ? (
          <BoardView password={token} words={words} onOpenTab={onOpenTab} />
        ) : view === "visitor" ? (
          <VisitorView words={words} switches={switches} gate={gate} />
        ) : view === "investors" ? (
          <InvestorsView token={token} words={words} gate={gate} pageServed={switches.state ? brochurePathServed(switches.state, "/investor") : null} />
        ) : (
          <FaceView token={token} words={words} switches={switches} onOpenTab={onOpenTab} />
        )}
      </div>
    </StageFrame>
  );
}
