/**
 * THE GREENHOUSE'S MODULE READS: the same three reads the library makes (components/modules/catalog.ts), made here.
 *
 *   GET /api/modules/catalog          every module and how this reader sees the shelf (`viewer`, the server's)
 *   GET /api/admin/modules            the steward's rows: lifecycle, readiness, legal review
 *   GET /api/modules/:id/history      one module's switches, with the vote that made one where a vote did
 *
 * WHY NOT IMPORT catalog.ts: it shares a file with the library's member pages, and an import from the Greenhouse's
 * chunk splits it into a file of its own, which every member then fetches (a whole 4 KB block of the members' side,
 * measured on 28 Nov). Importing the library's `localizeCatalog` (moduleWords.ts) splits that file the same way, even
 * lazily, so the module names and lines are drawn as the server sends them, in English, until the size lane gives the
 * Greenhouse a way to share the library's words without a new member file. Every read re-runs on `modules:changed`.
 */
import { useCallback, useEffect, useState } from "react";
import { authToken } from "@/lib/gameApi";
import type { CatalogModule } from "@/components/modules/ModuleCard";
import type { LibraryViewer } from "@shared/moduleSwitch";

export interface CatalogRead {
  groups: { id: string; label: string; gloss: string }[];
  builder: { guideUrl: string; poolUrl: string };
  modules: CatalogModule[];
  viewer?: LibraryViewer;
}

export interface HistoryEvent {
  from: string;
  to: string;
  at: string;
  by: string | null;
  ballot: { id: string; title: string | null } | null;
}

const NOBODY: LibraryViewer = { mode: "visitor", launched: false, canSwitch: false, canPause: false };
export const viewerOf = (d: CatalogRead | null | undefined): LibraryViewer => d?.viewer ?? NOBODY;

const bearer = (): Record<string, string> => {
  const tk = authToken();
  return tk ? { Authorization: `Bearer ${tk}` } : {};
};

function useOnModulesChanged(load: () => void) {
  useEffect(() => {
    window.addEventListener("modules:changed", load);
    return () => window.removeEventListener("modules:changed", load);
  }, [load]);
}

/** The catalog, in the reader's language. */
export function useCatalogRead(): { data: CatalogRead | null; failed: boolean; reload: () => void } {
  const [data, setData] = useState<CatalogRead | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    fetch("/api/modules/catalog", { headers: bearer() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        setData({ ...d, modules: Array.isArray(d?.modules) ? d.modules : [] } as CatalogRead);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => reload(), [reload]);
  useOnModulesChanged(reload);
  return { data, failed, reload };
}

/** The steward's rows. A failed read leaves them as they were; nothing is pressed on a guess. */
export function useAdminRows(): { all: Record<string, unknown>[] | null; reload: () => void } {
  const [all, setAll] = useState<Record<string, unknown>[] | null>(null);
  const reload = useCallback(() => {
    fetch("/api/admin/modules", { headers: bearer() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAll(Array.isArray(d.modules) ? d.modules : []);
      })
      .catch(() => {
        /* the leaf's switch waits for the rows */
      });
  }, []);
  useEffect(() => reload(), [reload]);
  useOnModulesChanged(reload);
  return { all, reload };
}

/** One module's history, for a signed-in reader. */
export function useHistoryRead(moduleId: string): HistoryEvent[] | null {
  const [events, setEvents] = useState<HistoryEvent[] | null>(null);
  const reload = useCallback(() => {
    fetch(`/api/modules/${encodeURIComponent(moduleId)}/history`, { headers: bearer() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEvents(d && Array.isArray(d.events) ? d.events : null))
      .catch(() => setEvents(null));
  }, [moduleId]);
  useEffect(() => reload(), [reload]);
  useOnModulesChanged(reload);
  return events;
}
