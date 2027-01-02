import { useEffect, useState } from "react";
import { gateHinted, readEntranceStatus } from "@/lib/entranceStatus";

/**
 * Whether this device is a verified visitor (shared/visitorProfile.ts): null while it asks, then true or false. Asks
 * only when `enabled`, so a member's page never makes the call.
 *
 * The entrance's own status answers it (`verifiedVisitor`, read once per page load and shared). This used to ask
 * GET /api/visitor/me and read its status code, so every reader without a proved address logged a 401 in the console
 * (QA, 9 Dec 2026; the lead, 10 Dec 2026). With no entrance kept (no gate hint) no visitor profile exists: false at once.
 */
export function useVisitorSignedIn(enabled: boolean): boolean | null {
  const [state, setState] = useState<boolean | null>(enabled ? null : false);
  useEffect(() => {
    if (!enabled) return;
    if (!gateHinted()) return setState(false);
    let live = true;
    void readEntranceStatus().then((s) => live && setState(!!s?.verifiedVisitor));
    return () => {
      live = false;
    };
  }, [enabled]);
  return state;
}
