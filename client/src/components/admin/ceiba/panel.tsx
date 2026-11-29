/**
 * THE CEIBA'S VIEWS: the road and each stone, drawn by the road's own frame (client/src/components/road/RoadFrame.tsx),
 * which lays every page out on the kit's KitPage with the trail of stones on its rail. So this file exports `View`
 * only: a Rail here would draw the trail twice.
 *
 * A stone opened from the road, the trail or a stone's own "on to" link goes through the shell's `onOpenView`, so the
 * address is the view's own (`/admin?place=ceiba&view=host`) and the back button walks the road back.
 */
import { useCallback } from "react";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import RoadFrame from "@/components/road/RoadFrame";
import type { RoadGo } from "@/components/road/roadNav";
import { useAuth } from "@/contexts/AuthContext";
import { CEIBA_ROAD_VIEW, isRoadStoneId } from "@shared/roadStones";

export function View({ view, params, token, onOpenView }: PlaceViewProps) {
  const { user } = useAuth();
  const go = useCallback<RoadGo>((stone, p) => onOpenView(stone ?? CEIBA_ROAD_VIEW, p), [onOpenView]);
  return <RoadFrame token={token} stone={isRoadStoneId(view) ? view : null} params={params} go={go} isFounder={user?.role === "founder"} />;
}
