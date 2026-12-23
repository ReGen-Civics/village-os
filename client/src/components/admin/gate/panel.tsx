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
import MyNextSteps from "./MyNextSteps";
import { GateFrame } from "./frame";
import { ScrollToCard } from "./cardScroll";

export function View({ view, token, params, onOpenView }: PlaceViewProps) {
  if (view === "board") {
    return (
      <GateFrame>
        <Board token={token} onOpenView={onOpenView} initialType={params.type} initialCircle={params.circle} progressOpen={params.progress === "open"} />
        {/* Back from a proposal's "All proposals for the role": the board scrolls to the card the reader left (cardScroll.ts). */}
        {params.card ? <ScrollToCard key={params.card} cardRef={params.card} /> : null}
      </GateFrame>
    );
  }
  if (view === "next-steps") {
    return (
      <GateFrame>
        <MyNextSteps onOpenView={onOpenView} />
      </GateFrame>
    );
  }
  if (view === "application") {
    return (
      <GateFrame>
        {/* Previous and Next change only the id. Keyed by it, so nothing typed or ticked for one person stands there for the next. */}
        <ApplicationPath key={params.id ?? ""} appRef={params.id} role={params.role} onOpenView={onOpenView} />
      </GateFrame>
    );
  }
  return null;
}
