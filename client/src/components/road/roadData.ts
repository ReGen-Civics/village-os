/**
 * WHAT THE ROAD'S PAGES READ.
 *
 * `useRoadDial` is the village's dial `platform.admin_garden`, read from the
 * same answer the garden's own mount reads (`useGardenDial`) and kept under
 * the same key, with one difference: it says when the answer is NOT KNOWN
 * yet. The garden's mount can treat "not known" as off, because off there
 * means the old shell draws in the same place. An old page that sends a
 * person to the road cannot: it would either flash the old page before
 * leaving it, or leave it on a guess.
 *
 *   on        the village draws the road
 *   off       the village has not turned the dial on, or the read failed
 *   unknown   nobody has answered yet on this device
 *
 * DIAL OFF IS EXACTLY TODAY. An old page keeps drawing while the answer is
 * unknown, and moves only on a known "on".
 *
 * `useRoad` is the requirement view, `GET /api/admin/road`: the four lists as
 * one, each item on its stone (server/lib/roadView.ts).
 */
import { useCallback, useEffect, useState } from "react";
import type { RoadView } from "@shared/roadView";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { GARDEN_DIAL_KEPT, gardenDialFrom } from "@/components/admin/gardenMount/useGardenDial";
import { storedText, writeStored } from "@/lib/safeStorage";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken } from "@/lib/gameApi";
import { roadDoorFor } from "@shared/roadDoors";

export type RoadDial = "on" | "off" | "unknown";

/**
 * `token`: this person's own token when they may read admin, `null` when they
 * may not (the dial is then off for them, and nothing is asked of the server),
 * and `undefined` while that is still being worked out.
 */
export function useRoadDial(token: string | null | undefined): RoadDial {
  const [dial, setDial] = useState<RoadDial>(() => (storedText("local", GARDEN_DIAL_KEPT) === "1" ? "on" : "unknown"));
  useEffect(() => {
    if (token === undefined) return;
    if (token === null) {
      setDial("off");
      return;
    }
    let live = true;
    fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!live) return;
        const on = gardenDialFrom(body) === true;
        writeStored("local", GARDEN_DIAL_KEPT, on ? "1" : "0");
        setDial(on ? "on" : "off");
      })
      .catch(() => {
        if (live) setDial("off");
      });
    return () => {
      live = false;
    };
  }, [token]);
  return dial;
}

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

/**
 * THE PERSON CHOSE THE OLD ADMIN ("See the old admin dashboard", the garden's
 * band). Kept in their own browser. Until the garden lane's choice lands this
 * reads one key, and swapping to the garden lane's reader is this one function.
 * While it is set, the old pages show for this person, these two included.
 */
export const OLD_ADMIN_KEPT = "admin.gardenOldAdmin";
export function choseOldAdmin(): boolean {
  return storedText("local", OLD_ADMIN_KEPT) === "1";
}

/** The setup game's remembered view (client/src/pages/SetupGame.tsx), read the way that page reads it. */
function setupViewKept(): string | null {
  return storedText("local", "setup-game:view");
}

/**
 * WHERE AN OLD PAGE SENDS THIS PERSON ON THE ROAD, or null to stay.
 *
 * Only an admin or a founder is sent, only with the village's dial known to be
 * on, and only when they have not chosen the old admin. A member keeps the old
 * launch page, which holds the test run, the hand-over and the canvas they
 * reach today, and a stranger keeps its sign-in. With the dial off, or not yet
 * known, the old page draws exactly as before.
 */
export function useOldDoor(user: { role?: string | null; adminAccess?: boolean | null } | null | undefined, loading: boolean): string | null {
  const admin = !loading && hasAdminAccess(user as never);
  const dial = useRoadDial(loading ? undefined : admin ? authToken() : null);
  if (!admin || dial !== "on" || choseOldAdmin()) return null;
  try {
    return roadDoorFor({ pathname: window.location.pathname, search: window.location.search, hash: window.location.hash, setupView: setupViewKept() });
  } catch {
    return null;
  }
}
