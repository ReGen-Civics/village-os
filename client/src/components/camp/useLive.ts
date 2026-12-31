/**
 * The page stays with everybody else's: while it is in front of somebody, it asks for the camp's number every few
 * seconds and reads the rest only when the number moved. A page in the background asks nothing, and asks at once when
 * it comes back.
 */
import { useEffect, useRef } from "react";
import { CAMP_POLL_MS } from "@shared/camp";
import { campCall, CampRefused } from "./campApi";

export function useLive(rev: number | null, reload: () => void, closed: () => void, /** Asked as the desk: somebody whose desk power ended is told so, though they may still be a guest. */ desk = false): void {
  const now = useRef({ rev, reload, closed });
  now.current = { rev, reload, closed };
  const on = rev !== null;
  useEffect(() => {
    if (!on) return;
    let gone = false;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const r = await campCall<{ rev: number }>("GET", desk ? "/rev?desk=1" : "/rev");
        if (!gone && r.rev !== now.current.rev) now.current.reload();
      } catch (e) {
        if (!gone && e instanceof CampRefused && [401, 403, 404].includes(e.status)) now.current.closed();
      }
    };
    const every = setInterval(() => void ask(), CAMP_POLL_MS);
    const back = () => void ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      clearInterval(every);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on, desk]);
}
