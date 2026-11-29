/**
 * THE LANTERNS ON THE GROUNDS: the decisions waiting on this person, by place.
 *
 * One read of the review list's own answer (`GET /api/admin/review/inbox`, the route every count reads), taken on the
 * grounds only. The server splits the one count by the place each decision belongs to (`byPlace`,
 * shared/gardenInboxPlaces.ts), so the lanterns together are the one count and no place counts on its own.
 *
 * It lives in the garden's chunk on purpose. The review hook (reviewInbox/useReviewInbox.ts) is loaded by pages members
 * open, and reading `byPlace` there would change a file a member downloads; this reads it here and leaves that one as
 * it is. A read that failed is said as failed, never as a quiet garden.
 */
import { useEffect, useState } from "react";
import type { GardenPlaceKey } from "@/components/admin/garden";
import { inboxHeaders, readAnswer } from "@/components/reviewInbox/useReviewInbox";

export type Lanterns =
  | { phase: "loading" }
  | { phase: "failed" }
  | { phase: "ready"; decisions: number; byPlace: Partial<Record<GardenPlaceKey, number>>; firstAt: Partial<Record<GardenPlaceKey, string>>; bySource: Partial<Record<string, number>>; items: readonly WaitingRow[]; split: boolean; towerWaits?: number; towerFailed?: boolean; blockedBySource?: Partial<Record<string, number>>; listedBySource?: Partial<Record<string, number>>; failedSources?: readonly string[] };

/** One row the list sent, as the "Needs you" strip needs it: what, since when, and where it is decided. */
export interface WaitingRow {
  key: string;
  source: string;
  summary: string;
  filedAt: string | null;
  decideAt: string;
}

/** The place counts in an answer: numbers only. `split` is false for a server that sends none (one release behind). */
export function lanternsFrom(body: unknown): Lanterns {
  const answer = readAnswer(body);
  if (!answer) return { phase: "failed" };
  const raw = (body as { byPlace?: unknown } | null)?.byPlace;
  const split = !!raw && typeof raw === "object" && !Array.isArray(raw);
  const byPlace: Partial<Record<GardenPlaceKey, number>> = {};
  if (split) for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "number" && v > 0) byPlace[k as GardenPlaceKey] = v;
  const firstRaw = (body as { firstAt?: unknown } | null)?.firstAt;
  const firstAt: Partial<Record<GardenPlaceKey, string>> = {};
  if (firstRaw && typeof firstRaw === "object" && !Array.isArray(firstRaw)) {
    for (const [k, v] of Object.entries(firstRaw as Record<string, unknown>)) if (typeof v === "string" && v.startsWith("/")) firstAt[k as GardenPlaceKey] = v;
  }
  const sourceRaw = (body as { bySource?: unknown } | null)?.bySource;
  const bySource: Partial<Record<string, number>> = {};
  if (sourceRaw && typeof sourceRaw === "object" && !Array.isArray(sourceRaw)) {
    for (const [k, v] of Object.entries(sourceRaw as Record<string, unknown>)) if (typeof v === "number" && v > 0) bySource[k] = v;
  }
  // The rows the list sent, decisions only (no listed-only kinds, nothing blocked), in the list's own order.
  const items: WaitingRow[] = answer.items
    .filter((i) => !i.blocked && i.source !== "application" && i.source !== "open" && typeof i.decideAt === "string")
    .map((i) => ({ key: i.key, source: i.source, summary: i.summary, filedAt: i.filedAt ?? null, decideAt: i.decideAt }));
  // What waits in the Tower that is not a decision: a count, or absent when the server could not say (or is older).
  const tower = (body as { towerWaits?: unknown } | null)?.towerWaits;
  const towerWaits = typeof tower === "number" && Number.isInteger(tower) && tower >= 0 ? tower : undefined;
  const towerFailed = tower === "failed";
  // Rows that wait and cannot apply yet, by kind, and the kinds whose queue did not load (absent from an older server).
  const blockedRaw = (body as { blockedBySource?: unknown } | null)?.blockedBySource;
  const blockedBySource: Partial<Record<string, number>> = {};
  if (blockedRaw && typeof blockedRaw === "object" && !Array.isArray(blockedRaw)) {
    for (const [k, v] of Object.entries(blockedRaw as Record<string, unknown>)) if (typeof v === "number" && v > 0) blockedBySource[k] = v;
  }
  const listedRaw = (body as { listedBySource?: unknown } | null)?.listedBySource;
  const listedBySource: Partial<Record<string, number>> = {};
  if (listedRaw && typeof listedRaw === "object" && !Array.isArray(listedRaw)) {
    for (const [k, v] of Object.entries(listedRaw as Record<string, unknown>)) if (typeof v === "number" && v > 0) listedBySource[k] = v;
  }
  const failedRaw = (body as { failedSources?: unknown } | null)?.failedSources;
  const failedSources = Array.isArray(failedRaw) ? failedRaw.filter((x): x is string => typeof x === "string") : [];
  return { phase: "ready", decisions: answer.counts.decisions, byPlace, firstAt, bySource, items, split, blockedBySource, listedBySource, failedSources, ...(towerWaits === undefined ? {} : { towerWaits }), ...(towerFailed ? { towerFailed } : {}) };
}

/** Read once each time the grounds are shown (`enabled`), never while a page is open. */
export function useLanterns(enabled: boolean): Lanterns {
  const [state, setState] = useState<Lanterns>({ phase: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch("/api/admin/review/inbox", { headers: inboxHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (live) setState(lanternsFrom(body)); })
      .catch(() => { if (live) setState({ phase: "failed" }); });
    return () => { live = false; };
  }, [enabled]);
  return state;
}
