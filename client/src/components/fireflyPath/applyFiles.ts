/**
 * THE FILES AND PHOTO OF AN UNSENT PROPOSAL, KEPT ON THIS DEVICE. Words fit in localStorage and files do not, so these
 * live in the browser's own database, under the same key as the words, the same "Remember my answers on this device" box,
 * the same days, and the same "forget" (applyRemember.ts forgets all of them at once). They never outlive the words: a
 * record with none beside it goes. Nothing here goes to the server.
 *
 * Fetched once there is a file to keep or words to give back (keptPieces.ts).
 *
 * Every call answers quietly when the browser has no database or refuses one: the words name what was attached
 * (applyDraft.ts `attached`), so the form can say which files to add again.
 */
import { readStored } from "@/lib/safeStorage";
import { DRAFT_DAYS, FILES_DB } from "./draftKeyStart";

const STORE = "files";

export interface KeptFiles {
  savedAt: number;
  files: File[];
  photo: File | null;
}

const done = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

function open(): Promise<IDBDatabase> {
  const r = indexedDB.open(FILES_DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  return done(r);
}

async function using<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => Promise<T>): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  let db: IDBDatabase | null = null;
  try {
    db = await open();
    const tx = db.transaction(STORE, mode);
    const finished = new Promise<void>((ok, no) => {
      tx.oncomplete = () => ok();
      tx.onabort = tx.onerror = () => no(tx.error);
    });
    // A refusal is read from `finished`; the answer below may reject first.
    finished.catch(() => undefined);
    const out = await act(tx.objectStore(STORE));
    await finished;
    return out;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/** Keep one proposal's files and photo. False when this browser did not keep them. */
export async function keepFiles(key: string, files: readonly File[], photo: File | null, now = Date.now()): Promise<boolean> {
  const kept = await using("readwrite", async (s) => {
    if (files.length === 0 && !photo) await done(s.delete(key));
    else await done(s.put({ savedAt: now, files: [...files], photo } satisfies KeptFiles, key));
    return true;
  });
  return kept === true;
}

/** What is kept for one proposal, or null. Anything past its days, or with no words kept beside it, goes on the way. */
export async function readFiles(key: string, now = Date.now()): Promise<KeptFiles | null> {
  return using("readwrite", async (s) => {
    const keys = await done(s.getAllKeys());
    let mine: KeptFiles | null = null;
    for (const k of keys) {
      const v = (await done(s.get(k))) as KeptFiles | undefined;
      if (!v || now - v.savedAt > DRAFT_DAYS * 24 * 60 * 60_000 || readStored("local", String(k)).status !== "value") await done(s.delete(k));
      else if (k === key) mine = v;
    }
    return mine;
  });
}

/** Forget these proposals' files, and any others whose words are gone. */
export async function forgetFiles(keys: readonly string[]): Promise<void> {
  await using("readwrite", async (s) => {
    for (const k of keys) await done(s.delete(k));
  });
  await readFiles("");
}
