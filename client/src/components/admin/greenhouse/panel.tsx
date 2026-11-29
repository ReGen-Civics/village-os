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

export function Rail({ onOpenView }: { tab: string | null; view: string | null; onOpenTab: (tab: string) => void; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const words = useGreenhouseWords();
  return <FindADial words={words} onOpenView={onOpenView} />;
}
