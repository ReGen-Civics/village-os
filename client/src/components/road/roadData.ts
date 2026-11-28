/**
 * WHAT THE ROAD'S PAGES READ.
 *
 * `useRoad` is the requirement view, `GET /api/admin/road`: the four lists as
 * one, each item on its stone (server/lib/roadView.ts).
 */
import { useCallback, useEffect, useState } from "react";
import type { RoadView } from "@shared/roadView";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";

export interface RoadRead {
  view: RoadView | null;
  /** The read was refused or did not arrive. */
  failed: boolean;
  /** Read it again, after an act changed something. */
  reload: () => void;
}

/** The road, in this person's language. The server's own sentences (a condition's proof) come back in it. */
export function useRoad(token: string, locale: string): RoadRead {
  const [view, setView] = useState<RoadView | null>(null);
  const [failed, setFailed] = useState(false);
  const spanish = locale.toLowerCase().startsWith("es");
  const reload = useCallback(() => {
    fetch(`${API_BASE}/admin/road${spanish ? "?lang=es" : ""}`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: RoadView) => {
        setView(body);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [token, spanish]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { view, failed, reload };
}

/**
 * One answer about one launch row, through the door the launch page has
 * always used: `true` marks an attested row done, `false` takes an answer
 * back, and `"declined"` declines a row the registry lets a founder decline.
 * Resolves to the server's own refusal, or null when it took.
 */
export async function answerLaunchRow(token: string, id: string, done: boolean | "declined"): Promise<string | null> {
  try {
    const r = await fetch(`${API_BASE}/admin/launch/confirm`, {
      method: "POST",
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify({ id, done }),
    });
    if (r.ok) return null;
    const body = (await r.json().catch(() => null)) as { message?: string; error?: string } | null;
    return String(body?.message ?? body?.error ?? r.status);
  } catch {
    return "network";
  }
}
