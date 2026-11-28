/**
 * AN OLD GREENHOUSE ADDRESS, IN THE GARDEN: `?tab=modules` (with `&module=`) lands on the shelf, and `?tab=variables`
 * (with `&variable=`) on the dials, so every link ever sent still lands on its page, now the place's own view. The
 * address is replaced, never pushed, so Back still leaves; Admin reads the view again from the browser's own event.
 *
 * Admin draws this for a person in the garden only (greenhouseAddress.ts); with the garden off the old tabs are today's.
 * Small on purpose: Admin imports it statically, so it rides Admin's own chunk.
 */
import { useEffect } from "react";
import { oldAddressView } from "./greenhouseNav";

export function GreenhouseOldAddress() {
  useEffect(() => {
    const to = oldAddressView(window.location.search);
    if (!to) return;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${to}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, []);
  return null;
}
