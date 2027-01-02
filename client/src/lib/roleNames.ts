/**
 * The org chart's role names by id, for a page that shows a setting holding role ids (shared/roleIdsValue.ts). Read
 * once per page load from `GET /api/org`, which answers every reader with the roles' names, and shared by every card
 * that asks. Until it answers, or when it cannot, the map is empty and every id reads as its id would: the caller shows
 * nothing it cannot name as a name.
 */
import { useEffect, useState } from "react";
import { authToken } from "@/lib/gameApi";

let asked: Promise<Map<string, string>> | null = null;

function read(): Promise<Map<string, string>> {
  if (!asked) {
    const token = authToken();
    asked = fetch("/api/org", { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const out = new Map<string, string>();
        for (const r of Array.isArray(d?.roles) ? d.roles : []) {
          if (r && typeof r.id === "string" && typeof r.name === "string" && r.name.trim()) out.set(r.id, r.name.trim());
        }
        return out;
      })
      .catch(() => {
        asked = null;
        return new Map<string, string>();
      });
  }
  return asked;
}

/** For tests: forget the read, so the next page asks again. */
export function forgetRoleNames(): void {
  asked = null;
}

/** The names, or null while the chart has not answered. Asks nothing while `wanted` is false. */
export function useRoleNames(wanted = true): Map<string, string> | null {
  const [names, setNames] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void read().then((m) => live && setNames(m));
    return () => {
      live = false;
    };
  }, [wanted]);
  return names;
}
