/**
 * WHAT THE SHELL LOADS WHEN THE GATE OPENS, in its own chunk (placeKit.ts): `View` draws one of the Gate's views.
 * "Coming in" (step 1) and one application's path (step 2, hidden: opened by its address). The Rail (Find within the
 * Gate, ways in) and the Dock (the one main act on a phone) arrive with the steps that need them; a part left out draws
 * nothing.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import ApplicationPath from "./ApplicationPath";
import Board from "./Board";
import ComingIn from "./ComingIn";
import { GateFrame } from "./frame";

export function View({ view, token, params, onOpenView }: PlaceViewProps) {
  if (view === "board") {
    return (
      <GateFrame>
        <Board token={token} onOpenView={onOpenView} />
      </GateFrame>
    );
  }
  if (view === "coming-in") {
    return (
      <GateFrame>
        <ComingIn token={token} onOpenView={onOpenView} />
      </GateFrame>
    );
  }
  if (view === "application") {
    return (
      <GateFrame>
        <ApplicationPath appRef={params.id} />
      </GateFrame>
    );
  }
  return null;
}
