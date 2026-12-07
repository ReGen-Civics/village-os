/**
 * THE GUIDE IN THE GARDEN'S OWN SLOT: the three pieces the page that mounts the garden uses.
 *
 * The founder saw her beside the grounds, in the frame's dock slot. Admin's helper host draws her as a fixed column
 * over the page, which is right for the old shell and wrong here: over the grounds she would cover the map. These
 * pieces put her in the slot. Her own corner arrows move her between docked and expanded, and her close button
 * shuts her; the band carries only the lens toggle (the founder, 29 Nov 2026, of the "Guide first" / "Dashboard"
 * switch that used to sit there: "currently seems like nothing much and we should get rid of it").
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
 * the slot stays shut and the host's helper panel works as it always did.
 *
 * Nothing here fetches, and nothing here knows how she is wired (./guideSeat.ts is where the two sides meet).
 */
import { useEffect } from "react";
import { Trans } from "@lingui/react/macro";
import { LensToggle, useGardenDock, useGardenLens, type GardenDockState } from "@/components/admin/garden";
import { moveGuideSeat, offerGuideSeat, setGuideSlot, useGuidePresent, useGuideSeatState } from "./guideSeat";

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

/**
 * What to pass as the frame's `dock`: her place, which the host fills. It takes the slot's whole width and height.
 *
 * WHILE SHE IS CLOSED (mobile audit, 7 Dec 2026). In the side panel her slot stays drawn when her own close button has
 * shut her, and the host draws nothing into it, so the panel showed an empty box with no way back. Her choice is kept in
 * the browser, so a phone where she was once closed showed that empty box on every visit. One press opens her again.
 */
export function GuideSlot() {
  const seat = useGuideSeatState();
  const present = useGuidePresent();
  return (
    <>
      {present && seat === "closed" ? (
        <button
          type="button"
          onClick={() => moveGuideSeat("docked")}
          data-guide-reopen=""
          className="inline-flex min-h-[44px] items-center self-start rounded-lg border border-border px-3 text-sm font-medium text-foreground"
        >
          <Trans context="admin garden side panel, opens the guide again after she was closed">Open the guide</Trans>
        </button>
      ) : null}
      <div ref={setGuideSlot} data-guide-slot="" className="h-full min-h-0" />
    </>
  );
}

/**
 * The band's switch: how you see the garden (the Grounds, the Desk). Where she stands is moved from her own dock (its
 * corner arrows and its close button), never from the band.
 */
export function GardenSwitches({ className }: { className?: string }) {
  const { lens, setLens } = useGardenLens();
  return <LensToggle lens={lens} onChange={setLens} className={className} />;
}
