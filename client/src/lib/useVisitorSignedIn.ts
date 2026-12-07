import { useEffect, useState } from "react";

/**
 * Whether this device is a verified visitor (server/routes/visitorProfile.ts, GET /api/visitor/me): null while
 * it asks, then true or false. Asks only when `enabled`, so a member's page never makes the call.
 */
export function useVisitorSignedIn(enabled: boolean): boolean | null {
  const [state, setState] = useState<boolean | null>(enabled ? null : false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch("/api/visitor/me", { credentials: "same-origin" })
      .then((r) => live && setState(r.ok))
      .catch(() => live && setState(false));
    return () => {
      live = false;
    };
  }, [enabled]);
  return state;
}
