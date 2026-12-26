/**
 * THE OLD DOORS' ONE QUESTION, ASKED FROM A PAGE A MEMBER CAN OPEN: does this person go to the road?
 *
 * `/journey-to-launch` and `/setup-game` are pages a member's browser can fetch, so nothing they import may come from
 * client/src/components/admin/ (the admin-on-member guard, scripts/admin-on-member.json). This file is the old pages'
 * whole reach into the garden, and it imports nothing from there.
 *
 * An admin or a founder goes to the road (`hasAdminAccess`), each view to its stone; a member or a stranger stays, and
 * so does anybody whose address asks for the old page (`?old=1`, shared/roadDoors.ts).
 */
import { hasAdminAccess } from "@/lib/adminAccess";
import { storedText } from "@/lib/safeStorage";
import { roadDoorFor } from "@shared/roadDoors";

/** Where an old page sends this person on the road, or null to stay. */
export function useOldDoor(user: { id?: unknown; role?: string | null; adminAccess?: boolean | null } | null | undefined, loading: boolean): string | null {
  if (loading || !hasAdminAccess(user as never)) return null;
  try {
    return roadDoorFor({
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      setupView: storedText("local", "setup-game:view"),
    });
  } catch {
    return null;
  }
}
