/**
 * The form's hold on the files this device keeps (applyFiles.ts): read back once the role's words are, then kept with every
 * change once somebody has changed the proposal by hand, so a role only looked at leaves no copy. Nothing is written before
 * the read has answered, so a slow browser never wipes what it was about to give back.
 *
 * It draws nothing. The form puts it on the page once there is a file to keep or to give back (keptPieces.ts).
 */
import { useEffect, useRef, useState } from "react";
import { keepFiles, readFiles } from "./applyFiles";
import type { Start } from "./applyStart";

export { forgetFiles } from "./applyFiles"; // for the list of them, which takes one out (UnfinishedProposals.tsx)

export interface FilesHold {
  /** The key the open proposal keeps under, once its words are read back; null before, and while nothing may be kept. */
  id: string | null;
  /** The words it opened on (applyStart.ts): where their files wait, which were attached, and whose copy is the newer. */
  start: Start | null;
  /** Somebody changed this proposal since it opened, so its files are kept from here on. */
  changed: boolean;
  files: readonly File[];
  photo: File | null;
  /** The page is about to be filled in, by us and not by hand (useKeptWords.ts). */
  onFill: () => void;
  onFiles: (files: File[]) => void;
  onPhoto: (photo: File | null) => void;
  /** The names that were attached and did not come back. */
  onMissing: (names: string[]) => void;
}

export function KeptFiles(h: FilesHold): null {
  const { id, start, files, photo } = h;
  /** Files never outlive their words, so without words kept here there are none to read. A sent proposal's stay with it. */
  const opensKept = !!start?.kept && start.kind !== "carry";
  const [readFor, setReadFor] = useState<string | null>(null);
  const now = useRef(h);
  now.current = h;
  /** Something of this page's is in the store, so an empty list has something to take out of it. */
  const wrote = useRef(false);

  useEffect(() => {
    if (!id || readFor === id) return;
    let live = true;
    void (async () => {
      const kept = opensKept ? ((start.from ? await readFiles(start.from.key) : null) ?? (await readFiles(id))) : null;
      if (!live) return;
      const page = now.current;
      // This role's own words on this device are the newer ones, so their files and photo replace what a private link brought.
      const own = start?.kind === "draft";
      const back = kept && (own || page.files.length === 0) ? kept.files : null;
      if (kept) page.onFill();
      if (back) page.onFiles(back);
      if (kept && (own || !page.photo)) page.onPhoto(kept.photo);
      page.onMissing((start?.draft.attached ?? []).filter((n) => !(back ?? page.files).some((f) => f.name === n)));
      setReadFor(id);
    })();
    return () => {
      live = false;
    };
  }, [id, readFor]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!id || readFor !== id || !h.changed || !(files.length || photo || opensKept || wrote.current)) return;
    wrote.current = true;
    void keepFiles(id, files, photo);
  }, [id, readFor, files, photo, h.changed]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
