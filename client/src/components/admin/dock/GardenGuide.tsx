/**
 * THE GUIDE IN THE GARDEN'S OWN SLOT: the three pieces the page that mounts the garden uses.
 *
 * The founder saw her beside the grounds, in the frame's dock slot, with a labelled switch in the band ("Guide
 * first", "Dashboard"). Admin's helper host draws her as a fixed column over the page, which is right for the
 * old shell and wrong here: over the grounds she would cover the map. These pieces put her in the slot.
 *
 * THE WIRING, all of it, for the page that mounts the garden (inside <Garden>):
 *
 *   const guideAt = useGuideInGarden();
 *   <StatusBand switches={<GardenSwitches />} ... />
 *   <GardenFrame dock={<GuideSlot />} dockState={guideAt} ...>
 *
 * and Admin hands its helper host the word: <AdminHelperHost garden ... />. The host still owns her (the
 * conversation's wiring, what she prepared, the one save bar); it draws her into the slot in place of its fixed
 * column, and Ctrl+/ and the header's helper button open and close her there. With the village's dock dial off
 * the slot stays shut, the band shows the lens toggle alone, and the host's helper panel works as it always did.
 *
 * Nothing here fetches, and nothing here knows how she is wired (./guideSeat.ts is where the two sides meet).
 */
import { useEffect } from "react";
import { LensToggle, ViewSwitch, useGardenDock, useGardenLens, type GardenDockState } from "@/components/admin/garden";
import { offerGuideSeat, setGuideSlot, useGuidePresent } from "./guideSeat";

/**
 * Where the frame should draw her: this person's own choice (closed, docked, expanded) while the village's dock is
 * on, and closed while it is off. Call it once, in the component that draws the frame. It also tells the host where
 * she stands and how to move her, so the shortcut and the header's button work while she is closed.
 */
export function useGuideInGarden(opts: { firstEvening?: boolean } = {}): GardenDockState {
  const dock = useGardenDock(opts);
  const present = useGuidePresent();
  useEffect(() => {
    offerGuideSeat(dock.state, dock.setState);
  }, [dock.state, dock.setState]);
  useEffect(() => () => offerGuideSeat(null, null), []);
  return present ? dock.state : "closed";
}

/** What to pass as the frame's `dock`: her place, which the host fills. It takes the slot's whole width and height. */
export function GuideSlot() {
  return <div ref={setGuideSlot} data-guide-slot="" className="h-full min-h-0" />;
}

/**
 * The band's switches: what leads the page ("Guide first", "Dashboard"), then how you see the garden (the Grounds,
 * the Desk). The first is drawn only while the village's dock is on; pressing "Guide first" opens her if she was
 * closed.
 */
export function GardenSwitches({ className }: { className?: string }) {
  const dock = useGardenDock();
  const { lens, setLens } = useGardenLens();
  const present = useGuidePresent();
  return (
    <>
      {present ? <ViewSwitch dock={dock} className={className} /> : null}
      <LensToggle lens={lens} onChange={setLens} className={className} />
    </>
  );
}
