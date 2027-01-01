/**
 * THE GARDEN FOR A SIGNED-IN MEMBER WHO HAS NO ADMIN SIGN-IN: one read of `GET /api/me/garden`.
 *
 * It answers whether the village draws Admin as the garden, whether this person is on the member rung, and which
 * places are open to them with each one's door (server/routes/myCapabilities.ts `gardenFor`). Read from the person's
 * own keys; it holds no admin data and grants nothing. Kept small and free of the garden's look, so Admin can ask it
 * before deciding what to draw.
 */
import { useEffect, useState } from "react";
import { authToken } from "@/lib/gameApi";
import type { GardenPlaceKey } from "@shared/gardenArt";

export interface MemberGardenAnswer {
  on: boolean;
  member: boolean;
  places: GardenPlaceKey[];
  doors: Partial<Record<GardenPlaceKey, string>>;
}

export type MemberGarden = { phase: "off" } | { phase: "loading" } | { phase: "ready"; answer: MemberGardenAnswer };

/** The answer in one shape: anything the server did not send is read as no garden. */
export function memberGardenFrom(body: unknown): MemberGardenAnswer {
  const b = (body ?? {}) as Partial<MemberGardenAnswer>;
  const doors: Partial<Record<GardenPlaceKey, string>> = {};
  if (b.doors && typeof b.doors === "object") for (const [k, v] of Object.entries(b.doors)) if (typeof v === "string" && v.startsWith("/") && !v.startsWith("//")) doors[k as GardenPlaceKey] = v;
  const places = Array.isArray(b.places) ? b.places.filter((p): p is GardenPlaceKey => typeof p === "string" && !!doors[p as GardenPlaceKey]) : [];
  return { on: b.on === true, member: b.member === true, places, doors };
}

/** Asked only when `enabled` (a signed-in person without an admin sign-in); otherwise "off" at once. */
export function useMemberGarden(enabled: boolean): MemberGarden {
  const [state, setState] = useState<MemberGarden>(enabled ? { phase: "loading" } : { phase: "off" });
  useEffect(() => {
    if (!enabled) { setState({ phase: "off" }); return; }
    let live = true;
    setState({ phase: "loading" });
    const t = authToken();
    fetch("/api/me/garden", { headers: t ? { Authorization: `Bearer ${t}` } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (live) setState({ phase: "ready", answer: memberGardenFrom(body) }); })
      .catch(() => { if (live) setState({ phase: "ready", answer: memberGardenFrom(null) }); });
    return () => { live = false; };
  }, [enabled]);
  return state;
}
