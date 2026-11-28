/**
 * WHETHER THIS VILLAGE DRAWS ADMIN AS THE GARDEN.
 *
 * The village's dial `platform.admin_garden` (shared/gameVariables.ts), read
 * from the same answer every dial is read from, `GET /api/admin/variables`.
 * It ships OFF.
 *
 * DIAL OFF IS EXACTLY TODAY. While the answer is not known the old shell
 * draws, with no loader and nothing new on screen, and a read that fails is
 * read as off. So a village that never turns the dial on sees no change, and
 * the garden's code is never fetched for it.
 *
 * The last answer is kept on the device, so a village that HAS turned it on
 * opens on the garden at once on the next visit, without the old shell
 * flashing first. The kept answer is replaced by the real one as soon as it
 * arrives, in either direction.
 */
import { useEffect, useState } from "react";
import { storedText, writeStored } from "@/lib/safeStorage";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";

export const GARDEN_DIAL = "platform.admin_garden";
/** The last answer, kept on this device only. */
export const GARDEN_DIAL_KEPT = "admin.gardenDial";

/** The dial's value in the variables answer: true, false, or null when the answer does not carry it. */
export function gardenDialFrom(body: unknown): boolean | null {
  const categories = (body as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(categories)) return null;
  for (const c of categories) {
    const variables = (c as { variables?: unknown } | null)?.variables;
    if (!Array.isArray(variables)) continue;
    for (const v of variables) {
      const row = v as { key?: unknown; value?: unknown; default?: unknown } | null;
      if (row?.key !== GARDEN_DIAL) continue;
      const value = row.value ?? row.default;
      return value === true || String(value) === "true";
    }
  }
  return null;
}

/** The garden is on for this village. False until known, and when it cannot be read. */
export function useGardenDial(token: string | null): boolean {
  const [on, setOn] = useState<boolean>(() => storedText("local", GARDEN_DIAL_KEPT) === "1");
  useEffect(() => {
    if (!token) return;
    let live = true;
    fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!live) return;
        const answer = gardenDialFrom(body);
        // An answer that does not carry the dial (an older server, a refusal) is read as off.
        const next = answer === true;
        writeStored("local", GARDEN_DIAL_KEPT, next ? "1" : "0");
        setOn(next);
      })
      .catch(() => {
        if (live) setOn(false);
      });
    return () => {
      live = false;
    };
  }, [token]);
  return on;
}
