/**
 * WHAT THE LIBRARY READS, as the signed-in person, through routes that already exist (design LIBRARY.md 2.4):
 *
 *   GET /api/admin/content            every stored section of the village's words (Admin's own read)
 *   GET /api/admin/page-specs/kept    the pages only the server keeps the spec for (the investor page)
 *
 * No new route and no new gate. A read that fails is said by name; it never reads as "nothing changed".
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { PAGE_SPECS } from "@shared/pageContent";
import type { PageSpec } from "@shared/pageContent/types";

type Doc = Record<string, unknown>;

export type Read<T> = { phase: "loading" } | { phase: "ready"; body: T } | { phase: "failed"; status: number };

export interface LibraryReads {
  content: Read<Doc>;
  /** Every page spec Find searches: the shipped ones, then the kept ones once read (an unread kept list is left out). */
  specs: readonly PageSpec[];
  /** The kept specs could not be read: Find did not search the investor page. */
  keptFailed: boolean;
  reload: () => void;
  /** One section saved: the Library's copy follows, so the index and the next save's fingerprint are the stored words. */
  saved: (section: string, doc: Doc) => void;
}

async function readJson(path: string, token: string): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { headers: authHeaders(token) });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, body: await res.json() };
  } catch {
    return { ok: false, status: 0 };
  }
}

export function useLibraryReads(token: string): LibraryReads {
  const [content, setContent] = useState<Read<Doc>>({ phase: "loading" });
  const [kept, setKept] = useState<readonly PageSpec[] | null>(null);
  const [keptFailed, setKeptFailed] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    setContent({ phase: "loading" });
    void readJson("/admin/content", token).then((r) => {
      if (!live) return;
      if (r.ok) setContent({ phase: "ready", body: r.body && typeof r.body === "object" && !Array.isArray(r.body) ? (r.body as Doc) : {} });
      else setContent({ phase: "failed", status: r.status });
    });
    void readJson("/admin/page-specs/kept", token).then((r) => {
      if (!live) return;
      const specs = r.ok && Array.isArray((r.body as { specs?: unknown })?.specs) ? ((r.body as { specs: PageSpec[] }).specs) : null;
      setKept(specs ?? []);
      setKeptFailed(!specs);
    });
    return () => {
      live = false;
    };
  }, [token, round]);

  const specs = useMemo(() => [...PAGE_SPECS, ...(kept ?? [])], [kept]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const saved = useCallback((section: string, doc: Doc) => {
    setContent((was) => {
      if (was.phase !== "ready") return was;
      const body = { ...was.body };
      if (Object.keys(doc).length) body[section] = doc;
      else delete body[section];
      return { phase: "ready", body };
    });
  }, []);
  return { content, specs, keptFailed, reload, saved };
}
