/**
 * WHAT THE SHELL LOADS WHEN THE GATE OPENS, in its own chunk (placeKit.ts): `View` draws one of the Gate's views.
 * The one board (Coming in's old address lands on it, shared/gardenHomes.ts) and one application's path (hidden: opened
 * by its address). The Rail (Find within the
 * Gate, ways in) and the Dock (the one main act on a phone) arrive with the steps that need them; a part left out draws
 * nothing.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import ApplicationPath from "./ApplicationPath";
import Board from "./Board";
import { GateFrame } from "./frame";

export function View({ view, token, params, onOpenView }: PlaceViewProps) {
  if (view === "board") {
    return (
      <GateFrame>
        <Board token={token} onOpenView={onOpenView} initialType={params.type} initialCircle={params.circle} progressOpen={params.progress === "open"} />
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
