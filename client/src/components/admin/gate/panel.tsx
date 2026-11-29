/**
 * WHAT THE SHELL LOADS WHEN THE GATE OPENS, in its own chunk (placeKit.ts): `View` draws one of the Gate's views.
 * "Coming in" (step 1), one application's path (step 2, hidden: opened by its address) and "a page" (hidden: a page beside
 * Admin that belongs to the Gate, drawn by the shell's ready-made view, except an application's own address, which lands on
 * the path). The Rail (Find within the
 * Gate, ways in) and the Dock (the one main act on a phone) arrive with the steps that need them; a part left out draws
 * nothing.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { OutsidePageView } from "@/components/admin/gardenOutside/OutsidePageView";
import ApplicationPath from "./ApplicationPath";
import ComingIn from "./ComingIn";
import { GateFrame } from "./frame";

export function View({ view, token, params, onOpenView }: PlaceViewProps) {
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
  if (view === "page") {
    // An application's old address lands on the path, with the proposal's own id: `/open-proposals/op-0f59...`.
    const id = applicationIdOf(params.page);
    if (id) {
      return (
        <GateFrame>
          <ApplicationPath appRef={id} />
        </GateFrame>
      );
    }
    return <OutsidePageView params={params} />;
  }
  return null;
}

/** The proposal's own id out of a page beside Admin's address (`/open-proposals/<id>`, with or without a search), or null: the references page and every other address stay the shell's. */
export function applicationIdOf(page: string | undefined): string | null {
  const m = /^\/open-proposals\/([^/?#]+)\/?(?:[?#].*)?$/.exec(page ?? "");
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}
