/**
 * THE DOOR FROM THE MAIN CHUNK TO THE OUTSIDE PLACES (client/src/lib/inGarden.tsx loads it, lazily, and only for a
 * person who may open Admin).
 *
 * It holds the device's two remembered answers and a second lazy import, and nothing else, on purpose:
 *   - The main chunk is on every visitor's first view, and the front door's budget had no room for even these
 *     few lines. Here they cost an admin's browser one small file, once.
 *   - The build writes, into the chunk that asks for a lazy module, the list of every file that module needs.
 *     Asked for from here, OutsidePlace's list (the garden, its stylesheet, the story-page switches) lives in this
 *     small chunk and never in the main one.
 *
 * WHEN THE PAGE IS THE PAGE ITSELF, with nothing more fetched:
 *   - the device's last answer from the village's garden dial was "off"
 *   - this person chose "See the old admin dashboard"
 * Otherwise OutsidePlace asks the dial (once per device while nothing is kept) and draws the page bare until the
 * answer is "on". So a village that never turns the dial on costs each admin's device one read of its dials, once.
 */
import { lazy, Suspense, type ComponentType } from "react";
import { storedText } from "@/lib/safeStorage";
import { useOptionalAuth } from "@/contexts/AuthContext";
// The garden's one reader of "in the garden now" (the mount, the road's redirects and these pages all ask it).
import { GARDEN_DIAL_KEPT, oldAdminChosen } from "@/components/admin/gardenMount/useGardenDial";

/** Whether this device should try the garden for this person: the dial not last seen off, the old admin not chosen. */
export function triesGarden(personKey?: string): boolean {
  return storedText("local", GARDEN_DIAL_KEPT) !== "0" && !oldAdminChosen(personKey);
}

const OutsidePlace = lazy(() => import("./OutsidePlace"));

export default function OutsideDoor({ page: Page, pageProps }: { page: ComponentType<object>; pageProps: object }) {
  const id = useOptionalAuth()?.user?.id;
  if (!triesGarden(id == null ? undefined : String(id))) return <Page {...pageProps} />;
  return (
    <Suspense fallback={null}>
      <OutsidePlace page={Page} pageProps={pageProps} />
    </Suspense>
  );
}
