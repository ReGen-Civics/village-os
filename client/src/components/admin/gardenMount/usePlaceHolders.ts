/**
 * WHO HOLDS EACH BUILDING, read once as the grounds open (Rye, 28 Nov 2026; GET /api/garden/holders,
 * server/routes/gardenVitals.ts): every place's roles with the first names this reader may see, and whether the place is
 * held by default alone. The server decides who is named; this only hands the answer to the buildings.
 *
 * Null while it is not read and when it could not be: a building then says nothing about who holds it, and never
 * "Nobody holds this place" on a failed read.
 */
import { useEffect, useState } from "react";
import type { GardenHolders, GardenPlaceKey } from "@/components/admin/garden";

export type HoldersByPlace = Partial<Record<GardenPlaceKey, GardenHolders>>;

/** The answer in one shape: a place whose answer is not a list of roles is left out. */
export function holdersFrom(body: unknown): HoldersByPlace | null {
  const places = (body as { places?: Record<string, Partial<GardenHolders> | undefined> } | null)?.places;
  if (!places || typeof places !== "object") return null;
  return Object.fromEntries(Object.entries(places).filter(([, h]) => Array.isArray(h?.roles))) as HoldersByPlace;
}

export function usePlaceHolders(enabled: boolean, token: string): HoldersByPlace | null {
  const [holders, setHolders] = useState<HoldersByPlace | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch("/api/garden/holders", { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (live) setHolders(holdersFrom(body)); })
      .catch(() => { if (live) setHolders(null); });
    return () => { live = false; };
  }, [enabled, token]);
  return holders;
}
