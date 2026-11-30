/**
 * THE SUN WATCHTOWER'S VITALS AS DATA (the lead, 29 Nov 2026: "The Suntower has all the counts and is the second place
 * that all totals and information like that is found. Give a number."). Pure: no React, no fetching.
 *
 * Every total comes from the garden's ONE vitals read (shared/gardenVitals.ts declares them; the server answers them,
 * each read from its building's own route as the person), so a tile here can never say a number its building would
 * not. The one vital its building works out itself is the Spring's verdict, a state read from the Spring's own reads and
 * rules (`healthVital`).
 *
 * THE TRUTH RULES (QA, non-negotiable):
 *   - a read that failed is "unknown": the tile says "Not known" with a way to try again, never zero, quiet or nothing;
 *   - a read refused to this person (401, 403) is "refused": the tile says "Closed to you";
 *   - an answer that is not the shape its building reads is "unknown" too.
 */
import type { Verdict } from "@/components/admin/spring/springFacts";
import type { GardenPlaceKey } from "@shared/gardenArt";
import { GARDEN_VITALS, type VitalId } from "@shared/gardenVitals";

export { AGENT_ACTS_READ_LIMIT, daysUntil } from "@shared/gardenVitals";

/** One of the Watchtower's own reads (the Spring's first read, the inbox the Spring reads), as it keeps it. */
export type VitalRead =
  | { phase: "loading" }
  | { phase: "answered"; status: number; ok: boolean; body: unknown; at: number }
  | { phase: "unreached"; at: number };

/** The Spring's verdict as a tile: still reading, not known, closed to this person, or the verdict. */
export type HealthVital = { state: "loading" } | { state: "unknown" } | { state: "refused" } | { state: "known"; fact: { verdict: Exclude<Verdict, { kind: "loading" }> } };

const isRefusal = (status: number): boolean => status === 401 || status === 403;

/**
 * Health: the Spring's own verdict. The Spring's first read is /health, the database's own answer; when that one could
 * not be reached at all, the verdict is not known, whatever the others said.
 */
export function healthVital(health: VitalRead, verdict: Verdict): HealthVital {
  if (health.phase === "loading" || verdict.kind === "loading") return { state: "loading" };
  if (health.phase === "unreached") return { state: "unknown" };
  if (isRefusal(health.status)) return { state: "refused" };
  return { state: "known", fact: { verdict } };
}

/** The buildings the Watchtower shows, in the declaration's order, each with its vitals in order. PURE. */
export function byBuilding(ids: readonly VitalId[] = GARDEN_VITALS.map((v) => v.id)): Array<{ place: GardenPlaceKey; ids: VitalId[] }> {
  const out: Array<{ place: GardenPlaceKey; ids: VitalId[] }> = [];
  for (const v of GARDEN_VITALS) {
    if (!ids.includes(v.id)) continue;
    const g = out.find((x) => x.place === v.place);
    if (g) g.ids.push(v.id);
    else out.push({ place: v.place, ids: [v.id] });
  }
  return out;
}

/** Today as a civil date in this browser's own day. */
export function todayHere(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
