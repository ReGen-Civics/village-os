/**
 * A NEW VILLAGE'S FIRST EVENING (the founder: "Tell me about the village you want to play in, and we'll set the first
 * conditions together."). The first time a person opens the garden of a village nobody has begun, the guide opens wide and
 * says her welcome (on a phone, her sheet rises by itself). Never again after that, and never in a village that is running.
 *
 *   - Nobody has begun: shared/setupMeasure.ts `nobodyHasBegun`, read once from the village's own identity document.
 *   - Not this person's first time: the answer is kept in their browser (`garden.met`), whichever way it went, so a founder
 *     who comes back is met as they always are, and the read is never made twice. A place they gave her before counts too.
 */
import { useEffect, useState } from "react";
import { nobodyHasBegun } from "@shared/setupMeasure";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { setFirstMeeting } from "@/components/admin/dock/guideSeat";
import { useGardenSettings } from "@/components/admin/garden/Garden";
import { GARDEN_DOCK_KEY } from "@/components/admin/garden/frame";
import { personalKey, recall, remember } from "@/components/admin/garden/gardenMemory";

export const GARDEN_MET_KEY = "garden.met";

export function useFirstEvening(enabled: boolean, token: string): boolean {
  const { personKey } = useGardenSettings();
  const [first, setFirst] = useState(false);
  useEffect(() => {
    const met = personalKey(GARDEN_MET_KEY, personKey);
    if (!enabled || !token || recall(met) !== null || recall(personalKey(GARDEN_DOCK_KEY, personKey)) !== null) return;
    let live = true;
    fetch(`${API_BASE}/admin/brand`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live || !d?.brand) return; // not answered: asked again on the next visit, and nothing is assumed
        remember(met, "1");
        if (nobodyHasBegun(d.brand)) { setFirst(true); setFirstMeeting(true); }
      })
      .catch(() => { /* the same: she is where she always is */ });
    return () => { live = false; };
  }, [enabled, token, personKey]);
  useEffect(() => () => setFirstMeeting(false), []);
  return first;
}
