/**
 * WHICH MODULES RUN, FOR THE GARDEN'S LISTS OF ROOMS.
 *
 * The rail always learned this from the Go-live card (AdminGoLive), which is drawn only above an old room. On the grounds and
 * in a place's own view nobody had asked, so every list there offered the rooms of modules that are off until a
 * room was opened. The garden asks for itself, as soon as it opens and again whenever a module is switched.
 *
 * WHILE THE ANSWER IS ON ITS WAY a module's room is left out (it arrives a moment later, badge and all). A read that
 * FAILS leaves every room in, as the rail does: a room of a module that is off says so itself.
 */
import { useEffect, useState } from "react";
import type { ModuleLifecycle } from "@shared/modules";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";

export type ModuleStates = Record<string, ModuleLifecycle>;

const NONE_KNOWN: ModuleStates = {};

/** What the lists of rooms filter by: the states known, none while the garden waits for them, or null (filter nothing). */
export function useRoomStates(token: string | null, garden: boolean, known: ModuleStates | null, onKnown: (states: ModuleStates) => void): ModuleStates | null {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!token || !garden) return;
    let live = true;
    const read = () => {
      fetch(`${API_BASE}/admin/modules`, { headers: authHeaders(token) })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: { modules?: Array<{ id: string; lifecycle: ModuleLifecycle }> }) => {
          if (!live) return;
          if (!Array.isArray(d?.modules)) throw new Error("no list");
          onKnown(Object.fromEntries(d.modules.map((m) => [m.id, m.lifecycle])));
        })
        .catch(() => { if (live) setFailed(true); });
    };
    read();
    // The two moments the answer may have moved (GoLiveCard.tsx, switchModules.ts say them).
    window.addEventListener("modules:changed", read);
    window.addEventListener("module:saved", read);
    return () => {
      live = false;
      window.removeEventListener("modules:changed", read);
      window.removeEventListener("module:saved", read);
    };
    // onKnown is a setState setter in practice; the token and the garden are the real keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, garden]);
  return known ?? (garden && !failed ? NONE_KNOWN : null);
}
