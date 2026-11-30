/**
 * THE GARDEN'S ONE VITALS READ, ON THE PAGE (shared/gardenVitals.ts declares the vitals; server/routes/gardenVitals.ts
 * answers them). Any surface that draws a total reads it here, so a building's tile, the Sun Watchtower, a lantern and
 * Scarlet's greeting read the same answer and can never disagree.
 *
 * A surface names itself (`VitalSurface`) and is handed only the vitals it may draw: an applicant vital reaches only the
 * two homes Rye named (shared/gardenVitals.ts), and is never even asked for anywhere else.
 *
 * Each vital comes back with when it was read, so its tile says how fresh it is. A read that failed is "unknown" for
 * every vital it carried, never 0; Try again on one tile reads that vital again on its own.
 *
 * Admin code: it lives under components/admin/ and is imported only by a place's own lazily loaded panel.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { authHeaders } from "@/components/admin/adminApi";
import { gardenRead } from "@/components/admin/gardenMount/gardenRead";
import { SERVER_VITAL_IDS, vitalsFor, type GardenVitalsBody, type ServerVitalId, type VitalAnswer, type VitalFacts, type VitalSurface } from "@shared/gardenVitals";

export const GARDEN_VITALS_ROUTE = "/api/admin/garden/vitals";

/** One vital as a page draws it: still reading, or the server's answer and when it was read. */
export type ClientVital<K extends ServerVitalId> = { state: "loading" } | (VitalAnswer<VitalFacts[K]> & { at: string | null });

type Held = { [K in ServerVitalId]?: ClientVital<K> };

/** The body in one shape, or null when it is not the one read's (an empty `{}` is a failed read, never no vitals). */
export function readVitalsBody(body: unknown): GardenVitalsBody | null {
  const b = body as Partial<GardenVitalsBody> | null;
  if (!b || typeof b !== "object" || typeof b.at !== "string" || !b.vitals || typeof b.vitals !== "object") return null;
  return { at: b.at, vitals: b.vitals };
}

/** What a read's outcome says of each id it asked for. PURE. */
export function heldFrom(ids: readonly ServerVitalId[], outcome: { phase: "ready"; data: GardenVitalsBody } | { phase: "refused" } | { phase: "failed" }): Held {
  const out: Held = {};
  for (const id of ids) {
    if (outcome.phase === "refused") (out as Record<string, unknown>)[id] = { state: "refused", at: null };
    else if (outcome.phase === "failed") (out as Record<string, unknown>)[id] = { state: "unknown", at: null };
    else {
      const a = outcome.data.vitals[id];
      // A vital asked for and not answered (a server one release behind) is not known, never zero.
      (out as Record<string, unknown>)[id] = a && (a.state === "known" || a.state === "refused" || a.state === "unknown") ? { ...a, at: outcome.data.at } : { state: "unknown", at: outcome.data.at };
    }
  }
  return out;
}

export interface GardenVitals {
  /** One vital's state; "loading" until its read comes back. */
  of: <K extends ServerVitalId>(id: K) => ClientVital<K>;
  /** The ids this surface may draw, in the declaration's order. */
  ids: ServerVitalId[];
  /** Read one vital again (its tile's Try again), or every one. */
  again: (id?: ServerVitalId) => void;
}

export function useGardenVitals(token: string, surface: VitalSurface, only?: readonly ServerVitalId[]): GardenVitals {
  const ids = vitalsFor(surface, (only ?? SERVER_VITAL_IDS) as ServerVitalId[]) as ServerVitalId[];
  const key = ids.join(",");
  const [held, setHeld] = useState<Held>({});
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(
    async (asked: readonly ServerVitalId[]) => {
      if (asked.length === 0) return;
      setHeld((h) => {
        const next = { ...h };
        for (const id of asked) delete next[id];
        return next;
      });
      const outcome = await gardenRead(`${GARDEN_VITALS_ROUTE}?ids=${encodeURIComponent(asked.join(","))}`, authHeaders(token), readVitalsBody);
      if (live.current) setHeld((h) => ({ ...h, ...heldFrom(asked, outcome) }));
    },
    [token],
  );

  useEffect(() => {
    void load(key ? (key.split(",") as ServerVitalId[]) : []);
  }, [key, load]);

  const of = useCallback(<K extends ServerVitalId>(id: K): ClientVital<K> => (held[id] as ClientVital<K> | undefined) ?? { state: "loading" }, [held]);
  const again = useCallback((id?: ServerVitalId) => void load(id ? [id] : (key.split(",") as ServerVitalId[])), [key, load]);
  return { of, ids, again };
}
