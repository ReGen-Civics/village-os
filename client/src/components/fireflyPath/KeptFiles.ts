/**
 * The form's hold on the files this device keeps (applyFiles.ts): read back once the role's words are, then kept with every
 * change once somebody has changed the proposal by hand, so a role only looked at leaves no copy. Nothing is written before
 * the read has answered, so a slow browser never wipes what it was about to give back.
 *
 * A proposal begun before we knew its writer is kept under its own name as soon as it is read, just as it stood, and the copy
 * it was read from goes. This is the one place that does it, because it is the one that knows the files have been read.
 *
 * It draws nothing. The form puts it on the page once there is a file to keep or to give back (keptPieces.ts).
 */
import { useEffect, useRef, useState } from "react";
import { removeStored, storedText, writeStored } from "@/lib/safeStorage";
import { forgetFiles, holdsFiles, keepFiles, readFiles } from "./applyFiles";
import type { Start } from "./applyStart";
import { bySomebody, DRAFT_KEY_START } from "./draftKeyStart";
import { LAST_STONE } from "./stones";
import { at, draftAt, unsure } from "./unfinished";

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

const name = (key: string) => key.slice(DRAFT_KEY_START.length);

/**
 * Keep under its own name (`id`) the proposal that was read from `old`, just as it stood, and let the old copy go once the
 * new one holds everything: with no files read, only when there are none. `may`: the page still keeps under that name.
 */
async function underItsOwnName(old: string, id: string, draft: Start["draft"], kept: Pick<FilesHold, "files" | "photo"> | null, may: () => boolean): Promise<void> {
  /** Its own name holds these words, or newer ones typed since. */
  const holds = () => at(draftAt(id, new Date(), LAST_STONE)) >= at(draft);
  const none = !kept && (await holdsFiles(old)) === false;
  if (!may() || !(kept || none)) return;
  const words = storedText("local", old);
  if (words && !holds()) writeStored("local", id, words);
  if (!holds() || (kept && !(await keepFiles(id, kept.files, kept.photo))) || !may()) return;
  removeStored("local", old);
  await forgetFiles([old]);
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
      const from = start?.from && !unsure(name(start.from.key), name(id)) ? start.from.key : null;
      const kept = opensKept ? ((from ? await readFiles(from) : null) ?? (await readFiles(id))) : null;
      if (from && start?.kind === "draft" && !bySomebody(name(from))) await underItsOwnName(from, id, start.draft, kept, () => now.current.id === id);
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
