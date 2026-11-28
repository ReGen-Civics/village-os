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
import StoryLine from "./StoryLine";
import FaceView from "./FaceView";
import BoardView from "./BoardView";
import { useStageWords } from "./stageWords";

export function View({ view, token, onOpenTab }: PlaceViewProps) {
  const words = useStageWords();
  return (
    <StageFrame>
      <StoryLine words={words} />
      <div className="flex min-w-0 flex-col gap-4" data-stage-view-open={view}>
        {view === "board" ? <BoardView password={token} words={words} onOpenTab={onOpenTab} /> : <FaceView words={words} onOpenTab={onOpenTab} />}
      </div>
    </StageFrame>
  );
}
