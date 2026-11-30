/**
 * THE GREENHOUSE'S PANEL, as the shell loads it when the place opens (gardenMount/placeKit.ts, Releases 2 and 3): `View`
 * draws one of the place's own views (place.ts names them). Its `params` are the address's own words (one module, one
 * dial), which the Greenhouse reads from the same address so a move inside a view needs no round through the shell. Each view draws its own rail inside the shared kit's skeleton
 * (frame.tsx), so `Rail` here is the shelf's (Find a dial), exported for the shell when it mounts KitPage itself. There
 * is no `Dock`: on a phone the Greenhouse's one main act is the save bar, which stands at the foot already.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import GreenhousePlace, { FindADial } from "./GreenhousePlace";
import { useGreenhouseWords } from "./greenhouseWords";

export function View({ view, token, onOpenTab, onOpenView }: PlaceViewProps) {
  return <GreenhousePlace view={view} token={token} onOpenTab={onOpenTab} onOpenView={onOpenView} />;
}

/**
 * The shelf's Find a dial. The Dials view draws its own, at the full width of its column, so its rail draws nothing
 * (the shell's wrapper stays empty and greenhouse.css folds the empty rail column away): one Find on that view, never two.
 */
export function Rail({ view, onOpenView }: { tab: string | null; view: string | null; onOpenTab: (tab: string) => void; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const words = useGreenhouseWords();
  if (view === "dials") return null;
  return <FindADial words={words} onOpenView={onOpenView} />;
}
