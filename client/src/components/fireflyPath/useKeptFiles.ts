/**
 * The form's hold on the files this device keeps (applyFiles.ts): read back once the role's words are, then kept on every
 * change. Nothing is written before the read has answered, so a slow browser never wipes what it was about to give back.
 */
import { useEffect, useRef, useState } from "react";

// Loaded on first use, so it rides no route's first view (scripts/route-first-view.json).
const store = () => import("./applyFiles");

export interface FilesHold {
  /** The key the open proposal keeps under, once its words are read back; null before, and while nothing may be kept. */
  key: string | null;
  /** The key to read from first: the role the words were brought from. */
  from: string | null;
  /** This device's copy is the newer one, so it replaces what a resume link brought. */
  deviceWins: boolean;
  /** The names the words say were attached. */
  attached: readonly string[];
  files: readonly File[];
  photo: File | null;
  onFiles: (files: File[]) => void;
  onPhoto: (photo: File) => void;
}

/** Returns the names that were attached and did not come back. */
export function useKeptFiles(h: FilesHold): string[] {
  const [readFor, setReadFor] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const now = useRef(h);
  now.current = h;

  useEffect(() => {
    const { key, from } = h;
    if (!key || readFor === key) return;
    let live = true;
    void (async () => {
      const m = await store().catch(() => null);
      const kept = m ? ((from ? await m.readFiles(from) : null) ?? (await m.readFiles(key))) : null;
      if (!live) return;
      const page = now.current;
      const files = kept && (page.files.length === 0 || page.deviceWins) ? kept.files : [...page.files];
      if (kept && files === kept.files) page.onFiles(files);
      if (kept?.photo && !page.photo) page.onPhoto(kept.photo);
      setMissing(page.attached.filter((n) => !files.some((f) => f.name === n)));
      setReadFor(key);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h.key, readFor]);

  const first = useRef<string | null>(null);
  useEffect(() => {
    if (!h.key || readFor !== h.key) return;
    // The first pass after a read holds exactly what was read: with nothing there, there is nothing to write.
    if (first.current !== h.key) {
      first.current = h.key;
      if (h.files.length === 0 && !h.photo) return;
    }
    const key = h.key;
    void store().then((m) => m.keepFiles(key, h.files, h.photo)).catch(() => undefined);
    setMissing((m) => (m.length ? m.filter((n) => !h.files.some((f) => f.name === n)) : m));
  }, [h.key, readFor, h.files, h.photo]);

  return missing;
}

/** Forget one proposal's files on this device, or every one. */
export function forgetKeptFiles(key?: string): void {
  if (typeof indexedDB === "undefined") return;
  void store().then((m) => m.forgetFiles(key)).catch(() => undefined);
}
