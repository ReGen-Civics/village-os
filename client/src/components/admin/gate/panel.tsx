/**
 * WHAT THE SHELL LOADS WHEN THE GATE OPENS, in its own chunk (placeKit.ts): `View` draws one of the Gate's views.
 * Step 1 of GATE.md 5.3 has one, "Coming in". The Rail (Find within the Gate, ways in) and the Dock (the one main act on
 * a phone) arrive with the steps that need them; a part left out draws nothing.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import ComingIn from "./ComingIn";
import { GateFrame } from "./frame";

export function View({ view, token }: PlaceViewProps) {
  if (view !== "coming-in") return null;
  return (
    <GateFrame>
      <ComingIn token={token} />
    </GateFrame>
  );
}
