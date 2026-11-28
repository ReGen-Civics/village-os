/**
 * AN ADMIN PAGE OUTSIDE /admin, DRAWN INSIDE ITS GARDEN PLACE (the Admin Garden, the outside pages).
 *
 * The router wraps each such page once: `inGarden(AdminReview)`. Which place it opens in is read from
 * shared/gardenOutsidePages.ts by the page's address, inside the garden's own lazy chunk, so nothing here names a
 * place and nothing here is typed twice.
 *
 * EXACTLY TODAY, FOR EVERYONE THE GARDEN IS NOT FOR. This file is on every page's path, so it decides with what the
 * browser already holds and fetches nothing:
 *   - a reader who cannot open Admin (a steward, a circle's lead, an applicant, a member, a visitor): the page
 *   - a person who chose "See the old admin dashboard": the page
 *   - a device whose last answer from the village's garden dial was "off": the page
 * Only a person who may open Admin, on a device that has not been told the dial is off, loads the garden's chunk.
 * That chunk asks the dial (once per device while nothing is kept) and draws the page bare until the answer is
 * "on", and again whenever it is "off". So a village that never turns the dial on costs each admin's device one
 * read of its dials, once, and costs everybody else nothing.
 *
 * The page is the same component in both cases, with the same props. Nothing here decides who may open it: every
 * page keeps its own route, its own gate and its own refusal.
 */
import { lazy, Suspense, type ComponentType } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";
import { storedText } from "@/lib/safeStorage";

/** The garden dial's last answer on this device (gardenMount/useGardenDial.ts writes it; its test holds the two equal). */
export const KEPT_DIAL = "admin.gardenDial";
/** This person chose the old admin dashboard (the page that mounts the garden keeps it; its test holds the two equal). */
export const KEPT_OLD_ADMIN = "admin.gardenOld";

// Through a one-line door, so the frame's list of files stays out of this chunk (gardenOutside/OutsideDoor.tsx).
const OutsidePlace = lazy(() => import("@/components/admin/gardenOutside/OutsideDoor"));

/** Whether this device should try the garden for this person: may open Admin, dial not last seen off, old admin not chosen. */
export function triesGarden(user: Parameters<typeof hasAdminAccess>[0]): boolean {
  return hasAdminAccess(user) && storedText("local", KEPT_DIAL) !== "0" && storedText("local", KEPT_OLD_ADMIN) !== "1";
}

export function inGarden<P extends object>(Page: ComponentType<P>): ComponentType<P> {
  function InGarden(props: P) {
    const auth = useOptionalAuth();
    if (!triesGarden(auth?.user)) return <Page {...props} />;
    return (
      <Suspense fallback={null}>
        <OutsidePlace page={Page as ComponentType<object>} pageProps={props} />
      </Suspense>
    );
  }
  return InGarden;
}
