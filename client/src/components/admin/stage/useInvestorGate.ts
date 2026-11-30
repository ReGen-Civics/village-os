/**
 * WHETHER THE INVESTOR PAGE IS KEPT FOR THE PEOPLE LET IN (the dial `investors.gate`), read from the same answer every
 * dial is read from, `GET /api/admin/variables`, behind its own gate. The Stage only says it in words, in the ask
 * before the story pages show: the dial's one home is the Greenhouse. Null while unknown or refused: the ask then
 * leaves the line out rather than guessing.
 */
import { useEffect, useState } from "react";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";

export const INVESTOR_GATE = "investors.gate";

/** The dial's value in the variables answer, or null when the answer does not carry it. */
export function dialFrom(body: unknown, key: string): boolean | null {
  const categories = (body as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(categories)) return null;
  for (const c of categories) {
    const variables = (c as { variables?: unknown } | null)?.variables;
    if (!Array.isArray(variables)) continue;
    for (const v of variables) {
      const row = v as { key?: unknown; value?: unknown; default?: unknown } | null;
      if (row?.key !== key) continue;
      const value = row.value ?? row.default;
      return value === true || String(value) === "true";
    }
  }
  return null;
}

export function useInvestorGate(token: string): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (live) setOn(dialFrom(body, INVESTOR_GATE));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token]);
  return on;
}
