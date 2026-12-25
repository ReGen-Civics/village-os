/**
 * The page stays with everybody else's: while it is in front of somebody, it asks for the camp's number every few
 * seconds and reads the rest only when the number moved. A page in the background asks nothing, and asks at once when
 * it comes back.
 */
import { useEffect, useRef } from "react";
import { CAMP_POLL_MS } from "@shared/camp";
import { campCall, CampRefused } from "./campApi";

export function useLive(rev: number | null, reload: () => void, closed: () => void): void {
  const now = useRef({ rev, reload, closed });
  now.current = { rev, reload, closed };
  const on = rev !== null;
  useEffect(() => {
    if (!on) return;
    let gone = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await campCall<{ rev: number }>("GET", "/rev");
        if (!gone && r.rev !== now.current.rev) now.current.reload();
      } catch (e) {
        if (!gone && e instanceof CampRefused && (e.status === 401 || e.status === 404)) now.current.closed();
      }
    };
    const every = window.setInterval(() => void ask(), CAMP_POLL_MS);
    const back = () => void ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on]);
}
