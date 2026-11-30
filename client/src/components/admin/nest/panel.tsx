/**
 * WHAT THE MACAW NEST HANDS THE SHELL (gardenMount/placeKit.ts), loaded only when the Nest opens:
 *
 *   View   draws one of the Nest's pages (place.ts names them)
 *   Rail   What agents did's filters, on the work's left at 1280 and below the work on a phone (the kit orders it)
 *
 * The shell hands the Rail the view's key and `onOpenView(view, params)`, not the view's parameters, so the Rail reads
 * the filters from the address the shell keeps (`viewFromSearch`), the same address the View is given.
 */
import { authToken } from "@/lib/gameApi";
import { viewFromSearch, type PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import AgentsSection from "./AgentsSection";
import { DidRail } from "./DidView";

export function View({ view, params, token, onOpenView }: PlaceViewProps) {
  return <AgentsSection view={view} params={params} token={token} onOpenView={onOpenView} />;
}

export function Rail({ view, onOpenView }: { tab: string | null; view: string | null; onOpenTab: (tab: string) => void; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  if (view !== "did") return null;
  const at = typeof window === "undefined" ? null : viewFromSearch(window.location.search);
  const params = at && at.place === "nest" ? at.params : {};
  return <DidRail token={authToken() ?? ""} params={params} onOpenView={onOpenView} />;
}
